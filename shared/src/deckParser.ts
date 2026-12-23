import type { Deck, DeckBoard, ParsedDeckLine } from './types.js';

const SECTION_HEADER_PATTERNS: Array<{ regex: RegExp; board: DeckBoard }> = [
  { regex: /^(?:commander|commanders|command zone)\s*:?$/i, board: 'commander' },
  { regex: /^(?:sideboard|sb|maybeboard|considering|companion)\s*:?$/i, board: 'sideboard' },
  { regex: /^(?:deck|mainboard|main|main deck|creatures|instants|sorceries|artifacts|enchantments|planeswalkers|lands|battles)\s*:?$/i, board: 'main' },
];

/**
 * Parses decklist text from Arena, MTGO, Moxfield, Archidekt, MTGGoldfish, and plain lists.
 */
export function parseDecklistText(raw: string): ParsedDeckLine[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const results: ParsedDeckLine[] = [];
  let currentBoard: DeckBoard = 'main';
  let sawAnyCard = false;
  let blankRun = 0;

  for (const originalLine of lines) {
    const trimmed = originalLine.trim();
    if (!trimmed) {
      if (sawAnyCard) blankRun++;
      continue;
    }

    // Skip comments
    if (trimmed.startsWith('//') || trimmed.startsWith('#')) {
      const cleanedComment = trimmed.replace(/^[/#\s]+/, '').trim();
      const matchedCommentHeader = SECTION_HEADER_PATTERNS.find((p) =>
        p.regex.test(cleanedComment)
      );
      if (matchedCommentHeader) {
        currentBoard = matchedCommentHeader.board;
        blankRun = 0;
      }
      continue;
    }

    // Check section headers like "Commander", "Deck", "Sideboard:"
    const matchedHeader = SECTION_HEADER_PATTERNS.find((p) => p.regex.test(trimmed));
    if (matchedHeader) {
      currentBoard = matchedHeader.board;
      blankRun = 0;
      continue;
    }

    // Handle "SB: 2 Negate" prefix
    let lineBoard: DeckBoard = currentBoard;
    let workLine = trimmed;
    if (/^SB:\s*/i.test(workLine)) {
      lineBoard = 'sideboard';
      workLine = workLine.replace(/^SB:\s*/i, '');
    } else if (/^CMDR:\s*/i.test(workLine)) {
      lineBoard = 'commander';
      workLine = workLine.replace(/^CMDR:\s*/i, '');
    }

    // Archidekt/Moxfield inline category annotations: [Commander], [Sideboard], [Maybeboard]
    if (/\[commander\]/i.test(workLine) || /\*CMDR\*/i.test(workLine)) {
      lineBoard = 'commander';
    } else if (/\[(sideboard|maybeboard)\]/i.test(workLine)) {
      lineBoard = 'sideboard';
    }

    // Strip foil/etched markers (*F*, *E*, *CMDR*), Moxfield/Archidekt categories [Ramp], #tags, ^tags
    workLine = workLine
      .replace(/\*[A-Z0-9+]+\*/gi, '')
      .replace(/\[[^\]]+\]/g, '')
      .replace(/\^[^^]+\^/g, '')
      .replace(/\s+#\S+/g, '')
      .trim();

    // Parse quantity + card name + optional (SET) collectorNum
    const qtyMatch = workLine.match(/^(\d+)\s*[xX]?\s+(.+)$/);
    if (!qtyMatch) {
      // Allow single card line without leading quantity if it looks like a card name (e.g. "Sol Ring")
      if (/^[A-Za-z0-9'"][A-Za-z0-9\s,'\-/!&:.]+$/.test(workLine) && !workLine.includes(':')) {
        const parsedSingle = extractCardMeta(workLine);
        if (parsedSingle.name) {
          results.push({
            quantity: 1,
            name: parsedSingle.name,
            setCode: parsedSingle.setCode,
            collectorNumber: parsedSingle.collectorNumber,
            board: lineBoard,
          });
          sawAnyCard = true;
          blankRun = 0;
        }
      }
      continue;
    }

    const quantity = Math.max(1, Math.min(99, parseInt(qtyMatch[1], 10)));
    const remainder = qtyMatch[2].trim();
    const { name, setCode, collectorNumber } = extractCardMeta(remainder);

    if (!name) continue;

    // If blank line separated a tiny trailing section in MTGO style without explicit header,
    // keep currentBoard unless explicit header was used (safer for Commander lists with blank lines)
    void blankRun;

    results.push({
      quantity,
      name,
      setCode,
      collectorNumber,
      board: lineBoard,
    });
    sawAnyCard = true;
    blankRun = 0;
  }

  return mergeDuplicateLines(results);
}

function extractCardMeta(text: string): {
  name: string;
  setCode?: string;
  collectorNumber?: string;
} {
  // Match trailing "(SET) 123a" or "(SET)" (e.g. "Sol Ring (CMM) 972" or "Delver of Secrets (ISD) 51")
  const arenaMatch = text.match(/^(.+?)\s+\(([A-Za-z0-9]{2,6})\)(?:\s+([A-Za-z0-9\-★]+))?\s*$/);
  if (arenaMatch) {
    return {
      name: cleanCardName(arenaMatch[1]),
      setCode: arenaMatch[2].toLowerCase(),
      collectorNumber: arenaMatch[3],
    };
  }

  // Match Archidekt style "Sol Ring (cmd)" without collector number
  const parenSetMatch = text.match(/^(.+?)\s+\(([A-Za-z0-9]{2,6})\)\s*$/);
  if (parenSetMatch) {
    return {
      name: cleanCardName(parenSetMatch[1]),
      setCode: parenSetMatch[2].toLowerCase(),
    };
  }

  return { name: cleanCardName(text) };
}

function cleanCardName(rawName: string): string {
  return rawName
    .replace(/\s+/g, ' ')
    .replace(/\s+\/\s+/g, ' // ')
    .trim();
}

function mergeDuplicateLines(lines: ParsedDeckLine[]): ParsedDeckLine[] {
  const map = new Map<string, ParsedDeckLine>();
  for (const line of lines) {
    const key = `${line.board}::${line.name.toLowerCase()}::${line.setCode ?? ''}::${line.collectorNumber ?? ''}`;
    const existing = map.get(key);
    if (existing) {
      existing.quantity += line.quantity;
    } else {
      map.set(key, { ...line });
    }
  }
  return Array.from(map.values());
}

export function exportDeckToText(deck: Deck): string {
  const sections: string[] = [];
  const commanders = deck.cards.filter((c) => c.board === 'commander');
  const main = deck.cards.filter((c) => c.board === 'main');
  const side = deck.cards.filter((c) => c.board === 'sideboard');

  const formatEntry = (entry: Deck['cards'][number]) => {
    const setPart = entry.card.setCode ? ` (${entry.card.setCode.toUpperCase()})` : '';
    const numPart =
      entry.card.setCode && entry.card.collectorNumber ? ` ${entry.card.collectorNumber}` : '';
    return `${entry.quantity} ${entry.card.name}${setPart}${numPart}`;
  };

  if (commanders.length > 0) {
    sections.push('Commander\n' + commanders.map(formatEntry).join('\n'));
  }
  if (main.length > 0) {
    sections.push('Deck\n' + main.map(formatEntry).join('\n'));
  }
  if (side.length > 0) {
    sections.push('Sideboard\n' + side.map(formatEntry).join('\n'));
  }
  return sections.join('\n\n');
}
