import { Router } from 'express';
import * as books from '../controllers/books.controller';
import { requireRole, requireAuth } from '../middleware/auth';
import { validate } from '../middleware/error';
import { copyIdParamSchema, copyUpdateSchema } from '../utils/validators';

const router = Router();

router.patch(
  '/:copyId',
  requireAuth,
  requireRole('staff'),
  validate(copyIdParamSchema, 'params'),
  validate(copyUpdateSchema, 'body'),
  books.updateCopy,
);

export default router;
