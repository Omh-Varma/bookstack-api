import 'dotenv/config';
import path from 'path';

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function resolveDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) return 'file:./prisma/dev.db';
  if (url.startsWith('file:')) {
    // Relative SQLite paths are resolved from the Prisma schema folder
    // (prisma/), so anchor them to the project root instead.
    const rel = url.slice('file:'.length);
    const abs = path.resolve(process.cwd(), rel);
    return `file:${abs}`;
  }
  return url;
}

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: intEnv('PORT', 3000),
  databaseUrl: resolveDatabaseUrl(),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  loanDays: intEnv('LOAN_DAYS', 14),
  finePerDay: Number(process.env.FINE_PER_DAY ?? '5') || 5,
};
