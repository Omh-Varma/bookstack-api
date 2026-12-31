import { Prisma } from '@prisma/client';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { HttpError } from '../middleware/error';

export const COPY_STATUSES = ['available', 'borrowed', 'lost', 'maintenance'] as const;
export const LOAN_STATUSES = ['active', 'returned', 'overdue'] as const;
export const MAX_ACTIVE_LOANS = 3;

export type CopyStatus = (typeof COPY_STATUSES)[number];
export type LoanStatus = (typeof LOAN_STATUSES)[number];

export function dueDateFor(from: Date = new Date()): Date {
  return new Date(from.getTime() + config.loanDays * 24 * 60 * 60 * 1000);
}

export function computeFine(dueAt: Date, now: Date = new Date()): number {
  const daysLate = Math.floor((now.getTime() - dueAt.getTime()) / (24 * 60 * 60 * 1000));
  if (daysLate <= 0) return 0;
  return daysLate * config.finePerDay;
}

const loanInclude = {
  user: {
    select: { id: true, name: true, regNo: true, email: true, role: true },
  },
  copy: {
    include: {
      book: { select: { id: true, title: true, author: true, isbn: true, department: true } },
    },
  },
} satisfies Prisma.LoanInclude;

export async function borrowBook(userId: string, bookId: string) {
  return prisma.$transaction(async (tx) => {
    const book = await tx.book.findUnique({ where: { id: bookId } });
    if (!book) {
      throw new HttpError(404, 'BOOK_NOT_FOUND', 'Book not found');
    }

    const activeCount = await tx.loan.count({
      where: { userId, status: 'active' },
    });
    if (activeCount >= MAX_ACTIVE_LOANS) {
      throw new HttpError(
        409,
        'MAX_LOANS_REACHED',
        `Borrowing limit reached: at most ${MAX_ACTIVE_LOANS} active loans per student`,
      );
    }

    // Atomically claim one available copy: the conditional UPDATE only matches
    // a row still in `available`, so when two transactions race for the last
    // copy exactly one of them claims it and the other gets count === 0.
    const candidates = await tx.bookCopy.findMany({
      where: { bookId, status: 'available' },
      select: { id: true },
      take: 5,
    });

    let claimedId: string | null = null;
    for (const candidate of candidates) {
      const claimed = await tx.bookCopy.updateMany({
        where: { id: candidate.id, status: 'available' },
        data: { status: 'borrowed' },
      });
      if (claimed.count === 1) {
        claimedId = candidate.id;
        break;
      }
    }

    if (!claimedId) {
      throw new HttpError(409, 'NO_COPIES_AVAILABLE', 'No available copies of this book right now');
    }

    const now = new Date();
    return tx.loan.create({
      data: {
        userId,
        copyId: claimedId,
        borrowedAt: now,
        dueAt: dueDateFor(now),
        status: 'active',
      },
      include: loanInclude,
    });
  });
}

export async function returnLoan(loanId: string, requester: { id: string; role: string }) {
  return prisma.$transaction(async (tx) => {
    const loan = await tx.loan.findUnique({ where: { id: loanId } });
    if (!loan) {
      throw new HttpError(404, 'LOAN_NOT_FOUND', 'Loan not found');
    }
    if (loan.userId !== requester.id && requester.role !== 'staff') {
      throw new HttpError(403, 'FORBIDDEN', 'You can only return your own loans');
    }
    if (loan.status === 'returned') {
      throw new HttpError(409, 'ALREADY_RETURNED', 'This loan has already been returned');
    }

    const now = new Date();
    const fine = computeFine(loan.dueAt, now);

    // Same conditional-update pattern: only flip the copy if it is still
    // marked `borrowed` for this loan, so double returns cannot corrupt state.
    const copyReleased = await tx.bookCopy.updateMany({
      where: { id: loan.copyId, status: 'borrowed' },
      data: { status: 'available' },
    });

    const updated = await tx.loan.update({
      where: { id: loanId },
      data: { status: 'returned', returnedAt: now, fineAmount: fine },
      include: loanInclude,
    });

    if (copyReleased.count === 0) {
      const copy = await tx.bookCopy.findUnique({ where: { id: loan.copyId } });
      if (copy && copy.status === 'available') {
        // Loan row was not `returned` but the copy already is; recover by
        // treating this as the completing return.
        return updated;
      }
      throw new HttpError(
        409,
        'COPY_STATE_CONFLICT',
        'Copy is not in a borrowable state; resolve its status first',
      );
    }

    return updated;
  });
}

export async function renewLoan(loanId: string, requester: { id: string; role: string }) {
  return prisma.$transaction(async (tx) => {
    const loan = await tx.loan.findUnique({ where: { id: loanId } });
    if (!loan) {
      throw new HttpError(404, 'LOAN_NOT_FOUND', 'Loan not found');
    }
    if (loan.userId !== requester.id && requester.role !== 'staff') {
      throw new HttpError(403, 'FORBIDDEN', 'You can only renew your own loans');
    }
    if (loan.status === 'returned') {
      throw new HttpError(409, 'ALREADY_RETURNED', 'Cannot renew a returned loan');
    }

    const now = new Date();
    if (now > loan.dueAt) {
      throw new HttpError(409, 'LOAN_OVERDUE', 'Cannot renew an overdue loan');
    }
    if (loan.renewCount >= 1) {
      throw new HttpError(409, 'RENEWAL_LIMIT', 'This loan has already been renewed once');
    }

    const newDueAt = new Date(loan.dueAt.getTime() + config.loanDays * 24 * 60 * 60 * 1000);
    return tx.loan.update({
      where: { id: loanId },
      data: { dueAt: newDueAt, renewCount: { increment: 1 } },
      include: loanInclude,
    });
  });
}

export function syncOverdueLoans() {
  return prisma.loan.updateMany({
    where: { status: 'active', dueAt: { lt: new Date() } },
    data: { status: 'overdue' },
  });
}

export { loanInclude };
