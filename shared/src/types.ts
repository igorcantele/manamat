export interface CardFaceData {
  name: string;
  imageUrl: string;
  artCropUrl?: string;
  typeLine: string;
  manaCost: string;
  oracleText: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
}

export interface RelatedTokenRef {
  id: string;
  name: string;
  uri?: string;
}

export interface CardDefinition {
  id: string;
  name: string;
  setCode?: string;
  collectorNumber?: string;
  manaCost: string;
  cmc: number;
  typeLine: string;
  oracleText: string;
  colors: string[];
  colorIdentity: string[];
  power?: string;
  toughness?: string;
  loyalty?: string;
  imageUrl: string;
  artCropUrl?: string;
  backFace?: CardFaceData;
  isToken?: boolean;
  isCustomPhoto?: boolean;
  relatedTokens?: RelatedTokenRef[];
}

export type DeckBoard = 'main' | 'commander' | 'sideboard';

export interface DeckCardEntry {
  card: CardDefinition;
  quantity: number;
  board: DeckBoard;
}

export interface Deck {
  id: string;
  name: string;
  format: 'commander' | 'standard' | 'casual';
  description?: string;
  sourceUrl?: string;
  coverImageUrl?: string;
  cards: DeckCardEntry[];
  createdAt: number;
  updatedAt: number;
}

export type ZoneName =
  | 'library'
  | 'hand'
  | 'battlefield'
  | 'graveyard'
  | 'exile'
  | 'command';

export interface CardCounter {
  id: string;
  label: string;
  count: number;
  color: string;
}

export interface CardInstance {
  instanceId: string;
  ownerId: string;
  controllerId: string;
  card: CardDefinition;
  zone: ZoneName;
  tapped: boolean;
  flipped: boolean;
  faceDown: boolean;
  revealedToAll: boolean;
  x: number; // 0-100 percentage of playmat width
  y: number; // 0-100 percentage of playmat height
  zIndex: number;
  counters: CardCounter[];
  annotation?: string;
  isTokenInstance?: boolean;
}

export interface ManaPool {
  W: number;
  U: number;
  B: number;
  R: number;
  G: number;
  C: number;
}

export interface PlayerState {
  id: string;
  userId?: string;
  name: string;
  color: string;
  connected: boolean;
  deckName?: string;
  deckId?: string;
  life: number;
  poison: number;
  energy: number;
  experience: number;
  storm: number;
  commanderTax: number;
  commanderDamage: Record<string, number>;
  monarch: boolean;
  initiative: boolean;
  manaPool: ManaPool;
  topCardRevealed: boolean;
  handRevealed: boolean;
  library: CardInstance[]; // index 0 = top
  hand: CardInstance[];
  battlefield: CardInstance[];
  graveyard: CardInstance[]; // index 0 = top
  exile: CardInstance[]; // index 0 = top
  command: CardInstance[];
}

export interface TargetArrow {
  id: string;
  fromPlayerId: string;
  fromCardId?: string;
  toPlayerId: string;
  toCardId?: string;
  color: string;
  createdAt: number;
}

export type GamePhase =
  | 'untap'
  | 'upkeep'
  | 'draw'
  | 'main1'
  | 'combat'
  | 'main2'
  | 'end';

export interface ActionLogEntry {
  id: string;
  timestamp: number;
  playerId?: string;
  playerName?: string;
  kind: 'action' | 'dice' | 'chat' | 'system';
  message: string;
}

export interface RoomState {
  roomCode: string;
  hostId: string;
  format: 'commander' | '1v1';
  startingLife: number;
  turnNumber: number;
  activePlayerId: string;
  phase: GamePhase;
  players: PlayerState[];
  arrows: TargetArrow[];
  log: ActionLogEntry[];
  nextZIndex: number;
}

export interface ScryDisposition {
  instanceId: string;
  destination: 'top' | 'bottom' | 'hand' | 'battlefield' | 'graveyard' | 'exile';
  faceDown?: boolean;
}

