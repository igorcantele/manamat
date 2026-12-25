import React, { useEffect, useRef, useState } from 'react';
import { Camera, Package, Users, Play, Sparkles, AlertCircle, X } from 'lucide-react';
import {
  applyTableAction,
  createInitialRoomState,
  makeId,
  type Deck,
  type RoomState,
  type TableAction,
} from '@shared/index';
import {
  loadPlayerName,
  loadSavedDecks,
  saveDecks,
  savePlayerName,
} from './services/deckStorage';
import { TabletopWsClient, type WsConnectionStatus } from './services/wsClient';
import { DeckBuilderView } from './components/DeckBuilder/DeckBuilderView';
import { TabletopView } from './components/Tabletop/TabletopView';
import { RoomLobbyModal } from './components/Lobby/RoomLobbyModal';

type BuilderTab = 'deck' | 'scan' | 'search' | 'precons' | 'import';

const ACTIVE_SEAT_KEY = 'manamat_active_seat_v1';
const SEAT_TTL_MS = 5 * 60 * 1000;

interface SavedSeat {
  roomCode: string;
  playerId: string;
  playerName: string;
  savedAt: number;
}

function loadSavedSeat(): SavedSeat | null {
  try {
    const raw =
      sessionStorage.getItem(ACTIVE_SEAT_KEY) ?? localStorage.getItem(ACTIVE_SEAT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSeat;
    if (parsed.savedAt && Date.now() - parsed.savedAt > SEAT_TTL_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveSeat(seat: SavedSeat | null): void {
  try {
    if (!seat) {
      sessionStorage.removeItem(ACTIVE_SEAT_KEY);
      localStorage.removeItem(ACTIVE_SEAT_KEY);
    } else {
      const serialized = JSON.stringify(seat);
      sessionStorage.setItem(ACTIVE_SEAT_KEY, serialized);
      localStorage.setItem(ACTIVE_SEAT_KEY, serialized);
    }
  } catch {
    // ignore
  }
}

export function App() {
  const [decks, setDecks] = useState<Deck[]>(() => loadSavedDecks());
  const [activeDeckId, setActiveDeckId] = useState<string | null>(
    () => loadSavedDecks()[0]?.id ?? null
  );
  const [builderTab, setBuilderTab] = useState<BuilderTab>(() =>
    loadSavedDecks().length > 0 ? 'deck' : 'scan'
  );
  const [playerName, setPlayerName] = useState<string>(
    () => loadPlayerName() || 'Planeswalker'
  );

  // Active Tabletop Session State (either Solo local OR Online WS room)
  const [tableMode, setTableMode] = useState<'none' | 'solo' | 'online'>('none');
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string>('');
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('disconnected');
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [kickedNotice, setKickedNotice] = useState<string | null>(null);

  // Room Lobby Modal state
  const [lobbyOpen, setLobbyOpen] = useState(false);
  const [lobbyDeckId, setLobbyDeckId] = useState<string | null>(null);
  const [initialRoomCode, setInitialRoomCode] = useState('');

  const wsRef = useRef<TabletopWsClient | null>(null);

  // Persist decks whenever they change
  useEffect(() => {
    saveDecks(decks);
  }, [decks]);

  // Initialize WebSocket client & auto-reclaim seat on reload / reopened tab if ?room=CODE matches
  useEffect(() => {
    const client = new TabletopWsClient({
      onStatus: setWsStatus,
      onJoined: (code, pid, state) => {
        const joinedPlayer = state.players.find((p) => p.id === pid);
        saveSeat({
          roomCode: code,
          playerId: pid,
          playerName: joinedPlayer?.name || loadPlayerName() || 'Planeswalker',
          savedAt: Date.now(),
        });
        setMyPlayerId(pid);
        setRoomState(state);
        setTableMode('online');
        setLobbyOpen(false);
        setLobbyError(null);
        setKickedNotice(null);
        const url = new URL(window.location.href);
        url.searchParams.set('room', code);
        window.history.replaceState({}, '', url.toString());
      },
      onState: (state) => {
        setRoomState(state);
      },
      onKicked: (reason) => {
        saveSeat(null);
        setTableMode('none');
        setRoomState(null);
        setKickedNotice(reason);
        const url = new URL(window.location.href);
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
      },
      onError: (msg) => {
        setLobbyError(msg);
        setTableMode((cur) => {
          if (cur === 'none') setLobbyOpen(true);
          return cur;
        });
      },
    });
    wsRef.current = client;

    // Close WebSocket promptly when closing the browser tab so the server immediately detects disconnect
    const onPageHide = () => {
      client.closeSocketOnUnload();
    };
    window.addEventListener('pagehide', onPageHide);

    // Check URL query parameter (?room=CODE)
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room')?.trim().toUpperCase();
    if (code) {
      const prevSeat = loadSavedSeat();
      if (prevSeat && prevSeat.roomCode === code) {
        client.joinRoom(code, prevSeat.playerName, prevSeat.playerId);
      } else {
        setInitialRoomCode(code);
        setLobbyOpen(true);
      }
    }

    return () => {
      window.removeEventListener('pagehide', onPageHide);
      client.disconnect();
    };
  }, []);

  // Track real user activity while seated in an online room (throttled every 30s)
  // so players watching others' turns stay active while truly AFK tabs get kicked after 5 min.
  useEffect(() => {
    if (tableMode !== 'online') return;
    let lastSent = Date.now();
    const markActive = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastSent >= 30_000) {
        lastSent = now;
        wsRef.current?.sendActivity();
      }
    };
    window.addEventListener('pointerdown', markActive, { passive: true });
    window.addEventListener('keydown', markActive);
    return () => {
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
    };
  }, [tableMode]);

  const handleSaveDeck = (updated: Deck) => {
    setDecks((prev) => {
      const exists = prev.some((d) => d.id === updated.id);
      return exists
        ? prev.map((d) => (d.id === updated.id ? updated : d))
        : [updated, ...prev];
    });
    setActiveDeckId(updated.id);
  };

  const handleDeleteDeck = (id: string) => {
    setDecks((prev) => {
      const next = prev.filter((d) => d.id !== id);
      if (activeDeckId === id) setActiveDeckId(next[0]?.id ?? null);
      return next;
    });
  };

  const startSoloSession = (deck: Deck, formatOverride?: 'commander' | '1v1') => {
    wsRef.current?.disconnect();
    saveSeat(null);
    const pid = makeId('solo');
    const format: 'commander' | '1v1' =
      formatOverride ?? (deck.format === 'standard' ? '1v1' : 'commander');
    let state = createInitialRoomState('SOLO', format, pid, playerName || 'You');
    state = applyTableAction(state, pid, { type: 'LOAD_DECK', deck, resetLife: true });
    state = applyTableAction(state, pid, { type: 'DRAW', count: 7 });
    setMyPlayerId(pid);
    setRoomState(state);
    setTableMode('solo');
    setLobbyOpen(false);
    setKickedNotice(null);
  };

  const handleCreateRoom = (
    name: string,
    format: 'commander' | '1v1',
    deck?: Deck,
    isPublic = true
  ) => {
    setPlayerName(name);
    savePlayerName(name);
    setLobbyError(null);
    setKickedNotice(null);
    wsRef.current?.createRoom(name, format, deck, isPublic);
  };

  const handleJoinRoom = (code: string, name: string, deck?: Deck) => {
    setPlayerName(name);
    savePlayerName(name);
    setLobbyError(null);
    setKickedNotice(null);
    const prevSeat = loadSavedSeat();
    const reclaimId =
      prevSeat && prevSeat.roomCode === code.toUpperCase() ? prevSeat.playerId : undefined;
    wsRef.current?.joinRoom(code, name, reclaimId, deck);
  };

  const handleTableAction = (action: TableAction) => {
    if (tableMode === 'solo') {
      setRoomState((prev) => (prev ? applyTableAction(prev, myPlayerId, action) : prev));
    } else if (tableMode === 'online') {
      wsRef.current?.sendAction(action);
    }
  };

  const handleExitTable = () => {
    if (tableMode === 'online') {
      wsRef.current?.leaveAndDisconnect();
    } else {
      wsRef.current?.disconnect();
    }
    saveSeat(null);
    setTableMode('none');
    setRoomState(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  };

  const activeDeck = decks.find((d) => d.id === activeDeckId) ?? decks[0] ?? null;

  // Fullscreen Tabletop Mode
  if (tableMode !== 'none' && roomState) {
    return (
      <>
        <TabletopView
          roomState={roomState}
          myPlayerId={myPlayerId}
          isSolo={tableMode === 'solo'}
          connectionStatus={wsStatus}
          savedDecks={decks}
          onSaveDeck={handleSaveDeck}
          onAction={handleTableAction}
          onKickPlayer={(targetPlayerId) => wsRef.current?.kickPlayer(targetPlayerId)}
          onOpenOnlineLobby={() => {
            setLobbyDeckId(activeDeck?.id ?? null);
            setLobbyError(null);
            setLobbyOpen(true);
          }}
          onExit={handleExitTable}
        />
        {lobbyOpen && (
          <RoomLobbyModal
            decks={decks}
            defaultDeckId={lobbyDeckId ?? activeDeckId}
            initialRoomCode={initialRoomCode}
            initialPlayerName={playerName}
            errorMessage={lobbyError}
            connecting={wsStatus === 'connecting'}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onPlaySolo={startSoloSession}
            onClose={() => setLobbyOpen(false)}
          />
        )}
      </>
    );
  }

  // Deck Workshop & Main Landing Shell
  return (
    <div className="flex min-h-screen flex-col bg-[#0a0d14] text-slate-100">
      {/* Global Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 shadow-lg shadow-amber-500/20">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold tracking-wide text-amber-300 leading-none">
                ManaMat
              </h1>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Manual MTG Online Tabletop · Camera Card Scanner · Precon & URL Deck Importer
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBuilderTab('scan')}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500/60 hover:bg-slate-800"
            >
              <Camera className="h-3.5 w-3.5 text-amber-400" />
              Scan Cards
            </button>
            <button
              type="button"
              onClick={() => setBuilderTab('precons')}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500/60 hover:bg-slate-800"
            >
              <Package className="h-3.5 w-3.5 text-sky-400" />
              Precons
            </button>
            {activeDeck && activeDeck.cards.length > 0 && (
              <button
                type="button"
                onClick={() => startSoloSession(activeDeck)}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
              >
                <Play className="h-3.5 w-3.5" />
                Solo Playtest
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setLobbyDeckId(activeDeck?.id ?? null);
                setLobbyError(null);
                setLobbyOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400"
            >
              <Users className="h-3.5 w-3.5" />
              Online Room
            </button>
          </div>
        </div>
      </header>

      {/* Kicked / Inactivity Removal Notice */}
      {kickedNotice && (
        <div className="mx-auto mt-3 flex w-full max-w-[1600px] items-center justify-between gap-2 px-4">
          <div className="flex flex-1 items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-2.5 text-xs text-amber-100">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
              {kickedNotice}
            </span>
            <button
              type="button"
              onClick={() => setKickedNotice(null)}
              className="rounded p-1 text-amber-300 hover:bg-amber-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Deck Workshop */}
      <DeckBuilderView
        decks={decks}
        activeDeckId={activeDeckId}
        initialTab={builderTab}
        onSelectDeck={setActiveDeckId}
        onSaveDeck={handleSaveDeck}
        onDeleteDeck={handleDeleteDeck}
        onPlaySolo={(d) => startSoloSession(d)}
        onPlayOnline={(d) => {
          setLobbyDeckId(d.id);
          setLobbyError(null);
          setLobbyOpen(true);
        }}
      />

      {/* Online Room Lobby Modal */}
      {lobbyOpen && (
        <RoomLobbyModal
          decks={decks}
          defaultDeckId={lobbyDeckId ?? activeDeckId}
          initialRoomCode={initialRoomCode}
          initialPlayerName={playerName}
          errorMessage={lobbyError}
          connecting={wsStatus === 'connecting'}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onPlaySolo={startSoloSession}
          onClose={() => setLobbyOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
