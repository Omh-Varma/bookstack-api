import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().min(2).max(120),
  regNo: z
    .string()
    .regex(/^[0-9]{2}[A-Z]{3}[0-9]{4}$/i, 'Registration number must look like 26BIT0233')
    .transform((v) => v.toUpperCase()),
  email: z.string().email().transform((v) => v.toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const loginSchema = z.object({
  email: z.string().email().transform((v) => v.toLowerCase()),
  password: z.string().min(1),
});

export const bookCreateSchema = z.object({
  title: z.string().min(1).max(300),
  author: z.string().min(1).max(200),
  isbn: z.string().min(10).max(17).transform((v) => v.replace(/[-\s]/g, '')),
  department: z.string().min(1).max(100),
  publisher: z.string().max(200).optional(),
  edition: z.string().max(50).optional(),
  description: z.string().max(2000).optional(),
});

export const bookUpdateSchema = bookCreateSchema.partial();

export const copyCreateSchema = z.object({
  barcode: z.string().min(3).max(64),
  shelfLocation: z.string().max(100).optional(),
});

export const copyUpdateSchema = z.object({
  status: z.enum(['available', 'borrowed', 'lost', 'maintenance']),
  shelfLocation: z.string().max(100).optional(),
});

export const borrowSchema = z.object({
  bookId: z.string().min(1, 'bookId is required'),
});

export const bookQuerySchema = z.object({
  search: z.string().max(200).optional(),
  department: z.string().max(100).optional(),
  availableOnly: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  page: z
    .string()
    .optional()
    .transform((v) => Math.max(1, Number.parseInt(v ?? '1', 10) || 1)),
  limit: z
    .string()
    .optional()
    .transform((v) => {
      const n = Number.parseInt(v ?? '10', 10) || 10;
      return Math.min(100, Math.max(1, n));
    }),
});

export const loanQuerySchema = z.object({
  status: z.enum(['active', 'returned', 'overdue']).optional(),
});

export const allLoanQuerySchema = z.object({
  status: z.enum(['active', 'returned', 'overdue']).optional(),
  overdue: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  page: z
    .string()
    .optional()
    .transform((v) => Math.max(1, Number.parseInt(v ?? '1', 10) || 1)),
  limit: z
    .string()
    .optional()
    .transform((v) => {
      const n = Number.parseInt(v ?? '20', 10) || 20;
      return Math.min(100, Math.max(1, n));
    }),
});

export const idParamSchema = z.object({ id: z.string().min(1) });
export const copyIdParamSchema = z.object({ copyId: z.string().min(1) });
export const loanIdParamSchema = z.object({ loanId: z.string().min(1) });