export type TableAction =
  | { type: 'LOAD_DECK'; deck: Deck; resetLife?: boolean }
  | { type: 'DRAW'; count: number }
  | { type: 'SHUFFLE_LIBRARY' }
  | { type: 'MULLIGAN'; drawCount?: number }
  | { type: 'MILL'; count: number }
  | { type: 'EXILE_TOP'; count: number; faceDown?: boolean }
  | {
      type: 'MOVE_CARD';
      instanceId: string;
      toZone: ZoneName;
      x?: number;
      y?: number;
      position?: 'top' | 'bottom' | 'index';
      index?: number;
      faceDown?: boolean;
      tapped?: boolean;
      targetPlayerId?: string;
    }
  | {
      type: 'MOVE_CARDS_BATCH';
      instanceIds: string[];
      toZone: ZoneName;
      position?: 'top' | 'bottom';
      faceDown?: boolean;
    }
  | {
      type: 'REORDER_TOP_LIBRARY';
      peekCount: number;
      dispositions: ScryDisposition[];
    }
  | {
      type: 'MOVE_ON_BATTLEFIELD';
      moves: Array<{ instanceId: string; x: number; y: number }>;
      bringToFront?: boolean;
    }
  | { type: 'TAP_CARDS'; instanceIds: string[]; tapped?: boolean }
  | { type: 'UNTAP_ALL'; alsoDraw?: boolean }
  | { type: 'FLIP_CARD'; instanceId: string }
  | { type: 'TOGGLE_FACE_DOWN'; instanceId: string }
  | { type: 'REVEAL_CARD'; instanceId: string }
  | { type: 'TOGGLE_HAND_REVEALED' }
  | { type: 'TOGGLE_TOP_REVEALED' }
  | { type: 'SET_Z_ORDER'; instanceId: string; direction: 'front' | 'back' }
  | {
      type: 'UPDATE_COUNTER';
      instanceId: string;
      label: string;
      delta: number;
      color?: string;
    }
  | { type: 'SET_ANNOTATION'; instanceId: string; annotation: string }
  | {
      type: 'SPAWN_TOKEN';
      card: CardDefinition;
      count: number;
      x?: number;
      y?: number;
    }
  | { type: 'CLONE_CARD'; instanceId: string }
  | { type: 'DELETE_TOKEN'; instanceId: string }
  | {
      type: 'UPDATE_PLAYER_STAT';
      stat: 'life' | 'poison' | 'energy' | 'experience' | 'storm' | 'commanderTax';
      delta?: number;
      value?: number;
      targetPlayerId?: string;
    }
  | {
      type: 'UPDATE_COMMANDER_DAMAGE';
      targetPlayerId: string;
      fromPlayerId: string;
      delta: number;
      alsoAdjustLife?: boolean;
    }
  | { type: 'TOGGLE_PLAYER_BADGE'; badge: 'monarch' | 'initiative' }
  | {
      type: 'UPDATE_MANA_POOL';
      color?: keyof ManaPool;
      delta?: number;
      clear?: boolean;
    }
  | { type: 'SET_PHASE'; phase: GamePhase }
  | { type: 'PASS_TURN' }
  | {
      type: 'ADD_ARROW';
      fromCardId?: string;
      toPlayerId: string;
      toCardId?: string;
    }
  | { type: 'CLEAR_ARROWS'; onlyMine?: boolean }
  | { type: 'ROLL_DICE'; sides: number; count: number }
  | { type: 'FLIP_COIN'; count: number }
  | { type: 'ROLL_HIGH_FIRST' }
  | { type: 'CHAT'; text: string }
  | { type: 'RESET_PLAYER_BOARD' }
  | { type: 'SET_STARTING_LIFE'; life: number };

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
  provider: 'local' | 'google';
  createdAt: number;
}

export interface AuthConfig {
  googleClientId: string | null;
  storageMode: 'postgres' | 'file';
}

export type FriendStatus = 'accepted' | 'incoming_pending' | 'outgoing_pending';

export interface FriendRecord {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  status: FriendStatus;
  online: boolean;
  createdAt: number;
}

