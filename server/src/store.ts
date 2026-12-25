import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import type {
  AuthUser,
  Deck,
  FriendStatus,
  GameHistoryEntry,
} from '../../shared/src/index.js';

export interface StoredUser extends AuthUser {
  usernameLower: string;
  passwordHash?: string;
  googleSub?: string;
}

export interface StoredSession {
  tokenHash: string;
  userId: string;
  expiresAt: number;
}

export interface StoredFriendship {
  userA: string;
  userB: string;
  requesterId: string;
  status: 'pending' | 'accepted';
  createdAt: number;
}

export interface FriendWithProfile {
  user: StoredUser;
  status: FriendStatus;
  createdAt: number;
}

export interface AppStore {
  readonly mode: 'postgres' | 'file';
  init(): Promise<void>;
  createUser(user: StoredUser): Promise<StoredUser>;
  findUserById(id: string): Promise<StoredUser | null>;
  findUserByUsername(username: string): Promise<StoredUser | null>;
  findUserByGoogleSub(sub: string): Promise<StoredUser | null>;
  updateUserProfile(
    userId: string,
    patch: Partial<Pick<StoredUser, 'displayName' | 'avatarUrl' | 'email'>>
  ): Promise<StoredUser | null>;
  createSession(session: StoredSession): Promise<void>;
  findSession(tokenHash: string): Promise<StoredSession | null>;
  deleteSession(tokenHash: string): Promise<void>;
  listUserDecks(userId: string): Promise<Deck[]>;
  upsertUserDeck(userId: string, deck: Deck): Promise<Deck>;
  deleteUserDeck(userId: string, deckId: string): Promise<void>;

  // Friends
  requestFriendship(fromUserId: string, toUserId: string): Promise<'pending' | 'accepted'>;
  respondFriendship(userId: string, otherUserId: string, accept: boolean): Promise<boolean>;
  removeFriendship(userId: string, otherUserId: string): Promise<void>;
  listFriendships(userId: string): Promise<FriendWithProfile[]>;
  areFriends(userIdA: string, userIdB: string): Promise<boolean>;

  // Game History
  saveGameHistory(participantUserIds: string[], entry: GameHistoryEntry): Promise<void>;
  listGameHistory(userId: string, limit?: number): Promise<GameHistoryEntry[]>;

  close(): Promise<void>;
}

interface FileDbShape {
  users: StoredUser[];
  sessions: StoredSession[];
  decksByUser: Record<string, Deck[]>;
  friendships: StoredFriendship[];
  historyByUser: Record<string, GameHistoryEntry[]>;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function sortPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

class FileAppStore implements AppStore {
  public readonly mode = 'file' as const;
  private filePath: string;
  private data: FileDbShape = {
    users: [],
    sessions: [],
    decksByUser: {},
    friendships: [],
    historyByUser: {},
  };

  constructor(customFilePath?: string) {
    this.filePath =
      customFilePath || path.resolve(__dirname, '../../data/store.json');
  }

  public async init(): Promise<void> {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<FileDbShape>;
        this.data = {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
          decksByUser: parsed.decksByUser ?? {},
          friendships: Array.isArray(parsed.friendships) ? parsed.friendships : [],
          historyByUser: parsed.historyByUser ?? {},
        };
      } catch {
        this.data = {
          users: [],
          sessions: [],
          decksByUser: {},
          friendships: [],
          historyByUser: {},
        };
      }
    }
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  public async createUser(user: StoredUser): Promise<StoredUser> {
    this.data.users.push(user);
    this.persist();
    return user;
  }

  public async findUserById(id: string): Promise<StoredUser | null> {
    return this.data.users.find((u) => u.id === id) ?? null;
  }

  public async findUserByUsername(username: string): Promise<StoredUser | null> {
    const lower = username.trim().toLowerCase();
    return this.data.users.find((u) => u.usernameLower === lower) ?? null;
  }

  public async findUserByGoogleSub(sub: string): Promise<StoredUser | null> {
    return this.data.users.find((u) => u.googleSub === sub) ?? null;
  }

  public async updateUserProfile(
    userId: string,
    patch: Partial<Pick<StoredUser, 'displayName' | 'avatarUrl' | 'email'>>
  ): Promise<StoredUser | null> {
    const idx = this.data.users.findIndex((u) => u.id === userId);
    if (idx === -1) return null;
    this.data.users[idx] = { ...this.data.users[idx], ...patch };
    this.persist();
    return this.data.users[idx];
  }

