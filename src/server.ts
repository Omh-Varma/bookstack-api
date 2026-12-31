import express from 'express';
import { config } from './config/env';
import { prisma } from './config/prisma';
import { errorHandler, notFoundHandler } from './middleware/error';
import authRoutes from './routes/auth.routes';
import bookRoutes from './routes/books.routes';
import copyRoutes from './routes/copies.routes';
import loanRoutes from './routes/loans.routes';
import docsRoute from './routes/docs.route';

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (_req, res) => {
    res.json({
      name: 'BookStack API',
      version: '1.0.0',
      status: 'ok',
      docs: '/docs',
      time: new Date().toISOString(),
    });
  });

  app.use('/docs', docsRoute);

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/books', bookRoutes);
  app.use('/api/v1/copies', copyRoutes);
  app.use('/api/v1/loans', loanRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export async function startServer(): Promise<void> {
  await prisma.$connect();
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`BookStack API listening on http://localhost:${config.port}`);
    console.log(`Docs: http://localhost:${config.port}/docs`);
  });
  const shutdown = async (signal: string) => {
    console.log(`\n${signal} received, shutting down...`);
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server', err);
    process.exit(1);
  });
}
