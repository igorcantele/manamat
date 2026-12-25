import type {
  AuthConfig,
  AuthUser,
  Deck,
  FriendRecord,
  GameHistoryEntry,
  GameHistoryPlayer,
  RoomInvite,
} from '@shared/types';

const AUTH_TOKEN_KEY = 'manamat_auth_token_v1';

export function getStoredAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  try {
    if (!token) localStorage.removeItem(AUTH_TOKEN_KEY);
    else localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // ignore
  }
}

export function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getStoredAuthToken();
  return {
    ...(extra ?? {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchAuthConfig(): Promise<AuthConfig> {
  try {
    const res = await fetch('/api/auth/config');
    if (!res.ok) return { googleClientId: null, storageMode: 'file' };
    return (await res.json()) as AuthConfig;
  } catch {
    return { googleClientId: null, storageMode: 'file' };
  }
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const token = getStoredAuthToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/auth/me', { headers: authHeaders() });
    if (!res.ok) {
      if (res.status === 401) setStoredAuthToken(null);
      return null;
    }
    const data = (await res.json()) as { user: AuthUser };
    return data.user;
  } catch {
    return null;
  }
}

export async function registerAccount(
  username: string,
  password: string,
  displayName?: string
): Promise<AuthUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, displayName }),
  });
  const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Could not create account.');
  }
  setStoredAuthToken(data.token);
  return data.user;
}

export async function loginAccount(username: string, password: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Invalid username or password.');
  }
  setStoredAuthToken(data.token);
  return data.user;
}

export async function loginWithGoogle(credential: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });
  const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Google sign-in failed.');
  }
  setStoredAuthToken(data.token);
  return data.user;
}

export async function logoutAccount(): Promise<void> {
  try {
    await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
  } catch {
    // ignore network errors on logout
  }
  setStoredAuthToken(null);
}

export async function syncCloudDecks(localDecks: Deck[]): Promise<Deck[]> {
  const res = await fetch('/api/decks/sync', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ decks: localDecks }),
  });
  if (!res.ok) throw new Error('Failed to sync cloud decks');
  const data = (await res.json()) as { decks: Deck[] };
  return data.decks;
}

export async function saveCloudDeck(deck: Deck): Promise<void> {
  if (!getStoredAuthToken()) return;
  try {
    await fetch(`/api/decks/${encodeURIComponent(deck.id)}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(deck),
    });
  } catch {
    // local copy remains safe in localStorage
  }
}

export async function deleteCloudDeck(deckId: string): Promise<void> {
  if (!getStoredAuthToken()) return;
  try {
    await fetch(`/api/decks/${encodeURIComponent(deckId)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
  } catch {
    // ignore
  }
}

export async function pollSocialState(): Promise<{
  friends: FriendRecord[];
  invites: RoomInvite[];
}> {
  const res = await fetch('/api/social/poll', { headers: authHeaders() });
  if (!res.ok) throw new Error('Social poll failed');
  return (await res.json()) as { friends: FriendRecord[]; invites: RoomInvite[] };
}

export async function sendFriendRequest(username: string): Promise<{ message: string }> {
  const res = await fetch('/api/friends/request', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ username }),
  });
  const data = (await res.json()) as { message?: string; error?: string };
  if (!res.ok) throw new Error(data.error || 'Could not send friend request.');
  return { message: data.message || 'Friend request sent!' };
}

export async function respondFriendRequest(userId: string, accept: boolean): Promise<void> {
  const res = await fetch('/api/friends/respond', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ userId, accept }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Could not update friend request.');
  }
}

export async function removeFriend(userId: string): Promise<void> {
  const res = await fetch(`/api/friends/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Could not remove friend.');
}

export async function sendRoomInvite(toUserId: string, roomCode: string): Promise<RoomInvite> {
  const res = await fetch('/api/invites', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ toUserId, roomCode }),
  });
  const data = (await res.json()) as { invite?: RoomInvite; error?: string };
  if (!res.ok || !data.invite) {
    throw new Error(data.error || 'Could not send invite.');
  }
  return data.invite;
}

export async function dismissRoomInvite(inviteId: string): Promise<void> {
  try {
    await fetch(`/api/invites/${encodeURIComponent(inviteId)}/dismiss`, {
      method: 'POST',
      headers: authHeaders(),
    });
  } catch {
    // ignore
  }
}

export async function fetchGameHistory(): Promise<GameHistoryEntry[]> {
  const res = await fetch('/api/history', { headers: authHeaders() });
  if (!res.ok) return [];
  const data = (await res.json()) as { history?: GameHistoryEntry[] };
  return data.history ?? [];
}

export async function saveGameToHistory(payload: {
  roomCode: string;
  format: 'commander' | '1v1';
  turns: number;
  players: GameHistoryPlayer[];
  winnerName?: string;
  notes?: string;
}): Promise<GameHistoryEntry> {
  const res = await fetch('/api/history', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { entry?: GameHistoryEntry; error?: string };
  if (!res.ok || !data.entry) {
    throw new Error(data.error || 'Could not save game history.');
  }
  return data.entry;
}