  public async createSession(session: StoredSession): Promise<void> {
    const now = Date.now();
    this.data.sessions = this.data.sessions.filter((s) => s.expiresAt > now);
    this.data.sessions.push(session);
    this.persist();
  }

  public async findSession(tokenHash: string): Promise<StoredSession | null> {
    const s = this.data.sessions.find((item) => item.tokenHash === tokenHash);
    if (!s) return null;
    if (s.expiresAt <= Date.now()) {
      await this.deleteSession(tokenHash);
      return null;
    }
    return s;
  }

  public async deleteSession(tokenHash: string): Promise<void> {
    this.data.sessions = this.data.sessions.filter((s) => s.tokenHash !== tokenHash);
    this.persist();
  }

  public async listUserDecks(userId: string): Promise<Deck[]> {
    const list = this.data.decksByUser[userId] ?? [];
    return [...list].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  public async upsertUserDeck(userId: string, deck: Deck): Promise<Deck> {
    const list = this.data.decksByUser[userId] ?? [];
    const idx = list.findIndex((d) => d.id === deck.id);
    if (idx !== -1) list[idx] = deck;
    else list.unshift(deck);
    this.data.decksByUser[userId] = list;
    this.persist();
    return deck;
  }

  public async deleteUserDeck(userId: string, deckId: string): Promise<void> {
    const list = this.data.decksByUser[userId] ?? [];
    this.data.decksByUser[userId] = list.filter((d) => d.id !== deckId);
    this.persist();
  }

  public async requestFriendship(
    fromUserId: string,
    toUserId: string
  ): Promise<'pending' | 'accepted'> {
    const [userA, userB] = sortPair(fromUserId, toUserId);
    const existing = this.data.friendships.find(
      (f) => f.userA === userA && f.userB === userB
    );
    if (existing) {
      if (existing.status === 'accepted') return 'accepted';
      // Mutual request -> auto-accept!
      if (existing.requesterId !== fromUserId) {
        existing.status = 'accepted';
        this.persist();
        return 'accepted';
      }
      return 'pending';
    }
    this.data.friendships.push({
      userA,
      userB,
      requesterId: fromUserId,
      status: 'pending',
      createdAt: Date.now(),
    });
    this.persist();
    return 'pending';
  }

  public async respondFriendship(
    userId: string,
    otherUserId: string,
    accept: boolean
  ): Promise<boolean> {
    const [userA, userB] = sortPair(userId, otherUserId);
    const idx = this.data.friendships.findIndex(
      (f) => f.userA === userA && f.userB === userB && f.status === 'pending'
    );
    if (idx === -1) return false;
    if (this.data.friendships[idx].requesterId === userId) return false;
    if (accept) {
      this.data.friendships[idx].status = 'accepted';
    } else {
      this.data.friendships.splice(idx, 1);
    }
    this.persist();
    return true;
  }

  public async removeFriendship(userId: string, otherUserId: string): Promise<void> {
    const [userA, userB] = sortPair(userId, otherUserId);
    this.data.friendships = this.data.friendships.filter(
      (f) => !(f.userA === userA && f.userB === userB)
    );
    this.persist();
  }

  public async listFriendships(userId: string): Promise<FriendWithProfile[]> {
    const results: FriendWithProfile[] = [];
    for (const f of this.data.friendships) {
      if (f.userA !== userId && f.userB !== userId) continue;
      const otherId = f.userA === userId ? f.userB : f.userA;
      const otherUser = this.data.users.find((u) => u.id === otherId);
      if (!otherUser) continue;
      const status: FriendStatus =
        f.status === 'accepted'
          ? 'accepted'
          : f.requesterId === userId
            ? 'outgoing_pending'
            : 'incoming_pending';
      results.push({ user: otherUser, status, createdAt: f.createdAt });
    }
    return results.sort((a, b) => b.createdAt - a.createdAt);
  }

  public async areFriends(userIdA: string, userIdB: string): Promise<boolean> {
    const [userA, userB] = sortPair(userIdA, userIdB);
    return this.data.friendships.some(
      (f) => f.userA === userA && f.userB === userB && f.status === 'accepted'
    );
  }

  public async saveGameHistory(
    participantUserIds: string[],
    entry: GameHistoryEntry
  ): Promise<void> {
    const unique = Array.from(new Set(participantUserIds.filter(Boolean)));
    for (const uid of unique) {
      const list = this.data.historyByUser[uid] ?? [];
      if (!list.some((h) => h.id === entry.id)) {
        list.unshift(entry);
        this.data.historyByUser[uid] = list.slice(0, 100);
      }
    }
    this.persist();
  }

  public async listGameHistory(userId: string, limit = 50): Promise<GameHistoryEntry[]> {
    const list = this.data.historyByUser[userId] ?? [];
    return list.slice(0, limit);
  }

  public async close(): Promise<void> {
    // nothing to close
  }
}

class PostgresAppStore implements AppStore {
  public readonly mode = 'postgres' as const;
  private pool: Pool;

