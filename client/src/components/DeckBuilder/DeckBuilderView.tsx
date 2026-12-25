import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Search,
  Package,
  Link2,
  Plus,
  Minus,
  Trash2,
  Copy,
  Download,
  Upload,
  Play,
  Users,
  Crown,
  LayoutGrid,
  List,
  Check,
  Sparkles,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import type { CardDefinition, Deck, DeckBoard } from '@shared/types';
import { exportDeckToText } from '@shared/deckParser';
import {
  addCardToDeck,
  createEmptyDeck,
  downloadDeckJson,
  getDeckStats,
  moveDeckCardBoard,
  parseImportedDeckJson,
  updateDeckCardQuantity,
} from '../../services/deckStorage';
import { searchScryfallCards } from '../../services/scryfall';
import { CardPreviewPane } from '../common/CardPreviewPane';
import { ManaSymbols } from '../common/ManaSymbols';
import { CardScannerPanel } from '../Scanner/CardScannerPanel';
import { PreconBrowserPanel } from './PreconBrowserPanel';
import { ImportDeckPanel } from './ImportDeckPanel';

type BuilderTab = 'deck' | 'scan' | 'search' | 'precons' | 'import';

interface DeckBuilderViewProps {
  decks: Deck[];
  activeDeckId: string | null;
  initialTab?: BuilderTab;
  onSelectDeck: (id: string) => void;
  onSaveDeck: (deck: Deck) => void;
  onDeleteDeck: (id: string) => void;
  onPlaySolo: (deck: Deck) => void;
  onPlayOnline: (deck: Deck) => void;
}

const COLOR_DOT: Record<string, string> = {
  W: 'bg-amber-100 border-amber-300',
  U: 'bg-sky-500 border-sky-300',
  B: 'bg-purple-900 border-purple-400',
  R: 'bg-red-600 border-red-400',
  G: 'bg-emerald-600 border-emerald-400',
};

function categorizeCard(typeLine: string): string {
  const t = typeLine.toLowerCase();
  if (t.includes('creature')) return 'Creatures';
  if (t.includes('planeswalker')) return 'Planeswalkers';
  if (t.includes('instant')) return 'Instants';
  if (t.includes('sorcery')) return 'Sorceries';
  if (t.includes('artifact')) return 'Artifacts';
  if (t.includes('enchantment')) return 'Enchantments';
  if (t.includes('land')) return 'Lands';
  return 'Other';
}

