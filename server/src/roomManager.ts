import type { WebSocket } from 'ws';
import {
  applyTableAction,
  createInitialRoomState,
  createPlayerState,
  makeId,
  sanitizeRoomStateForPlayer,
  type Deck,
  type OpenRoomSummary,
  type RoomState,
  type ServerWsMessage,
  type TableAction,
} from '../../shared/src/index.js';

interface ConnectedClient {
  ws: WebSocket;
  roomCode: string;
  playerId: string;
}

interface ManagedRoom {
  state: RoomState;
  isPublic: boolean;
  clients: Map<string, WebSocket>; // playerId -> ws
  lastActivityAt: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_PLAYERS = 8;

export class RoomManager {
  private rooms = new Map<string, ManagedRoom>();
  private clientMeta = new Map<WebSocket, ConnectedClient>();

  constructor() {
    // Clean up abandoned rooms periodically
    setInterval(() => {
      const now = Date.now();
      for (const [code, room] of this.rooms.entries()) {
        if (room.clients.size === 0 && now - room.lastActivityAt > 1000 * 60 * 60 * 2) {
          this.rooms.delete(code);
        }
      }
    }, 1000 * 60 * 10).unref();
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return makeId('R').slice(-6).toUpperCase();
  }

  private toSummary(room: ManagedRoom): OpenRoomSummary {
    return {
      roomCode: room.state.roomCode,
      format: room.state.format,
      startingLife: room.state.startingLife,
      playerCount: room.state.players.length,
      maxPlayers: MAX_PLAYERS,
      isPublic: room.isPublic,
      players: room.state.players.map((p) => ({
        name: p.name,
        connected: p.connected,
        deckName: p.deckName,
      })),
    };
  }

  public getRoomSummary(roomCode: string): OpenRoomSummary | null {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return null;
    return this.toSummary(room);
  }

