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
  createdAt: number;
  clients: Map<string, WebSocket>; // playerId -> ws
  lastActiveAtByPlayer: Map<string, number>;
  disconnectedAtByPlayer: Map<string, number>;
  lastActivityAt: number;
}

export interface RoomManagerOptions {
  inactivityTimeoutMs?: number;
  disconnectGraceMs?: number;
  sweepIntervalMs?: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_PLAYERS = 8;
export const DEFAULT_INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
export const DEFAULT_DISCONNECT_GRACE_MS = 45 * 1000; // 45 seconds after closing tab

export class RoomManager {
  private rooms = new Map<string, ManagedRoom>();
  private clientMeta = new Map<WebSocket, ConnectedClient>();
  private inactivityTimeoutMs: number;
  private disconnectGraceMs: number;
  private sweepTimer: ReturnType<typeof setInterval>;

  constructor(options?: RoomManagerOptions) {
    this.inactivityTimeoutMs = options?.inactivityTimeoutMs ?? DEFAULT_INACTIVITY_TIMEOUT_MS;
    this.disconnectGraceMs = options?.disconnectGraceMs ?? DEFAULT_DISCONNECT_GRACE_MS;
    const sweepMs = options?.sweepIntervalMs ?? 10_000;

    this.sweepTimer = setInterval(() => {
      this.sweepInactiveAndDisconnected();
    }, sweepMs);
    this.sweepTimer.unref();
  }

  public dispose(): void {
    clearInterval(this.sweepTimer);
  }

