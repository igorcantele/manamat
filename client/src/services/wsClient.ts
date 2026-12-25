import type {
  ClientWsMessage,
  Deck,
  RoomState,
  ServerWsMessage,
  TableAction,
} from '@shared/types';
import { getStoredAuthToken } from './authClient';

export type WsConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface RoomConnectionCallbacks {
  onStatus: (status: WsConnectionStatus) => void;
  onJoined: (roomCode: string, playerId: string, state: RoomState) => void;
  onState: (state: RoomState) => void;
  onKicked: (reason: string) => void;
  onError: (message: string) => void;
}

interface ActiveSessionInfo {
  roomCode: string;
  playerId: string;
  playerName: string;
}

export class TabletopWsClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private intentionalClose = false;
  private session: ActiveSessionInfo | null = null;
  private callbacks: RoomConnectionCallbacks;

  constructor(callbacks: RoomConnectionCallbacks) {
    this.callbacks = callbacks;
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private clearTimers() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private connectAndSend(initialMessage: ClientWsMessage, playerNameForSession?: string): void {
    this.intentionalClose = true;
    this.clearTimers();
    if (this.ws) {
      const prev = this.ws;
      this.ws = null;
      prev.close();
    }

    this.intentionalClose = false;
    this.callbacks.onStatus('connecting');

    const ws = new WebSocket(this.getWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.callbacks.onStatus('connected');
      ws.send(JSON.stringify(initialMessage));
      this.pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'PING' }));
        }
      }, 20000);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ServerWsMessage;
        switch (msg.type) {
          case 'ROOM_JOINED':
            this.session = {
              roomCode: msg.roomCode,
              playerId: msg.playerId,
              playerName:
                playerNameForSession ??
                this.session?.playerName ??
                msg.state.players.find((p) => p.id === msg.playerId)?.name ??
                'Planeswalker',
            };
            this.callbacks.onJoined(msg.roomCode, msg.playerId, msg.state);
            break;
          case 'STATE_UPDATE':
            this.callbacks.onState(msg.state);
            break;
          case 'KICKED':
            this.intentionalClose = true;
            this.session = null;
            this.clearTimers();
            this.callbacks.onKicked(msg.reason);
            break;
          case 'ERROR':
            this.callbacks.onError(msg.message);
            break;
          case 'PONG':
            break;
        }
      } catch {
        // ignore malformed message
      }
    };

    ws.onerror = () => {
      if (!this.intentionalClose) {
        this.callbacks.onStatus('error');
      }
    };

    ws.onclose = () => {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (this.ws !== ws) return;
      this.ws = null;

      if (!this.intentionalClose && this.session) {
        this.callbacks.onStatus('connecting');
        const snap = this.session;
        this.reconnectTimer = window.setTimeout(() => {
          if (!this.intentionalClose && this.session) {
            this.joinRoom(snap.roomCode, snap.playerName, snap.playerId);
          }
        }, 1800);
      } else {
        this.callbacks.onStatus('disconnected');
      }
    };
  }

  public createRoom(
    playerName: string,
    format: 'commander' | '1v1',
    deck?: Deck,
    isPublic = true
  ): void {
    this.session = null;
    this.connectAndSend(
      {
        type: 'CREATE_ROOM',
        playerName,
        format,
        deck,
        isPublic,
        authToken: getStoredAuthToken() ?? undefined,
      },
      playerName
    );
  }

  public joinRoom(
    roomCode: string,
    playerName: string,
    playerId?: string,
    deck?: Deck
  ): void {
    this.connectAndSend(
      {
        type: 'JOIN_ROOM',
        roomCode,
        playerName,
        playerId,
        deck,
        authToken: getStoredAuthToken() ?? undefined,
      },
      playerName
    );
  }

  public sendAction(action: TableAction): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ACTION', action } satisfies ClientWsMessage));
    }
  }

  public kickPlayer(targetPlayerId: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({ type: 'KICK_PLAYER', targetPlayerId } satisfies ClientWsMessage)
      );
    }
  }

  public sendActivity(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ACTIVITY' } satisfies ClientWsMessage));
    }
  }

  public closeSocketOnUnload(): void {
    this.intentionalClose = true;
    this.clearTimers();
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      try {
        this.ws.close(1000, 'Page closed');
      } catch {
        // ignore
      }
    }
  }

  public leaveAndDisconnect(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'LEAVE_ROOM' } satisfies ClientWsMessage));
    }
    this.disconnect();
  }

  public disconnect(): void {
    this.intentionalClose = true;
    this.session = null;
    this.clearTimers();
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.close();
    }
    this.callbacks.onStatus('disconnected');
  }
}
