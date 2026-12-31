import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError, type ZodSchema } from 'zod';

export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorResponse(
  res: Response,
  status: number,
  code: string,
  error: string,
  details?: unknown,
): void {
  const body: Record<string, unknown> = { error, code };
  if (details !== undefined) body.details = details;
  res.status(status).json(body);
}

export const notFoundHandler: RequestHandler = (req, res) => {
  errorResponse(res, 404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`);
};

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    errorResponse(res, 400, 'VALIDATION_ERROR', 'Invalid request payload', err.flatten());
    return;
  }
  if (err instanceof HttpError) {
    errorResponse(res, err.status, err.code, err.message, err.details);
    return;
  }
  console.error('[unhandled]', err);
  errorResponse(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
}

type Part = 'body' | 'query' | 'params';

export function validate<T extends ZodSchema>(schema: T, part: Part): RequestHandler {
  return (req, _res, next) => {
    try {
      const parsed = schema.parse(req[part]);
      if (part === 'body') {
        (req as unknown as { body: T['_type'] }).body = parsed;
      } else if (part === 'query') {
        (req as unknown as { query: T['_type'] }).query = parsed;
      } else {
        (req as unknown as { params: T['_type'] }).params = parsed;
      }
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        errorResponse(_res, 400, 'VALIDATION_ERROR', 'Invalid request payload', err.flatten());
        return;
      }
      next(err);
    }
  };
}
