import { Router } from 'express';
import {
  parseDecklistText,
  type DeckBoard,
  type ImportedDeckPayload,
  type PreconSummary,
} from '../../shared/src/index.js';
import { BUILTIN_PRECONS, getBuiltinPreconPayload } from './builtinPrecons.js';
import { normalizeSearchText, PRECON_COMMANDER_INDEX } from './preconIndex.js';

interface MtgjsonDeckListItem {
  code: string;
  fileName: string;
  name: string;
  releaseDate: string;
  type: string;
}

interface MtgjsonCard {
  name: string;
  count: number;
  setCode?: string;
  number?: string;
  identifiers?: {
    scryfallId?: string;
  };
}

interface MtgjsonDeckResponse {
  data: {
    code: string;
    name: string;
    type: string;
    releaseDate: string;
    commander?: MtgjsonCard[];
    mainBoard?: MtgjsonCard[];
    sideBoard?: MtgjsonCard[];
  };
}

let cachedMtgjsonList: { fetchedAt: number; items: PreconSummary[] } | null = null;
const cachedPreconDecks = new Map<string, { fetchedAt: number; payload: ImportedDeckPayload }>();
const cachedDeckCommanders = new Map<string, string[]>();
const cachedCommanderQuery = new Map<string, { fetchedAt: number; matches: Array<{ fileName: string; commanders: string[] }> }>();
const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

const FETCH_HEADERS = {
  'User-Agent': 'ManaMat-MTG-Tabletop/1.0 (+https://localhost)',
  Accept: 'application/json, text/plain, */*',
};

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 12000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 12000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function loadAllPrecons(): Promise<{ items: PreconSummary[]; online: boolean }> {
  const builtins = BUILTIN_PRECONS.map((p) => ({
    ...p.summary,
    commanders: PRECON_COMMANDER_INDEX[p.summary.fileName],
  }));
  if (cachedMtgjsonList && Date.now() - cachedMtgjsonList.fetchedAt < CACHE_TTL_MS) {
    return { items: [...builtins, ...cachedMtgjsonList.items], online: true };
  }

  try {
    const json = await fetchJsonWithTimeout<{ data: MtgjsonDeckListItem[] }>(
      'https://mtgjson.com/api/v5/DeckList.json',
      10000
    );
    const mtgjsonItems: PreconSummary[] = (json.data ?? [])
      .map((d) => ({
        code: d.code,
        fileName: d.fileName,
        name: d.name,
        type: d.type,
        releaseDate: d.releaseDate,
        source: 'mtgjson' as const,
        commanders: PRECON_COMMANDER_INDEX[d.fileName] ?? cachedDeckCommanders.get(d.fileName),
      }))
      .sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));

    cachedMtgjsonList = { fetchedAt: Date.now(), items: mtgjsonItems };
    return { items: [...builtins, ...mtgjsonItems], online: true };
  } catch {
    return { items: builtins, online: false };
  }
}

/**
 * Dynamic fallback: when a user searches a commander name not in PRECON_COMMANDER_INDEX,
 * look up matching commanders on Scryfall, grab their precon set codes, and inspect the
 * corresponding MTGJSON Commander decks to find the exact precon(s).
 */
async function findPreconsByCommanderViaScryfall(
  query: string,
  allPrecons: PreconSummary[]
): Promise<Map<string, string[]>> {
  const normQ = normalizeSearchText(query);
  const resultMap = new Map<string, string[]>();
  if (normQ.length < 3) return resultMap;

  const cached = cachedCommanderQuery.get(normQ);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    for (const m of cached.matches) resultMap.set(m.fileName, m.commanders);
    return resultMap;
  }

  try {
    interface ScryfallMiniCard {
      name: string;
      set: string;
    }
    const sf = await fetchJsonWithTimeout<{ data?: ScryfallMiniCard[] }>(
      `https://api.scryfall.com/cards/search?q=${encodeURIComponent(`${query} is:commander`)}&unique=prints`,
      5000
    );
    const cards = sf.data ?? [];
    if (cards.length === 0) return resultMap;

    const matchingSetCodes = new Set(cards.map((c) => c.set.toUpperCase()));
    const candidateDecks = allPrecons
      .filter(
        (d) =>
          d.source === 'mtgjson' &&
          matchingSetCodes.has(d.code.toUpperCase()) &&
          (d.type.toLowerCase().includes('commander') || d.type.toLowerCase().includes('brawl'))
      )
      .slice(0, 10);

    const foundList: Array<{ fileName: string; commanders: string[] }> = [];

    await Promise.all(
      candidateDecks.map(async (deck) => {
        try {
          let cmdNames = cachedDeckCommanders.get(deck.fileName);
          if (!cmdNames) {
            const deckJson = await fetchJsonWithTimeout<MtgjsonDeckResponse>(
              `https://mtgjson.com/api/v5/decks/${encodeURIComponent(deck.fileName)}.json`,
              5000
            );
            cmdNames = (deckJson.data.commander ?? []).map((c) => c.name);
            cachedDeckCommanders.set(deck.fileName, cmdNames);
          }
          if (cmdNames.some((n) => normalizeSearchText(n).includes(normQ))) {
            resultMap.set(deck.fileName, cmdNames);
            foundList.push({ fileName: deck.fileName, commanders: cmdNames });
          }
        } catch {
          // ignore individual deck timeout
        }
      })
    );

    cachedCommanderQuery.set(normQ, { fetchedAt: Date.now(), matches: foundList });
  } catch {
    // Scryfall 404 or timeout — ignore gracefully
  }

  return resultMap;
}

function isSafeExternalUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.endsWith('.local')
    ) {
      return null;
    }
    return u;
  } catch {
    return null;
  }
}

async function importFromArchidekt(deckId: string, originalUrl: string): Promise<ImportedDeckPayload> {
  interface ArchidektCard {
    quantity: number;
    categories?: string[];
    card: {
      uid?: string;
      collectorNumber?: string;
      edition?: { editioncode?: string };
      oracleCard: { name: string };
    };
  }
  interface ArchidektResponse {
    name?: string;
    description?: string;
    deckFormat?: number;
    cards?: ArchidektCard[];
  }

  const data = await fetchJsonWithTimeout<ArchidektResponse>(
    `https://archidekt.com/api/decks/${encodeURIComponent(deckId)}/`
  );

  const entries: ImportedDeckPayload['entries'] = [];
  for (const item of data.cards ?? []) {
    const cats = (item.categories ?? []).map((c) => c.toLowerCase());
    if (cats.includes('maybeboard')) continue;
    let board: DeckBoard = 'main';
    if (cats.includes('commander') || cats.includes('oathbreaker')) {
      board = 'commander';
    } else if (cats.includes('sideboard')) {
      board = 'sideboard';
    }
    entries.push({
      quantity: item.quantity || 1,
      name: item.card.oracleCard.name,
      scryfallId: item.card.uid,
      setCode: item.card.edition?.editioncode?.toLowerCase(),
      collectorNumber: item.card.collectorNumber,
      board,
    });
  }

  const hasCommander = entries.some((e) => e.board === 'commander');
  return {
    name: data.name || `Archidekt Deck #${deckId}`,
    format: hasCommander ? 'commander' : 'standard',
    description: data.description?.slice(0, 200),
    sourceUrl: originalUrl,
    entries,
  };
}

async function importFromMoxfield(publicId: string, originalUrl: string): Promise<ImportedDeckPayload> {
  interface MoxfieldCardEntry {
    quantity: number;
    card: {
      name: string;
      scryfall_id?: string;
      set?: string;
      cn?: string;
    };
  }
  interface MoxfieldResponse {
    name?: string;
    description?: string;
    format?: string;
    commanders?: Record<string, MoxfieldCardEntry>;
    mainboard?: Record<string, MoxfieldCardEntry>;
    sideboard?: Record<string, MoxfieldCardEntry>;
    boards?: {
      commanders?: { cards?: Record<string, MoxfieldCardEntry> };
      mainboard?: { cards?: Record<string, MoxfieldCardEntry> };
      sideboard?: { cards?: Record<string, MoxfieldCardEntry> };
    };
  }

  const data = await fetchJsonWithTimeout<MoxfieldResponse>(
    `https://api2.moxfield.com/v3/decks/all/${encodeURIComponent(publicId)}`
  );

  const entries: ImportedDeckPayload['entries'] = [];
  const pushBoard = (
    record: Record<string, MoxfieldCardEntry> | undefined,
    board: DeckBoard
  ) => {
    if (!record) return;
    for (const item of Object.values(record)) {
      if (!item?.card?.name) continue;
      entries.push({
        quantity: item.quantity || 1,
        name: item.card.name,
        scryfallId: item.card.scryfall_id,
        setCode: item.card.set?.toLowerCase(),
        collectorNumber: item.card.cn,
        board,
      });
    }
  };

  pushBoard(data.boards?.commanders?.cards ?? data.commanders, 'commander');
  pushBoard(data.boards?.mainboard?.cards ?? data.mainboard, 'main');
  pushBoard(data.boards?.sideboard?.cards ?? data.sideboard, 'sideboard');

  const isCommander =
    data.format?.toLowerCase().includes('commander') ||
    entries.some((e) => e.board === 'commander');

  return {
    name: data.name || `Moxfield Deck ${publicId}`,
    format: isCommander ? 'commander' : 'standard',
    description: data.description?.slice(0, 200),
    sourceUrl: originalUrl,
    entries,
  };
}

