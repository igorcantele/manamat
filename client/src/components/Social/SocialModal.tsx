import React, { useEffect, useState } from 'react';
import {
  X,
  Users,
  UserPlus,
  Trophy,
  Check,
  Trash2,
  Send,
  Clock,
  Crown,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import type { AuthUser, FriendRecord, GameHistoryEntry } from '@shared/types';
import {
  fetchGameHistory,
  removeFriend,
  respondFriendRequest,
  sendFriendRequest,
  sendRoomInvite,
} from '../../services/authClient';

interface SocialModalProps {
  authUser: AuthUser;
  friends: FriendRecord[];
  activeRoomCode?: string | null;
  initialTab?: 'friends' | 'history';
  onRefreshSocial: () => void;
  onHostAndInviteFriend: (friendUserId: string) => void;
  onClose: () => void;
}

function formatDuration(startedAt: number, endedAt: number): string {
  const mins = Math.max(1, Math.round((endedAt - startedAt) / 60000));
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export const SocialModal: React.FC<SocialModalProps> = ({
  authUser,
  friends,
  activeRoomCode,
  initialTab = 'friends',
  onRefreshSocial,
  onHostAndInviteFriend,
  onClose,
}) => {
  const [tab, setTab] = useState<'friends' | 'history'>(initialTab);
  const [addUsername, setAddUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});

  const [history, setHistory] = useState<GameHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (tab !== 'history') return;
    setLoadingHistory(true);
    fetchGameHistory()
      .then(setHistory)
      .finally(() => setLoadingHistory(false));
  }, [tab]);

  const incoming = friends.filter((f) => f.status === 'incoming_pending');
  const accepted = friends
    .filter((f) => f.status === 'accepted')
    .sort((a, b) => Number(b.online) - Number(a.online));
  const outgoing = friends.filter((f) => f.status === 'outgoing_pending');

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addUsername.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await sendFriendRequest(addUsername.trim());
      setStatusMsg(res.message);
      setAddUsername('');
      onRefreshSocial();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send request.');
    } finally {
      setBusy(false);
    }
  };

  const handleRespond = async (userId: string, accept: boolean) => {
    setErrorMsg(null);
    try {
      await respondFriendRequest(userId, accept);
      onRefreshSocial();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to respond.');
    }
  };

  const handleRemove = async (userId: string) => {
    setErrorMsg(null);
    try {
      await removeFriend(userId);
      onRefreshSocial();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove friend.');
    }
  };

  const handleInviteToCurrentRoom = async (friendUserId: string) => {
    if (!activeRoomCode) return;
    setErrorMsg(null);
    try {
      await sendRoomInvite(friendUserId, activeRoomCode);
      setInvitedIds((prev) => ({ ...prev, [friendUserId]: true }));
      setTimeout(() => {
        setInvitedIds((prev) => ({ ...prev, [friendUserId]: false }));
      }, 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send invite.');
    }
  };

  // Match history stats for current user
  const totalGames = history.length;
  const wins = history.filter((g) =>
    g.players.some(
      (p) =>
        p.isWinner &&
        (p.userId === authUser.id ||
          p.name.toLowerCase() === authUser.displayName.toLowerCase() ||
          p.name.toLowerCase() === authUser.username.toLowerCase())
    )
  ).length;
  const winRate = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              {authUser.displayName}{' '}
              <span className="font-mono text-xs font-normal text-amber-300">
                @{authUser.username}
              </span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Share your username so friends can add and invite you directly in-app
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-slate-800 bg-slate-900/70 px-4 py-2 text-xs">
          <button
            type="button"
            onClick={() => setTab('friends')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
              tab === 'friends'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Friends ({accepted.length})
            {incoming.length > 0 && (
              <span className="rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">
                {incoming.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
              tab === 'history'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            Game History
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 text-xs">
          {errorMsg && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 p-2.5 text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}
          {statusMsg && (
            <div className="mb-3 rounded-lg border border-emerald-500/40 bg-emerald-950/40 p-2.5 text-emerald-200">
              {statusMsg}
            </div>
          )}

          {tab === 'friends' ? (
            <div className="space-y-4">
              {/* Add Friend Form */}
              <form onSubmit={(e) => void handleAddFriend(e)} className="flex gap-2">
                <div className="relative flex-1">
                  <UserPlus className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={addUsername}
                    onChange={(e) => setAddUsername(e.target.value)}
                    placeholder="Add friend by username (e.g. planeswalker42)..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pr-3 pl-9 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !addUsername.trim()}
                  className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
                >
                  Add Friend
                </button>
              </form>

              {/* Incoming Friend Requests */}
              {incoming.length > 0 && (
                <section className="space-y-2">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    Incoming Requests ({incoming.length})
                  </h4>
                  {incoming.map((f) => (
                    <div
                      key={f.userId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-950/15 px-3 py-2"
                    >
                      <div>
                        <div className="font-bold text-slate-100">{f.displayName}</div>
                        <div className="text-[11px] text-slate-400">@{f.username}</div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRespond(f.userId, true)}
                          className="flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRespond(f.userId, false)}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {/* Accepted Friends */}
              <section className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Friends ({accepted.length})
                </h4>
                {accepted.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-slate-500">
                    No friends added yet. Enter a friend's username above to add them and send 1-click table invites!
                  </div>
                ) : (
                  accepted.map((f) => (
                    <div
                      key={f.userId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          {f.avatarUrl ? (
                            <img
                              src={f.avatarUrl}
                              alt={f.displayName}
                              className="h-8 w-8 rounded-full object-cover"
                            />
                          ) : (
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 font-bold text-amber-300">
                              {f.displayName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <span
                            title={f.online ? 'Online now' : 'Offline'}
                            className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-slate-950 ${
                              f.online ? 'bg-emerald-400' : 'bg-slate-600'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-100">
                            {f.displayName}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            @{f.username} · {f.online ? 'Online' : 'Offline'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {activeRoomCode ? (
                          <button
                            type="button"
                            onClick={() => void handleInviteToCurrentRoom(f.userId)}
                            className="flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                          >
                            {invitedIds[f.userId] ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                Sent!
                              </>
                            ) : (
                              <>
                                <Send className="h-3 w-3" />
                                Invite
                              </>
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onHostAndInviteFriend(f.userId);
                              onClose();
                            }}
                            className="flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                          >
                            <Sparkles className="h-3 w-3" />
                            Host & Invite
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleRemove(f.userId)}
                          title="Remove friend"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-red-950/60 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>

              {/* Outgoing Requests */}
              {outgoing.length > 0 && (
                <section className="space-y-1.5">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Sent Requests ({outgoing.length})
                  </h4>
                  {outgoing.map((f) => (
                    <div
                      key={f.userId}
                      className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950 px-3 py-1.5 text-slate-400"
                    >
                      <span>
                        {f.displayName} (@{f.username}) — pending
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleRemove(f.userId)}
                        className="text-[11px] text-slate-500 hover:text-red-300"
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
                </section>
              )}
            </div>
          ) : (
            /* Match History Tab */
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-center">
                  <div className="text-xl font-extrabold text-slate-100">{totalGames}</div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    Games Played
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-center">
                  <div className="text-xl font-extrabold text-amber-300">{wins}</div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Wins</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-center">
                  <div className="text-xl font-extrabold text-emerald-300">{winRate}%</div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    Win Rate
                  </div>
                </div>
              </div>

              {loadingHistory ? (
                <div className="py-10 text-center text-slate-400">Loading match history...</div>
              ) : history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-slate-500">
                  No games saved yet. Click <strong>Save Game</strong> in the tabletop top bar at the end of a match to record results for everyone!
                </div>
              ) : (
                <div className="space-y-2.5">
                  {history.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                            {g.format === 'commander' ? 'Commander' : '1v1'}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {g.roomCode}
                          </span>
                          <span className="flex items-center gap-1 text-[11px] text-slate-400">
                            <Clock className="h-3 w-3" />
                            {formatDuration(g.startedAt, g.endedAt)} · {g.turns} turns
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500">
                          {new Date(g.endedAt).toLocaleString()}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {g.players.map((p, idx) => (
                          <div
                            key={`${g.id}-${idx}`}
                            className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
                              p.isWinner
                                ? 'border border-amber-500/40 bg-amber-500/10'
                                : 'bg-slate-950/70'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 font-bold text-slate-100">
                                {p.isWinner && (
                                  <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                                )}
                                <span className="truncate">{p.name}</span>
                              </div>
                              <div className="truncate text-[10px] text-slate-400">
                                {p.deckName || 'Custom / No Deck'}
                              </div>
                            </div>
                            <span className="ml-2 shrink-0 font-mono text-xs font-bold text-amber-300">
                              ♥ {p.finalLife}
                            </span>
                          </div>
                        ))}
                      </div>

                      {g.notes && (
                        <p className="text-[11px] italic text-slate-400">"{g.notes}"</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
