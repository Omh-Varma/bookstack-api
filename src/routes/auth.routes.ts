import { Router } from 'express';
import * as auth from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/error';
import { loginSchema, registerSchema } from '../utils/validators';

const router = Router();

router.post('/register', validate(registerSchema, 'body'), auth.register);
router.post('/login', validate(loginSchema, 'body'), auth.login);
router.get('/me', requireAuth, auth.me);

export default router;