async function importFromMtggoldfish(deckId: string, originalUrl: string): Promise<ImportedDeckPayload> {
  const text = await fetchTextWithTimeout(
    `https://www.mtggoldfish.com/deck/download/${encodeURIComponent(deckId)}`
  );
  const parsed = parseDecklistText(text);
  return {
    name: `MTGGoldfish Deck #${deckId}`,
    format: parsed.reduce((s, l) => s + l.quantity, 0) >= 95 ? 'commander' : 'standard',
    sourceUrl: originalUrl,
    entries: parsed,
  };
}

async function importFromScryfallDeck(deckId: string, originalUrl: string): Promise<ImportedDeckPayload> {
  const text = await fetchTextWithTimeout(
    `https://api.scryfall.com/decks/${encodeURIComponent(deckId)}/export/text`
  );
  const parsed = parseDecklistText(text);
  const hasCommander = parsed.some((l) => l.board === 'commander');
  return {
    name: `Scryfall Deck`,
    format: hasCommander ? 'commander' : 'standard',
    sourceUrl: originalUrl,
    entries: parsed,
  };
}

export function createImportRouter(): Router {
  const router = Router();

  // List available precons (built-in + MTGJSON catalog + commander-name search)
  router.get('/precons', async (req, res) => {
    const rawQ = String(req.query.q ?? '').trim();
    const q = normalizeSearchText(rawQ);
    const typeFilter = String(req.query.type ?? '').trim().toLowerCase();
    const limit = Math.min(200, Math.max(10, parseInt(String(req.query.limit ?? '60'), 10) || 60));

    const { items, online } = await loadAllPrecons();
    const types = Array.from(new Set(items.map((i) => i.type))).sort();

    let filtered = items.map((item) => ({
      ...item,
      commanders: item.commanders ?? cachedDeckCommanders.get(item.fileName),
    }));

    if (typeFilter && typeFilter !== 'all') {
      filtered = filtered.filter((i) => i.type.toLowerCase().includes(typeFilter));
    } else if (!q) {
      // On default unfiltered browse, keep playable Commander & Starter decks up front instead of Secret Lair promo drops
      filtered = filtered.filter((i) => !i.type.toLowerCase().includes('secret lair'));
    }

    if (q) {
      const directMatches = filtered.filter((i) => {
        const haystack = [
          i.name,
          i.code,
          i.type,
          i.releaseDate,
          i.description ?? '',
          ...(i.commanders ?? []),
        ]
          .map(normalizeSearchText)
          .join(' ');
        return haystack.includes(q);
      });

      if (directMatches.length < 4 && online && q.length >= 3) {
        const dynamicMatches = await findPreconsByCommanderViaScryfall(rawQ, filtered);
        const existingFiles = new Set(directMatches.map((d) => d.fileName));
        for (const item of filtered) {
          const matchedCmds = dynamicMatches.get(item.fileName);
          if (matchedCmds && !existingFiles.has(item.fileName)) {
            directMatches.unshift({ ...item, commanders: matchedCmds });
            existingFiles.add(item.fileName);
          }
        }
      }

      filtered = directMatches;
    }

    res.json({
      online,
      total: filtered.length,
      types,
      items: filtered.slice(0, limit),
    });
  });

  // Fetch a specific precon deck's card list
  router.get('/precons/:fileName', async (req, res) => {
    const fileName = req.params.fileName.replace(/[^A-Za-z0-9_\-.]/g, '');
    if (!fileName) {
      res.status(400).json({ error: 'Invalid precon file name.' });
      return;
    }

    const builtin = getBuiltinPreconPayload(fileName);
    if (builtin) {
      res.json(builtin);
      return;
    }

    const cached = cachedPreconDecks.get(fileName);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      res.json(cached.payload);
      return;
    }

    try {
      const json = await fetchJsonWithTimeout<MtgjsonDeckResponse>(
        `https://mtgjson.com/api/v5/decks/${encodeURIComponent(fileName)}.json`,
        15000
      );
      const deck = json.data;
      const entries: ImportedDeckPayload['entries'] = [];
      const addCards = (list: MtgjsonCard[] | undefined, board: DeckBoard) => {
        for (const c of list ?? []) {
          entries.push({
            quantity: c.count || 1,
            name: c.name,
            setCode: c.setCode?.toLowerCase(),
            collectorNumber: c.number,
            scryfallId: c.identifiers?.scryfallId,
            board,
          });
        }
      };
      addCards(deck.commander, 'commander');
      addCards(deck.mainBoard, 'main');
      addCards(deck.sideBoard, 'sideboard');

      const isCommander =
        deck.type?.toLowerCase().includes('commander') ||
        (deck.commander && deck.commander.length > 0);

      const payload: ImportedDeckPayload = {
        name: deck.name,
        format: isCommander ? 'commander' : 'standard',
        description: `Official ${deck.type} (${deck.code} · ${deck.releaseDate})`,
        sourceUrl: `https://mtgjson.com/api/v5/decks/${fileName}.json`,
        entries,
      };
      cachedPreconDecks.set(fileName, { fetchedAt: Date.now(), payload });
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      res.status(502).json({
        error: `Could not fetch precon "${fileName}" from MTGJSON (${message}). Try one of the built-in Starter/Commander precons or paste a decklist.`,
      });
    }
  });

  // Import a deck directly from Archidekt, Moxfield, MTGGoldfish, Scryfall, or raw text URL
  router.post('/import-url', async (req, res) => {
    const rawUrl = String(req.body?.url ?? '').trim();
    const parsedUrl = isSafeExternalUrl(rawUrl);
    if (!parsedUrl) {
      res.status(400).json({ error: 'Please enter a valid http(s) deck URL.' });
      return;
    }

    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsedUrl.pathname;

    try {
      // Archidekt: https://archidekt.com/decks/123456/my-deck
      if (host.endsWith('archidekt.com')) {
        const match = pathname.match(/\/decks\/(\d+)/);
        if (!match) {
          res.status(400).json({ error: 'Could not find an Archidekt deck ID in that URL.' });
          return;
        }
        const payload = await importFromArchidekt(match[1], rawUrl);
        res.json(payload);
        return;
      }

      // Moxfield: https://www.moxfield.com/decks/abc123XYZ
      if (host.endsWith('moxfield.com')) {
        const match = pathname.match(/\/decks\/([A-Za-z0-9_\-]+)/);
        if (!match) {
          res.status(400).json({ error: 'Could not find a Moxfield deck ID in that URL.' });
          return;
        }
        try {
          const payload = await importFromMoxfield(match[1], rawUrl);
          res.json(payload);
          return;
        } catch (moxErr) {
          const msg = moxErr instanceof Error ? moxErr.message : 'Blocked';
          res.status(502).json({
            error: `Moxfield blocked automated fetching (${msg}). Quick workaround: on Moxfield click "More → Export → Copy for MTGO" (or Arena) and paste it into the "Paste List" tab — it imports in 1 second!`,
          });
          return;
        }
      }

      // MTGGoldfish: https://www.mtggoldfish.com/deck/1234567
      if (host.endsWith('mtggoldfish.com')) {
        const match = pathname.match(/\/deck\/(?:download\/)?(\d+)/);
        if (!match) {
          res.status(400).json({
            error: 'Use a direct MTGGoldfish deck URL like https://www.mtggoldfish.com/deck/1234567',
          });
          return;
        }
        const payload = await importFromMtggoldfish(match[1], rawUrl);
        res.json(payload);
        return;
      }

      // Scryfall Deck: https://scryfall.com/@user/decks/<uuid>
      if (host.endsWith('scryfall.com')) {
        const match = pathname.match(/\/decks\/([0-9a-f\-]{36})/i);
        if (!match) {
          res.status(400).json({ error: 'Could not find a Scryfall deck UUID in that URL.' });
          return;
        }
        const payload = await importFromScryfallDeck(match[1], rawUrl);
        res.json(payload);
        return;
      }

      // Generic raw text URL (e.g. raw.githubusercontent.com, pastebin.com/raw/...)
      const text = await fetchTextWithTimeout(rawUrl, 10000);
      if (text.trim().startsWith('<')) {
        res.status(400).json({
          error: `Unsupported website (${host}). Direct URL import supports Archidekt, Moxfield, MTGGoldfish, Scryfall decks, and raw .txt decklists. For other sites, export/copy the text list and use "Paste List".`,
        });
        return;
      }
      const parsed = parseDecklistText(text);
      if (parsed.length === 0) {
        res.status(400).json({ error: 'No recognizable decklist lines found at that URL.' });
        return;
      }
      res.json({
        name: `Imported Deck (${host})`,
        format: parsed.some((l) => l.board === 'commander') ? 'commander' : 'standard',
        sourceUrl: rawUrl,
        entries: parsed,
      } satisfies ImportedDeckPayload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      res.status(502).json({ error: `Failed to import deck from URL: ${message}` });
    }
  });

  return router;
}
