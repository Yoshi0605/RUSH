import type http from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { syncOrFetchUser } from '../db/queries.ts';
import { verifyAnyBearerToken } from '../middleware/auth.ts';

interface ClientMeta {
  userId: number;
  facilityId: number;
  role: string;
  isAlive: boolean;
}

export function createRealtimeSyncHub(server: http.Server) {
  const authenticatedClients = new Map<WebSocket, ClientMeta>();
  const wss = new WebSocketServer({ server, path: '/ws' });

  // Keep proxies (Cloud Run / Nginx / Cloudflare) from dropping idle WebSocket connections
  const heartbeat = setInterval(() => {
    for (const [client, meta] of authenticatedClients.entries()) {
      if (!meta.isAlive) {
        authenticatedClients.delete(client);
        client.terminate();
        continue;
      }
      meta.isAlive = false;
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
  }, 25_000);

  wss.on('close', () => {
    clearInterval(heartbeat);
    authenticatedClients.clear();
  });

  wss.on('connection', async (ws, req) => {
    try {
      const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
      const token = url.searchParams.get('token');
      if (!token) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      const decoded = await verifyAnyBearerToken(token);
      const user = await syncOrFetchUser(
        decoded.uid,
        decoded.email || '',
        typeof decoded.name === 'string' ? decoded.name : undefined,
        undefined,
        decoded.userId
      );

      if (ws.readyState !== WebSocket.OPEN) {
        return;
      }

      const meta: ClientMeta = {
        userId: user.userId,
        facilityId: user.facilityId,
        role: user.role,
        isAlive: true,
      };
      authenticatedClients.set(ws, meta);
      ws.send(JSON.stringify({ type: 'ws:connected' }));

      ws.on('pong', () => {
        meta.isAlive = true;
      });

      ws.on('message', (raw) => {
        meta.isAlive = true;
        try {
          const parsed = JSON.parse(String(raw));
          if (parsed?.type === 'ping' && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
        } catch {
          // ignore malformed frames
        }
      });

      ws.on('close', () => {
        authenticatedClients.delete(ws);
      });
      ws.on('error', () => {
        authenticatedClients.delete(ws);
      });
    } catch {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(4001, 'Unauthorized');
      }
    }
  });

  const broadcastSync = (reason: string, extra: Record<string, unknown> = {}) => {
    const { allowedFacilityIds, ...publicExtra } = extra;
    const allowedSet = Array.isArray(allowedFacilityIds)
      ? new Set(allowedFacilityIds.map(Number))
      : null;

    const payload = JSON.stringify({
      type: 'state:sync',
      reason,
      ...publicExtra,
      ts: Date.now(),
    });

    for (const [client, meta] of authenticatedClients.entries()) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (allowedSet && meta.role !== 'Administrator' && !allowedSet.has(meta.facilityId)) {
        continue;
      }
      client.send(payload);
    }
  };

  return { wss, broadcastSync };
}
