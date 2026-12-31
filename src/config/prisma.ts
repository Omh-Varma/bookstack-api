import { PrismaClient } from '@prisma/client';
import { config } from '../config/env';

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  global.__prisma ??
  new PrismaClient({
    datasources: { db: { url: config.databaseUrl } },
  });

if (config.env !== 'production') {
  global.__prisma = prisma;
}
