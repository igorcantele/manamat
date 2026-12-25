import {
  HIDDEN_CARD_DEF,
  PHASES,
  PLAYER_COLORS,
  type ActionLogEntry,
  type CardInstance,
  type Deck,
  type ManaPool,
  type PlayerState,
  type RoomState,
  type TableAction,
  type ZoneName,
} from './types.js';

let idCounter = 1;
export function makeId(prefix = 'id'): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyManaPool(): ManaPool {
  return { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createPlayerState(
  id: string,
  name: string,
  seatIndex: number,
  startingLife: number,
  userId?: string
): PlayerState {
  return {
    id,
    userId,
    name: name.trim() || `Player ${seatIndex + 1}`,
    color: PLAYER_COLORS[seatIndex % PLAYER_COLORS.length],
    connected: true,
    life: startingLife,
    poison: 0,
    energy: 0,
    experience: 0,
    storm: 0,
    commanderTax: 0,
    commanderDamage: {},
    monarch: false,
    initiative: false,
    manaPool: createEmptyManaPool(),
    topCardRevealed: false,
    handRevealed: false,
    library: [],
    hand: [],
    battlefield: [],
    graveyard: [],
    exile: [],
    command: [],
  };
}

export function createInitialRoomState(
  roomCode: string,
  format: 'commander' | '1v1',
  hostId: string,
  hostName: string,
  hostUserId?: string
): RoomState {
  const startingLife = format === 'commander' ? 40 : 20;
  const host = createPlayerState(hostId, hostName, 0, startingLife, hostUserId);
  return {
    roomCode,
    hostId,
    format,
    startingLife,
    turnNumber: 1,
    activePlayerId: hostId,
    phase: 'main1',
    players: [host],
    arrows: [],
    log: [
      {
        id: makeId('log'),
        timestamp: Date.now(),
        kind: 'system',
        message: `${host.name} created the table (${format === 'commander' ? 'Commander · 40 life' : '1v1 · 20 life'}).`,
      },
    ],
    nextZIndex: 10,
  };
}

function appendLog(
  state: RoomState,
  entry: Omit<ActionLogEntry, 'id' | 'timestamp'>
): ActionLogEntry[] {
  const next: ActionLogEntry = {
    id: makeId('log'),
    timestamp: Date.now(),
    ...entry,
  };
  const updated = [...state.log, next];
  return updated.length > 150 ? updated.slice(updated.length - 150) : updated;
}

function getZoneArray(player: PlayerState, zone: ZoneName): CardInstance[] {
  return player[zone];
}

function setZoneArray(player: PlayerState, zone: ZoneName, cards: CardInstance[]): PlayerState {
  return { ...player, [zone]: cards };
}

function findCardAcrossRoom(
  state: RoomState,
  instanceId: string
): { playerIndex: number; zone: ZoneName; cardIndex: number; card: CardInstance } | null {
  const zones: ZoneName[] = ['battlefield', 'hand', 'library', 'graveyard', 'exile', 'command'];
  for (let pIdx = 0; pIdx < state.players.length; pIdx++) {
    const player = state.players[pIdx];
    for (const zone of zones) {
      const list = player[zone];
      const cIdx = list.findIndex((c) => c.instanceId === instanceId);
      if (cIdx !== -1) {
        return { playerIndex: pIdx, zone, cardIndex: cIdx, card: list[cIdx] };
      }
    }
  }
  return null;
}

function computeNextFreeSpot(battlefield: CardInstance[], isLand: boolean): { x: number; y: number } {
  // Place lands along the lower row (y ~ 72%) and non-lands along the upper/mid row (y ~ 34%)
  const baseY = isLand ? 73 : 32;
  const rowCount = battlefield.filter((c) => Math.abs(c.y - baseY) < 18).length;
  const col = rowCount % 7;
  const wrapRow = Math.floor(rowCount / 7);
  const x = Math.min(88, 12 + col * 12 + (wrapRow % 2) * 4);
  const y = Math.min(86, Math.max(14, baseY + (wrapRow % 2) * (isLand ? -10 : 16)));
  return { x, y };
}

function buildDeckInstances(deck: Deck, playerId: string, startZ: number): {
  library: CardInstance[];
  command: CardInstance[];
  nextZ: number;
} {
  const library: CardInstance[] = [];
  const command: CardInstance[] = [];
  let z = startZ;

  for (const entry of deck.cards) {
    if (entry.board === 'sideboard') continue;
    for (let i = 0; i < entry.quantity; i++) {
      const instance: CardInstance = {
        instanceId: makeId('card'),
        ownerId: playerId,
        controllerId: playerId,
        card: entry.card,
        zone: entry.board === 'commander' ? 'command' : 'library',
        tapped: false,
        flipped: false,
        faceDown: false,
        revealedToAll: false,
        x: 50,
        y: 50,
        zIndex: z++,
        counters: [],
      };
      if (entry.board === 'commander') {
        command.push(instance);
      } else {
        library.push(instance);
      }
    }
  }

  return {
    library: shuffleArray(library),
    command,
    nextZ: z,
  };
}

export function applyTableAction(
  prevState: RoomState,
  actorPlayerId: string,
  action: TableAction
): RoomState {
  const actorIndex = prevState.players.findIndex((p) => p.id === actorPlayerId);
  if (actorIndex === -1) return prevState;
  const actor = prevState.players[actorIndex];

  const updatePlayer = (
    players: PlayerState[],
    playerId: string,
    updater: (p: PlayerState) => PlayerState
  ): PlayerState[] => players.map((p) => (p.id === playerId ? updater(p) : p));

  switch (action.type) {
    case 'LOAD_DECK': {
      const { library, command, nextZ } = buildDeckInstances(
        action.deck,
        actorPlayerId,
        prevState.nextZIndex
      );
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        deckName: action.deck.name,
        deckId: action.deck.id,
        library,
        command,
        hand: [],
        battlefield: [],
        graveyard: [],
        exile: [],
        commanderTax: 0,
        manaPool: createEmptyManaPool(),
        life: action.resetLife ? prevState.startingLife : p.life,
        poison: action.resetLife ? 0 : p.poison,
      }));
      return {
        ...prevState,
        players,
        nextZIndex: nextZ,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: `loaded deck "${action.deck.name}" (${library.length} in library${command.length ? `, ${command.length} in command zone` : ''}).`,
        }),
      };
    }

    case 'DRAW': {
      const count = Math.max(1, Math.min(20, action.count));
      if (actor.library.length === 0) return prevState;
      const actual = Math.min(count, actor.library.length);
      const drawn = actor.library.slice(0, actual).map((c) => ({
        ...c,
        zone: 'hand' as ZoneName,
        tapped: false,
        faceDown: false,
        revealedToAll: false,
        counters: [],
        annotation: undefined,
      }));
      const remaining = actor.library.slice(actual);
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        library: remaining,
        hand: [...p.hand, ...drawn],
      }));
      return {
        ...prevState,
        players,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: `drew ${actual === 1 ? 'a card' : `${actual} cards`}.`,
        }),
      };
    }

    case 'SHUFFLE_LIBRARY': {
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        library: shuffleArray(p.library),
      }));
      return {
        ...prevState,
        players,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: 'shuffled their library.',
        }),
      };
    }

    case 'MULLIGAN': {
      const drawCount = Math.max(0, Math.min(10, action.drawCount ?? 7));
      const returned = actor.hand.map((c) => ({
        ...c,
        zone: 'library' as ZoneName,
        revealedToAll: false,
        faceDown: false,
      }));
      const shuffled = shuffleArray([...actor.library, ...returned]);
      const actual = Math.min(drawCount, shuffled.length);
      const nextHand = shuffled.slice(0, actual).map((c) => ({
        ...c,
        zone: 'hand' as ZoneName,
      }));
      const nextLibrary = shuffled.slice(actual);
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        library: nextLibrary,
        hand: nextHand,
      }));
      return {
        ...prevState,
        players,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: `mulliganed and drew ${actual} cards.`,
        }),
      };
    }

    case 'MILL': {
      const actual = Math.min(Math.max(1, action.count), actor.library.length);
      if (actual === 0) return prevState;
      const milled = actor.library.slice(0, actual).map((c) => ({
        ...c,
        zone: 'graveyard' as ZoneName,
        tapped: false,
        faceDown: false,
        flipped: false,
        counters: [],
        annotation: undefined,
      }));
      const remaining = actor.library.slice(actual);
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        library: remaining,
        graveyard: [...milled.reverse(), ...p.graveyard],
      }));
      const names = milled.map((c) => c.card.name).join(', ');
      return {
        ...prevState,
        players,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: `milled ${actual}: ${names}.`,
        }),
      };
    }

    case 'EXILE_TOP': {
      const actual = Math.min(Math.max(1, action.count), actor.library.length);
      if (actual === 0) return prevState;
      const exiled = actor.library.slice(0, actual).map((c) => ({
        ...c,
        zone: 'exile' as ZoneName,
        tapped: false,
        faceDown: Boolean(action.faceDown),
        flipped: false,
        counters: [],
        annotation: undefined,
      }));
      const remaining = actor.library.slice(actual);
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        library: remaining,
        exile: [...exiled.reverse(), ...p.exile],
      }));
      const label = action.faceDown
        ? `${actual} card${actual === 1 ? '' : 's'} face-down`
        : exiled.map((c) => c.card.name).join(', ');
      return {
        ...prevState,
        players,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: `exiled from top of library: ${label}.`,
        }),
      };
    }

    case 'MOVE_CARD': {
      const found = findCardAcrossRoom(prevState, action.instanceId);
      if (!found) return prevState;

      const sourcePlayer = prevState.players[found.playerIndex];
      const destPlayerId = action.targetPlayerId ?? sourcePlayer.id;
      const destPlayer = prevState.players.find((p) => p.id === destPlayerId);
      if (!destPlayer) return prevState;

      // Remove from source zone
      const nextSourceZone = getZoneArray(sourcePlayer, found.zone).filter(
        (c) => c.instanceId !== action.instanceId
      );

      let z = prevState.nextZIndex;
      const isLand = found.card.card.typeLine.toLowerCase().includes('land');
      const spot = computeNextFreeSpot(destPlayer.battlefield, isLand);

      const enteringBattlefield = action.toZone === 'battlefield';
      const leavingBattlefield = found.zone === 'battlefield' && !enteringBattlefield;

      const movedCard: CardInstance = {
        ...found.card,
        controllerId: destPlayerId,
        zone: action.toZone,
        tapped:
          action.tapped !== undefined
            ? action.tapped
            : leavingBattlefield
              ? false
              : found.card.tapped,
        flipped: leavingBattlefield ? false : found.card.flipped,
        faceDown:
          action.faceDown !== undefined
            ? action.faceDown
            : action.toZone === 'graveyard' || action.toZone === 'hand' || action.toZone === 'library'
              ? false
              : found.card.faceDown,
        revealedToAll: action.toZone === 'hand' ? found.card.revealedToAll : false,
        counters: leavingBattlefield ? [] : found.card.counters,
        annotation: leavingBattlefield ? undefined : found.card.annotation,
        x: action.x !== undefined ? clampCoord(action.x) : enteringBattlefield ? spot.x : found.card.x,
        y: action.y !== undefined ? clampCoord(action.y) : enteringBattlefield ? spot.y : found.card.y,
        zIndex: enteringBattlefield ? z++ : found.card.zIndex,
      };

      let players = updatePlayer(prevState.players, sourcePlayer.id, (p) =>
        setZoneArray(p, found.zone, nextSourceZone)
      );

      players = updatePlayer(players, destPlayerId, (p) => {
        const destList = [...getZoneArray(p, action.toZone)];
        if (action.toZone === 'library') {
          if (action.position === 'bottom') {
            destList.push(movedCard);
          } else {
            destList.unshift(movedCard);
          }
        } else if (action.toZone === 'graveyard' || action.toZone === 'exile') {
          destList.unshift(movedCard);
        } else if (action.position === 'index' && action.index !== undefined) {
          const idx = Math.max(0, Math.min(destList.length, action.index));
          destList.splice(idx, 0, movedCard);
        } else {
          destList.push(movedCard);
        }
        return setZoneArray(p, action.toZone, destList);
      });

      const hideName =
        movedCard.faceDown ||
        (found.zone === 'hand' && action.toZone === 'library') ||
        (found.zone === 'library' && action.toZone === 'hand');
      const cardLabel = hideName ? 'a card' : found.card.card.name;
      const destLabel =
        action.toZone === 'library'
          ? action.position === 'bottom'
            ? 'bottom of library'
            : 'top of library'
          : action.toZone;
      const transferNote =
        destPlayerId !== sourcePlayer.id ? ` (to ${destPlayer.name})` : '';
      const faceDownNote = movedCard.faceDown ? ' face-down' : '';

      return {
        ...prevState,
        players,
        nextZIndex: z,
        arrows: prevState.arrows.filter(
          (a) => a.fromCardId !== action.instanceId && a.toCardId !== action.instanceId
        ),
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: `moved ${cardLabel}${faceDownNote} from ${found.zone} to ${destLabel}${transferNote}.`,
        }),
      };
    }

    case 'MOVE_CARDS_BATCH': {
      let current = prevState;
      for (const instanceId of action.instanceIds) {
        current = applyTableAction(current, actorPlayerId, {
          type: 'MOVE_CARD',
          instanceId,
          toZone: action.toZone,
          position: action.position,
          faceDown: action.faceDown,
        });
      }
      return current;
    }

    case 'REORDER_TOP_LIBRARY': {
      const peekCount = Math.min(action.peekCount, actor.library.length);
      const peekedCards = actor.library.slice(0, peekCount);
      const remainingLibrary = actor.library.slice(peekCount);
      const peekMap = new Map(peekedCards.map((c) => [c.instanceId, c]));

      const toTop: CardInstance[] = [];
      const toBottom: CardInstance[] = [];
      const toHand: CardInstance[] = [];
      const toBattlefield: CardInstance[] = [];
      const toGraveyard: CardInstance[] = [];
      const toExile: CardInstance[] = [];
      let z = prevState.nextZIndex;

      const handled = new Set<string>();
      for (const disp of action.dispositions) {
        const card = peekMap.get(disp.instanceId);
        if (!card || handled.has(disp.instanceId)) continue;
        handled.add(disp.instanceId);
        switch (disp.destination) {
          case 'top':
            toTop.push({ ...card, zone: 'library', faceDown: false });
            break;
          case 'bottom':
            toBottom.push({ ...card, zone: 'library', faceDown: false });
            break;
          case 'hand':
            toHand.push({ ...card, zone: 'hand', faceDown: false });
            break;
          case 'battlefield': {
            const spot = computeNextFreeSpot(
              [...actor.battlefield, ...toBattlefield],
              card.card.typeLine.toLowerCase().includes('land')
            );
            toBattlefield.push({
              ...card,
              zone: 'battlefield',
              faceDown: Boolean(disp.faceDown),
              x: spot.x,
              y: spot.y,
              zIndex: z++,
            });
            break;
          }
          case 'graveyard':
            toGraveyard.unshift({ ...card, zone: 'graveyard', faceDown: false });
            break;
          case 'exile':
            toExile.unshift({ ...card, zone: 'exile', faceDown: Boolean(disp.faceDown) });
            break;
        }
      }

      // Any untouched peeked card stays on top
      for (const c of peekedCards) {
        if (!handled.has(c.instanceId)) {
          toTop.push(c);
        }
      }

      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        library: [...toTop, ...remainingLibrary, ...toBottom],
        hand: [...p.hand, ...toHand],
        battlefield: [...p.battlefield, ...toBattlefield],
        graveyard: [...toGraveyard, ...p.graveyard],
        exile: [...toExile, ...p.exile],
      }));

      const parts: string[] = [];
      if (toTop.length) parts.push(`${toTop.length} top`);
      if (toBottom.length) parts.push(`${toBottom.length} bottom`);
      if (toHand.length) parts.push(`${toHand.length} hand`);
      if (toBattlefield.length) parts.push(`${toBattlefield.length} battlefield`);
      if (toGraveyard.length) parts.push(`${toGraveyard.length} graveyard`);
      if (toExile.length) parts.push(`${toExile.length} exile`);

      return {
        ...prevState,
        players,
        nextZIndex: z,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: `looked at top ${peekCount} cards (${parts.join(', ')}).`,
        }),
      };
    }

    case 'MOVE_ON_BATTLEFIELD': {
      const moveMap = new Map(action.moves.map((m) => [m.instanceId, m]));
      let z = prevState.nextZIndex;
      const players = prevState.players.map((p) => {
        let changed = false;
        const battlefield = p.battlefield.map((c) => {
          const m = moveMap.get(c.instanceId);
          if (!m) return c;
          changed = true;
          return {
            ...c,
            x: clampCoord(m.x),
            y: clampCoord(m.y),
            zIndex: action.bringToFront !== false ? z++ : c.zIndex,
          };
        });
        return changed ? { ...p, battlefield } : p;
      });
      return { ...prevState, players, nextZIndex: z };
    }

    case 'TAP_CARDS': {
      const idSet = new Set(action.instanceIds);
      const tappedNames: string[] = [];
      const untappedNames: string[] = [];
      const players = prevState.players.map((p) => {
        let changed = false;
        const battlefield = p.battlefield.map((c) => {
          if (!idSet.has(c.instanceId)) return c;
          changed = true;
          const nextTapped = action.tapped !== undefined ? action.tapped : !c.tapped;
          const label = c.faceDown ? 'a face-down card' : c.card.name;
          if (nextTapped) tappedNames.push(label);
          else untappedNames.push(label);
          return { ...c, tapped: nextTapped };
        });
        return changed ? { ...p, battlefield } : p;
      });

      let msg = '';
      if (tappedNames.length && !untappedNames.length) {
        msg =
          tappedNames.length === 1
            ? `tapped ${tappedNames[0]}.`
            : `tapped ${tappedNames.length} permanents.`;
      } else if (untappedNames.length && !tappedNames.length) {
        msg =
          untappedNames.length === 1
            ? `untapped ${untappedNames[0]}.`
            : `untapped ${untappedNames.length} permanents.`;
      } else if (tappedNames.length || untappedNames.length) {
        msg = `toggled tap on ${tappedNames.length + untappedNames.length} permanents.`;
      }

      return {
        ...prevState,
        players,
        log: msg
          ? appendLog(prevState, {
              playerId: actor.id,
              playerName: actor.name,
              kind: 'action',
              message: msg,
            })
          : prevState.log,
      };
    }

    case 'UNTAP_ALL': {
      let state = {
        ...prevState,
        players: updatePlayer(prevState.players, actorPlayerId, (p) => ({
          ...p,
          battlefield: p.battlefield.map((c) => ({ ...c, tapped: false })),
          manaPool: createEmptyManaPool(),
        })),
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: 'untapped all permanents.',
        }),
      };
      if (action.alsoDraw) {
        state = applyTableAction(state, actorPlayerId, { type: 'DRAW', count: 1 });
      }
      return state;
    }

    case 'FLIP_CARD': {
      let flippedName = '';
      const players = prevState.players.map((p) => ({
        ...p,
        battlefield: p.battlefield.map((c) => {
          if (c.instanceId !== action.instanceId) return c;
          const nextFlipped = !c.flipped;
          flippedName = nextFlipped && c.card.backFace ? c.card.backFace.name : c.card.name;
          return { ...c, flipped: nextFlipped };
        }),
      }));
      return {
        ...prevState,
        players,
        log: flippedName
          ? appendLog(prevState, {
              playerId: actor.id,
              playerName: actor.name,
              kind: 'action',
              message: `transformed card to ${flippedName}.`,
            })
          : prevState.log,
      };
    }

    case 'TOGGLE_FACE_DOWN': {
      let desc = '';
      const players = prevState.players.map((p) => ({
        ...p,
        battlefield: p.battlefield.map((c) => {
          if (c.instanceId !== action.instanceId) return c;
          const nextFaceDown = !c.faceDown;
          desc = nextFaceDown
            ? 'turned a permanent face-down.'
            : `turned ${c.card.name} face-up.`;
          return { ...c, faceDown: nextFaceDown };
        }),
        exile: p.exile.map((c) => {
          if (c.instanceId !== action.instanceId) return c;
          const nextFaceDown = !c.faceDown;
          desc = nextFaceDown
            ? 'turned an exiled card face-down.'
            : `revealed exiled card ${c.card.name}.`;
          return { ...c, faceDown: nextFaceDown };
        }),
      }));
      return {
        ...prevState,
        players,
        log: desc
          ? appendLog(prevState, {
              playerId: actor.id,
              playerName: actor.name,
              kind: 'action',
              message: desc,
            })
          : prevState.log,
      };
    }

    case 'REVEAL_CARD': {
      let revealedCardName = '';
      let nowRevealed = false;
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        hand: p.hand.map((c) => {
          if (c.instanceId !== action.instanceId) return c;
          nowRevealed = !c.revealedToAll;
          revealedCardName = c.card.name;
          return { ...c, revealedToAll: nowRevealed };
        }),
      }));
      return {
        ...prevState,
        players,
        log: revealedCardName
          ? appendLog(prevState, {
              playerId: actor.id,
              playerName: actor.name,
              kind: 'action',
              message: nowRevealed
                ? `revealed ${revealedCardName} from hand.`
                : 'hid a previously revealed card in hand.',
            })
          : prevState.log,
      };
    }

    case 'TOGGLE_HAND_REVEALED': {
      const nextVal = !actor.handRevealed;
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        handRevealed: nextVal,
      }));
      return {
        ...prevState,
        players,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: nextVal ? 'revealed their entire hand.' : 'hid their hand.',
        }),
      };
    }

    case 'TOGGLE_TOP_REVEALED': {
      const nextVal = !actor.topCardRevealed;
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        topCardRevealed: nextVal,
      }));
      return {
        ...prevState,
        players,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: nextVal
            ? 'started playing with top card of library revealed.'
            : 'stopped revealing top card of library.',
        }),
      };
    }

    case 'SET_Z_ORDER': {
      let z = prevState.nextZIndex;
      const players = prevState.players.map((p) => {
        const exists = p.battlefield.some((c) => c.instanceId === action.instanceId);
        if (!exists) return p;
        const minZ = Math.min(...p.battlefield.map((c) => c.zIndex), 10);
        return {
          ...p,
          battlefield: p.battlefield.map((c) =>
            c.instanceId === action.instanceId
              ? { ...c, zIndex: action.direction === 'front' ? z++ : Math.max(1, minZ - 1) }
              : c
          ),
        };
      });
      return { ...prevState, players, nextZIndex: z };
    }

    case 'UPDATE_COUNTER': {
      const label = action.label.trim();
      if (!label) return prevState;
      const defaultColor =
        label === '+1/+1'
          ? '#10b981'
          : label === '-1/-1'
            ? '#ef4444'
            : label === 'Loyalty'
              ? '#f59e0b'
              : '#6366f1';
      const players = prevState.players.map((p) => ({
        ...p,
        battlefield: p.battlefield.map((c) => {
          if (c.instanceId !== action.instanceId) return c;
          const existing = c.counters.find(
            (ctr) => ctr.label.toLowerCase() === label.toLowerCase()
          );
          let nextCounters = c.counters;
          if (existing) {
            const nextCount = existing.count + action.delta;
            if (nextCount <= 0) {
              nextCounters = c.counters.filter((ctr) => ctr.id !== existing.id);
            } else {
              nextCounters = c.counters.map((ctr) =>
                ctr.id === existing.id ? { ...ctr, count: nextCount } : ctr
              );
            }
          } else if (action.delta > 0) {
            nextCounters = [
              ...c.counters,
              {
                id: makeId('ctr'),
                label,
                count: action.delta,
                color: action.color ?? defaultColor,
              },
            ];
          }
          return { ...c, counters: nextCounters };
        }),
      }));
      return { ...prevState, players };
    }

    case 'SET_ANNOTATION': {
      const text = action.annotation.trim();
      const players = prevState.players.map((p) => ({
        ...p,
        battlefield: p.battlefield.map((c) =>
          c.instanceId === action.instanceId
            ? { ...c, annotation: text || undefined }
            : c
        ),
      }));
      return { ...prevState, players };
    }

    case 'SPAWN_TOKEN': {
      const count = Math.max(1, Math.min(20, action.count));
      let z = prevState.nextZIndex;
      const created: CardInstance[] = [];
      for (let i = 0; i < count; i++) {
        const spot =
          action.x !== undefined && action.y !== undefined
            ? { x: clampCoord(action.x + i * 2.5), y: clampCoord(action.y + i * 2) }
            : computeNextFreeSpot([...actor.battlefield, ...created], false);
        created.push({
          instanceId: makeId('tok'),
          ownerId: actorPlayerId,
          controllerId: actorPlayerId,
          card: { ...action.card, isToken: true },
          zone: 'battlefield',
          tapped: false,
          flipped: false,
          faceDown: false,
          revealedToAll: true,
          x: spot.x,
          y: spot.y,
          zIndex: z++,
          counters: [],
          isTokenInstance: true,
        });
      }
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        battlefield: [...p.battlefield, ...created],
      }));
      return {
        ...prevState,
        players,
        nextZIndex: z,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: `created ${count}× ${action.card.name} token${count === 1 ? '' : 's'}.`,
        }),
      };
    }

    case 'CLONE_CARD': {
      const found = findCardAcrossRoom(prevState, action.instanceId);
      if (!found) return prevState;
      const z = prevState.nextZIndex;
      const clone: CardInstance = {
        ...found.card,
        instanceId: makeId('clone'),
        ownerId: actorPlayerId,
        controllerId: actorPlayerId,
        zone: 'battlefield',
        tapped: false,
        x: clampCoord(found.card.x + 4),
        y: clampCoord(found.card.y + 4),
        zIndex: z,
        counters: [],
        annotation: 'Copy',
        isTokenInstance: true,
      };
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => ({
        ...p,
        battlefield: [...p.battlefield, clone],
      }));
      return {
        ...prevState,
        players,
        nextZIndex: z + 1,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: `cloned ${found.card.card.name}.`,
        }),
      };
    }

    case 'DELETE_TOKEN': {
      const found = findCardAcrossRoom(prevState, action.instanceId);
      if (!found) return prevState;
      const sourcePlayer = prevState.players[found.playerIndex];
      const players = updatePlayer(prevState.players, sourcePlayer.id, (p) =>
        setZoneArray(
          p,
          found.zone,
          getZoneArray(p, found.zone).filter((c) => c.instanceId !== action.instanceId)
        )
      );
      return {
        ...prevState,
        players,
        arrows: prevState.arrows.filter(
          (a) => a.fromCardId !== action.instanceId && a.toCardId !== action.instanceId
        ),
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: `removed token ${found.card.card.name}.`,
        }),
      };
    }

    case 'UPDATE_PLAYER_STAT': {
      const targetId = action.targetPlayerId ?? actorPlayerId;
      const target = prevState.players.find((p) => p.id === targetId);
      if (!target) return prevState;
      const currentVal = target[action.stat];
      const nextVal =
        action.value !== undefined
          ? action.value
          : currentVal + (action.delta ?? 0);
      const clampedVal =
        action.stat === 'life' ? nextVal : Math.max(0, nextVal);
      const players = updatePlayer(prevState.players, targetId, (p) => ({
        ...p,
        [action.stat]: clampedVal,
      }));
      const diff = clampedVal - currentVal;
      const diffText = diff >= 0 ? `+${diff}` : `${diff}`;
      return {
        ...prevState,
        players,
        log:
          action.stat === 'life' || action.stat === 'poison'
            ? appendLog(prevState, {
                playerId: target.id,
                playerName: target.name,
                kind: 'action',
                message: `${action.stat} ${diffText} (now ${clampedVal}).`,
              })
            : prevState.log,
      };
    }

    case 'UPDATE_COMMANDER_DAMAGE': {
      const target = prevState.players.find((p) => p.id === action.targetPlayerId);
      const source = prevState.players.find((p) => p.id === action.fromPlayerId);
      if (!target || !source) return prevState;
      const prevDmg = target.commanderDamage[action.fromPlayerId] ?? 0;
      const nextDmg = Math.max(0, prevDmg + action.delta);
      const actualDelta = nextDmg - prevDmg;
      const players = updatePlayer(prevState.players, target.id, (p) => ({
        ...p,
        commanderDamage: {
          ...p.commanderDamage,
          [action.fromPlayerId]: nextDmg,
        },
        life: action.alsoAdjustLife ? p.life - actualDelta : p.life,
      }));
      return {
        ...prevState,
        players,
        log: appendLog(prevState, {
          playerId: target.id,
          playerName: target.name,
          kind: 'action',
          message: `commander damage from ${source.name}: ${nextDmg}${action.alsoAdjustLife ? ` (life ${target.life - actualDelta})` : ''}.`,
        }),
      };
    }

    case 'TOGGLE_PLAYER_BADGE': {
      const alreadyHas = actor[action.badge];
      const players = prevState.players.map((p) => ({
        ...p,
        [action.badge]: p.id === actorPlayerId ? !alreadyHas : false,
      }));
      const label = action.badge === 'monarch' ? 'the Monarch' : 'the Initiative';
      return {
        ...prevState,
        players,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: alreadyHas ? `dropped ${label}.` : `claimed ${label}!`,
        }),
      };
    }

    case 'UPDATE_MANA_POOL': {
      const players = updatePlayer(prevState.players, actorPlayerId, (p) => {
        if (action.clear) {
          return { ...p, manaPool: createEmptyManaPool() };
        }
        if (!action.color) return p;
        const nextVal = Math.max(0, p.manaPool[action.color] + (action.delta ?? 1));
        return {
          ...p,
          manaPool: { ...p.manaPool, [action.color]: nextVal },
        };
      });
      return { ...prevState, players };
    }

    case 'SET_PHASE': {
      return {
        ...prevState,
        phase: action.phase,
      };
    }

    case 'PASS_TURN': {
      const curIdx = prevState.players.findIndex((p) => p.id === prevState.activePlayerId);
      const nextIdx = (curIdx + 1) % prevState.players.length;
      const nextPlayer = prevState.players[nextIdx];
      const nextTurn = nextIdx === 0 ? prevState.turnNumber + 1 : prevState.turnNumber;
      const players = prevState.players.map((p) => ({
        ...p,
        manaPool: createEmptyManaPool(),
        storm: 0,
      }));
      return {
        ...prevState,
        players,
        activePlayerId: nextPlayer.id,
        turnNumber: nextTurn,
        phase: 'untap',
        arrows: [],
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'system',
          message: `passed turn → Turn ${nextTurn} (${nextPlayer.name}).`,
        }),
      };
    }

    case 'ADD_ARROW': {
      const arrow = {
        id: makeId('arr'),
        fromPlayerId: actorPlayerId,
        fromCardId: action.fromCardId,
        toPlayerId: action.toPlayerId,
        toCardId: action.toCardId,
        color: actor.color,
        createdAt: Date.now(),
      };
      return {
        ...prevState,
        arrows: [...prevState.arrows.slice(-15), arrow],
      };
    }

    case 'CLEAR_ARROWS': {
      return {
        ...prevState,
        arrows: action.onlyMine
          ? prevState.arrows.filter((a) => a.fromPlayerId !== actorPlayerId)
          : [],
      };
    }

    case 'ROLL_DICE': {
      const sides = Math.max(2, Math.min(100, action.sides));
      const count = Math.max(1, Math.min(10, action.count));
      const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);
      const total = rolls.reduce((a, b) => a + b, 0);
      const detail = count > 1 ? `[${rolls.join(', ')}] = ${total}` : `${total}`;
      return {
        ...prevState,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'dice',
          message: `rolled ${count}d${sides}: ${detail}`,
        }),
      };
    }

    case 'FLIP_COIN': {
      const count = Math.max(1, Math.min(10, action.count));
      const flips = Array.from({ length: count }, () =>
        Math.random() < 0.5 ? 'Heads' : 'Tails'
      );
      return {
        ...prevState,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'dice',
          message: `flipped ${count === 1 ? 'a coin' : `${count} coins`}: ${flips.join(', ')}`,
        }),
      };
    }

    case 'ROLL_HIGH_FIRST': {
      const results = prevState.players.map((p) => ({
        name: p.name,
        roll: Math.floor(Math.random() * 20) + 1,
      }));
      const summary = results.map((r) => `${r.name}: ${r.roll}`).join(' · ');
      return {
        ...prevState,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'dice',
          message: `High Roll (d20) → ${summary}`,
        }),
      };
    }

    case 'CHAT': {
      const text = action.text.trim().slice(0, 300);
      if (!text) return prevState;
      return {
        ...prevState,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'chat',
          message: text,
        }),
      };
    }

    case 'RESET_PLAYER_BOARD': {
      // Collect all non-token cards owned by this player back into their library (or command zone if commander)
      const ownedNonTokens: CardInstance[] = [];
      const zones: ZoneName[] = ['battlefield', 'hand', 'library', 'graveyard', 'exile'];
      let players = prevState.players.map((p) => {
        const nextP = { ...p };
        for (const z of zones) {
          const kept: CardInstance[] = [];
          for (const c of p[z]) {
            if (c.ownerId === actorPlayerId) {
              if (!c.isTokenInstance) {
                ownedNonTokens.push({
                  ...c,
                  controllerId: actorPlayerId,
                  zone: 'library',
                  tapped: false,
                  flipped: false,
                  faceDown: false,
                  revealedToAll: false,
                  counters: [],
                  annotation: undefined,
                });
              }
            } else {
              kept.push(c);
            }
          }
          nextP[z] = kept;
        }
        return nextP;
      });

      players = updatePlayer(players, actorPlayerId, (p) => ({
        ...p,
        library: shuffleArray(ownedNonTokens),
        life: prevState.startingLife,
        poison: 0,
        energy: 0,
        experience: 0,
        storm: 0,
        commanderTax: 0,
        commanderDamage: {},
        manaPool: createEmptyManaPool(),
      }));

      return {
        ...prevState,
        players,
        arrows: prevState.arrows.filter((a) => a.fromPlayerId !== actorPlayerId),
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'action',
          message: 'reset their board and shuffled library.',
        }),
      };
    }

    case 'SET_STARTING_LIFE': {
      const life = Math.max(1, Math.min(999, action.life));
      const players = prevState.players.map((p) => ({ ...p, life }));
      return {
        ...prevState,
        startingLife: life,
        players,
        log: appendLog(prevState, {
          playerId: actor.id,
          playerName: actor.name,
          kind: 'system',
          message: `set everyone's life total to ${life}.`,
        }),
      };
    }

    default:
      return prevState;
  }
}

function clampCoord(v: number): number {
  return Math.max(4, Math.min(96, Math.round(v * 10) / 10));
}

function maskCard(c: CardInstance): CardInstance {
  return {
    ...c,
    card: HIDDEN_CARD_DEF,
  };
}

/**
 * Strips hidden information (other players' private hands, libraries, and face-down cards)
 * before transmitting state over the network to viewerPlayerId.
 */
export function sanitizeRoomStateForPlayer(
  state: RoomState,
  viewerPlayerId: string
): RoomState {
  return {
    ...state,
    players: state.players.map((p) => {
      if (p.id === viewerPlayerId) return p;
      return {
        ...p,
        hand: p.hand.map((c) => (p.handRevealed || c.revealedToAll ? c : maskCard(c))),
        library: p.library.map((c, idx) =>
          idx === 0 && p.topCardRevealed ? c : maskCard(c)
        ),
        battlefield: p.battlefield.map((c) => (c.faceDown ? maskCard(c) : c)),
        exile: p.exile.map((c) => (c.faceDown ? maskCard(c) : c)),
      };
    }),
  };
}

export { PHASES };
