import type { CardDefinition, Deck, DeckBoard } from '@shared/types';
import { makeId } from '@shared/tableEngine';

const DECKS_KEY = 'manamat_decks_v1';
const PLAYER_NAME_KEY = 'manamat_player_name_v1';

export function loadSavedDecks(): Deck[] {
  try {
    const raw = localStorage.getItem(DECKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as Deck[];
  } catch {
    return [];
  }
}

export function saveDecks(decks: Deck[]): void {
  try {
    localStorage.setItem(DECKS_KEY, JSON.stringify(decks));
  } catch {
    // Handle quota exceeded gracefully (e.g. if user saved many raw custom photos)
    console.warn('Could not save decks to localStorage (storage quota may be full).');
  }
}

export function loadPlayerName(): string {
  try {
    return localStorage.getItem(PLAYER_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): void {
  try {
    localStorage.setItem(PLAYER_NAME_KEY, name);
  } catch {
    // ignore
  }
}

export function createEmptyDeck(
  name = 'Untitled Deck',
  format: Deck['format'] = 'commander'
): Deck {
  const now = Date.now();
  return {
    id: makeId('deck'),
    name,
    format,
    cards: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function addCardToDeck(
  deck: Deck,
  card: CardDefinition,
  quantity = 1,
  board: DeckBoard = 'main'
): Deck {
  const existingIdx = deck.cards.findIndex(
    (entry) => entry.card.id === card.id && entry.board === board
  );
  const nextCards = [...deck.cards];
  if (existingIdx !== -1) {
    nextCards[existingIdx] = {
      ...nextCards[existingIdx],
      quantity: Math.min(99, nextCards[existingIdx].quantity + quantity),
    };
  } else {
    nextCards.push({ card, quantity, board });
  }

  const coverImageUrl =
    board === 'commander' && card.artCropUrl
      ? card.artCropUrl
      : deck.coverImageUrl ?? card.artCropUrl ?? card.imageUrl;

  return {
    ...deck,
    coverImageUrl,
    cards: nextCards,
    updatedAt: Date.now(),
  };
}

export function updateDeckCardQuantity(
  deck: Deck,
  cardId: string,
  board: DeckBoard,
  delta: number
): Deck {
  const nextCards = deck.cards
    .map((entry) => {
      if (entry.card.id === cardId && entry.board === board) {
        return { ...entry, quantity: entry.quantity + delta };
      }
      return entry;
    })
    .filter((entry) => entry.quantity > 0);

  return { ...deck, cards: nextCards, updatedAt: Date.now() };
}

export function moveDeckCardBoard(
  deck: Deck,
  cardId: string,
  fromBoard: DeckBoard,
  toBoard: DeckBoard
): Deck {
  if (fromBoard === toBoard) return deck;
  const source = deck.cards.find((e) => e.card.id === cardId && e.board === fromBoard);
  if (!source) return deck;
  const withoutSource = deck.cards.filter(
    (e) => !(e.card.id === cardId && e.board === fromBoard)
  );
  const existingTarget = withoutSource.find(
    (e) => e.card.id === cardId && e.board === toBoard
  );
  const nextCards = existingTarget
    ? withoutSource.map((e) =>
        e.card.id === cardId && e.board === toBoard
          ? { ...e, quantity: e.quantity + source.quantity }
          : e
      )
    : [...withoutSource, { ...source, board: toBoard }];

  const coverImageUrl =
    toBoard === 'commander' && source.card.artCropUrl
      ? source.card.artCropUrl
      : deck.coverImageUrl;

  return { ...deck, coverImageUrl, cards: nextCards, updatedAt: Date.now() };
}

export function getDeckStats(deck: Deck) {
  let commanderCount = 0;
  let mainCount = 0;
  let sideCount = 0;
  const colorSet = new Set<string>();
  const curve: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };

  for (const entry of deck.cards) {
    if (entry.board === 'commander') commanderCount += entry.quantity;
    else if (entry.board === 'sideboard') sideCount += entry.quantity;
    else mainCount += entry.quantity;

    for (const c of entry.card.colorIdentity ?? []) colorSet.add(c);

    if (entry.board !== 'sideboard' && !entry.card.typeLine.toLowerCase().includes('land')) {
      const bucket = Math.min(6, Math.max(0, Math.round(entry.card.cmc || 0)));
      curve[bucket] = (curve[bucket] ?? 0) + entry.quantity;
    }
  }

  return {
    commanderCount,
    mainCount,
    sideCount,
    playableTotal: commanderCount + mainCount,
    colors: ['W', 'U', 'B', 'R', 'G'].filter((c) => colorSet.has(c)),
    curve,
  };
}

export function downloadDeckJson(deck: Deck): void {
  const blob = new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${deck.name.replace(/[^a-z0-9\-_]+/gi, '_').toLowerCase() || 'deck'}.manamat.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedDeckJson(rawText: string): Deck | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<Deck>;
    if (!parsed || typeof parsed.name !== 'string' || !Array.isArray(parsed.cards)) {
      return null;
    }
    const now = Date.now();
    return {
      id: makeId('deck'),
      name: parsed.name,
      format: parsed.format === 'standard' || parsed.format === 'casual' ? parsed.format : 'commander',
      description: parsed.description,
      sourceUrl: parsed.sourceUrl,
      coverImageUrl: parsed.coverImageUrl,
      cards: parsed.cards,
      createdAt: now,
      updatedAt: now,
    };
  } catch {
    return null;
  }
}