  public listOpenPublicRooms(): OpenRoomSummary[] {
    const list: OpenRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.isPublic && room.clients.size > 0 && room.state.players.length < MAX_PLAYERS) {
        list.push(this.toSummary(room));
      }
    }
    return list.sort((a, b) => b.playerCount - a.playerCount);
  }

  public createRoom(
    ws: WebSocket,
    playerName: string,
    format: 'commander' | '1v1',
    deck?: Deck,
    isPublic = true
  ): void {
    this.detachSocket(ws);
    const roomCode = this.generateRoomCode();
    const playerId = makeId('p');
    let state = createInitialRoomState(roomCode, format, playerId, playerName);
    if (deck) {
      state = applyTableAction(state, playerId, { type: 'LOAD_DECK', deck, resetLife: true });
    }

    const managed: ManagedRoom = {
      state,
      isPublic,
      clients: new Map([[playerId, ws]]),
      lastActivityAt: Date.now(),
    };
    this.rooms.set(roomCode, managed);
    this.clientMeta.set(ws, { ws, roomCode, playerId });

    this.send(ws, {
      type: 'ROOM_JOINED',
      roomCode,
      playerId,
      state: sanitizeRoomStateForPlayer(state, playerId),
    });
  }

  public joinRoom(
    ws: WebSocket,
    rawCode: string,
    playerName: string,
    existingPlayerId?: string,
    deck?: Deck
  ): void {
    const roomCode = rawCode.trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) {
      this.send(ws, { type: 'ERROR', message: `Room "${roomCode}" was not found.` });
      return;
    }

    this.detachSocket(ws);

    // Reconnect existing seat if playerId matches
    if (existingPlayerId) {
      const existingPlayer = room.state.players.find((p) => p.id === existingPlayerId);
      if (existingPlayer) {
        room.state = {
          ...room.state,
          players: room.state.players.map((p) =>
            p.id === existingPlayerId
              ? { ...p, connected: true, name: playerName.trim() || p.name }
              : p
          ),
          log: [
            ...room.state.log,
            {
              id: makeId('log'),
              timestamp: Date.now(),
              kind: 'system',
              message: `${existingPlayer.name} reconnected.`,
            },
          ],
        };
        if (deck && existingPlayer.library.length === 0 && existingPlayer.battlefield.length === 0) {
          room.state = applyTableAction(room.state, existingPlayerId, {
            type: 'LOAD_DECK',
            deck,
            resetLife: false,
          });
        }
        room.clients.set(existingPlayerId, ws);
        room.lastActivityAt = Date.now();
        this.clientMeta.set(ws, { ws, roomCode, playerId: existingPlayerId });

        this.send(ws, {
          type: 'ROOM_JOINED',
          roomCode,
          playerId: existingPlayerId,
          state: sanitizeRoomStateForPlayer(room.state, existingPlayerId),
        });
        this.broadcastState(room, existingPlayerId);
        return;
      }
    }

    if (room.state.players.length >= MAX_PLAYERS) {
      this.send(ws, {
        type: 'ERROR',
        message: `Room "${roomCode}" is full (${MAX_PLAYERS}/${MAX_PLAYERS} players).`,
      });
      return;
    }

    const playerId = makeId('p');
    const newPlayer = createPlayerState(
      playerId,
      playerName,
      room.state.players.length,
      room.state.startingLife
    );

    room.state = {
      ...room.state,
      players: [...room.state.players, newPlayer],
      log: [
        ...room.state.log,
        {
          id: makeId('log'),
          timestamp: Date.now(),
          kind: 'system',
          message: `${newPlayer.name} joined the table (${room.state.players.length + 1} players seated).`,
        },
      ],
    };

    if (deck) {
      room.state = applyTableAction(room.state, playerId, {
        type: 'LOAD_DECK',
        deck,
        resetLife: true,
      });
    }

    room.clients.set(playerId, ws);
    room.lastActivityAt = Date.now();
    this.clientMeta.set(ws, { ws, roomCode, playerId });

    this.send(ws, {
      type: 'ROOM_JOINED',
      roomCode,
      playerId,
      state: sanitizeRoomStateForPlayer(room.state, playerId),
    });
    this.broadcastState(room, playerId);
  }

  public leaveRoom(ws: WebSocket): void {
    const meta = this.clientMeta.get(ws);
    if (!meta) return;
    this.clientMeta.delete(ws);

    const room = this.rooms.get(meta.roomCode);
    if (!room) return;

    room.clients.delete(meta.playerId);
    const departing = room.state.players.find((p) => p.id === meta.playerId);
    const remainingPlayers = room.state.players.filter((p) => p.id !== meta.playerId);

    if (remainingPlayers.length === 0) {
      this.rooms.delete(meta.roomCode);
      return;
    }

    const nextActive =
      room.state.activePlayerId === meta.playerId
        ? remainingPlayers[0].id
        : room.state.activePlayerId;

    room.state = {
      ...room.state,
      players: remainingPlayers,
      activePlayerId: nextActive,
      arrows: room.state.arrows.filter(
        (a) => a.fromPlayerId !== meta.playerId && a.toPlayerId !== meta.playerId
      ),
      log: departing
        ? [
            ...room.state.log,
            {
              id: makeId('log'),
              timestamp: Date.now(),
              kind: 'system',
              message: `${departing.name} left the table.`,
            },
          ]
        : room.state.log,
    };
    room.lastActivityAt = Date.now();
    this.broadcastState(room);
  }

  public handleAction(ws: WebSocket, action: TableAction): void {
    const meta = this.clientMeta.get(ws);
    if (!meta) {
      this.send(ws, { type: 'ERROR', message: 'You are not connected to a room.' });
      return;
    }
    const room = this.rooms.get(meta.roomCode);
    if (!room) return;

    room.state = applyTableAction(room.state, meta.playerId, action);
    room.lastActivityAt = Date.now();
    this.broadcastState(room);
  }

  public detachSocket(ws: WebSocket): void {
    const meta = this.clientMeta.get(ws);
    if (!meta) return;
    this.clientMeta.delete(ws);

    const room = this.rooms.get(meta.roomCode);
    if (!room) return;

    if (room.clients.get(meta.playerId) === ws) {
      room.clients.delete(meta.playerId);
      const player = room.state.players.find((p) => p.id === meta.playerId);
      room.state = {
        ...room.state,
        players: room.state.players.map((p) =>
          p.id === meta.playerId ? { ...p, connected: false } : p
        ),
        log: player
          ? [
              ...room.state.log,
              {
                id: makeId('log'),
                timestamp: Date.now(),
                kind: 'system',
                message: `${player.name} disconnected (seat held for reconnect).`,
              },
            ]
          : room.state.log,
      };
      this.broadcastState(room);
    }
  }

  private broadcastState(room: ManagedRoom, excludePlayerId?: string): void {
    for (const [playerId, clientWs] of room.clients.entries()) {
      if (playerId === excludePlayerId) continue;
      this.send(clientWs, {
        type: 'STATE_UPDATE',
        state: sanitizeRoomStateForPlayer(room.state, playerId),
      });
    }
  }

  private send(ws: WebSocket, message: ServerWsMessage): void {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }
}
