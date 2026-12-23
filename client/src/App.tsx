import React, { useEffect, useRef, useState } from 'react';
import { Camera, Package, Users, Play, Sparkles } from 'lucide-react';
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

interface SavedSeat {
  roomCode: string;
  playerId: string;
  playerName: string;
}

function loadSavedSeat(): SavedSeat | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_SEAT_KEY);
    return raw ? (JSON.parse(raw) as SavedSeat) : null;
  } catch {
    return null;
  }
}

function saveSeat(seat: SavedSeat | null): void {
  try {
    if (!seat) sessionStorage.removeItem(ACTIVE_SEAT_KEY);
    else sessionStorage.setItem(ACTIVE_SEAT_KEY, JSON.stringify(seat));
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

  // Room Lobby Modal state
  const [lobbyOpen, setLobbyOpen] = useState(false);
  const [lobbyDeckId, setLobbyDeckId] = useState<string | null>(null);
  const [initialRoomCode, setInitialRoomCode] = useState('');

  const wsRef = useRef<TabletopWsClient | null>(null);

  // Persist decks whenever they change
  useEffect(() => {
    saveDecks(decks);
  }, [decks]);

  // Initialize WebSocket client & auto-reclaim seat on page reload if ?room=CODE matches
  useEffect(() => {
    const client = new TabletopWsClient({
      onStatus: setWsStatus,
      onJoined: (code, pid, state) => {
        const joinedPlayer = state.players.find((p) => p.id === pid);
        saveSeat({
          roomCode: code,
          playerId: pid,
          playerName: joinedPlayer?.name || loadPlayerName() || 'Planeswalker',
        });
        setMyPlayerId(pid);
        setRoomState(state);
        setTableMode('online');
        setLobbyOpen(false);
        setLobbyError(null);
        const url = new URL(window.location.href);
        url.searchParams.set('room', code);
        window.history.replaceState({}, '', url.toString());
      },
      onState: (state) => {
        setRoomState(state);
      },
      onError: (msg) => {
        setLobbyError(msg);
        // If auto-reconnect failed because room expired, show the lobby cleanly
        setTableMode((cur) => {
          if (cur === 'none') setLobbyOpen(true);
          return cur;
        });
      },
    });
    wsRef.current = client;

    // Check URL query parameter (?room=CODE)
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room')?.trim().toUpperCase();
    if (code) {
      const prevSeat = loadSavedSeat();
      if (prevSeat && prevSeat.roomCode === code) {
        // Seamless auto-reclaim on browser refresh!
        client.joinRoom(code, prevSeat.playerName, prevSeat.playerId);
      } else {
        setInitialRoomCode(code);
        setLobbyOpen(true);
      }
    }

    return () => {
      client.disconnect();
    };
  }, []);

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
    wsRef.current?.createRoom(name, format, deck, isPublic);
  };

  const handleJoinRoom = (code: string, name: string, deck?: Deck) => {
    setPlayerName(name);
    savePlayerName(name);
    setLobbyError(null);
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