export interface RoomInvite {
  id: string;
  fromUserId: string;
  fromUsername: string;
  fromDisplayName: string;
  toUserId: string;
  roomCode: string;
  format: 'commander' | '1v1';
  createdAt: number;
}

export interface GameHistoryPlayer {
  userId?: string;
  name: string;
  deckName?: string;
  finalLife: number;
  isWinner?: boolean;
}

export interface GameHistoryEntry {
  id: string;
  roomCode: string;
  format: 'commander' | '1v1';
  startedAt: number;
  endedAt: number;
  turns: number;
  players: GameHistoryPlayer[];
  winnerName?: string;
  notes?: string;
}

export interface PreconSummary {
  code: string;
  fileName: string;
  name: string;
  type: string;
  releaseDate: string;
  source: 'mtgjson' | 'builtin';
  description?: string;
  commanders?: string[];
}

export interface ParsedDeckLine {
  quantity: number;
  name: string;
  setCode?: string;
  collectorNumber?: string;
  board: DeckBoard;
}

export interface ImportedDeckPayload {
  name: string;
  format: 'commander' | 'standard' | 'casual';
  description?: string;
  sourceUrl?: string;
  entries: Array<{
    quantity: number;
    name: string;
    setCode?: string;
    collectorNumber?: string;
    scryfallId?: string;
    board: DeckBoard;
  }>;
}

// WebSocket protocol messages
export type ClientWsMessage =
  | {
      type: 'CREATE_ROOM';
      playerName: string;
      format: 'commander' | '1v1';
      deck?: Deck;
      isPublic?: boolean;
      authToken?: string;
    }
  | {
      type: 'JOIN_ROOM';
      roomCode: string;
      playerName: string;
      playerId?: string;
      deck?: Deck;
      authToken?: string;
    }
  | { type: 'LEAVE_ROOM' }
  | { type: 'KICK_PLAYER'; targetPlayerId: string }
  | { type: 'ACTIVITY' }
  | { type: 'ACTION'; action: TableAction }
  | { type: 'PING' };

export interface OpenRoomSummary {
  roomCode: string;
  format: 'commander' | '1v1';
  startingLife: number;
  playerCount: number;
  maxPlayers: number;
  isPublic: boolean;
  players: Array<{
    name: string;
    connected: boolean;
    deckName?: string;
  }>;
}

export type ServerWsMessage =
  | {
      type: 'ROOM_JOINED';
      roomCode: string;
      playerId: string;
      state: RoomState;
    }
  | { type: 'STATE_UPDATE'; state: RoomState }
  | { type: 'KICKED'; reason: string }
  | { type: 'ERROR'; message: string }
  | { type: 'PONG' };

export const HIDDEN_CARD_DEF: CardDefinition = {
  id: 'hidden-card-back',
  name: 'Face-Down Card',
  manaCost: '',
  cmc: 0,
  typeLine: 'Hidden Card',
  oracleText: 'This card is face-down or in a private zone.',
  colors: [],
  colorIdentity: [],
  imageUrl: '',
};

export const PLAYER_COLORS = [
  '#f59e0b', // Amber gold
  '#38bdf8', // Sky cyan
  '#c084fc', // Violet arcane
  '#34d399', // Emerald mana
  '#fb7185', // Rose crimson
  '#facc15', // Sun yellow
  '#2dd4bf', // Teal aether
  '#fb923c', // Ember orange
];

export const PHASES: Array<{ id: GamePhase; label: string; short: string }> = [
  { id: 'untap', label: 'Untap', short: 'UNT' },
  { id: 'upkeep', label: 'Upkeep', short: 'UPK' },
  { id: 'draw', label: 'Draw', short: 'DRW' },
  { id: 'main1', label: 'Main 1', short: 'M1' },
  { id: 'combat', label: 'Combat', short: 'CMB' },
  { id: 'main2', label: 'Main 2', short: 'M2' },
  { id: 'end', label: 'End Step', short: 'END' },
];
