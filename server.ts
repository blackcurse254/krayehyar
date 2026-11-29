import http from 'node:http';
import express from 'express';
import path from 'node:path';
import * as dotenv from 'dotenv';
import { createApiRouter } from './src/server/app.ts';

dotenv.config();

async function startServer() {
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KerayehYar server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
