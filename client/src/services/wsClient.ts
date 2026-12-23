import type {
  ClientWsMessage,
  Deck,
  RoomState,
  ServerWsMessage,
  TableAction,
} from '@shared/types';

export type WsConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface RoomConnectionCallbacks {
  onStatus: (status: WsConnectionStatus) => void;
  onJoined: (roomCode: string, playerId: string, state: RoomState) => void;
  onState: (state: RoomState) => void;
  onError: (message: string) => void;
}

export class TabletopWsClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private callbacks: RoomConnectionCallbacks;

  constructor(callbacks: RoomConnectionCallbacks) {
    this.callbacks = callbacks;
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private connectAndSend(initialMessage: ClientWsMessage): void {
    this.disconnect();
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
      }, 25000);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ServerWsMessage;
        switch (msg.type) {
          case 'ROOM_JOINED':
            this.callbacks.onJoined(msg.roomCode, msg.playerId, msg.state);
            break;
          case 'STATE_UPDATE':
            this.callbacks.onState(msg.state);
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
      this.callbacks.onStatus('error');
      this.callbacks.onError('WebSocket connection error. Make sure the ManaMat server is running.');
    };

    ws.onclose = () => {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (this.ws === ws) {
        this.callbacks.onStatus('disconnected');
      }
    };
  }

  public createRoom(playerName: string, format: 'commander' | '1v1', deck?: Deck): void {
    this.connectAndSend({ type: 'CREATE_ROOM', playerName, format, deck });
  }

  public joinRoom(
    roomCode: string,
    playerName: string,
    playerId?: string,
    deck?: Deck
  ): void {
    this.connectAndSend({ type: 'JOIN_ROOM', roomCode, playerName, playerId, deck });
  }

  public sendAction(action: TableAction): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ACTION', action } satisfies ClientWsMessage));
    }
  }

  public disconnect(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.close();
    }
    this.callbacks.onStatus('disconnected');
  }
}
