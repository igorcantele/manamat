import type { CardDefinition, CardFaceData, DeckBoard, RelatedTokenRef } from '@shared/types';

interface ScryfallImageUris {
  small?: string;
  normal?: string;
  large?: string;
  art_crop?: string;
}

interface ScryfallFace {
  name: string;
  mana_cost?: string;
  type_line?: string;
  oracle_text?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  image_uris?: ScryfallImageUris;
}

interface ScryfallRawCard {
  id: string;
  name: string;
  set?: string;
  collector_number?: string;
  mana_cost?: string;
  cmc?: number;
  type_line?: string;
  oracle_text?: string;
  colors?: string[];
  color_identity?: string[];
  power?: string;
  toughness?: string;
  loyalty?: string;
  layout?: string;
  image_uris?: ScryfallImageUris;
  card_faces?: ScryfallFace[];
  all_parts?: Array<{
    id: string;
    component: string;
    name: string;
    type_line?: string;
    uri?: string;
  }>;
}

const SCRYFALL_API = 'https://api.scryfall.com';

export function mapScryfallCard(raw: ScryfallRawCard): CardDefinition {
  const faces = raw.card_faces;
  const isDoubleFaced = Boolean(faces && faces.length >= 2 && faces[0].image_uris);

  const frontImage = isDoubleFaced
    ? faces![0].image_uris?.normal ?? faces![0].image_uris?.large ?? faces![0].image_uris?.small ?? ''
    : raw.image_uris?.normal ?? raw.image_uris?.large ?? raw.image_uris?.small ?? '';

  const frontArtCrop = isDoubleFaced
    ? faces![0].image_uris?.art_crop
    : raw.image_uris?.art_crop;

  let backFace: CardFaceData | undefined;
  if (isDoubleFaced && faces && faces[1]) {
    const back = faces[1];
    backFace = {
      name: back.name,
      imageUrl: back.image_uris?.normal ?? back.image_uris?.large ?? back.image_uris?.small ?? frontImage,
      artCropUrl: back.image_uris?.art_crop,
      typeLine: back.type_line ?? '',
      manaCost: back.mana_cost ?? '',
      oracleText: back.oracle_text ?? '',
      power: back.power,
      toughness: back.toughness,
      loyalty: back.loyalty,
    };
  }

  const oracleText =
    raw.oracle_text ??
    (faces ? faces.map((f) => `${f.name}\n${f.oracle_text ?? ''}`).join('\n---\n') : '');

  const relatedTokens: RelatedTokenRef[] = (raw.all_parts ?? [])
    .filter((p) => p.component === 'token')
    .map((p) => ({ id: p.id, name: p.name, uri: p.uri }));

  return {
    id: raw.id,
    name: raw.name,
    setCode: raw.set,
    collectorNumber: raw.collector_number,
    manaCost: raw.mana_cost ?? faces?.[0]?.mana_cost ?? '',
    cmc: raw.cmc ?? 0,
    typeLine: raw.type_line ?? faces?.[0]?.type_line ?? '',
    oracleText,
    colors: raw.colors ?? [],
    colorIdentity: raw.color_identity ?? [],
    power: raw.power ?? faces?.[0]?.power,
    toughness: raw.toughness ?? faces?.[0]?.toughness,
    loyalty: raw.loyalty ?? faces?.[0]?.loyalty,
    imageUrl: frontImage,
    artCropUrl: frontArtCrop,
    backFace,
    isToken: raw.layout === 'token' || raw.layout === 'double_faced_token' || (raw.type_line ?? '').toLowerCase().includes('token'),
    relatedTokens: relatedTokens.length ? relatedTokens : undefined,
  };
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function searchScryfallCards(
  query: string,
  signal?: AbortSignal
): Promise<CardDefinition[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `${SCRYFALL_API}/cards/search?q=${encodeURIComponent(q)}&unique=cards&order=edhrec`;
  const res = await fetch(url, { signal });
  if (res.status === 404) {
    // Fallback to multilingual search (matches Italian, French, German, Spanish, etc. card names!)
    const multiUrl = `${SCRYFALL_API}/cards/search?q=${encodeURIComponent(q)}&include_multilingual=true&unique=cards`;
    const multiRes = await fetch(multiUrl, { signal });
    if (!multiRes.ok) return [];
    const multiData = (await multiRes.json()) as { data?: ScryfallRawCard[] };
    return (multiData.data ?? []).slice(0, 36).map(mapScryfallCard);
  }
  if (!res.ok) throw new Error(`Scryfall search failed (${res.status})`);
  const data = (await res.json()) as { data?: ScryfallRawCard[] };
  return (data.data ?? []).slice(0, 36).map(mapScryfallCard);
}

export async function searchScryfallTokens(
  query: string,
  signal?: AbortSignal
): Promise<CardDefinition[]> {
  const q = query.trim();
  const fullQ = q ? `is:token (${q})` : 'is:token';
  const url = `${SCRYFALL_API}/cards/search?q=${encodeURIComponent(fullQ)}&unique=art&order=released`;
  const res = await fetch(url, { signal });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Token search failed (${res.status})`);
  const data = (await res.json()) as { data?: ScryfallRawCard[] };
  return (data.data ?? []).slice(0, 24).map(mapScryfallCard);
}

export async function fetchScryfallCardById(id: string): Promise<CardDefinition | null> {
  const res = await fetch(`${SCRYFALL_API}/cards/${encodeURIComponent(id)}`);
  if (!res.ok) return null;
  const raw = (await res.json()) as ScryfallRawCard;
  return mapScryfallCard(raw);
}

export async function fetchCardPrintings(cardName: string): Promise<CardDefinition[]> {
  const frontName = cardName.split('//')[0].trim();
  const q = `!"${frontName}"`;
  const url = `${SCRYFALL_API}/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = (await res.json()) as { data?: ScryfallRawCard[] };
  return (data.data ?? []).slice(0, 24).map(mapScryfallCard);
}

export async function fetchCardByFuzzyName(name: string): Promise<CardDefinition | null> {
  const cleaned = name.trim();
  if (cleaned.length < 2) return null;
  const res = await fetch(`${SCRYFALL_API}/cards/named?fuzzy=${encodeURIComponent(cleaned)}`);
  if (!res.ok) return null;
  const raw = (await res.json()) as ScryfallRawCard;
  return mapScryfallCard(raw);
}

export interface ResolveEntryInput {
  quantity: number;
  name: string;
  setCode?: string;
  collectorNumber?: string;
  scryfallId?: string;
  board: DeckBoard;
}

export interface ResolvedDeckResult {
  cards: Array<{ card: CardDefinition; quantity: number; board: DeckBoard }>;
  notFound: string[];
}

/**
 * Resolves a decklist (up to hundreds of cards) via Scryfall's batch /cards/collection endpoint
 * with automatic fuzzy fallback for any unrecognized entries.
 */
export async function resolveDeckEntries(
  entries: ResolveEntryInput[],
  onProgress?: (resolved: number, total: number) => void
): Promise<ResolvedDeckResult> {
  const total = entries.length;
  const resolvedMap = new Map<number, CardDefinition>();
  const unresolvedIndices: number[] = [];

  // Process in chunks of 75 (Scryfall max batch size)
  const chunkSize = 75;
  for (let start = 0; start < entries.length; start += chunkSize) {
    const slice = entries.slice(start, start + chunkSize);
    const identifiers = slice.map((entry) => {
      if (entry.scryfallId) return { id: entry.scryfallId };
      if (entry.setCode && entry.collectorNumber) {
        return { set: entry.setCode.toLowerCase(), collector_number: entry.collectorNumber };
      }
      if (entry.setCode) {
        return { name: entry.name.split('//')[0].trim(), set: entry.setCode.toLowerCase() };
      }
      return { name: entry.name.split('//')[0].trim() };
    });

    try {
      const res = await fetch(`${SCRYFALL_API}/cards/collection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifiers }),
      });

      if (res.ok) {
        const json = (await res.json()) as { data?: ScryfallRawCard[] };
        const returned = (json.data ?? []).map(mapScryfallCard);

        // Match returned cards back to slice entries
        const byId = new Map<string, CardDefinition>();
        const bySetNum = new Map<string, CardDefinition>();
        const byName = new Map<string, CardDefinition>();
        for (const card of returned) {
          byId.set(card.id.toLowerCase(), card);
          if (card.setCode && card.collectorNumber) {
            bySetNum.set(`${card.setCode.toLowerCase()}#${card.collectorNumber.toLowerCase()}`, card);
          }
          byName.set(card.name.toLowerCase(), card);
          const front = card.name.split('//')[0].trim().toLowerCase();
          if (!byName.has(front)) byName.set(front, card);
        }

        slice.forEach((entry, localIdx) => {
          const globalIdx = start + localIdx;
          const frontLower = entry.name.split('//')[0].trim().toLowerCase();
          const match =
            (entry.scryfallId && byId.get(entry.scryfallId.toLowerCase())) ||
            (entry.setCode &&
              entry.collectorNumber &&
              bySetNum.get(`${entry.setCode.toLowerCase()}#${entry.collectorNumber.toLowerCase()}`)) ||
            byName.get(entry.name.toLowerCase()) ||
            byName.get(frontLower);

          if (match) {
            resolvedMap.set(globalIdx, match);
          } else {
            unresolvedIndices.push(globalIdx);
          }
        });
      } else {
        slice.forEach((_, localIdx) => unresolvedIndices.push(start + localIdx));
      }
    } catch {
      slice.forEach((_, localIdx) => unresolvedIndices.push(start + localIdx));
    }

    onProgress?.(resolvedMap.size, total);
    if (start + chunkSize < entries.length) {
      await delay(90);
    }
  }

  // Fuzzy fallback for any misses (e.g. slightly misspelled name or promo collector number)
  const notFound: string[] = [];
  for (const idx of unresolvedIndices) {
    const entry = entries[idx];
    try {
      const fuzzy = await fetchCardByFuzzyName(entry.name);
      if (fuzzy) {
        resolvedMap.set(idx, fuzzy);
      } else {
        notFound.push(entry.name);
      }
    } catch {
      notFound.push(entry.name);
    }
    onProgress?.(resolvedMap.size, total);
    await delay(75);
  }

  // Merge entries with identical card.id + board
  const merged = new Map<string, { card: CardDefinition; quantity: number; board: DeckBoard }>();
  entries.forEach((entry, idx) => {
    const card = resolvedMap.get(idx);
    if (!card) return;
    const key = `${entry.board}::${card.id}`;
    const existing = merged.get(key);
    if (existing) {
      existing.quantity += entry.quantity;
    } else {
      merged.set(key, { card, quantity: entry.quantity, board: entry.board });
    }
  });

  return {
    cards: Array.from(merged.values()),
    notFound,
  };
}

