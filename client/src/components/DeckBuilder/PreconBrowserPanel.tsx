import React, { useEffect, useState } from 'react';
import {
  Search,
  Download,
  RefreshCw,
  Sparkles,
  Calendar,
  Package,
  Crown,
  AlertCircle,
} from 'lucide-react';
import type { Deck, ImportedDeckPayload, PreconSummary } from '@shared/types';
import { makeId } from '@shared/tableEngine';
import { resolveDeckEntries } from '../../services/scryfall';
import { authHeaders } from '../../services/authClient';

interface PreconBrowserPanelProps {
  onImportDeck: (deck: Deck) => void;
}

export const PreconBrowserPanel: React.FC<PreconBrowserPanelProps> = ({
  onImportDeck,
}) => {
  const [query, setQuery] = useState('');
  const [selectedType, setSelectedType] = useState('all');
  const [types, setTypes] = useState<string[]>([]);
  const [precons, setPrecons] = useState<PreconSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [onlineCatalog, setOnlineCatalog] = useState(true);
  const [loadingList, setLoadingList] = useState(false);

  const [importingFile, setImportingFile] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ resolved: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingList(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set('q', query.trim());
        if (selectedType !== 'all') params.set('type', selectedType);
        params.set('limit', '80');
        const res = await fetch(`/api/precons?${params.toString()}`, {
          headers: authHeaders(),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          online: boolean;
          total: number;
          types: string[];
          items: PreconSummary[];
        };
        setOnlineCatalog(data.online);
        setTotal(data.total);
        setTypes(data.types);
        setPrecons(data.items);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? `Could not load precon catalog (${err.message}). Make sure the backend server is running.`
              : 'Could not load precons.'
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoadingList(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, selectedType]);

  const handleImportPrecon = async (precon: PreconSummary) => {
    if (importingFile) return;
    setImportingFile(precon.fileName);
    setError(null);
    setProgress({ resolved: 0, total: 1 });

    try {
      const res = await fetch(`/api/precons/${encodeURIComponent(precon.fileName)}`, {
        headers: authHeaders(),
      });
      const payload = (await res.json()) as ImportedDeckPayload & { error?: string };
      if (!res.ok || payload.error) {
        throw new Error(payload.error || `HTTP ${res.status}`);
      }

      setProgress({ resolved: 0, total: payload.entries.length });
      const resolved = await resolveDeckEntries(payload.entries, (done, tot) => {
        setProgress({ resolved: done, total: tot });
      });

      if (resolved.cards.length === 0) {
        throw new Error('Could not load card images from Scryfall. Check your internet connection.');
      }

      const commanderCard = resolved.cards.find((c) => c.board === 'commander')?.card;
      const firstCard = resolved.cards[0]?.card;
      const now = Date.now();
      const newDeck: Deck = {
        id: makeId('deck'),
        name: payload.name,
        format: payload.format,
        description: payload.description,
        sourceUrl: payload.sourceUrl,
        coverImageUrl:
          commanderCard?.artCropUrl ??
          commanderCard?.imageUrl ??
          firstCard?.artCropUrl ??
          firstCard?.imageUrl,
        cards: resolved.cards,
        createdAt: now,
        updatedAt: now,
      };
      onImportDeck(newDeck);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import precon deck');
    } finally {
      setImportingFile(null);
      setProgress(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by precon name, set, or commander (e.g. Éowyn, Sauron, Eldrazi, Bloomburrow, Fallout)..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pr-3 pl-9 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <select
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
        >
          <option value="all">All Precon Types ({total})</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <span className="text-[11px] text-slate-400">
          {onlineCatalog
            ? `Showing ${precons.length} of ${total} official precons`
            : 'Offline fallback: Built-in Starter & Commander precons'}
        </span>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {progress && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-amber-200">
            <span className="flex items-center gap-2">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              Loading high-res card art & faces from Scryfall...
            </span>
            <span>
              {progress.resolved} / {progress.total} unique cards
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-amber-400 transition-all duration-200"
              style={{
                width: `${Math.min(100, Math.round((progress.resolved / Math.max(1, progress.total)) * 100))}%`,
              }}
            />
          </div>
        </div>
      )}

      {loadingList ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
          <RefreshCw className="h-4 w-4 animate-spin text-amber-400" />
          Loading official preconstructed decks...
        </div>
      ) : precons.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 py-12 text-center text-xs text-slate-500">
          No precons matched "{query}". Try a set name, commander archetype, or clear filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {precons.map((precon) => {
            const isBusy = importingFile === precon.fileName;
            return (
              <div
                key={`${precon.source}-${precon.fileName}`}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-900/60 p-3.5 transition hover:border-amber-500/50 hover:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        precon.source === 'builtin'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {precon.source === 'builtin' ? (
                        <Sparkles className="h-2.5 w-2.5" />
                      ) : (
                        <Package className="h-2.5 w-2.5" />
                      )}
                      {precon.code} · {precon.type}
                    </span>
                    {precon.releaseDate && (
                      <span className="flex items-center gap-1 text-[10px] text-slate-500 shrink-0">
                        <Calendar className="h-3 w-3" />
                        {precon.releaseDate}
                      </span>
                    )}
                  </div>
                  <h4 className="mt-2 text-sm font-bold text-slate-100 leading-snug">
                    {precon.name}
                  </h4>
                  {precon.commanders && precon.commanders.length > 0 && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-300/90">
                      <Crown className="h-3 w-3 shrink-0" />
                      <span className="truncate">{precon.commanders.join(' / ')}</span>
                    </p>
                  )}
                  {precon.description && (
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      {precon.description}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={Boolean(importingFile)}
                  onClick={() => void handleImportPrecon(precon)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500/90 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-45"
                >
                  {isBusy ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      Importing...
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      Import Precon Deck
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
