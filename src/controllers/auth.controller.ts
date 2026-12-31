import type { RequestHandler } from 'express';
import { HttpError } from '../middleware/error';
import { hashPassword, signToken, verifyPassword, type Role } from '../middleware/auth';
import { prisma } from '../config/prisma';
import { errorResponse } from '../middleware/error';

export const register: RequestHandler = async (req, res, next) => {
  try {
    const { name, regNo, email, password } = req.body as {
      name: string;
      regNo: string;
      email: string;
      password: string;
    };

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { regNo }] },
      select: { email: true, regNo: true },
    });
    if (existing) {
      const conflict = existing.email === email ? 'email' : 'registration number';
      errorResponse(
        res,
        409,
        'USER_EXISTS',
        `A user with this ${conflict} already exists`,
      );
      return;
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: { name, regNo, email, passwordHash, role: 'student' },
      select: { id: true, name: true, regNo: true, email: true, role: true, createdAt: true },
    });

    const token = signToken({
      id: user.id,
      name: user.name,
      regNo: user.regNo,
      email: user.email,
      role: user.role as Role,
    });

    res.status(201).json({ token, user });
  } catch (err) {
    next(err);
  }
};

export const login: RequestHandler = async (req, res, next) => {
  try {
    const { email, password } = req.body as { email: string; password: string };
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      errorResponse(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      return;
    }
    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      errorResponse(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      return;
    }

    const authUser = {
      id: user.id,
      name: user.name,
      regNo: user.regNo,
      email: user.email,
      role: user.role as Role,
    };
    const token = signToken(authUser);
    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        regNo: user.regNo,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const me: RequestHandler = async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { id: true, name: true, regNo: true, email: true, role: true, createdAt: true },
    });
    if (!user) {
      throw new HttpError(404, 'USER_NOT_FOUND', 'User not found');
    }
    res.json({ user });
  } catch (err) {
    next(err);
  }
};