/**
 * Cleans noisy OCR text from a photographed MTG card title bar into candidate search strings.
 * Preserves Unicode accented letters (e.g. Éowyn, Clavileño, Italian/French/German card titles).
 */
export function cleanOcrCardTitle(rawText: string): string[] {
  const lines = rawText
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .replace(/[{}[\]()<>|\\/_=~*^%$#@+•·©®™]+/g, ' ')
        .replace(/[^\p{L}0-9',\-\s]/gu, ' ')
        .replace(/\s+\d+\s*$/g, '')
        .replace(/^\s*\d+\s+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((l) => l.length >= 3 && /\p{L}{3,}/u.test(l));

  const candidates = new Set<string>();
  for (const line of lines) {
    // Strip short 1-letter trailing OCR artifacts from mana icons (e.g. "Sol Ring O G" -> "Sol Ring")
    const strippedTrailing = line
      .replace(/(?:\s+[\p{L}0-9]){1,3}$/u, (m) => {
        const toks = m.trim().split(/\s+/);
        return toks.every((tok) => tok.length === 1) ? '' : m;
      })
      .trim();

    if (strippedTrailing.length >= 3) candidates.add(strippedTrailing);
    if (line.length >= 3) candidates.add(line);

    const words = strippedTrailing.split(/\s+/).filter(Boolean);
    if (words.length >= 3) {
      candidates.add(words.slice(0, words.length - 1).join(' '));
    }
    if (words.length >= 4) {
      candidates.add(words.slice(0, 3).join(' '));
    }
    if (words.length >= 2 && words[0].length <= 2) {
      candidates.add(words.slice(1).join(' '));
    }
  }

  return Array.from(candidates).slice(0, 10);
}

export interface ScanMatchResult {
  bestMatch: CardDefinition | null;
  candidates: CardDefinition[];
  queryUsed: string;
}

/**
 * Matches cleaned OCR strings (English OR non-English printed names, plus optional collector hint) against Scryfall.
 */
export async function matchScannedCard(
  rawOcrText: string,
  collectorHint?: { setCode?: string; collectorNumber?: string },
  extraCandidateLines?: string[]
): Promise<ScanMatchResult> {
  const candidatesList: CardDefinition[] = [];
  const seenIds = new Set<string>();
  const addUnique = (card: CardDefinition | null) => {
    if (!card || seenIds.has(card.id)) return;
    seenIds.add(card.id);
    candidatesList.push(card);
  };

  // 1. Exact collector hint match if OCR read set + collector number cleanly
  if (collectorHint?.setCode && collectorHint?.collectorNumber) {
    try {
      const res = await fetch(
        `${SCRYFALL_API}/cards/${encodeURIComponent(collectorHint.setCode.toLowerCase())}/${encodeURIComponent(collectorHint.collectorNumber)}`
      );
      if (res.ok) {
        const raw = (await res.json()) as ScryfallRawCard;
        addUnique(mapScryfallCard(raw));
      }
    } catch {
      // ignore collector miss
    }
  }

  const combinedText = [rawOcrText, ...(extraCandidateLines ?? [])].filter(Boolean).join('\n');
  const queries = cleanOcrCardTitle(combinedText);
  let queryUsed = queries[0] ?? rawOcrText.split('\n')[0]?.trim() ?? '';

  // 2. Try Scryfall English fuzzy lookup across top cleaned candidates
  for (const q of queries.slice(0, 5)) {
    try {
      const fuzzy = await fetchCardByFuzzyName(q);
      if (fuzzy) {
        if (!candidatesList.length) queryUsed = q;
        addUnique(fuzzy);
        break;
      }
    } catch {
      // continue
    }
  }

  // 3. Multilingual exact/partial name lookup (critical for Italian, French, German, Spanish, etc. cards!)
  if (candidatesList.length === 0) {
    for (const q of queries.slice(0, 4)) {
      if (q.length < 3) continue;
      try {
        const multiRes = await fetch(
          `${SCRYFALL_API}/cards/search?q=${encodeURIComponent(`"${q}"`)}&include_multilingual=true&unique=cards`
        );
        if (multiRes.ok) {
          const data = (await multiRes.json()) as { data?: ScryfallRawCard[] };
          for (const raw of (data.data ?? []).slice(0, 6)) {
            addUnique(mapScryfallCard(raw));
          }
          if (candidatesList.length > 0) {
            queryUsed = q;
            break;
          }
        }
      } catch {
        // continue
      }
    }
  }

  // 4. Broad keyword search (both English & multilingual) for quick-confirm alternatives
  const primaryQuery = queries[0] ?? '';
  if (primaryQuery.length >= 3) {
    const searchTerms = primaryQuery
      .split(/\s+/)
      .filter((w) => w.length >= 3)
      .slice(0, 3)
      .join(' ');
    if (searchTerms.length >= 3) {
      try {
        const searched = await searchScryfallCards(searchTerms);
        for (const c of searched.slice(0, 8)) {
          addUnique(c);
        }
      } catch {
        // ignore
      }
    }
  }

  // 5. Fallback: try individual distinctive longest words from OCR if still empty
  if (candidatesList.length === 0 && queries.length > 0) {
    const longWords = Array.from(
      new Set(
        queries
          .join(' ')
          .split(/\s+/)
          .filter((w) => w.length >= 5)
      )
    )
      .sort((a, b) => b.length - a.length)
      .slice(0, 2);

    for (const word of longWords) {
      try {
        const searched = await searchScryfallCards(word);
        for (const c of searched.slice(0, 6)) {
          addUnique(c);
        }
        if (candidatesList.length > 0) {
          queryUsed = word;
          break;
        }
      } catch {
        // ignore
      }
    }
  }

  return {
    bestMatch: candidatesList[0] ?? null,
    candidates: candidatesList.slice(0, 10),
    queryUsed,
  };
}
