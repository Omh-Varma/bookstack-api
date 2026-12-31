import type { RequestHandler } from 'express';
import { prisma } from '../config/prisma';
import { errorResponse } from '../middleware/error';
import {
  borrowBook,
  renewLoan,
  returnLoan,
  syncOverdueLoans,
  loanInclude,
} from '../services/loans.service';

export const borrow: RequestHandler = async (req, res, next) => {
  try {
    const { bookId } = req.body as { bookId: string };
    const loan = await borrowBook(req.user!.id, bookId);
    res.status(201).json({ loan });
  } catch (err) {
    next(err);
  }
};

export const returnLoanHandler: RequestHandler = async (req, res, next) => {
  try {
    const { loanId } = req.params as { loanId: string };
    const loan = await returnLoan(loanId, { id: req.user!.id, role: req.user!.role });
    res.json({ loan });
  } catch (err) {
    next(err);
  }
};

export const renew: RequestHandler = async (req, res, next) => {
  try {
    const { loanId } = req.params as { loanId: string };
    const loan = await renewLoan(loanId, { id: req.user!.id, role: req.user!.role });
    res.json({ loan });
  } catch (err) {
    next(err);
  }
};

export const myLoans: RequestHandler = async (req, res, next) => {
  try {
    const { status } = req.query as { status?: 'active' | 'returned' | 'overdue' };
    await syncOverdueLoans();
    const loans = await prisma.loan.findMany({
      where: { userId: req.user!.id, ...(status ? { status } : {}) },
      include: loanInclude,
      orderBy: { borrowedAt: 'desc' },
    });
    res.json({ loans });
  } catch (err) {
    next(err);
  }
};

export const allLoans: RequestHandler = async (req, res, next) => {
  try {
    const query = req.query as unknown as {
      status?: 'active' | 'returned' | 'overdue';
      overdue: boolean;
      page: number;
      limit: number;
    };
    const { status, overdue, page, limit } = query;
    await syncOverdueLoans();
    const where = {
      ...(status ? { status } : {}),
      ...(overdue ? { status: 'overdue' as const } : {}),
    };
    const [loans, total] = await Promise.all([
      prisma.loan.findMany({
        where,
        include: loanInclude,
        orderBy: { borrowedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.loan.count({ where }),
    ]);
    res.json({
      loans,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
};
