import bcrypt from 'bcryptjs';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env';
import { HttpError } from './error';
import { prisma } from '../config/prisma';

export type Role = 'student' | 'staff';

export interface JwtPayload {
  sub: string;
  role: Role;
  email: string;
}

export interface AuthUser {
  id: string;
  name: string;
  regNo: string;
  email: string;
  role: Role;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export function signToken(user: AuthUser): string {
  const payload: JwtPayload = { sub: user.id, role: user.role, email: user.email };
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new HttpError(401, 'UNAUTHENTICATED', 'Missing or invalid Authorization header'));
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  let decoded: JwtPayload;
  try {
    decoded = jwt.verify(token, config.jwtSecret) as JwtPayload;
  } catch {
    next(new HttpError(401, 'UNAUTHENTICATED', 'Invalid or expired token'));
    return;
  }
  prisma.user
    .findUnique({ where: { id: decoded.sub } })
    .then((user) => {
      if (!user) {
        next(new HttpError(401, 'UNAUTHENTICATED', 'User no longer exists'));
        return;
      }
      req.user = {
        id: user.id,
        name: user.name,
        regNo: user.regNo,
        email: user.email,
        role: user.role as Role,
      };
      next();
    })
    .catch(next);
};

export function requireRole(role: Role): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Missing or invalid Authorization header'));
      return;
    }
    if (req.user.role !== role) {
      next(new HttpError(403, 'FORBIDDEN', 'You do not have permission to access this resource'));
      return;
    }
    next();
  };
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
