import React, { useEffect, useState, useCallback } from 'react';
import {
  Users,
  X,
  Sparkles,
  ArrowRight,
  AlertCircle,
  Play,
  RefreshCw,
  Globe,
  Lock,
} from 'lucide-react';
import type { Deck, OpenRoomSummary } from '@shared/types';
import { authHeaders } from '../../services/authClient';

interface RoomLobbyModalProps {
  decks: Deck[];
  defaultDeckId?: string | null;
  initialRoomCode?: string;
  initialPlayerName: string;
  errorMessage?: string | null;
  connecting?: boolean;
  onCreateRoom: (
    playerName: string,
    format: 'commander' | '1v1',
    deck?: Deck,
    isPublic?: boolean
  ) => void;
  onJoinRoom: (roomCode: string, playerName: string, deck?: Deck) => void;
  onPlaySolo: (deck: Deck, format: 'commander' | '1v1') => void;
  onClose: () => void;
}

export const RoomLobbyModal: React.FC<RoomLobbyModalProps> = ({
  decks,
  defaultDeckId,
  initialRoomCode = '',
  initialPlayerName,
  errorMessage,
  connecting = false,
  onCreateRoom,
  onJoinRoom,
  onPlaySolo,
  onClose,
}) => {
  const [mode, setMode] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [playerName, setPlayerName] = useState(initialPlayerName || 'Planeswalker');
  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase());
  const [format, setFormat] = useState<'commander' | '1v1'>('commander');
  const [isPublic, setIsPublic] = useState(true);
  const [selectedDeckId, setSelectedDeckId] = useState<string>(
    defaultDeckId ?? decks[0]?.id ?? ''
  );
  const [roomPreview, setRoomPreview] = useState<OpenRoomSummary | null>(null);
  const [openRooms, setOpenRooms] = useState<OpenRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const selectedDeck = decks.find((d) => d.id === selectedDeckId);

  const fetchOpenRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms', { headers: authHeaders() });
      if (res.ok) {
        const data = (await res.json()) as { rooms?: OpenRoomSummary[] };
        setOpenRooms(data.rooms ?? []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    void fetchOpenRooms();
  }, [fetchOpenRooms]);

  // Live preview when entering a room code
  useEffect(() => {
    const cleaned = roomCode.trim().toUpperCase();
    if (mode !== 'join' || cleaned.length < 4) {
      setRoomPreview(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(cleaned)}`, {
          headers: authHeaders(),
          signal: controller.signal,
        });
        if (res.ok) {
          setRoomPreview((await res.json()) as OpenRoomSummary);
        } else {
          setRoomPreview(null);
        }
      } catch {
        setRoomPreview(null);
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mode, roomCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = playerName.trim() || 'Planeswalker';
    if (mode === 'create') {
      onCreateRoom(safeName, format, selectedDeck, isPublic);
    } else if (roomCode.trim()) {
      onJoinRoom(roomCode.trim().toUpperCase(), safeName, selectedDeck);
    }
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-amber-500/15 p-2 text-amber-400">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100">Multiplayer Tables</h3>
              <p className="text-[11px] text-slate-400">
                2–8 Player Online Rooms · Share Link, Code, or Join Open Table
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {/* Mode Toggle */}
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs">
            <button
              type="button"
              onClick={() => setMode('create')}
              className={`rounded-lg py-2 font-bold transition ${
                mode === 'create'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Host New Room
            </button>
            <button
              type="button"
              onClick={() => setMode('join')}
              className={`rounded-lg py-2 font-bold transition ${
                mode === 'join'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Join Room ({openRooms.length} open)
            </button>
          </div>

          {errorMessage && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 p-2.5 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-300">Your Name</label>
              <input
                type="text"
                required
                maxLength={24}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="e.g. Chandra, Jace, Igor..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>

            {mode === 'join' ? (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-300">Room Code</label>
                  <input
                    type="text"
                    required
                    maxLength={8}
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="e.g. MANA42"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-base font-bold tracking-widest text-amber-300 uppercase focus:border-amber-500 focus:outline-none"
                  />
                  {roomPreview && (
                    <div className="mt-1.5 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-200">
                      Found room ({roomPreview.format === 'commander' ? 'Commander' : '1v1'}) ·{' '}
                      {roomPreview.playerCount}/{roomPreview.maxPlayers} seated:{' '}
                      {roomPreview.players.map((p) => p.name).join(', ')}
                    </div>
                  )}
                </div>

                {/* Live Open Tables List */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-bold text-slate-300 flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-emerald-400" />
                      Open Tables Right Now
                    </span>
                    <button
                      type="button"
                      onClick={() => void fetchOpenRooms()}
                      className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-amber-300"
                    >
                      <RefreshCw className={`h-3 w-3 ${loadingRooms ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>
                  {openRooms.length === 0 ? (
                    <p className="py-3 text-center text-[11px] text-slate-500">
                      No public tables open right now — create one or enter a private room code above.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {openRooms.map((rm) => (
                        <div
                          key={rm.roomCode}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-amber-300">
                                {rm.roomCode}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                {rm.format === 'commander' ? 'Commander 40' : '1v1 · 20'}
                              </span>
                              <span className="text-[11px] font-semibold text-emerald-300">
                                {rm.playerCount}/{rm.maxPlayers}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-[10px] text-slate-400">
                              Players: {rm.players.map((p) => p.name).join(', ')}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={connecting}
                            onClick={() =>
                              onJoinRoom(
                                rm.roomCode,
                                playerName.trim() || 'Planeswalker',
                                selectedDeck
                              )
                            }
                            className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                          >
                            Join
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1 block font-medium text-slate-300">Table Preset</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormat('commander')}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        format === 'commander'
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-bold">Commander / Pod</div>
                      <div className="text-[10px] opacity-80">40 Life · 2–8 players</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormat('1v1')}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        format === '1v1'
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-bold">1v1 / Standard</div>
                      <div className="text-[10px] opacity-80">20 Life · 2–8 players</div>
                    </button>
                  </div>
                </div>

                {/* Public vs Private Lobby visibility */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPublic(true)}
                    className={`flex items-center gap-2 rounded-xl border p-2 text-left transition ${
                      isPublic
                        ? 'border-emerald-400/70 bg-emerald-500/10 text-emerald-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400'
                    }`}
                  >
                    <Globe className="h-4 w-4 shrink-0" />
                    <div>
                      <div className="font-bold">Open Table</div>
                      <div className="text-[10px] opacity-80">Visible in Join Room list</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPublic(false)}
                    className={`flex items-center gap-2 rounded-xl border p-2 text-left transition ${
                      !isPublic
                        ? 'border-amber-400/70 bg-amber-500/10 text-amber-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400'
                    }`}
                  >
                    <Lock className="h-4 w-4 shrink-0" />
                    <div>
                      <div className="font-bold">Private Room</div>
                      <div className="text-[10px] opacity-80">Invite link / code only</div>
                    </div>
                  </button>
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block font-medium text-slate-300">
                Deck to Bring (optional — you can also pick/import at the table)
              </label>
              <select
                value={selectedDeckId}
                onChange={(e) => setSelectedDeckId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="">— Join empty / select deck at the table —</option>
                {decks.map((d) => {
                  const count = d.cards
                    .filter((c) => c.board !== 'sideboard')
                    .reduce((s, c) => s + c.quantity, 0);
                  return (
                    <option key={d.id} value={d.id}>
                      {d.name} ({count} cards)
                    </option>
                  );
                })}
              </select>
            </div>

            <button
              type="submit"
              disabled={connecting || (mode === 'join' && !roomCode.trim())}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400 disabled:opacity-45"
            >
              {connecting ? (
                'Connecting...'
              ) : mode === 'create' ? (
                <>
                  <Sparkles className="h-4 w-4" />
                  Create Online Room & Invite Players
                </>
              ) : (
                <>
                  <ArrowRight className="h-4 w-4" />
                  Join Table {roomCode || ''}
                </>
              )}
            </button>

            {selectedDeck && selectedDeck.cards.length > 0 && (
              <button
                type="button"
                onClick={() => onPlaySolo(selectedDeck, format)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                <Play className="h-3.5 w-3.5" />
                Or Play Solo (Goldfish "{selectedDeck.name}")
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
