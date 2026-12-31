import { Router } from 'express';
import * as books from '../controllers/books.controller';
import { requireAuth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/error';
import {
  bookCreateSchema,
  bookQuerySchema,
  bookUpdateSchema,
  copyCreateSchema,
  copyUpdateSchema,
  copyIdParamSchema,
  idParamSchema,
} from '../utils/validators';

const router = Router();

router.get('/', validate(bookQuerySchema, 'query'), books.listBooks);
router.get('/:id', validate(idParamSchema, 'params'), books.getBook);
router.post('/', requireAuth, requireRole('staff'), validate(bookCreateSchema, 'body'), books.createBook);
router.patch(
  '/:id',
  requireAuth,
  requireRole('staff'),
  validate(idParamSchema, 'params'),
  validate(bookUpdateSchema, 'body'),
  books.updateBook,
);
router.delete('/:id', requireAuth, requireRole('staff'), validate(idParamSchema, 'params'), books.deleteBook);
router.post(
  '/:id/copies',
  requireAuth,
  requireRole('staff'),
  validate(idParamSchema, 'params'),
  validate(copyCreateSchema, 'body'),
  books.addCopies,
);

export default router;
