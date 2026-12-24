import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { tickAutonomousSystemChain } from './core/authStore.ts';
import { startChainBackupScheduler } from './core/chainBackupScheduler.ts';
import { pulseEcoLinkHub } from './core/ecoLinkHub.ts';
import { runSystemSelfUpgradeCycle } from './core/evolutionStore.ts';
import { handleApiRequest } from './core/router.ts';

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  // Start 24/7 recovery & backup guarantee (immediate + every 2 sec + every 2 min + every 6 hours)
  startChainBackupScheduler();

  // Bootstrap the first 6 blocks on Mainnet & Testnet + autonomous 24/7 mining, self-upgrade & eco-link hub pulse
  const runAutonomousPulse = () =>
    Promise.all([
      tickAutonomousSystemChain(undefined, { force: false, network: 'mainnet' }),
      tickAutonomousSystemChain(undefined, { force: false, network: 'testnet' }),
    ])
      .then(() => runSystemSelfUpgradeCycle({ trigger: 'autonomous-24-7', force: false }))
      .then(() => pulseEcoLinkHub())
      .catch(() => null);

  void runAutonomousPulse();
  const autonomousTimer = setInterval(() => {
    void runAutonomousPulse();
  }, 12_000);
  if (typeof autonomousTimer.unref === 'function') {
    autonomousTimer.unref();
  }

  const createBridgeHandler =
    (runtime: 'serverfull' | 'serverless') =>
    async (req: express.Request, res: express.Response) => {
      try {
        const protocol = req.protocol || 'http';
        const host = req.get('host') || `localhost:${port}`;
        const fullUrl = `${protocol}://${host}${req.originalUrl}`;

        const headers = new Headers();
        for (const [key, val] of Object.entries(req.headers)) {
          if (typeof val === 'string') {
            headers.set(key, val);
          } else if (Array.isArray(val)) {
            headers.set(key, val.join(', '));
          }
        }

        const hasBody =
          req.method !== 'GET' &&
          req.method !== 'HEAD' &&
          req.method !== 'OPTIONS' &&
          Buffer.isBuffer(req.body) &&
          req.body.length > 0;

        const webReq = new Request(fullUrl, {
          method: req.method,
          headers,
          body: hasBody ? new Uint8Array(req.body as Buffer) : undefined,
        });

        const webRes = await handleApiRequest(webReq, { runtime });

        res.status(webRes.status);
        webRes.headers.forEach((value, key) => {
          res.setHeader(key, value);
        });

        if (webRes.body) {
          const reader = webRes.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!res.writableEnded) {
              res.write(value);
            }
          }
        }
        if (!res.writableEnded) {
          res.end();
        }
      } catch (err) {
        const errorObj = err as { message?: string };
        if (!res.headersSent) {
          res.status(500).json({ error: errorObj?.message || 'Interner Serverfehler.' });
        } else if (!res.writableEnded) {
          res.end();
        }
      }
    };

  // Universal Web-Standard API bridges (100% identical behavior across Serverfull & Serverless)
  app.use('/api', express.raw({ type: '*/*', limit: '2mb' }), createBridgeHandler('serverfull'));
  app.use('/serverless/api', express.raw({ type: '*/*', limit: '2mb' }), createBridgeHandler('serverless'));

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`CodeTrace serverfull node listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