  /**
   * Automatically kicks players who have been inactive for > 5 minutes or disconnected
   * (e.g. closed browser tab) past the short reconnect grace window.
   */
  public sweepInactiveAndDisconnected(now = Date.now()): void {
    for (const [roomCode, room] of Array.from(this.rooms.entries())) {
      const toRemove: Array<{ playerId: string; logMsg: string; kickReason?: string }> = [];

      for (const player of room.state.players) {
        const disconnectedAt = room.disconnectedAtByPlayer.get(player.id);
        if (disconnectedAt !== undefined && now - disconnectedAt >= this.disconnectGraceMs) {
          toRemove.push({
            playerId: player.id,
            logMsg: `${player.name} was removed after disconnecting.`,
          });
          continue;
        }

        const lastActive = room.lastActiveAtByPlayer.get(player.id) ?? room.lastActivityAt;
        if (now - lastActive >= this.inactivityTimeoutMs) {
          toRemove.push({
            playerId: player.id,
            logMsg: `${player.name} was kicked due to inactivity (5 min).`,
            kickReason: 'You were kicked from the table after 5 minutes of inactivity.',
          });
        }
      }

      for (const item of toRemove) {
        this.removePlayerFromRoom(roomCode, item.playerId, item.logMsg, item.kickReason);
      }
    }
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

  public isUserCurrentlyInAnyRoom(userId: string): boolean {
    for (const room of this.rooms.values()) {
      if (room.state.players.some((p) => p.userId === userId && p.connected)) {
        return true;
      }
    }
    return false;
  }

  public getRoomForHistory(roomCode: string): {
    roomCode: string;
    format: 'commander' | '1v1';
    startedAt: number;
    turns: number;
    players: Array<{ userId?: string; name: string; deckName?: string; finalLife: number }>;
  } | null {
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    if (!room) return null;
    return {
      roomCode: room.state.roomCode,
      format: room.state.format,
      startedAt: room.createdAt,
      turns: room.state.turnNumber,
      players: room.state.players.map((p) => ({
        userId: p.userId,
        name: p.name,
        deckName: p.deckName,
        finalLife: p.life,
      })),
    };
  }

  public appendSystemLog(roomCode: string, message: string): void {
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    if (!room) return;
    room.state = {
      ...room.state,
      log: [
        ...room.state.log,
        { id: makeId('log'), timestamp: Date.now(), kind: 'system' as const, message },
      ].slice(-150),
    };
    this.broadcastState(room);
  }

  public createRoom(
    ws: WebSocket,
    playerName: string,
    format: 'commander' | '1v1',
    deck?: Deck,
    isPublic = true,
    userId?: string
  ): void {
    this.detachSocket(ws);
    const roomCode = this.generateRoomCode();
    const playerId = makeId('p');
    const now = Date.now();
    let state = createInitialRoomState(roomCode, format, playerId, playerName, userId);
    if (deck) {
      state = applyTableAction(state, playerId, { type: 'LOAD_DECK', deck, resetLife: true });
    }

    const managed: ManagedRoom = {
      state,
      isPublic,
      createdAt: now,
      clients: new Map([[playerId, ws]]),
      lastActiveAtByPlayer: new Map([[playerId, now]]),
      disconnectedAtByPlayer: new Map(),
      lastActivityAt: now,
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
    deck?: Deck,
    userId?: string
  ): void {
    const roomCode = rawCode.trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) {
      this.send(ws, { type: 'ERROR', message: `Room "${roomCode}" was not found.` });
      return;
    }

    this.detachSocket(ws);
    const now = Date.now();
    const trimmedName = playerName.trim();

    // Reclaim seat if existingPlayerId matches, userId matches, OR a disconnected seat has the exact same name
    const reclaimTarget =
      (existingPlayerId && room.state.players.find((p) => p.id === existingPlayerId)) ||
      (userId && room.state.players.find((p) => p.userId === userId)) ||
      (trimmedName &&
        room.state.players.find(
          (p) => !p.connected && p.name.toLowerCase() === trimmedName.toLowerCase()
        )) ||
      null;

    if (reclaimTarget) {
      const targetId = reclaimTarget.id;
      const oldWs = room.clients.get(targetId);
      if (oldWs && oldWs !== ws) {
        this.clientMeta.delete(oldWs);
        try {
          oldWs.close();
        } catch {
          // ignore
        }
      }

      room.state = {
        ...room.state,
        players: room.state.players.map((p) =>
          p.id === targetId
            ? { ...p, connected: true, name: trimmedName || p.name }
            : p
        ),
        log: [
          ...room.state.log,
          {
            id: makeId('log'),
            timestamp: now,
            kind: 'system',
            message: `${trimmedName || reclaimTarget.name} reconnected.`,
          },
        ],
      };
      if (deck && reclaimTarget.library.length === 0 && reclaimTarget.battlefield.length === 0) {
        room.state = applyTableAction(room.state, targetId, {
          type: 'LOAD_DECK',
          deck,
          resetLife: false,
        });
      }
      room.clients.set(targetId, ws);
      room.lastActiveAtByPlayer.set(targetId, now);
      room.disconnectedAtByPlayer.delete(targetId);
      room.lastActivityAt = now;
      this.clientMeta.set(ws, { ws, roomCode, playerId: targetId });

      this.send(ws, {
        type: 'ROOM_JOINED',
        roomCode,
        playerId: targetId,
        state: sanitizeRoomStateForPlayer(room.state, targetId),
      });
      this.broadcastState(room, targetId);
      return;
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
      room.state.startingLife,
      userId
    );

    room.state = {
      ...room.state,
      players: [...room.state.players, newPlayer],
      log: [
        ...room.state.log,
        {
          id: makeId('log'),
          timestamp: now,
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
    room.lastActiveAtByPlayer.set(playerId, now);
    room.disconnectedAtByPlayer.delete(playerId);
    room.lastActivityAt = now;
    this.clientMeta.set(ws, { ws, roomCode, playerId });

    this.send(ws, {
      type: 'ROOM_JOINED',
      roomCode,
      playerId,
      state: sanitizeRoomStateForPlayer(room.state, playerId),
    });
    this.broadcastState(room, playerId);
  }

  public recordActivity(ws: WebSocket): void {
    const meta = this.clientMeta.get(ws);
    if (!meta) return;
    const room = this.rooms.get(meta.roomCode);
    if (!room) return;
    const now = Date.now();
    room.lastActiveAtByPlayer.set(meta.playerId, now);
    room.lastActivityAt = now;
  }

  public kickPlayer(ws: WebSocket, targetPlayerId: string): void {
    const meta = this.clientMeta.get(ws);
    if (!meta) {
      this.send(ws, { type: 'ERROR', message: 'You are not connected to a room.' });
      return;
    }
    const room = this.rooms.get(meta.roomCode);
    if (!room) return;

    if (room.state.hostId !== meta.playerId) {
      this.send(ws, { type: 'ERROR', message: 'Only the room host can kick players.' });
      return;
    }
    if (targetPlayerId === meta.playerId) {
      this.send(ws, { type: 'ERROR', message: 'You cannot kick yourself.' });
      return;
    }

    const host = room.state.players.find((p) => p.id === meta.playerId);
    const target = room.state.players.find((p) => p.id === targetPlayerId);
    if (!target) return;

    const now = Date.now();
    room.lastActiveAtByPlayer.set(meta.playerId, now);

    this.removePlayerFromRoom(
      meta.roomCode,
      targetPlayerId,
      `${host?.name ?? 'Host'} kicked ${target.name} from the table.`,
      `You were kicked from the table by ${host?.name ?? 'the host'}.`
    );
  }

  public leaveRoom(ws: WebSocket): void {
    const meta = this.clientMeta.get(ws);
    if (!meta) return;
    const room = this.rooms.get(meta.roomCode);
    const departing = room?.state.players.find((p) => p.id === meta.playerId);
    this.removePlayerFromRoom(
      meta.roomCode,
      meta.playerId,
      `${departing?.name ?? 'A player'} left the table.`
    );
  }

  public leaveByPlayerId(roomCode: string, playerId: string): void {
    const code = roomCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return;
    const departing = room.state.players.find((p) => p.id === playerId);
    if (!departing) return;
    this.removePlayerFromRoom(code, playerId, `${departing.name} left the table.`);
  }

  private removePlayerFromRoom(
    roomCode: string,
    playerId: string,
    logMessage: string,
    kickedReason?: string
  ): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;

    const targetWs = room.clients.get(playerId);
    if (targetWs) {
      this.clientMeta.delete(targetWs);
      room.clients.delete(playerId);
      if (kickedReason) {
        this.send(targetWs, { type: 'KICKED', reason: kickedReason });
        try {
          targetWs.close(4000, kickedReason);
        } catch {
          // ignore
        }
      }
    }

    room.lastActiveAtByPlayer.delete(playerId);
    room.disconnectedAtByPlayer.delete(playerId);

    const remainingPlayers = room.state.players.filter((p) => p.id !== playerId);
    if (remainingPlayers.length === 0) {
      this.rooms.delete(roomCode);
      return;
    }

    const nextActive =
      room.state.activePlayerId === playerId
        ? remainingPlayers[0].id
        : room.state.activePlayerId;

    // Transfer host automatically if host left / timed out
    let nextHostId = room.state.hostId;
    let hostTransferMsg: string | null = null;
    if (nextHostId === playerId || !remainingPlayers.some((p) => p.id === nextHostId)) {
      const nextHost =
        remainingPlayers.find((p) => p.connected) ?? remainingPlayers[0];
      nextHostId = nextHost.id;
      hostTransferMsg = `${nextHost.name} is now the table host.`;
    }

    const now = Date.now();
    const extraLogs = [
      {
        id: makeId('log'),
        timestamp: now,
        kind: 'system' as const,
        message: logMessage,
      },
      ...(hostTransferMsg
        ? [
            {
              id: makeId('log'),
              timestamp: now,
              kind: 'system' as const,
              message: hostTransferMsg,
            },
          ]
        : []),
    ];

    room.state = {
      ...room.state,
      hostId: nextHostId,
      players: remainingPlayers,
      activePlayerId: nextActive,
      arrows: room.state.arrows.filter(
        (a) => a.fromPlayerId !== playerId && a.toPlayerId !== playerId
      ),
      log: [...room.state.log, ...extraLogs].slice(-150),
    };
    room.lastActivityAt = now;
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

    const now = Date.now();
    room.lastActiveAtByPlayer.set(meta.playerId, now);
    room.state = applyTableAction(room.state, meta.playerId, action);
    room.lastActivityAt = now;
    this.broadcastState(room);
  }

  public detachSocket(ws: WebSocket): void {
    const meta = this.clientMeta.get(ws);
    if (!meta) return;
    this.clientMeta.delete(ws);

    const room = this.rooms.get(meta.roomCode);
    if (!room) return;

    if (room.clients.get(meta.playerId) === ws) {
      const now = Date.now();
      room.clients.delete(meta.playerId);
      room.disconnectedAtByPlayer.set(meta.playerId, now);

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
                timestamp: now,
                kind: 'system' as const,
                message: `${player.name} disconnected (auto-removed in 45s if they don't return).`,
              },
            ].slice(-150)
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