export const DeckBuilderView: React.FC<DeckBuilderViewProps> = ({
  decks,
  activeDeckId,
  initialTab = 'deck',
  onSelectDeck,
  onSaveDeck,
  onDeleteDeck,
  onPlaySolo,
  onPlayOnline,
}) => {
  const [tab, setTab] = useState<BuilderTab>(initialTab);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [hoveredCard, setHoveredCard] = useState<CardDefinition | null>(null);
  const [zoomCard, setZoomCard] = useState<CardDefinition | null>(null);
  const [mobileDecksOpen, setMobileDecksOpen] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  // Scryfall manual search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<CardDefinition[]>([]);
  const [searching, setSearching] = useState(false);
  const [recentScanAdds, setRecentScanAdds] = useState<
    Array<{ card: CardDefinition; quantity: number; board: DeckBoard; addedAt: number }>
  >([]);

  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const activeDeck = decks.find((d) => d.id === activeDeckId) ?? decks[0] ?? null;

  // Ensure a deck exists if user jumps directly into scanning or searching
  const ensureTargetDeck = (): Deck => {
    if (activeDeck) return activeDeck;
    const fresh = createEmptyDeck('My Scanned Deck', 'commander');
    onSaveDeck(fresh);
    onSelectDeck(fresh.id);
    return fresh;
  };

  // Debounced Scryfall search
  useEffect(() => {
    if (tab !== 'search') return;
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchScryfallCards(q, controller.signal);
        if (!controller.signal.aborted) setSearchResults(res);
      } catch {
        // ignore abort / 404
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 260);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, tab]);

  const handleCreateDeck = () => {
    const fresh = createEmptyDeck(`New Deck ${decks.length + 1}`, 'commander');
    onSaveDeck(fresh);
    onSelectDeck(fresh.id);
    setTab('scan');
  };

  const handleAddCard = (card: CardDefinition, quantity: number, board: DeckBoard) => {
    const target = ensureTargetDeck();
    const updated = addCardToDeck(target, card, quantity, board);
    onSaveDeck(updated);
    setRecentScanAdds((prev) => [{ card, quantity, board, addedAt: Date.now() }, ...prev].slice(0, 20));
  };

  const handleImportPreconOrUrl = (imported: Deck, mode: 'new' | 'merge' = 'new') => {
    if (mode === 'merge' && activeDeck) {
      let merged = activeDeck;
      for (const entry of imported.cards) {
        merged = addCardToDeck(merged, entry.card, entry.quantity, entry.board);
      }
      onSaveDeck(merged);
      setTab('deck');
    } else {
      onSaveDeck(imported);
      onSelectDeck(imported.id);
      setTab('deck');
    }
  };

  const handleJsonUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseImportedDeckJson(text);
    if (parsed) {
      onSaveDeck(parsed);
      onSelectDeck(parsed.id);
      setTab('deck');
    }
    if (jsonInputRef.current) jsonInputRef.current.value = '';
  };

  const handleCopyText = async () => {
    if (!activeDeck) return;
    await navigator.clipboard.writeText(exportDeckToText(activeDeck));
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 1800);
  };

  const stats = activeDeck ? getDeckStats(activeDeck) : null;
  const maxCurve = stats ? Math.max(1, ...Object.values(stats.curve)) : 1;

  // Group mainboard by card type for organized view
  const groupedMain = activeDeck
    ? activeDeck.cards
        .filter((e) => e.board === 'main')
        .reduce<Record<string, typeof activeDeck.cards>>((acc, entry) => {
          const cat = categorizeCard(entry.card.typeLine);
          if (!acc[cat]) acc[cat] = [];
          acc[cat].push(entry);
          return acc;
        }, {})
    : {};

  const commanders = activeDeck?.cards.filter((e) => e.board === 'commander') ?? [];
  const sideboard = activeDeck?.cards.filter((e) => e.board === 'sideboard') ?? [];

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 sm:gap-4 p-2.5 sm:p-4 lg:flex-row lg:items-start">
      {/* Left Sidebar: Saved Decks + Always-Visible Sticky Card Preview on Laptop/Desktop */}
      <aside className="flex w-full flex-col gap-3 rounded-2xl border border-slate-800/90 bg-slate-900/50 p-3 lg:sticky lg:top-[72px] lg:w-72 lg:max-h-[calc(100vh-88px)] lg:shrink-0 lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobileDecksOpen((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300 lg:pointer-events-none"
          >
            <span>My Decks ({decks.length})</span>
            <span className="lg:hidden text-amber-400">
              {mobileDecksOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </span>
          </button>
          <div className="flex items-center gap-1">
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => void handleJsonUpload(e.target.files)}
            />
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              title="Import .manamat.json deck file"
              className="rounded-md border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleCreateDeck}
              title="Create new empty deck"
              className="flex items-center gap-1 rounded-md bg-amber-500 px-2 py-1 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>
          </div>
        </div>

        <div
          className={`${
            mobileDecksOpen ? 'flex' : 'hidden lg:flex'
          } flex-col gap-1.5 max-h-[240px] overflow-y-auto lg:max-h-[26vh]`}
        >
          {decks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
              No saved decks yet. Scan cards with your camera, browse official precons, or import a URL!
            </div>
          ) : (
            decks.map((d) => {
              const s = getDeckStats(d);
              const selected = d.id === activeDeck?.id;
              return (
                <div
                  key={d.id}
                  onClick={() => {
                    onSelectDeck(d.id);
                    setMobileDecksOpen(false);
                  }}
                  className={`group relative flex cursor-pointer items-center gap-2.5 rounded-xl border p-2 transition ${
                    selected
                      ? 'border-amber-500/60 bg-amber-500/10'
                      : 'border-slate-800/80 bg-slate-950/40 hover:border-slate-700 hover:bg-slate-900'
                  }`}
                >
                  {d.coverImageUrl ? (
                    <img
                      src={d.coverImageUrl}
                      alt={d.name}
                      className="h-11 w-11 shrink-0 rounded-lg object-cover border border-slate-700/80"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-amber-500/70">
                      <Sparkles className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-slate-100">{d.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                      <span>{s.playableTotal} cards</span>
                      <span>·</span>
                      <span className="flex gap-0.5">
                        {s.colors.length > 0 ? (
                          s.colors.map((c) => (
                            <span
                              key={c}
                              className={`h-2.5 w-2.5 rounded-full border ${COLOR_DOT[c]}`}
                            />
                          ))
                        ) : (
                          <span>Colorless</span>
                        )}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`Delete deck "${d.name}"?`)) {
                        onDeleteDeck(d.id);
                      }
                    }}
                    className="opacity-0 group-hover:opacity-100 rounded p-1 text-slate-500 hover:bg-red-950/60 hover:text-red-400 transition"
                    title="Delete deck"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Always-Visible Card Inspector inside sticky sidebar on desktop/laptop */}
        <div className="hidden lg:block shrink-0 pt-2 border-t border-slate-800/80">
          <CardPreviewPane card={hoveredCard} compact={false} />
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex min-w-0 flex-1 flex-col gap-4">
        {/* Active Deck Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4">
          {activeDeck ? (
            <>
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <input
                  type="text"
                  value={activeDeck.name}
                  onChange={(e) =>
                    onSaveDeck({ ...activeDeck, name: e.target.value, updatedAt: Date.now() })
                  }
                  className="bg-transparent text-lg font-bold text-slate-100 border-b border-transparent hover:border-slate-700 focus:border-amber-500 focus:outline-none max-w-xs sm:max-w-sm"
                />
                <select
                  value={activeDeck.format}
                  onChange={(e) =>
                    onSaveDeck({
                      ...activeDeck,
                      format: e.target.value as Deck['format'],
                      updatedAt: Date.now(),
                    })
                  }
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-medium text-slate-300"
                >
                  <option value="commander">Commander</option>
                  <option value="standard">60-Card</option>
                  <option value="casual">Casual</option>
                </select>
                {stats && (
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-semibold text-slate-200">
                      {stats.playableTotal} cards
                      {stats.sideCount > 0 ? ` (+${stats.sideCount} SB)` : ''}
                    </span>
                    {/* Mini mana curve sparkline */}
                    <div className="hidden sm:flex items-end gap-0.5 h-6" title="Mana curve (0 to 6+)">
                      {[0, 1, 2, 3, 4, 5, 6].map((cmc) => (
                        <div key={cmc} className="flex flex-col items-center">
                          <div
                            className="w-2 rounded-t bg-amber-500/75"
                            style={{
                              height: `${Math.max(2, Math.round((stats.curve[cmc] / maxCurve) * 20))}px`,
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyText()}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                  title="Copy decklist as text"
                >
                  {copiedText ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedText ? 'Copied' : 'Copy List'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadDeckJson(activeDeck)}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                  title="Export deck as JSON backup"
                >
                  <Download className="h-3.5 w-3.5" />
                  JSON
                </button>
                <button
                  type="button"
                  disabled={activeDeck.cards.length === 0}
                  onClick={() => onPlaySolo(activeDeck)}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5" />
                  Play Solo
                </button>
                <button
                  type="button"
                  disabled={activeDeck.cards.length === 0}
                  onClick={() => onPlayOnline(activeDeck)}
                  className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                >
                  <Users className="h-3.5 w-3.5" />
                  Play Online
                </button>
              </div>
            </>
          ) : (
            <div className="flex w-full items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-100">Deck Workshop</h2>
                <p className="text-xs text-slate-400">
                  Scan physical cards with your camera, browse official precons, or import from Moxfield & Archidekt.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCreateDeck}
                className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                + Create Blank Deck
              </button>
            </div>
          )}
        </div>

        {/* Navigation Tabs (horizontally scrollable on mobile) */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/50 p-1.5">
          <div className="flex flex-nowrap gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'deck', label: 'Deck Cards', icon: LayoutGrid },
                { id: 'scan', label: 'Scan Cards', icon: Camera },
                { id: 'precons', label: 'Precons', icon: Package },
                { id: 'import', label: 'Import URL / Text', icon: Link2 },
                { id: 'search', label: 'Search Cards', icon: Search },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {tab === 'deck' && activeDeck && (
            <div className="flex items-center gap-1 pr-1">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`rounded p-1.5 ${
                  viewMode === 'grid' ? 'bg-slate-700 text-amber-300' : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Visual Grid"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`rounded p-1.5 ${
                  viewMode === 'list' ? 'bg-slate-700 text-amber-300' : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Compact List"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Active Tab Body */}
        <div className="flex-1">
          {tab === 'scan' && (
            <CardScannerPanel onAddCard={handleAddCard} recentAdds={recentScanAdds} />
          )}

          {tab === 'precons' && (
            <PreconBrowserPanel onImportDeck={(d) => handleImportPreconOrUrl(d, 'new')} />
          )}

          {tab === 'import' && (
            <ImportDeckPanel
              hasActiveDeck={Boolean(activeDeck)}
              onImportDeck={handleImportPreconOrUrl}
            />
          )}

          {tab === 'search' && (
            <div className="flex flex-col gap-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder='Search any Magic card on Scryfall (supports syntax like "t:dragon c:r mv<=4" or "Sol Ring")...'
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 py-3 pr-10 pl-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
                {searching && (
                  <RefreshCw className="absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 animate-spin text-amber-400" />
                )}
              </div>

              {searchResults.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 py-14 text-center text-xs text-slate-500">
                  {searchQuery.trim().length < 2
                    ? 'Start typing a card name or Scryfall query to add cards to your deck.'
                    : searching
                      ? 'Searching Scryfall...'
                      : `No cards matched "${searchQuery}".`}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                  {searchResults.map((card) => (
                    <div
                      key={card.id}
                      onMouseEnter={() => setHoveredCard(card)}
                      className="group flex flex-col gap-1.5 rounded-xl border border-slate-800/80 bg-slate-900/50 p-2 hover:border-amber-500/50"
                    >
                      <img
                        src={card.imageUrl}
                        alt={card.name}
                        loading="lazy"
                        onClick={() => setZoomCard(card)}
                        className="aspect-[63/88] w-full cursor-pointer rounded-[5%] object-cover shadow"
                      />
                      <div className="truncate text-[11px] font-semibold text-slate-200">
                        {card.name}
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => handleAddCard(card, 1, 'main')}
                          className="flex-1 rounded bg-amber-500 py-1 text-[10px] font-bold text-slate-950 hover:bg-amber-400"
                        >
                          + Main
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddCard(card, 1, 'commander')}
                          title="Add as Commander"
                          className="rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[10px] font-bold text-amber-300 hover:bg-slate-700"
                        >
                          <Crown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddCard(card, 1, 'sideboard')}
                          title="Add to Sideboard"
                          className="rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[10px] font-semibold text-slate-300 hover:bg-slate-700"
                        >
                          SB
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'deck' && (
            <>
              {!activeDeck || activeDeck.cards.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 py-16 text-center">
                  <Sparkles className="h-10 w-10 text-amber-400/70" />
                  <div>
                    <h3 className="text-base font-bold text-slate-200">
                      This deck is empty — pick how you want to fill it
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Build from physical cards using your camera, grab an official precon, or import from card sites.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTab('scan')}
                      className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      <Camera className="h-4 w-4" />
                      Scan Cards With Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('precons')}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                    >
                      <Package className="h-4 w-4" />
                      Browse Official Precons
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('import')}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                    >
                      <Link2 className="h-4 w-4" />
                      Import URL / Paste List
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-5">
                  {/* Command Zone Section */}
                  {commanders.length > 0 && (
                    <section>
                      <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-400">
                        <Crown className="h-3.5 w-3.5" />
                        Commander ({commanders.reduce((s, e) => s + e.quantity, 0)})
                      </h3>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-6">
                        {commanders.map((entry) => (
                          <DeckCardTile
                            key={`cmd-${entry.card.id}`}
                            entry={entry}
                            viewMode="grid"
                            onHover={setHoveredCard}
                            onInspect={setZoomCard}
                            onDelta={(d) =>
                              onSaveDeck(
                                updateDeckCardQuantity(activeDeck, entry.card.id, 'commander', d)
                              )
                            }
                            onMoveBoard={(to) =>
                              onSaveDeck(
                                moveDeckCardBoard(activeDeck, entry.card.id, 'commander', to)
                              )
                            }
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Mainboard grouped by type */}
                  {Object.entries(groupedMain)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([category, entries]) => {
                      const catCount = entries.reduce((s, e) => s + e.quantity, 0);
                      return (
                        <section key={category}>
                          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                            {category} ({catCount})
                          </h3>
                          {viewMode === 'grid' ? (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-6">
                              {entries.map((entry) => (
                                <DeckCardTile
                                  key={`main-${entry.card.id}`}
                                  entry={entry}
                                  viewMode="grid"
                                  onHover={setHoveredCard}
                                  onInspect={setZoomCard}
                                  onDelta={(d) =>
                                    onSaveDeck(
                                      updateDeckCardQuantity(activeDeck, entry.card.id, 'main', d)
                                    )
                                  }
                                  onMoveBoard={(to) =>
                                    onSaveDeck(
                                      moveDeckCardBoard(activeDeck, entry.card.id, 'main', to)
                                    )
                                  }
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-900/40">
                              {entries.map((entry) => (
                                <DeckCardTile
                                  key={`main-l-${entry.card.id}`}
                                  entry={entry}
                                  viewMode="list"
                                  onHover={setHoveredCard}
                                  onInspect={setZoomCard}
                                  onDelta={(d) =>
                                    onSaveDeck(
                                      updateDeckCardQuantity(activeDeck, entry.card.id, 'main', d)
                                    )
                                  }
                                  onMoveBoard={(to) =>
                                    onSaveDeck(
                                      moveDeckCardBoard(activeDeck, entry.card.id, 'main', to)
                                    )
                                  }
                                />
                              ))}
                            </div>
                          )}
                        </section>
                      );
                    })}

                  {/* Sideboard */}
                  {sideboard.length > 0 && (
                    <section>
                      <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                        Sideboard ({sideboard.reduce((s, e) => s + e.quantity, 0)})
                      </h3>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-6">
                        {sideboard.map((entry) => (
                          <DeckCardTile
                            key={`sb-${entry.card.id}`}
                            entry={entry}
                            viewMode="grid"
                            onHover={setHoveredCard}
                            onInspect={setZoomCard}
                            onDelta={(d) =>
                              onSaveDeck(
                                updateDeckCardQuantity(activeDeck, entry.card.id, 'sideboard', d)
                              )
                            }
                            onMoveBoard={(to) =>
                              onSaveDeck(
                                moveDeckCardBoard(activeDeck, entry.card.id, 'sideboard', to)
                              )
                            }
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* Tap-to-Zoom Card Preview Modal (especially handy on mobile phones!) */}
      {zoomCard && (
        <div
          onClick={() => setZoomCard(null)}
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-950 p-4 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Card Details
              </span>
              <button
                type="button"
                onClick={() => setZoomCard(null)}
                className="rounded-lg bg-slate-800 p-1 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CardPreviewPane card={zoomCard} />
          </div>
        </div>
      )}
    </div>
  );
};

interface DeckCardTileProps {
  entry: Deck['cards'][number];
  viewMode: 'grid' | 'list';
  onHover: (card: CardDefinition) => void;
  onInspect: (card: CardDefinition) => void;
  onDelta: (delta: number) => void;
  onMoveBoard: (to: DeckBoard) => void;
}

const DeckCardTile: React.FC<DeckCardTileProps> = ({
  entry,
  viewMode,
  onHover,
  onInspect,
  onDelta,
  onMoveBoard,
}) => {
  if (viewMode === 'list') {
    return (
      <div
        onMouseEnter={() => onHover(entry.card)}
        className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-slate-800/60"
      >
        <div
          onClick={() => onInspect(entry.card)}
          className="flex cursor-pointer items-center gap-2.5 min-w-0 flex-1"
        >
          <span className="w-6 text-right font-mono font-bold text-amber-300">
            {entry.quantity}×
          </span>
          <span className="truncate font-medium text-slate-200">{entry.card.name}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ManaSymbols cost={entry.card.manaCost} size="sm" />
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onDelta(-1)}
              className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white"
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onDelta(1)}
              className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white"
            >
              <Plus className="h-3 w-3" />
            </button>
            {entry.board !== 'commander' && (
              <button
                type="button"
                onClick={() => onMoveBoard('commander')}
                title="Set as Commander"
                className="rounded p-1 text-slate-500 hover:bg-slate-700 hover:text-amber-300"
              >
                <Crown className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onMouseEnter={() => onHover(entry.card)}
      className="group relative flex flex-col gap-1 rounded-xl border border-slate-800/80 bg-slate-900/50 p-1.5 transition hover:border-amber-500/50"
    >
      <div className="relative">
        <img
          src={entry.card.imageUrl}
          alt={entry.card.name}
          loading="lazy"
          onClick={() => onInspect(entry.card)}
          className="aspect-[63/88] w-full cursor-pointer rounded-[5%] object-cover shadow"
        />
        <span className="absolute top-1.5 left-1.5 rounded-full bg-slate-950/90 px-2 py-0.5 text-[11px] font-bold text-amber-300 border border-amber-500/40 shadow">
          {entry.quantity}×
        </span>
      </div>
      <div className="truncate text-[11px] font-medium text-slate-200 px-0.5">
        {entry.card.name}
      </div>
      <div className="flex items-center justify-between gap-1 px-0.5">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onDelta(-1)}
            className="rounded bg-slate-800 p-1 text-slate-300 hover:bg-slate-700"
          >
            <Minus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onDelta(1)}
            className="rounded bg-slate-800 p-1 text-slate-300 hover:bg-slate-700"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => onMoveBoard(entry.board === 'commander' ? 'main' : 'commander')}
          title={entry.board === 'commander' ? 'Move to Mainboard' : 'Set as Commander'}
          className={`rounded p-1 ${
            entry.board === 'commander'
              ? 'bg-amber-500/20 text-amber-300'
              : 'bg-slate-800 text-slate-400 hover:text-amber-300'
          }`}
        >
          <Crown className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
};
