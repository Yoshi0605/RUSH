import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyAnyBearerToken } from './src/middleware/auth.ts';
import { createApiApp } from './src/server/app.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const authenticatedClients = new Set<WebSocket>();

  const broadcastSync = (reason: string, extra: Record<string, unknown> = {}) => {
    const payload = JSON.stringify({ type: 'state:sync', reason, ...extra, ts: Date.now() });
    for (const client of authenticatedClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  };

  const app = createApiApp({ onBroadcast: broadcastSync });
  const server = http.createServer(app);

  // Authenticated WebSocket server on /ws for real-time cross-facility updates
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    try {
      const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
      const token = url.searchParams.get('token');
      if (!token) {
        ws.close(4001, 'Unauthorized');
        return;
      }
      await verifyAnyBearerToken(token);
      authenticatedClients.add(ws);
      ws.send(JSON.stringify({ type: 'ws:connected' }));

      ws.on('close', () => {
        authenticatedClients.delete(ws);
      });
      ws.on('error', () => {
        authenticatedClients.delete(ws);
      });
    } catch {
      ws.close(4001, 'Unauthorized');
    }
  });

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
