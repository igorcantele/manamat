import React, { useState } from 'react';
import {
  Link2,
  FileText,
  Download,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type { Deck, ImportedDeckPayload } from '@shared/types';
import { parseDecklistText } from '@shared/deckParser';
import { makeId } from '@shared/tableEngine';
import { resolveDeckEntries } from '../../services/scryfall';
import { authHeaders } from '../../services/authClient';

interface ImportDeckPanelProps {
  onImportDeck: (deck: Deck, mode: 'new' | 'merge') => void;
  hasActiveDeck: boolean;
}

const SAMPLE_LIST = `Commander
1 Atraxa, Praetors' Voice

Deck
1 Sol Ring
1 Arcane Signet
1 Command Tower
1 Swords to Plowshares
1 Cultivate
1 Counterspell
1 Rhystic Study
1 Breeding Pool
1 Hallowed Fountain
1 Watery Grave
1 Overgrown Tomb`;

export const ImportDeckPanel: React.FC<ImportDeckPanelProps> = ({
  onImportDeck,
  hasActiveDeck,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [deckName, setDeckName] = useState('');
  const [deckFormat, setDeckFormat] = useState<'commander' | 'standard' | 'casual'>('commander');
  const [textInput, setTextInput] = useState('');
  const [importMode, setImportMode] = useState<'new' | 'merge'>('new');

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ resolved: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const finalizePayload = async (payload: ImportedDeckPayload) => {
    setProgress({ resolved: 0, total: payload.entries.length });
    const resolved = await resolveDeckEntries(payload.entries, (done, tot) => {
      setProgress({ resolved: done, total: tot });
    });

    setWarnings(resolved.notFound);
    if (resolved.cards.length === 0) {
      throw new Error('None of the cards could be resolved on Scryfall.');
    }

    const cmdr = resolved.cards.find((c) => c.board === 'commander')?.card;
    const first = resolved.cards[0]?.card;
    const now = Date.now();
    const builtDeck: Deck = {
      id: makeId('deck'),
      name: deckName.trim() || payload.name || 'Imported Deck',
      format: payload.format,
      description: payload.description,
      sourceUrl: payload.sourceUrl,
      coverImageUrl:
        cmdr?.artCropUrl ?? cmdr?.imageUrl ?? first?.artCropUrl ?? first?.imageUrl,
      cards: resolved.cards,
      createdAt: now,
      updatedAt: now,
    };

    onImportDeck(builtDeck, importMode);
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || busy) return;
    setBusy(true);
    setError(null);
    setWarnings([]);
    try {
      const res = await fetch('/api/import-url', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      const data = (await res.json()) as ImportedDeckPayload & { error?: string };
      if (!res.ok || data.error) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      await finalizePayload(data);
      setUrlInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'URL import failed');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleImportText = async () => {
    if (!textInput.trim() || busy) return;
    setBusy(true);
    setError(null);
    setWarnings([]);
    try {
      const parsed = parseDecklistText(textInput);
      if (parsed.length === 0) {
        throw new Error('Could not find any card lines. Try format like "1 Sol Ring" or "4 Lightning Bolt".');
      }
      const inferredFormat = parsed.some((l) => l.board === 'commander')
        ? 'commander'
        : deckFormat;
      await finalizePayload({
        name: deckName.trim() || 'Pasted Deck',
        format: inferredFormat,
        entries: parsed,
      });
      setTextInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Text import failed');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Shared Import Settings */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <div className="flex-1 min-w-[200px]">
          <label className="mb-1 block text-[11px] font-medium text-slate-400">
            Deck Name (optional — auto-filled for URLs)
          </label>
          <input
            type="text"
            value={deckName}
            onChange={(e) => setDeckName(e.target.value)}
            placeholder="e.g. Friday Night Commander"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-400">Format</label>
          <select
            value={deckFormat}
            onChange={(e) => setDeckFormat(e.target.value as Deck['format'])}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="commander">Commander (100)</option>
            <option value="standard">Standard / 60-Card</option>
            <option value="casual">Casual / Freeform</option>
          </select>
        </div>
        {hasActiveDeck && (
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">Import Into</label>
            <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setImportMode('new')}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  importMode === 'new'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                New Deck
              </button>
              <button
                type="button"
                onClick={() => setImportMode('merge')}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  importMode === 'merge'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Add to Current
              </button>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            Imported successfully, but could not match {warnings.length} card name(s):{' '}
            <span className="font-mono">{warnings.join(', ')}</span>
          </div>
        </div>
      )}

      {progress && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-amber-200">
            <span className="flex items-center gap-2">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              Resolving card artwork & data from Scryfall...
            </span>
            <span>
              {progress.resolved} / {progress.total}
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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Direct URL Import */}
        <form
          onSubmit={(e) => void handleImportUrl(e)}
          className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-sky-500/15 p-2 text-sky-400">
                <Link2 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-100">Import From Deck URL</h3>
                <p className="text-[11px] text-slate-400">
                  Archidekt · Moxfield · MTGGoldfish · Scryfall · Raw .txt
                </p>
              </div>
            </div>

            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://archidekt.com/decks/123456/... or https://www.moxfield.com/decks/..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />

            <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5 text-[11px] text-slate-400 space-y-1">
              <p className="font-semibold text-slate-300">Supported sites:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>Archidekt deck URLs (detects Commander & printings automatically)</li>
                <li>Moxfield deck URLs (if blocked by Cloudflare, copy MTGO/Arena text into the panel on the right)</li>
                <li>MTGGoldfish & Scryfall deck URLs</li>
                <li>Any raw plain-text decklist URL (GitHub Gist, Pastebin raw, etc.)</li>
              </ul>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !urlInput.trim()}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-sky-400 disabled:opacity-45"
          >
            {busy ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Fetch & Import URL
          </button>
        </form>

        {/* Paste Text Decklist */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-amber-500/15 p-2 text-amber-400">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-100">Paste Decklist Text</h3>
                  <p className="text-[11px] text-slate-400">
                    Arena · MTGO · Moxfield · Archidekt · MTGGoldfish
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTextInput(SAMPLE_LIST)}
                className="text-[11px] font-medium text-amber-400 hover:text-amber-300"
              >
                Load sample
              </button>
            </div>

            <textarea
              rows={8}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={`Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n1 Sol Ring (CMM) 972\n4 Lightning Bolt\n...`}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={busy || !textInput.trim()}
            onClick={() => void handleImportText()}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-45"
          >
            {busy ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Import Pasted Decklist
          </button>
        </div>
      </div>
    </div>
  );
};
