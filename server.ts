import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiApp } from './src/server/app.ts';
import { createRealtimeSyncHub } from './src/server/ws.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  let broadcastSync: (reason: string, extra?: Record<string, unknown>) => void = () => {};

  const app = createApiApp({
    onBroadcast: (reason, extra) => broadcastSync(reason, extra),
  });
  const server = http.createServer(app);

  // Authenticated WebSocket server on /ws with heartbeat & scoped instant deltas
  const hub = createRealtimeSyncHub(server);
  broadcastSync = hub.broadcastSync;

  // Mount Vite dev middleware or serve static build
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RUSH server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
