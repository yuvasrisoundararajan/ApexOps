import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { initDatabase } from './server/database.ts';
import { coreRouter } from './server/routes/core.ts';
import { operationsRouter } from './server/routes/operations.ts';

async function startServer() {
  initDatabase();

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'ApexOps Smart Factory Operations', timestamp: new Date().toISOString() });
  });

  app.use('/api', coreRouter);
  app.use('/api', operationsRouter);

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ApexOps server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ApexOps server:', err);
  process.exit(1);
});
