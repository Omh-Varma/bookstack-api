import type { RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { HttpError, errorResponse } from '../middleware/error';
import {
  COPY_STATUSES,
  loanInclude,
  syncOverdueLoans,
} from '../services/loans.service';

const bookListSelect = {
  id: true,
  title: true,
  author: true,
  isbn: true,
  department: true,
  publisher: true,
  edition: true,
  description: true,
  createdAt: true,
} satisfies Prisma.BookSelect;

export const listBooks: RequestHandler = async (req, res, next) => {
  try {
    const query = req.query as unknown as {
      search?: string;
      department?: string;
      availableOnly: boolean;
      page: number;
      limit: number;
    };
    const { search, department, availableOnly, page, limit } = query;

    const where: Prisma.BookWhereInput = {
      ...(department ? { department: { equals: department, } } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search } },
              { author: { contains: search } },
              { isbn: { contains: search } },
            ],
          }
        : {}),
      ...(availableOnly ? { copies: { some: { status: 'available' } } } : {}),
    };

    const [books, total] = await Promise.all([
      prisma.book.findMany({
        where,
        select: {
          ...bookListSelect,
          _count: { select: { copies: true } },
          copies: { where: { status: 'available' }, select: { id: true } },
        },
        orderBy: { title: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.book.count({ where }),
    ]);

    res.json({
      data: books.map(({ copies, _count, ...book }) => ({
        ...book,
        totalCopies: _count.copies,
        availableCopies: copies.length,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
};

export const getBook: RequestHandler = async (req, res, next) => {
  try {
    const { id } = req.params as { id: string };
    const book = await prisma.book.findUnique({
      where: { id },
      select: {
        ...bookListSelect,
        copies: {
          select: {
            id: true,
            barcode: true,
            shelfLocation: true,
            status: true,
          },
          orderBy: { barcode: 'asc' },
        },
      },
    });
    if (!book) {
      errorResponse(res, 404, 'BOOK_NOT_FOUND', 'Book not found');
      return;
    }
    res.json({
      book: {
        ...book,
        totalCopies: book.copies.length,
        availableCopies: book.copies.filter((c) => c.status === 'available').length,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const createBook: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as {
      title: string;
      author: string;
      isbn: string;
      department: string;
      publisher?: string;
      edition?: string;
      description?: string;
    };
    const existing = await prisma.book.findUnique({ where: { isbn: body.isbn } });
    if (existing) {
      errorResponse(res, 409, 'ISBN_EXISTS', 'A book with this ISBN already exists');
      return;
    }
    const book = await prisma.book.create({ data: body });
    res.status(201).json({ book });
  } catch (err) {
    next(err);
  }
};

export const updateBook: RequestHandler = async (req, res, next) => {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as Partial<{
      title: string;
      author: string;
      isbn: string;
      department: string;
      publisher?: string;
      edition?: string;
      description?: string;
    }>;
    const existing = await prisma.book.findUnique({ where: { id } });
    if (!existing) {
      errorResponse(res, 404, 'BOOK_NOT_FOUND', 'Book not found');
      return;
    }
    if (body.isbn && body.isbn !== existing.isbn) {
      const clash = await prisma.book.findUnique({ where: { isbn: body.isbn } });
      if (clash) {
        errorResponse(res, 409, 'ISBN_EXISTS', 'A book with this ISBN already exists');
        return;
      }
    }
    const book = await prisma.book.update({ where: { id }, data: body });
    res.json({ book });
  } catch (err) {
    next(err);
  }
};

export const deleteBook: RequestHandler = async (req, res, next) => {
  try {
    const { id } = req.params as { id: string };
    const existing = await prisma.book.findUnique({
      where: { id },
      include: { _count: { select: { copies: true } } },
    });
    if (!existing) {
      errorResponse(res, 404, 'BOOK_NOT_FOUND', 'Book not found');
      return;
    }

    const activeLoans = await prisma.loan.count({
      where: { status: 'active', copy: { bookId: id } },
    });
    if (activeLoans > 0) {
      errorResponse(
        res,
        409,
        'ACTIVE_LOANS_EXIST',
        'Cannot delete a book with active loans',
        { activeLoans },
      );
      return;
    }

    await prisma.book.delete({ where: { id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
};

export const addCopies: RequestHandler = async (req, res, next) => {
  try {
    const { id } = req.params as { id: string };
    const { barcode, shelfLocation } = req.body as {
      barcode: string;
      shelfLocation?: string;
    };
    const book = await prisma.book.findUnique({ where: { id } });
    if (!book) {
      errorResponse(res, 404, 'BOOK_NOT_FOUND', 'Book not found');
      return;
    }
    const clash = await prisma.bookCopy.findUnique({ where: { barcode } });
    if (clash) {
      errorResponse(res, 409, 'BARCODE_EXISTS', 'A copy with this barcode already exists');
      return;
    }
    const copy = await prisma.bookCopy.create({
      data: { bookId: id, barcode, shelfLocation, status: 'available' },
    });
    res.status(201).json({ copy });
  } catch (err) {
    next(err);
  }
};

export const updateCopy: RequestHandler = async (req, res, next) => {
  try {
    const { copyId } = req.params as { copyId: string };
    const { status, shelfLocation } = req.body as {
      status: (typeof COPY_STATUSES)[number];
      shelfLocation?: string;
    };
    const copy = await prisma.bookCopy.findUnique({ where: { id: copyId } });
    if (!copy) {
      errorResponse(res, 404, 'COPY_NOT_FOUND', 'Copy not found');
      return;
    }

    if (copy.status === 'borrowed' && status !== 'borrowed') {
      const activeLoan = await prisma.loan.findFirst({
        where: { copyId, status: 'active' },
      });
      if (activeLoan) {
        errorResponse(
          res,
          409,
          'COPY_ON_ACTIVE_LOAN',
          'This copy is on an active loan; return the loan instead of changing its status',
        );
        return;
      }
    }

    const updated = await prisma.bookCopy.update({
      where: { id: copyId },
      data: { status, ...(shelfLocation !== undefined ? { shelfLocation } : {}) },
    });
    res.json({ copy: updated });
  } catch (err) {
    next(err);
  }
};

export { syncOverdueLoans, loanInclude };
