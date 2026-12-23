import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import type { ClientWsMessage } from '../../shared/src/index.js';
import { createImportRouter } from './importRoutes.js';
import { RoomManager } from './roomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3001);

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const roomManager = new RoomManager();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'manamat-server' });
});

app.get('/api/rooms', (_req, res) => {
  res.json({ rooms: roomManager.listOpenPublicRooms() });
});

app.get('/api/rooms/:code', (req, res) => {
  const summary = roomManager.getRoomSummary(req.params.code);
  if (!summary) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }
  res.json(summary);
});

app.use('/api', createImportRouter());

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

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as ClientWsMessage;
      switch (msg.type) {
        case 'CREATE_ROOM':
          roomManager.createRoom(ws, msg.playerName, msg.format, msg.deck, msg.isPublic !== false);
          break;
        case 'JOIN_ROOM':
          roomManager.joinRoom(ws, msg.roomCode, msg.playerName, msg.playerId, msg.deck);
          break;
        case 'LEAVE_ROOM':
          roomManager.leaveRoom(ws);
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
