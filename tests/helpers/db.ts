import { PrismaClient } from '@prisma/client';
import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';

const testDbPath = path.resolve(process.cwd(), 'prisma/test.db');

process.env.DATABASE_URL = `file:${testDbPath}`;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.LOAN_DAYS = process.env.LOAN_DAYS || '14';
process.env.FINE_PER_DAY = process.env.FINE_PER_DAY || '5';

if (!fs.existsSync(testDbPath)) {
  execSync(`npx prisma db push --skip-generate`, {
    stdio: 'ignore',
    env: { ...process.env },
  });
}

export const testPrisma = new PrismaClient({
  datasources: { db: { url: `file:${testDbPath}` } },
});

export async function resetDb(): Promise<void> {
  await testPrisma.loan.deleteMany();
  await testPrisma.bookCopy.deleteMany();
  await testPrisma.book.deleteMany();
  await testPrisma.user.deleteMany();
}

export async function closeDb(): Promise<void> {
  await testPrisma.$disconnect();
}
