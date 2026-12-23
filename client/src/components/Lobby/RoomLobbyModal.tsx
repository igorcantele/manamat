import React, { useEffect, useState } from 'react';
import { Users, X, Sparkles, ArrowRight, AlertCircle, Play } from 'lucide-react';
import type { Deck } from '@shared/types';

interface RoomLobbyModalProps {
  decks: Deck[];
  defaultDeckId?: string | null;
  initialRoomCode?: string;
  initialPlayerName: string;
  errorMessage?: string | null;
  connecting?: boolean;
  onCreateRoom: (playerName: string, format: 'commander' | '1v1', deck?: Deck) => void;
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
  const [selectedDeckId, setSelectedDeckId] = useState<string>(
    defaultDeckId ?? decks[0]?.id ?? ''
  );
  const [roomPreview, setRoomPreview] = useState<{
    format: string;
    playerCount: number;
    maxPlayers: number;
    players: Array<{ name: string }>;
  } | null>(null);

  const selectedDeck = decks.find((d) => d.id === selectedDeckId);

  // Live preview when entering a 6-character room code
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
          signal: controller.signal,
        });
        if (res.ok) {
          setRoomPreview(await res.json());
        } else {
          setRoomPreview(null);
        }
      } catch {
        setRoomPreview(null);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mode, roomCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = playerName.trim() || 'Planeswalker';
    if (mode === 'create') {
      onCreateRoom(safeName, format, selectedDeck);
    } else if (roomCode.trim()) {
      onJoinRoom(roomCode.trim().toUpperCase(), safeName, selectedDeck);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-amber-500/15 p-2 text-amber-400">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100">Play at a Table</h3>
              <p className="text-[11px] text-slate-400">
                2–4 Player Online Rooms · Manual Play (No Rules Engine)
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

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
            Join by Code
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
          ) : (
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
                  <div className="font-bold">Commander / EDH</div>
                  <div className="text-[10px] opacity-80">40 Life · Up to 4 players</div>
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
                  <div className="text-[10px] opacity-80">20 Life · Quick duel</div>
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-slate-300">
              Deck to Bring (optional — you can switch at the table)
            </label>
            <select
              value={selectedDeckId}
              onChange={(e) => setSelectedDeckId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 focus:border-amber-500 focus:outline-none"
            >
              <option value="">— Join empty / load deck later —</option>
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
                Create Room & Get Share Link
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
  );
};