  constructor(databaseUrl: string) {
    const isLocal =
      databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
      max: 8,
    });
  }

  public async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS manamat_users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        username_lower TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        email TEXT,
        avatar_url TEXT,
        provider TEXT NOT NULL,
        password_hash TEXT,
        google_sub TEXT UNIQUE,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS manamat_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES manamat_users(id) ON DELETE CASCADE,
        expires_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS manamat_decks (
        id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES manamat_users(id) ON DELETE CASCADE,
        deck_json JSONB NOT NULL,
        updated_at BIGINT NOT NULL,
        PRIMARY KEY (user_id, id)
      );

      CREATE TABLE IF NOT EXISTS manamat_friendships (
        user_a TEXT NOT NULL REFERENCES manamat_users(id) ON DELETE CASCADE,
        user_b TEXT NOT NULL REFERENCES manamat_users(id) ON DELETE CASCADE,
        requester_id TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        PRIMARY KEY (user_a, user_b)
      );

      CREATE TABLE IF NOT EXISTS manamat_game_history (
        id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES manamat_users(id) ON DELETE CASCADE,
        entry_json JSONB NOT NULL,
        ended_at BIGINT NOT NULL,
        PRIMARY KEY (user_id, id)
      );

      CREATE INDEX IF NOT EXISTS idx_manamat_decks_user_updated
        ON manamat_decks (user_id, updated_at DESC);

      CREATE INDEX IF NOT EXISTS idx_manamat_history_user_ended
        ON manamat_game_history (user_id, ended_at DESC);
    `);
  }

  private mapUserRow(row: Record<string, unknown>): StoredUser {
    return {
      id: String(row.id),
      username: String(row.username),
      usernameLower: String(row.username_lower),
      displayName: String(row.display_name),
      email: row.email ? String(row.email) : undefined,
      avatarUrl: row.avatar_url ? String(row.avatar_url) : undefined,
      provider: row.provider === 'google' ? 'google' : 'local',
      passwordHash: row.password_hash ? String(row.password_hash) : undefined,
      googleSub: row.google_sub ? String(row.google_sub) : undefined,
      createdAt: Number(row.created_at),
    };
  }

  public async createUser(user: StoredUser): Promise<StoredUser> {
    await this.pool.query(
      `INSERT INTO manamat_users
        (id, username, username_lower, display_name, email, avatar_url, provider, password_hash, google_sub, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        user.id,
        user.username,
        user.usernameLower,
        user.displayName,
        user.email ?? null,
        user.avatarUrl ?? null,
        user.provider,
        user.passwordHash ?? null,
        user.googleSub ?? null,
        user.createdAt,
      ]
    );
    return user;
  }

  public async findUserById(id: string): Promise<StoredUser | null> {
    const res = await this.pool.query('SELECT * FROM manamat_users WHERE id = $1', [id]);
    return res.rows[0] ? this.mapUserRow(res.rows[0]) : null;
  }

  public async findUserByUsername(username: string): Promise<StoredUser | null> {
    const res = await this.pool.query(
      'SELECT * FROM manamat_users WHERE username_lower = $1',
      [username.trim().toLowerCase()]
    );
    return res.rows[0] ? this.mapUserRow(res.rows[0]) : null;
  }

  public async findUserByGoogleSub(sub: string): Promise<StoredUser | null> {
    const res = await this.pool.query(
      'SELECT * FROM manamat_users WHERE google_sub = $1',
      [sub]
    );
    return res.rows[0] ? this.mapUserRow(res.rows[0]) : null;
  }

  public async updateUserProfile(
    userId: string,
    patch: Partial<Pick<StoredUser, 'displayName' | 'avatarUrl' | 'email'>>
  ): Promise<StoredUser | null> {
    const existing = await this.findUserById(userId);
    if (!existing) return null;
    const nextDisplay = patch.displayName ?? existing.displayName;
    const nextAvatar = patch.avatarUrl ?? existing.avatarUrl ?? null;
    const nextEmail = patch.email ?? existing.email ?? null;
    await this.pool.query(
      'UPDATE manamat_users SET display_name = $1, avatar_url = $2, email = $3 WHERE id = $4',
      [nextDisplay, nextAvatar, nextEmail, userId]
    );
    return {
      ...existing,
      displayName: nextDisplay,
      avatarUrl: nextAvatar ?? undefined,
      email: nextEmail ?? undefined,
    };
  }

  public async createSession(session: StoredSession): Promise<void> {
    await this.pool.query(
      'INSERT INTO manamat_sessions (token_hash, user_id, expires_at) VALUES ($1,$2,$3)',
      [session.tokenHash, session.userId, session.expiresAt]
    );
    await this.pool.query('DELETE FROM manamat_sessions WHERE expires_at <= $1', [Date.now()]);
  }

  public async findSession(tokenHash: string): Promise<StoredSession | null> {
    const res = await this.pool.query(
      'SELECT token_hash, user_id, expires_at FROM manamat_sessions WHERE token_hash = $1',
      [tokenHash]
    );
    const row = res.rows[0];
    if (!row) return null;
    const expiresAt = Number(row.expires_at);
    if (expiresAt <= Date.now()) {
      await this.deleteSession(tokenHash);
      return null;
    }
    return {
      tokenHash: String(row.token_hash),
      userId: String(row.user_id),
      expiresAt,
    };
  }

  public async deleteSession(tokenHash: string): Promise<void> {
    await this.pool.query('DELETE FROM manamat_sessions WHERE token_hash = $1', [tokenHash]);
  }

  public async listUserDecks(userId: string): Promise<Deck[]> {
    const res = await this.pool.query(
      'SELECT deck_json FROM manamat_decks WHERE user_id = $1 ORDER BY updated_at DESC',
      [userId]
    );
    return res.rows.map((r) => r.deck_json as Deck);
  }

  public async upsertUserDeck(userId: string, deck: Deck): Promise<Deck> {
    await this.pool.query(
      `INSERT INTO manamat_decks (id, user_id, deck_json, updated_at)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (user_id, id)
       DO UPDATE SET deck_json = EXCLUDED.deck_json, updated_at = EXCLUDED.updated_at`,
      [deck.id, userId, JSON.stringify(deck), deck.updatedAt || Date.now()]
    );
    return deck;
  }

  public async deleteUserDeck(userId: string, deckId: string): Promise<void> {
    await this.pool.query('DELETE FROM manamat_decks WHERE user_id = $1 AND id = $2', [
      userId,
      deckId,
    ]);
  }

  public async requestFriendship(
    fromUserId: string,
    toUserId: string
  ): Promise<'pending' | 'accepted'> {
    const [userA, userB] = sortPair(fromUserId, toUserId);
    const existing = await this.pool.query(
      'SELECT requester_id, status FROM manamat_friendships WHERE user_a = $1 AND user_b = $2',
      [userA, userB]
    );
    if (existing.rows[0]) {
      const row = existing.rows[0];
      if (row.status === 'accepted') return 'accepted';
      if (row.requester_id !== fromUserId) {
        await this.pool.query(
          `UPDATE manamat_friendships SET status = 'accepted' WHERE user_a = $1 AND user_b = $2`,
          [userA, userB]
        );
        return 'accepted';
      }
      return 'pending';
    }
    await this.pool.query(
      `INSERT INTO manamat_friendships (user_a, user_b, requester_id, status, created_at)
       VALUES ($1,$2,$3,'pending',$4)`,
      [userA, userB, fromUserId, Date.now()]
    );
    return 'pending';
  }

  public async respondFriendship(
    userId: string,
    otherUserId: string,
    accept: boolean
  ): Promise<boolean> {
    const [userA, userB] = sortPair(userId, otherUserId);
    const existing = await this.pool.query(
      `SELECT requester_id FROM manamat_friendships WHERE user_a = $1 AND user_b = $2 AND status = 'pending'`,
      [userA, userB]
    );
    if (!existing.rows[0] || existing.rows[0].requester_id === userId) return false;
    if (accept) {
      await this.pool.query(
        `UPDATE manamat_friendships SET status = 'accepted' WHERE user_a = $1 AND user_b = $2`,
        [userA, userB]
      );
    } else {
      await this.pool.query(
        'DELETE FROM manamat_friendships WHERE user_a = $1 AND user_b = $2',
        [userA, userB]
      );
    }
    return true;
  }

  public async removeFriendship(userId: string, otherUserId: string): Promise<void> {
    const [userA, userB] = sortPair(userId, otherUserId);
    await this.pool.query(
      'DELETE FROM manamat_friendships WHERE user_a = $1 AND user_b = $2',
      [userA, userB]
    );
  }

  public async listFriendships(userId: string): Promise<FriendWithProfile[]> {
    const res = await this.pool.query(
      `SELECT f.user_a, f.user_b, f.requester_id, f.status, f.created_at, u.*
       FROM manamat_friendships f
       JOIN manamat_users u ON u.id = CASE WHEN f.user_a = $1 THEN f.user_b ELSE f.user_a END
       WHERE f.user_a = $1 OR f.user_b = $1
       ORDER BY f.created_at DESC`,
      [userId]
    );
    return res.rows.map((row) => {
      const fStatus: FriendStatus =
        row.status === 'accepted'
          ? 'accepted'
          : row.requester_id === userId
            ? 'outgoing_pending'
            : 'incoming_pending';
      return {
        user: this.mapUserRow(row),
        status: fStatus,
        createdAt: Number(row.created_at),
      };
    });
  }

  public async areFriends(userIdA: string, userIdB: string): Promise<boolean> {
    const [userA, userB] = sortPair(userIdA, userIdB);
    const res = await this.pool.query(
      `SELECT 1 FROM manamat_friendships WHERE user_a = $1 AND user_b = $2 AND status = 'accepted'`,
      [userA, userB]
    );
    return res.rows.length > 0;
  }

  public async saveGameHistory(
    participantUserIds: string[],
    entry: GameHistoryEntry
  ): Promise<void> {
    const unique = Array.from(new Set(participantUserIds.filter(Boolean)));
    for (const uid of unique) {
      await this.pool.query(
        `INSERT INTO manamat_game_history (id, user_id, entry_json, ended_at)
         VALUES ($1, $2, $3::jsonb, $4)
         ON CONFLICT (user_id, id) DO NOTHING`,
        [entry.id, uid, JSON.stringify(entry), entry.endedAt]
      );
    }
  }

  public async listGameHistory(userId: string, limit = 50): Promise<GameHistoryEntry[]> {
    const res = await this.pool.query(
      'SELECT entry_json FROM manamat_game_history WHERE user_id = $1 ORDER BY ended_at DESC LIMIT $2',
      [userId, limit]
    );
    return res.rows.map((r) => r.entry_json as GameHistoryEntry);
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}

function sanitizeDatabaseUrl(raw?: string): string | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  // Handle accidental paste of Neon's "psql 'postgresql://...'" snippet
  const psqlMatch = cleaned.match(/^psql\s+['"]?(.+?)['"]?$/i);
  if (psqlMatch) cleaned = psqlMatch[1].trim();
  // Strip accidental surrounding quotes
  cleaned = cleaned.replace(/^['"]|['"]$/g, '').trim();
  if (!/^postgres(?:ql)?:\/\//i.test(cleaned)) return null;
  return cleaned;
}

export async function createAppStore(): Promise<AppStore> {
  const databaseUrl = sanitizeDatabaseUrl(process.env.DATABASE_URL);
  if (databaseUrl) {
    try {
      const pgStore = new PostgresAppStore(databaseUrl);
      await pgStore.init();
      console.log('ManaMat storage initialized: PostgreSQL');
      return pgStore;
    } catch (err) {
      console.error(
        'PostgreSQL initialization failed — falling back to local file store so server still boots:',
        err instanceof Error ? err.message : err
      );
    }
  }
  const fileStore = new FileAppStore(process.env.DATA_FILE);
  await fileStore.init();
  console.log('ManaMat storage initialized: local file store');
  return fileStore;
}
