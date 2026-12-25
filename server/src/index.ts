import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ClientWsMessage } from '../../shared/src/index.js';
import { createImportRouter } from './importRoutes.js';
import {
  createAuthAndDeckRouter,
  resolveAuthenticatedUser,
  resolveUserByRawToken,
} from './authRoutes.js';
import { createSocialRouter } from './socialRoutes.js';
import { createAppStore } from './store.js';
import { RoomManager } from './roomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3001);

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const roomManager = new RoomManager();
const appStore = await createAppStore();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'manamat-server', storage: appStore.mode });
});

// Auth middleware protecting all non-auth API routes (precons, rooms, URL import)
const requireAuth: express.RequestHandler = async (req, res, next) => {
  const auth = await resolveAuthenticatedUser(req, appStore);
  if (!auth) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
};

app.get('/api/rooms', requireAuth, (_req, res) => {
  res.json({ rooms: roomManager.listOpenPublicRooms() });
});

app.get('/api/rooms/:code', requireAuth, (req, res) => {
  const code = Array.isArray(req.params.code) ? req.params.code[0] : req.params.code;
  const summary = roomManager.getRoomSummary(code);
  if (!summary) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }
  res.json(summary);
});

// Allows browser pagehide/sendBeacon to cleanly remove a player when closing the website
app.post('/api/rooms/:code/leave', (req, res) => {
  const code = Array.isArray(req.params.code) ? req.params.code[0] : req.params.code;
  const playerId = String(req.body?.playerId ?? '').trim();
  if (playerId) {
    roomManager.leaveByPlayerId(code, playerId);
  }
  res.status(204).end();
});

app.use('/api', createAuthAndDeckRouter(appStore));
app.use('/api', createSocialRouter(appStore, roomManager));
app.use('/api', requireAuth, createImportRouter());

// Serve built client static assets if present (production single-server mode)
const candidateDistDirs = [
  path.resolve(__dirname, '../../../client/dist'),
  path.resolve(__dirname, '../../../../client/dist'),
];
const clientDistDir = candidateDistDirs.find((dir) => fs.existsSync(dir));
if (clientDistDir) {
  app.use(express.static(clientDistDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 10 * 1024 * 1024 });

const aliveSockets = new WeakMap<WebSocket, boolean>();

// Detect dead/closed tabs promptly via native WebSocket ping/pong frames
const heartbeatInterval = setInterval(() => {
  for (const ws of wss.clients) {
    if (aliveSockets.get(ws) === false) {
      ws.terminate();
      continue;
    }
    aliveSockets.set(ws, false);
    ws.ping();
  }
}, 15_000);
heartbeatInterval.unref();

wss.on('connection', (ws) => {
  aliveSockets.set(ws, true);
  ws.on('pong', () => {
    aliveSockets.set(ws, true);
  });

  ws.on('message', async (raw) => {
    aliveSockets.set(ws, true);
    try {
      const msg = JSON.parse(raw.toString()) as ClientWsMessage;
      switch (msg.type) {
        case 'CREATE_ROOM': {
          const authUser = await resolveUserByRawToken(appStore, msg.authToken);
          if (!authUser) {
            ws.send(JSON.stringify({ type: 'ERROR', message: 'Please sign in to create a room.' }));
            return;
          }
          roomManager.createRoom(
            ws,
            msg.playerName,
            msg.format,
            msg.deck,
            msg.isPublic !== false,
            authUser.id
          );
          break;
        }
        case 'JOIN_ROOM': {
          const authUser = await resolveUserByRawToken(appStore, msg.authToken);
          if (!authUser) {
            ws.send(JSON.stringify({ type: 'ERROR', message: 'Please sign in to join a room.' }));
            return;
          }
          roomManager.joinRoom(
            ws,
            msg.roomCode,
            msg.playerName,
            msg.playerId,
            msg.deck,
            authUser.id
          );
          break;
        }
        case 'LEAVE_ROOM':
          roomManager.leaveRoom(ws);
          break;
        case 'KICK_PLAYER':
          roomManager.kickPlayer(ws, msg.targetPlayerId);
          break;
        case 'ACTIVITY':
          roomManager.recordActivity(ws);
          break;
        case 'ACTION':
          roomManager.handleAction(ws, msg.action);
          break;
        case 'PING':
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ type: 'PONG' }));
          }
          break;
      }
    } catch (err) {
      if (ws.readyState === ws.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'ERROR',
            message: err instanceof Error ? err.message : 'Invalid WebSocket message',
          })
        );
      }
    }
  });

  ws.on('close', () => {
    roomManager.detachSocket(ws);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`ManaMat server running on http://0.0.0.0:${PORT} (WS at /ws)`);
});
