import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { makeId, type AuthConfig, type AuthUser, type Deck } from '../../shared/src/index.js';
import type { AppStore, StoredUser } from './store.js';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const USERNAME_REGEX = /^[A-Za-z0-9_.\-]{3,24}$/;

// Simple in-memory rate limit for auth attempts (30 attempts / 10 min per IP)
const authAttempts = new Map<string, number[]>();
function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (authAttempts.get(ip) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  authAttempts.set(ip, recent);
  return recent.length > 40;
}

function toPublicUser(user: StoredUser): AuthUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    avatarUrl: user.avatarUrl,
    provider: user.provider,
    createdAt: user.createdAt,
  };
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function resolveUserByRawToken(
  store: AppStore,
  rawToken?: string | null
): Promise<StoredUser | null> {
  if (!rawToken) return null;
  const session = await store.findSession(hashToken(rawToken));
  if (!session) return null;
  return await store.findUserById(session.userId);
}

function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const [salt, expectedHex] = storedHash.split(':');
    if (!salt || !expectedHex) {
      resolve(false);
      return;
    }
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        resolve(false);
        return;
      }
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (expectedBuf.length !== derivedKey.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(expectedBuf, derivedKey));
    });
  });
}

async function issueSessionToken(store: AppStore, userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  await store.createSession({
    tokenHash: hashToken(rawToken),
    userId,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return rawToken;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export async function resolveAuthenticatedUser(
  req: Request,
  store: AppStore
): Promise<{ user: StoredUser; tokenHash: string } | null> {
  const raw = extractBearerToken(req);
  if (!raw) return null;
  const tokenHash = hashToken(raw);
  const session = await store.findSession(tokenHash);
  if (!session) return null;
  const user = await store.findUserById(session.userId);
  if (!user) return null;
  return { user, tokenHash };
}

interface GoogleTokenInfo {
  sub?: string;
  aud?: string;
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  picture?: string;
  exp?: string;
}

async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId: string
): Promise<GoogleTokenInfo> {
  const res = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
  );
  if (!res.ok) {
    throw new Error('Google rejected this sign-in token. Please try again.');
  }
  const info = (await res.json()) as GoogleTokenInfo;
  if (info.aud !== expectedClientId) {
    throw new Error('Google sign-in token audience mismatch.');
  }
  const verified = info.email_verified === true || info.email_verified === 'true';
  if (!info.sub || !verified) {
    throw new Error('Google account email must be verified.');
  }
  if (info.exp && Number(info.exp) * 1000 < Date.now()) {
    throw new Error('Google sign-in token has expired.');
  }
  return info;
}

async function pickUniqueUsername(store: AppStore, base: string): Promise<string> {
  const cleaned = base
    .replace(/[^A-Za-z0-9_.\-]/g, '')
    .slice(0, 18);
  const root = cleaned.length >= 3 ? cleaned : `player${Math.floor(Math.random() * 900 + 100)}`;

  if (!(await store.findUserByUsername(root))) return root;
  for (let i = 0; i < 20; i++) {
    const candidate = `${root}${Math.floor(Math.random() * 9000 + 1000)}`.slice(0, 24);
    if (!(await store.findUserByUsername(candidate))) return candidate;
  }
  return `user_${Date.now().toString(36)}`;
}

export function createAuthAndDeckRouter(store: AppStore): Router {
  const router = Router();
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || null;

  router.get('/auth/config', (_req, res) => {
    const cfg: AuthConfig = {
      googleClientId,
      storageMode: store.mode,
    };
    res.json(cfg);
  });

  // Register with username + password
  router.post('/auth/register', async (req: Request, res: Response) => {
    if (isRateLimited(req.ip || 'unknown')) {
      res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
      return;
    }

    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const displayName = String(req.body?.displayName ?? '').trim() || username;

    if (!USERNAME_REGEX.test(username)) {
      res.status(400).json({
        error: 'Username must be 3–24 characters using letters, numbers, underscores, dots, or hyphens.',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }

    try {
      const existing = await store.findUserByUsername(username);
      if (existing) {
        res.status(409).json({ error: `Username "${username}" is already taken.` });
        return;
      }

      const passwordHash = await hashPassword(password);
      const user = await store.createUser({
        id: makeId('usr'),
        username,
        usernameLower: username.toLowerCase(),
        displayName: displayName.slice(0, 30),
        provider: 'local',
        passwordHash,
        createdAt: Date.now(),
      });

      const token = await issueSessionToken(store, user.id);
      res.status(201).json({ token, user: toPublicUser(user) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create account.',
      });
    }
  });

  // Login with username + password
  router.post('/auth/login', async (req: Request, res: Response) => {
    if (isRateLimited(req.ip || 'unknown')) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      return;
    }

    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    try {
      const user = await store.findUserByUsername(username);
      if (!user || !user.passwordHash) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      const token = await issueSessionToken(store, user.id);
      res.json({ token, user: toPublicUser(user) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Login failed.',
      });
    }
  });

  // Login / Sign up with Google Identity Services ID token
  router.post('/auth/google', async (req: Request, res: Response) => {
    if (!googleClientId) {
      res.status(503).json({
        error: 'Google login is not configured on this server yet (GOOGLE_CLIENT_ID env var is missing).',
      });
      return;
    }

    const credential = String(req.body?.credential ?? '').trim();
    if (!credential) {
      res.status(400).json({ error: 'Missing Google sign-in credential.' });
      return;
    }

    try {
      const info = await verifyGoogleIdToken(credential, googleClientId);
      const sub = info.sub!;
      let user = await store.findUserByGoogleSub(sub);

      if (!user) {
        const emailPrefix = info.email ? info.email.split('@')[0] : 'player';
        const username = await pickUniqueUsername(store, emailPrefix);
        user = await store.createUser({
          id: makeId('usr'),
          username,
          usernameLower: username.toLowerCase(),
          displayName: (info.name || username).slice(0, 30),
          email: info.email,
          avatarUrl: info.picture,
          provider: 'google',
          googleSub: sub,
          createdAt: Date.now(),
        });
      } else {
        user =
          (await store.updateUserProfile(user.id, {
            displayName: (info.name || user.displayName).slice(0, 30),
            avatarUrl: info.picture || user.avatarUrl,
            email: info.email || user.email,
          })) ?? user;
      }

      const token = await issueSessionToken(store, user.id);
      res.json({ token, user: toPublicUser(user) });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Google sign-in failed.',
      });
    }
  });

  router.get('/auth/me', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    res.json({ user: toPublicUser(auth.user) });
  });

  router.post('/auth/logout', async (req, res) => {
    const raw = extractBearerToken(req);
    if (raw) {
      await store.deleteSession(hashToken(raw));
    }
    res.json({ ok: true });
  });

  // Cloud-saved decks for authenticated user
  router.get('/decks', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to access cloud decks.' });
      return;
    }
    const decks = await store.listUserDecks(auth.user.id);
    res.json({ decks });
  });

  // Merge guest local decks into cloud account on sign-in, returning full merged deck list
  router.post('/decks/sync', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to sync decks.' });
      return;
    }
    const localDecks = Array.isArray(req.body?.decks) ? (req.body.decks as Deck[]) : [];
    const cloudDecks = await store.listUserDecks(auth.user.id);
    const cloudById = new Map(cloudDecks.map((d) => [d.id, d]));

    for (const local of localDecks) {
      if (!local || typeof local.id !== 'string' || !Array.isArray(local.cards)) continue;
      const existing = cloudById.get(local.id);
      if (!existing || (local.updatedAt || 0) > (existing.updatedAt || 0)) {
        await store.upsertUserDeck(auth.user.id, local);
      }
    }

    const merged = await store.listUserDecks(auth.user.id);
    res.json({ decks: merged });
  });

  router.put('/decks/:id', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to save decks.' });
      return;
    }
    const deck = req.body as Deck;
    if (!deck || typeof deck.name !== 'string' || !Array.isArray(deck.cards)) {
      res.status(400).json({ error: 'Invalid deck payload.' });
      return;
    }
    const normalized: Deck = {
      ...deck,
      id: req.params.id,
      updatedAt: deck.updatedAt || Date.now(),
    };
    await store.upsertUserDeck(auth.user.id, normalized);
    res.json({ deck: normalized });
  });

  router.delete('/decks/:id', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to delete decks.' });
      return;
    }
    await store.deleteUserDeck(auth.user.id, req.params.id);
    res.json({ ok: true });
  });

  return router;
}
