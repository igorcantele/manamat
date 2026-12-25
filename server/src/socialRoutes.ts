import { Router } from 'express';
import {
  makeId,
  type FriendRecord,
  type GameHistoryEntry,
  type GameHistoryPlayer,
  type RoomInvite,
} from '../../shared/src/index.js';
import type { AppStore } from './store.js';
import type { RoomManager } from './roomManager.js';
import { resolveAuthenticatedUser } from './authRoutes.js';

const ONLINE_WINDOW_MS = 40_000;
const INVITE_TTL_MS = 15 * 60 * 1000;

export function createSocialRouter(store: AppStore, roomManager: RoomManager): Router {
  const router = Router();
  const lastSeenByUserId = new Map<string, number>();
  const invitesByRecipient = new Map<string, RoomInvite[]>();

  function isOnline(userId: string): boolean {
    const seen = lastSeenByUserId.get(userId) ?? 0;
    if (Date.now() - seen <= ONLINE_WINDOW_MS) return true;
    return roomManager.isUserCurrentlyInAnyRoom(userId);
  }

  function getActiveInvitesFor(userId: string): RoomInvite[] {
    const now = Date.now();
    const raw = invitesByRecipient.get(userId) ?? [];
    const active = raw.filter(
      (inv) =>
        now - inv.createdAt < INVITE_TTL_MS &&
        Boolean(roomManager.getRoomSummary(inv.roomCode))
    );
    invitesByRecipient.set(userId, active);
    return active;
  }

  // Heartbeat + live social state (friends with online status + live in-app room invites)
  router.get('/social/poll', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }

    lastSeenByUserId.set(auth.user.id, Date.now());
    const rawFriends = await store.listFriendships(auth.user.id);
    const friends: FriendRecord[] = rawFriends.map((f) => ({
      userId: f.user.id,
      username: f.user.username,
      displayName: f.user.displayName,
      avatarUrl: f.user.avatarUrl,
      status: f.status,
      online: f.status === 'accepted' && isOnline(f.user.id),
      createdAt: f.createdAt,
    }));

    const invites = getActiveInvitesFor(auth.user.id);
    res.json({ friends, invites });
  });

  // Send friend request by username
  router.post('/friends/request', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to add friends.' });
      return;
    }
    const targetUsername = String(req.body?.username ?? '').trim().replace(/^@/, '');
    if (!targetUsername) {
      res.status(400).json({ error: 'Enter a username to add.' });
      return;
    }

    const target = await store.findUserByUsername(targetUsername);
    if (!target) {
      res.status(404).json({ error: `No account found with username "${targetUsername}".` });
      return;
    }
    if (target.id === auth.user.id) {
      res.status(400).json({ error: 'You cannot add yourself as a friend.' });
      return;
    }

    const status = await store.requestFriendship(auth.user.id, target.id);
    res.json({
      status,
      message:
        status === 'accepted'
          ? `You and ${target.displayName} are now friends!`
          : `Friend request sent to ${target.displayName} (@${target.username}).`,
    });
  });

  // Accept or decline an incoming friend request
  router.post('/friends/respond', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const requesterId = String(req.body?.userId ?? '').trim();
    const accept = Boolean(req.body?.accept);
    if (!requesterId) {
      res.status(400).json({ error: 'Missing requester userId.' });
      return;
    }

    const ok = await store.respondFriendship(auth.user.id, requesterId, accept);
    if (!ok) {
      res.status(404).json({ error: 'Friend request not found.' });
      return;
    }
    res.json({ ok: true, accepted: accept });
  });

  // Remove a friend or cancel a pending request
  router.delete('/friends/:userId', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    await store.removeFriendship(auth.user.id, req.params.userId);
    res.json({ ok: true });
  });

  // Send an in-app table invite to a friend
  router.post('/invites', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to invite friends.' });
      return;
    }
    const toUserId = String(req.body?.toUserId ?? '').trim();
    const roomCode = String(req.body?.roomCode ?? '').trim().toUpperCase();
    if (!toUserId || !roomCode) {
      res.status(400).json({ error: 'Missing friend or room code.' });
      return;
    }

    const friends = await store.areFriends(auth.user.id, toUserId);
    if (!friends) {
      res.status(403).json({ error: 'You can only send in-app invites to accepted friends.' });
      return;
    }

    const summary = roomManager.getRoomSummary(roomCode);
    if (!summary) {
      res.status(404).json({ error: `Room "${roomCode}" is no longer active.` });
      return;
    }

    const invite: RoomInvite = {
      id: makeId('inv'),
      fromUserId: auth.user.id,
      fromUsername: auth.user.username,
      fromDisplayName: auth.user.displayName,
      toUserId,
      roomCode: summary.roomCode,
      format: summary.format,
      createdAt: Date.now(),
    };

    const existing = getActiveInvitesFor(toUserId).filter(
      (i) => !(i.fromUserId === auth.user.id && i.roomCode === summary.roomCode)
    );
    existing.unshift(invite);
    invitesByRecipient.set(toUserId, existing.slice(0, 15));

    res.status(201).json({ invite });
  });

  // Dismiss / decline an in-app invite
  router.post('/invites/:id/dismiss', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const list = invitesByRecipient.get(auth.user.id) ?? [];
    invitesByRecipient.set(
      auth.user.id,
      list.filter((i) => i.id !== req.params.id)
    );
    res.json({ ok: true });
  });

  // List game history for the signed-in account
  router.get('/history', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to view game history.' });
      return;
    }
    const history = await store.listGameHistory(auth.user.id, 60);
    res.json({ history });
  });

  // Record a finished game to match history (saves to EVERY logged-in player seated in that room!)
  router.post('/history', async (req, res) => {
    const auth = await resolveAuthenticatedUser(req, store);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to save game history.' });
      return;
    }

    const roomCode = String(req.body?.roomCode ?? 'SOLO').trim().toUpperCase();
    const winnerName = String(req.body?.winnerName ?? '').trim() || undefined;
    const notes = String(req.body?.notes ?? '').trim().slice(0, 200) || undefined;

    const liveRoom = roomCode !== 'SOLO' ? roomManager.getRoomForHistory(roomCode) : null;
    const now = Date.now();

    let players: GameHistoryPlayer[];
    let format: 'commander' | '1v1';
    let turns: number;
    let startedAt: number;
    const participantUserIds: string[] = [auth.user.id];

    if (liveRoom) {
      format = liveRoom.format;
      turns = liveRoom.turns;
      startedAt = liveRoom.startedAt;
      players = liveRoom.players.map((p) => {
        if (p.userId) participantUserIds.push(p.userId);
        return {
          userId: p.userId,
          name: p.name,
          deckName: p.deckName,
          finalLife: p.finalLife,
          isWinner: Boolean(winnerName && p.name.toLowerCase() === winnerName.toLowerCase()),
        };
      });
    } else {
      format = req.body?.format === '1v1' ? '1v1' : 'commander';
      turns = Math.max(1, Number(req.body?.turns) || 1);
      startedAt = Number(req.body?.startedAt) || now;
      const incoming = Array.isArray(req.body?.players)
        ? (req.body.players as GameHistoryPlayer[])
        : [];
      players = incoming.map((p) => ({
        userId: p.userId,
        name: String(p.name || 'Player'),
        deckName: p.deckName,
        finalLife: Number(p.finalLife) || 0,
        isWinner: Boolean(
          p.isWinner || (winnerName && String(p.name).toLowerCase() === winnerName.toLowerCase())
        ),
      }));
    }

    const entry: GameHistoryEntry = {
      id: makeId('game'),
      roomCode,
      format,
      startedAt,
      endedAt: now,
      turns,
      players,
      winnerName,
      notes,
    };

    await store.saveGameHistory(participantUserIds, entry);

    if (liveRoom) {
      roomManager.appendSystemLog(
        roomCode,
        `${auth.user.displayName} saved this game to match history${winnerName ? ` (Winner: ${winnerName})` : ''}.`
      );
    }

    res.status(201).json({ entry });
  });

  return router;
}
