import { Router } from 'express';
import * as loans from '../controllers/loans.controller';
import { requireAuth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/error';
import {
  allLoanQuerySchema,
  borrowSchema,
  idParamSchema,
  loanIdParamSchema,
  loanQuerySchema,
} from '../utils/validators';

const router = Router();

router.post('/borrow', requireAuth, validate(borrowSchema, 'body'), loans.borrow);
router.post(
  '/:loanId/return',
  requireAuth,
  validate(loanIdParamSchema, 'params'),
  loans.returnLoanHandler,
);
router.post(
  '/:loanId/renew',
  requireAuth,
  validate(loanIdParamSchema, 'params'),
  loans.renew,
);
router.get('/me', requireAuth, validate(loanQuerySchema, 'query'), loans.myLoans);
router.get('/', requireAuth, requireRole('staff'), validate(allLoanQuerySchema, 'query'), loans.allLoans);

export default router;
