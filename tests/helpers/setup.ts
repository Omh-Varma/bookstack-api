import { config as loadEnv } from 'dotenv';
loadEnv({ quiet: true });

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'file:./prisma/test.db';
process.env.JWT_SECRET = 'test-secret';
process.env.LOAN_DAYS = '14';
process.env.FINE_PER_DAY = '5';
