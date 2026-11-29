import http from 'node:http';
import express from 'express';
import path from 'node:path';
import * as dotenv from 'dotenv';
import { createApiRouter } from './src/server/app.ts';
import { getStore } from './src/server/store.ts';

dotenv.config();

function assertProductionConfig() {
  if (process.env.NODE_ENV !== 'production') return;
  const problems: string[] = [];
  if (!process.env.DATABASE_URL?.trim()) problems.push('DATABASE_URL is required');
  if ((process.env.SESSION_SECRET?.trim().length || 0) < 32) {
    problems.push('SESSION_SECRET is required (at least 32 characters)');
  }
  const passcode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
  if (passcode && passcode.length < 16) {
    problems.push('ADMIN_BOOTSTRAP_PASSCODE must be at least 16 characters');
  }
  if (problems.length > 0) throw new Error(`Invalid configuration: ${problems.join('; ')}`);
}

async function startServer() {
  assertProductionConfig();
  // Connect and create missing tables before accepting traffic
  if (process.env.DATABASE_URL?.trim()) await getStore().getModeInfo();

  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  app.use('/api', createApiRouter());

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.path.startsWith('/api')) {
        return next(err);
      }
      const e = err as { type?: string; status?: number };
      if (e?.type === 'entity.too.large' || e?.status === 413) {
        return res.status(413).json({ error: 'حجم اطلاعات یا تصویر ارسالی بیش از حد مجاز است.' });
      }
      if (err instanceof SyntaxError && e?.status === 400) {
        return res.status(400).json({ error: 'ساختار JSON ارسالی معتبر نیست.' });
      }
      console.error('Unhandled API error:', err);
      return res.status(500).json({ error: 'خطای غیرمنتظره سرور رخ داد.' });
    }
  );

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  process.on('SIGTERM', () => {
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KerayehChi server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
