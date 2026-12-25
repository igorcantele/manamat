import React, { useEffect, useState } from 'react';
import {
  X,
  Search,
  Sparkles,
  Plus,
  Minus,
  Shuffle,
  Dices,
  Coins,
  Crown,
  Shield,
  Flame,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  FolderOpen,
  Package,
  Link2,
} from 'lucide-react';
import type {
  CardDefinition,
  CardInstance,
  Deck,
  PlayerState,
  ScryDisposition,
  TableAction,
  ZoneName,
} from '@shared/types';
import { makeId } from '@shared/tableEngine';
import { fetchScryfallCardById, searchScryfallTokens } from '../../services/scryfall';
import { PreconBrowserPanel } from '../DeckBuilder/PreconBrowserPanel';
import { ImportDeckPanel } from '../DeckBuilder/ImportDeckPanel';

/* -------------------------------------------------------------------------- */
/*  1. Token Creator Modal (Scryfall Official Tokens + Custom Token Maker)    */
/* -------------------------------------------------------------------------- */
export const TokenModal: React.FC<{
  player: PlayerState;
  onSpawn: (card: CardDefinition, count: number) => void;
  onClose: () => void;
}> = ({ player, onSpawn, onClose }) => {
  const [tab, setTab] = useState<'scryfall' | 'custom'>('scryfall');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CardDefinition[]>([]);
  const [suggestedTokens, setSuggestedTokens] = useState<CardDefinition[]>([]);
  const [loading, setLoading] = useState(false);
  const [count, setCount] = useState(1);

  // Custom token fields
  const [customName, setCustomName] = useState('Treasure');
  const [customType, setCustomType] = useState('Token Artifact — Treasure');
  const [customPT, setCustomPT] = useState('');
  const [customText, setCustomText] = useState('{T}, Sacrifice this artifact: Add one mana of any color.');

  // Load related tokens referenced by cards in the player's current deck
  useEffect(() => {
    const allCards = [
      ...player.battlefield,
      ...player.hand,
      ...player.library,
      ...player.graveyard,
      ...player.command,
    ];
    const seen = new Map<string, string>();
    for (const inst of allCards) {
      for (const tok of inst.card.relatedTokens ?? []) {
        if (!seen.has(tok.id)) seen.set(tok.id, tok.name);
      }
    }
    const ids = Array.from(seen.keys()).slice(0, 8);
    if (ids.length === 0) return;

    let cancelled = false;
    (async () => {
      const fetched: CardDefinition[] = [];
      for (const id of ids) {
        try {
          const card = await fetchScryfallCardById(id);
          if (card && !cancelled) fetched.push(card);
        } catch {
          // ignore
        }
      }
      if (!cancelled) setSuggestedTokens(fetched);
    })();
    return () => {
      cancelled = true;
    };
  }, [player]);

  // Search Scryfall tokens
  useEffect(() => {
    if (tab !== 'scryfall') return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const list = await searchScryfallTokens(query || 'soldier OR treasure OR zombie OR spirit OR goblin OR elf', controller.signal);
        if (!controller.signal.aborted) setResults(list);
      } catch {
        // ignore
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, tab]);

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const [power, toughness] = customPT.includes('/')
      ? customPT.split('/').map((s) => s.trim())
      : [undefined, undefined];
    const tokenCard: CardDefinition = {
      id: makeId('custom-tok'),
      name: customName.trim() || 'Token',
      manaCost: '',
      cmc: 0,
      typeLine: customType.trim() || 'Token',
      oracleText: customText.trim(),
      colors: [],
      colorIdentity: [],
      power,
      toughness,
      imageUrl: '',
      isToken: true,
    };
    onSpawn(tokenCard, count);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <Sparkles className="h-4 w-4 text-amber-400" />
            Spawn Tokens onto Battlefield
          </h3>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400">Qty:</span>
              <button
                type="button"
                onClick={() => setCount((c) => Math.max(1, c - 1))}
                className="rounded bg-slate-800 p-1 hover:bg-slate-700"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="w-6 text-center font-bold text-amber-300">{count}</span>
              <button
                type="button"
                onClick={() => setCount((c) => Math.min(20, c + 1))}
                className="rounded bg-slate-800 p-1 hover:bg-slate-700"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex gap-1 border-b border-slate-800 bg-slate-900/60 px-4 py-2">
          <button
            type="button"
            onClick={() => setTab('scryfall')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === 'scryfall' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Official MTG Tokens (Scryfall)
          </button>
          <button
            type="button"
            onClick={() => setTab('custom')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === 'custom' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Create Custom Token
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'scryfall' ? (
            <div className="space-y-4">
              {suggestedTokens.length > 0 && (
                <div>
                  <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    Suggested For Your Deck
                  </h4>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {suggestedTokens.map((tok) => (
                      <button
                        key={tok.id}
                        type="button"
                        onClick={() => {
                          onSpawn(tok, count);
                          onClose();
                        }}
                        className="group w-24 shrink-0 rounded-lg border border-amber-500/40 bg-slate-900 p-1 hover:border-amber-400"
                      >
                        <img
                          src={tok.imageUrl}
                          alt={tok.name}
                          className="aspect-[63/88] w-full rounded object-cover"
                        />
                        <div className="mt-1 truncate text-center text-[10px] font-semibold text-slate-200">
                          {tok.name}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search tokens (e.g. Treasure, Zombie, 1/1 Soldier, Food, Clue, Dragon)..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pr-9 pl-9 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
                {loading && (
                  <RefreshCw className="absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-amber-400" />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                {results.map((tok) => (
                  <button
                    key={tok.id}
                    type="button"
                    onClick={() => {
                      onSpawn(tok, count);
                      onClose();
                    }}
                    className="group flex flex-col items-center rounded-xl border border-slate-800 bg-slate-900/70 p-1.5 transition hover:border-amber-400"
                  >
                    <img
                      src={tok.imageUrl}
                      alt={tok.name}
                      loading="lazy"
                      className="aspect-[63/88] w-full rounded-[5%] object-cover"
                    />
                    <span className="mt-1 w-full truncate text-center text-[10px] font-medium text-slate-300">
                      {tok.name}
                      {tok.power ? ` (${tok.power}/${tok.toughness})` : ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreateCustom} className="space-y-3 max-w-md mx-auto">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { n: 'Treasure', t: 'Token Artifact — Treasure', pt: '', txt: '{T}, Sacrifice: Add one mana of any color.' },
                  { n: 'Soldier', t: 'Token Creature — Soldier', pt: '1/1', txt: '' },
                  { n: 'Zombie', t: 'Token Creature — Zombie', pt: '2/2', txt: '' },
                  { n: 'Dragon', t: 'Token Creature — Dragon', pt: '5/5', txt: 'Flying' },
                  { n: 'Clue', t: 'Token Artifact — Clue', pt: '', txt: '{2}, Sacrifice: Draw a card.' },
                  { n: 'Food', t: 'Token Artifact — Food', pt: '', txt: '{2}, {T}, Sacrifice: Gain 3 life.' },
                ].map((preset) => (
                  <button
                    key={preset.n}
                    type="button"
                    onClick={() => {
                      setCustomName(preset.n);
                      setCustomType(preset.t);
                      setCustomPT(preset.pt);
                      setCustomText(preset.txt);
                    }}
                    className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-400"
                  >
                    {preset.n} {preset.pt}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="mb-1 block text-[11px] text-slate-400">Token Name</label>
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">P / T</label>
                  <input
                    type="text"
                    value={customPT}
                    onChange={(e) => setCustomPT(e.target.value)}
                    placeholder="e.g. 2/2"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Type Line</label>
                <input
                  type="text"
                  value={customType}
                  onChange={(e) => setCustomType(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Abilities / Notes</label>
                <textarea
                  rows={3}
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-amber-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                Spawn {count}× {customName || 'Token'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  2. Zone Browser Modal (Graveyard / Exile / Private Library Search)        */
/* -------------------------------------------------------------------------- */
export const ZoneBrowserModal: React.FC<{
  title: string;
  zone: ZoneName;
  cards: CardInstance[];
  canAct: boolean;
  onAction: (action: TableAction) => void;
  onHoverCard: (card: CardDefinition) => void;
  onClose: () => void;
}> = ({ title, zone, cards, canAct, onAction, onHoverCard, onClose }) => {
  const [filter, setFilter] = useState('');

  const filtered = cards.filter((c) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      c.card.name.toLowerCase().includes(q) ||
      c.card.typeLine.toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <h3 className="text-sm font-bold text-slate-100">
            {title} ({cards.length})
          </h3>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter by name or type..."
                className="rounded-lg border border-slate-700 bg-slate-900 py-1.5 pr-2.5 pl-8 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>
            {zone === 'library' && canAct && (
              <button
                type="button"
                onClick={() => {
                  onAction({ type: 'SHUFFLE_LIBRARY' });
                  onClose();
                }}
                className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <Shuffle className="h-3.5 w-3.5" />
                Close & Shuffle
              </button>
            )}
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No cards in this zone.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              {filtered.map((inst) => (
                <div
                  key={inst.instanceId}
                  onMouseEnter={() => onHoverCard(inst.card)}
                  className="flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-900/60 p-1.5"
                >
                  {inst.card.imageUrl ? (
                    <img
                      src={inst.card.imageUrl}
                      alt={inst.card.name}
                      loading="lazy"
                      className="aspect-[63/88] w-full rounded-[5%] object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[63/88] items-center justify-center rounded bg-slate-800 p-2 text-center text-[11px] font-bold text-amber-200">
                      {inst.card.name}
                    </div>
                  )}
                  <div className="truncate text-[11px] font-semibold text-slate-200">
                    {inst.card.name}
                  </div>
                  {canAct && (
                    <div className="grid grid-cols-2 gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() =>
                          onAction({
                            type: 'MOVE_CARD',
                            instanceId: inst.instanceId,
                            toZone: 'hand',
                          })
                        }
                        className="rounded bg-emerald-600/90 py-1 font-semibold text-white hover:bg-emerald-500"
                      >
                        Hand
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onAction({
                            type: 'MOVE_CARD',
                            instanceId: inst.instanceId,
                            toZone: 'battlefield',
                          })
                        }
                        className="rounded bg-amber-500 py-1 font-bold text-slate-950 hover:bg-amber-400"
                      >
                        Play
                      </button>
                      {zone !== 'graveyard' && (
                        <button
                          type="button"
                          onClick={() =>
                            onAction({
                              type: 'MOVE_CARD',
                              instanceId: inst.instanceId,
                              toZone: 'graveyard',
                            })
                          }
                          className="rounded bg-slate-800 py-1 text-slate-300 hover:bg-slate-700"
                        >
                          Grave
                        </button>
                      )}
                      {zone !== 'exile' && (
                        <button
                          type="button"
                          onClick={() =>
                            onAction({
                              type: 'MOVE_CARD',
                              instanceId: inst.instanceId,
                              toZone: 'exile',
                            })
                          }
                          className="rounded bg-slate-800 py-1 text-slate-300 hover:bg-slate-700"
                        >
                          Exile
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onAction({
                            type: 'MOVE_CARD',
                            instanceId: inst.instanceId,
                            toZone: 'library',
                            position: 'top',
                          })
                        }
                        className="col-span-2 rounded bg-slate-800 py-1 text-slate-300 hover:bg-slate-700"
                      >
                        Top of Library
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  3. Scry / Peek Top N Modal                                                */
/* -------------------------------------------------------------------------- */
export const ScryPeekModal: React.FC<{
  cards: CardInstance[];
  onApply: (dispositions: ScryDisposition[]) => void;
  onClose: () => void;
}> = ({ cards, onApply, onClose }) => {
  const [items, setItems] = useState<
    Array<{ card: CardInstance; destination: ScryDisposition['destination'] }>
  >(() => cards.map((card) => ({ card, destination: 'top' })));

  const moveOrder = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setItems(copy);
  };

  const setDest = (instanceId: string, destination: ScryDisposition['destination']) => {
    setItems((prev) =>
      prev.map((it) =>
        it.card.instanceId === instanceId ? { ...it, destination } : it
      )
    );
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-amber-300">
              Scry / Peek Top {cards.length} Cards (Private)
            </h3>
            <p className="text-[11px] text-slate-400">
              Choose where each card goes. Cards set to "Top" stay on top in the order shown (left/top = very top card).
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {items.map((item, idx) => (
              <div
                key={item.card.instanceId}
                className="flex gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 p-2.5"
              >
                <img
                  src={item.card.card.imageUrl}
                  alt={item.card.card.name}
                  className="h-32 w-24 shrink-0 rounded-[5%] object-cover shadow"
                />
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-amber-400">#{idx + 1}</span>
                      <div className="flex gap-0.5">
                        <button
                          type="button"
                          onClick={() => moveOrder(idx, -1)}
                          disabled={idx === 0}
                          className="rounded bg-slate-800 p-0.5 text-slate-300 hover:bg-slate-700 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveOrder(idx, 1)}
                          disabled={idx === items.length - 1}
                          className="rounded bg-slate-800 p-0.5 text-slate-300 hover:bg-slate-700 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-0.5 truncate text-xs font-bold text-slate-100">
                      {item.card.card.name}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1 text-[10px]">
                    {(
                      [
                        ['top', 'Top'],
                        ['bottom', 'Bottom'],
                        ['hand', 'Hand'],
                        ['battlefield', 'Play'],
                        ['graveyard', 'Grave'],
                        ['exile', 'Exile'],
                      ] as const
                    ).map(([dest, label]) => (
                      <button
                        key={dest}
                        type="button"
                        onClick={() => setDest(item.card.instanceId, dest)}
                        className={`rounded py-1 font-semibold transition ${
                          item.destination === dest
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 bg-slate-900/70 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(
                items.map((it) => ({
                  instanceId: it.card.instanceId,
                  destination: it.destination,
                }))
              );
              onClose();
            }}
            className="rounded-lg bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            Confirm Order & Destinations
          </button>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  4. Dice & Coin Modal                                                      */
/* -------------------------------------------------------------------------- */
export const DiceModal: React.FC<{
  onAction: (action: TableAction) => void;
  onClose: () => void;
}> = ({ onAction, onClose }) => {
  const [diceCount, setDiceCount] = useState(1);

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <Dices className="h-4 w-4 text-amber-400" />
            Dice & Coin Tools
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs">
            <span className="text-slate-300">Number of dice / coins:</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDiceCount((c) => Math.max(1, c - 1))}
                className="rounded bg-slate-800 p-1 hover:bg-slate-700"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-6 text-center font-bold text-amber-300">{diceCount}</span>
              <button
                type="button"
                onClick={() => setDiceCount((c) => Math.min(10, c + 1))}
                className="rounded bg-slate-800 p-1 hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[4, 6, 8, 10, 12, 20].map((sides) => (
              <button
                key={sides}
                type="button"
                onClick={() => {
                  onAction({ type: 'ROLL_DICE', sides, count: diceCount });
                  onClose();
                }}
                className="rounded-xl border border-slate-700 bg-slate-900 py-3 text-sm font-bold text-slate-100 transition hover:border-amber-400 hover:bg-amber-500/15 hover:text-amber-300"
              >
                {diceCount}d{sides}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onAction({ type: 'FLIP_COIN', count: diceCount });
                onClose();
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <Coins className="h-4 w-4" />
              Flip {diceCount === 1 ? 'Coin' : `${diceCount} Coins`}
            </button>
            <button
              type="button"
              onClick={() => {
                onAction({ type: 'ROLL_HIGH_FIRST' });
                onClose();
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 py-2.5 text-xs font-bold text-sky-300 hover:bg-sky-500/25"
            >
              <Crown className="h-4 w-4" />
              High Roll (1st Player)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  5. Player Counters & Commander Damage Modal                               */
/* -------------------------------------------------------------------------- */
export const CountersModal: React.FC<{
  players: PlayerState[];
  myPlayer: PlayerState;
  onAction: (action: TableAction) => void;
  onClose: () => void;
}> = ({ players, myPlayer, onAction, onClose }) => {
  const [deductLife, setDeductLife] = useState(true);

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-950 p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <Shield className="h-4 w-4 text-amber-400" />
            Player Counters & Commander Damage
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 text-xs">
          {/* Monarch & Initiative */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onAction({ type: 'TOGGLE_PLAYER_BADGE', badge: 'monarch' })}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2 font-bold transition ${
                myPlayer.monarch
                  ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
              }`}
            >
              <Crown className="h-4 w-4" />
              {myPlayer.monarch ? 'You are the Monarch' : 'Claim Monarch'}
            </button>
            <button
              type="button"
              onClick={() => onAction({ type: 'TOGGLE_PLAYER_BADGE', badge: 'initiative' })}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2 font-bold transition ${
                myPlayer.initiative
                  ? 'border-purple-400 bg-purple-500/20 text-purple-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
              }`}
            >
              <Flame className="h-4 w-4" />
              {myPlayer.initiative ? 'You have Initiative' : 'Take Initiative'}
            </button>
          </div>

          {/* Player Counters */}
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['poison', 'Poison', 'text-emerald-400'],
                ['energy', 'Energy', 'text-sky-400'],
                ['experience', 'Experience', 'text-purple-400'],
                ['storm', 'Storm Count', 'text-orange-400'],
                ['commanderTax', 'Commander Tax (+2)', 'text-amber-400'],
              ] as const
            ).map(([stat, label, colorClass]) => (
              <div
                key={stat}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2"
              >
                <span className={`font-semibold ${colorClass}`}>{label}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onAction({
                        type: 'UPDATE_PLAYER_STAT',
                        stat,
                        delta: stat === 'commanderTax' ? -2 : -1,
                      })
                    }
                    className="rounded bg-slate-800 p-1 hover:bg-slate-700"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-6 text-center font-bold text-slate-100">
                    {myPlayer[stat]}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onAction({
                        type: 'UPDATE_PLAYER_STAT',
                        stat,
                        delta: stat === 'commanderTax' ? 2 : 1,
                      })
                    }
                    className="rounded bg-slate-800 p-1 hover:bg-slate-700"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Commander Damage Tracker */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-amber-300">
                Commander Damage Taken by {myPlayer.name}
              </h4>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deductLife}
                  onChange={(e) => setDeductLife(e.target.checked)}
                  className="accent-amber-500"
                />
                Also adjust life
              </label>
            </div>
            <div className="space-y-1.5">
              {players.map((p) => {
                const dmg = myPlayer.commanderDamage[p.id] ?? 0;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg bg-slate-950/70 px-3 py-1.5"
                  >
                    <span className="flex items-center gap-2 font-medium text-slate-200">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: p.color }}
                      />
                      From {p.name} {p.id === myPlayer.id ? '(Own)' : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onAction({
                            type: 'UPDATE_COMMANDER_DAMAGE',
                            targetPlayerId: myPlayer.id,
                            fromPlayerId: p.id,
                            delta: -1,
                            alsoAdjustLife: deductLife,
                          })
                        }
                        className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700"
                      >
                        -1
                      </button>
                      <span
                        className={`w-8 text-center font-mono text-sm font-bold ${
                          dmg >= 21 ? 'text-red-400' : 'text-slate-100'
                        }`}
                      >
                        {dmg}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onAction({
                            type: 'UPDATE_COMMANDER_DAMAGE',
                            targetPlayerId: myPlayer.id,
                            fromPlayerId: p.id,
                            delta: 1,
                            alsoAdjustLife: deductLife,
                          })
                        }
                        className="rounded bg-red-600/80 px-2 py-0.5 font-bold text-white hover:bg-red-500"
                      >
                        +1
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  6. Load / Pick / Import Deck Modal (works right inside an active room!)   */
/* -------------------------------------------------------------------------- */
export type LoadDeckTab = 'saved' | 'precons' | 'import';

export const LoadDeckModal: React.FC<{
  decks: Deck[];
  initialTab?: LoadDeckTab;
  onSelect: (deck: Deck, resetLife: boolean, drawSeven: boolean) => void;
  onSaveDeck: (deck: Deck) => void;
  onClose: () => void;
}> = ({ decks, initialTab, onSelect, onSaveDeck, onClose }) => {
  const [tab, setTab] = useState<LoadDeckTab>(
    initialTab ?? (decks.length > 0 ? 'saved' : 'precons')
  );
  const [resetLife, setResetLife] = useState(true);
  const [drawSeven, setDrawSeven] = useState(true);

  const handleImportedDeck = (deck: Deck) => {
    onSaveDeck(deck);
    onSelect(deck, resetLife, drawSeven);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Load or Import a Deck Into Your Seat
            </h3>
            <p className="text-[11px] text-slate-400">
              Pick a saved deck, search official precons (e.g. Éowyn), or import a URL/decklist without leaving your table.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs + Load Options */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/70 px-4 py-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setTab('saved')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'saved'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              My Decks ({decks.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('precons')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'precons'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              Official Precons
            </button>
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'import'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              Import URL / Paste List
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={drawSeven}
                onChange={(e) => setDrawSeven(e.target.checked)}
                className="accent-amber-500"
              />
              Draw 7
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={resetLife}
                onChange={(e) => setResetLife(e.target.checked)}
                className="accent-amber-500"
              />
              Reset life
            </label>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'saved' && (
            <div className="space-y-2">
              {decks.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-800 py-12 text-center">
                  <p className="text-xs text-slate-400">
                    You don't have any saved decks in this browser yet.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTab('precons')}
                      className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      <Package className="h-3.5 w-3.5" />
                      Pick an Official Precon
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('import')}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Import URL / Paste List
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {decks.map((d) => {
                    const count = d.cards
                      .filter((c) => c.board !== 'sideboard')
                      .reduce((s, c) => s + c.quantity, 0);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        disabled={count === 0}
                        onClick={() => {
                          onSelect(d, resetLife, drawSeven);
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-left transition hover:border-amber-500/60 hover:bg-slate-900 disabled:opacity-40"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {d.coverImageUrl ? (
                            <img
                              src={d.coverImageUrl}
                              alt={d.name}
                              className="h-11 w-11 shrink-0 rounded-lg object-cover border border-slate-700"
                            />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-amber-400">
                              <Sparkles className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-slate-100">{d.name}</div>
                            <div className="text-[11px] text-slate-400 capitalize">
                              {count} cards · {d.format}
                            </div>
                          </div>
                        </div>
                        <span className="ml-2 shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-slate-950">
                          Load
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'precons' && (
            <PreconBrowserPanel onImportDeck={handleImportedDeck} />
          )}

          {tab === 'import' && (
            <ImportDeckPanel
              hasActiveDeck={false}
              onImportDeck={(deck) => handleImportedDeck(deck)}
            />
          )}
        </div>
      </div>
    </div>
  );
};
