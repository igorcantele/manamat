import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Shuffle,
  RotateCcw,
  Sparkles,
  Dices,
  Crosshair,
  Eye,
  EyeOff,
  Search,
  Copy,
  Check,
  ChevronRight,
  LogOut,
  MessageSquare,
  Crown,
  Flame,
  Shield,
  BookOpen,
  Maximize2,
  Minimize2,
  Send,
  FolderOpen,
  Keyboard,
  ChevronDown,
  ChevronUp,
  GripVertical,
  GripHorizontal,
  Move,
  PanelRight,
  Package,
  Link2,
  Users,
  X,
  MoreHorizontal,
  UserX,
  Trophy,
  UserPlus,
} from 'lucide-react';
import {
  PHASES,
  type AuthUser,
  type CardDefinition,
  type CardInstance,
  type Deck,
  type FriendRecord,
  type ManaPool,
  type RoomState,
  type TableAction,
  type ZoneName,
} from '@shared/types';
import { CardBack } from '../common/CardBack';
import { CardPreviewPane } from '../common/CardPreviewPane';
import { BattlefieldCard } from './BattlefieldCard';
import { CardContextMenu } from './CardContextMenu';
import {
  CountersModal,
  DiceModal,
  LoadDeckModal,
  ScryPeekModal,
  TokenModal,
  ZoneBrowserModal,
  type LoadDeckTab,
} from './TableModals';

interface TabletopViewProps {
  roomState: RoomState;
  myPlayerId: string;
  isSolo: boolean;
  connectionStatus: string;
  savedDecks: Deck[];
  authUser?: AuthUser | null;
  friends?: FriendRecord[];
  onSaveDeck: (deck: Deck) => void;
  onAction: (action: TableAction) => void;
  onKickPlayer?: (targetPlayerId: string) => void;
  onInviteFriend?: (friendUserId: string) => Promise<void>;
  onSaveGameHistory?: (winnerName?: string, notes?: string) => Promise<void>;
  onOpenOnlineLobby?: () => void;
  onExit: () => void;
}

const MANA_KEYS: Array<{ key: keyof ManaPool; bg: string; label: string }> = [
  { key: 'W', bg: 'bg-amber-100 text-amber-950', label: 'W' },
  { key: 'U', bg: 'bg-sky-500 text-white', label: 'U' },
  { key: 'B', bg: 'bg-purple-900 text-purple-100', label: 'B' },
  { key: 'R', bg: 'bg-red-600 text-white', label: 'R' },
  { key: 'G', bg: 'bg-emerald-600 text-white', label: 'G' },
  { key: 'C', bg: 'bg-slate-400 text-slate-950', label: 'C' },
];

export const TabletopView: React.FC<TabletopViewProps> = ({
  roomState,
  myPlayerId,
  isSolo,
  connectionStatus,
  savedDecks,
  authUser,
  friends = [],
  onSaveDeck,
  onAction,
  onKickPlayer,
  onInviteFriend,
  onSaveGameHistory,
  onOpenOnlineLobby,
  onExit,
}) => {
  const myPlayer = roomState.players.find((p) => p.id === myPlayerId) ?? roomState.players[0];
  const opponents = roomState.players.filter((p) => p.id !== myPlayer.id);
  const isHost = !isSolo && roomState.hostId === myPlayer.id;
  const hasAnyCards =
    myPlayer.library.length +
      myPlayer.hand.length +
      myPlayer.battlefield.length +
      myPlayer.graveyard.length +
      myPlayer.exile.length +
      myPlayer.command.length >
    0;

  // Selection, Hover Inspector, Context Menu
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hovered, setHovered] = useState<{
    card: CardDefinition | null;
    flipped: boolean;
    hidden: boolean;
  }>({ card: null, flipped: false, hidden: false });
  const [contextMenu, setContextMenu] = useState<{
    instance: CardInstance;
    x: number;
    y: number;
  } | null>(null);

  // Modals & Drawers
  const [showTokens, setShowTokens] = useState(false);
  const [showDice, setShowDice] = useState(false);
  const [showCounters, setShowCounters] = useState(false);
  const [showLoadDeckTab, setShowLoadDeckTab] = useState<LoadDeckTab | null>(null);
  const [showPlayersModal, setShowPlayersModal] = useState(false);
  const [showSaveGameModal, setShowSaveGameModal] = useState(false);
  const [winnerChoice, setWinnerChoice] = useState('');
  const [gameNotes, setGameNotes] = useState('');
  const [savingGame, setSavingGame] = useState(false);
  const [gameSavedFeedback, setGameSavedFeedback] = useState(false);
  const [invitedFriendIds, setInvitedFriendIds] = useState<Record<string, boolean>>({});
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [scryCount, setScryCount] = useState<number | null>(null);
  const [zoneBrowser, setZoneBrowser] = useState<{
    playerId: string;
    zone: ZoneName;
    title: string;
  } | null>(null);
  const [expandedOppId, setExpandedOppId] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [showSidebar, setShowSidebar] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [sidebarWidth, setSidebarWidth] = useState(330);
  const [inspectorHeight, setInspectorHeight] = useState(270);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [chatOnlyFilter, setChatOnlyFilter] = useState(false);
  const [chatFloating, setChatFloating] = useState(false);
  const [floatBox, setFloatBox] = useState({ x: 40, y: 80, w: 380, h: 420 });
  const [mobileLibMenuOpen, setMobileLibMenuOpen] = useState(false);
  const [mobileManaOpen, setMobileManaOpen] = useState(false);
  const [fullInspect, setFullInspect] = useState<{
    card: CardDefinition;
    flipped: boolean;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [chatText, setChatText] = useState('');
  const logEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Target Arrow Drawing Mode
  const [arrowMode, setArrowMode] = useState(false);
  const [arrowDraft, setArrowDraft] = useState<{
    fromCardId?: string;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);

  // Dragging & Marquee Selection State
  const tableContainerRef = useRef<HTMLDivElement | null>(null);
  const myMatRef = useRef<HTMLDivElement | null>(null);
  const [dragVisual, setDragVisual] = useState<{
    ids: string[];
    dxPct: number;
    dyPct: number;
    overZone: ZoneName | null;
  } | null>(null);
  const [handDrag, setHandDrag] = useState<{
    card: CardInstance;
    clientX: number;
    clientY: number;
    shiftKey: boolean;
  } | null>(null);
  const [marquee, setMarquee] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // Arrow coordinates recomputed on layout/state changes
  const [renderedArrows, setRenderedArrows] = useState<
    Array<{ id: string; x1: number; y1: number; x2: number; y2: number; color: string }>
  >([]);

  const recomputeArrows = useCallback(() => {
    const root = tableContainerRef.current;
    if (!root || roomState.arrows.length === 0) {
      setRenderedArrows([]);
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const next: Array<{ id: string; x1: number; y1: number; x2: number; y2: number; color: string }> =
      [];

    const locatePoint = (cardId?: string, playerId?: string) => {
      if (cardId) {
        const el = root.querySelector(`[data-card-id="${CSS.escape(cardId)}"]`);
        if (el) {
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2 - rootRect.left, y: r.top + r.height / 2 - rootRect.top };
        }
      }
      if (playerId) {
        const el = root.querySelector(`[data-player-mat="${CSS.escape(playerId)}"]`);
        if (el) {
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2 - rootRect.left, y: r.top + r.height / 2 - rootRect.top };
        }
      }
      return null;
    };

    for (const arr of roomState.arrows) {
      const from = locatePoint(arr.fromCardId, arr.fromPlayerId);
      const to = locatePoint(arr.toCardId, arr.toPlayerId);
      if (from && to) {
        next.push({ id: arr.id, x1: from.x, y1: from.y, x2: to.x, y2: to.y, color: arr.color });
      }
    }
    setRenderedArrows(next);
  }, [roomState.arrows, roomState.players]);

  useEffect(() => {
    recomputeArrows();
    window.addEventListener('resize', recomputeArrows);
    return () => window.removeEventListener('resize', recomputeArrows);
  }, [recomputeArrows]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        setSelectedIds([]);
        setArrowMode(false);
        setArrowDraft(null);
        setContextMenu(null);
        return;
      }
      if (key === 'd') {
        onAction({ type: 'DRAW', count: 1 });
      } else if (key === 'u') {
        onAction({ type: 'UNTAP_ALL' });
      } else if (key === 's') {
        onAction({ type: 'SHUFFLE_LIBRARY' });
      } else if (key === 't' && selectedIds.length > 0) {
        onAction({ type: 'TAP_CARDS', instanceIds: selectedIds });
      } else if (key === 'f' && selectedIds.length === 1) {
        onAction({ type: 'FLIP_CARD', instanceId: selectedIds[0] });
      } else if (key === 'm' && selectedIds.length === 1) {
        onAction({ type: 'TOGGLE_FACE_DOWN', instanceId: selectedIds[0] });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onAction, selectedIds]);

  const detectDropZone = (clientX: number, clientY: number): ZoneName | null => {
    const els = document.elementsFromPoint(clientX, clientY);
    for (const el of els) {
      const zoneAttr = (el as HTMLElement).dataset?.dropZone as ZoneName | undefined;
      if (zoneAttr) return zoneAttr;
    }
    return null;
  };

  // Dragging cards already on your battlefield
  const handleBattlefieldDragStart = (
    instance: CardInstance,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    const mat = myMatRef.current;
    if (!mat) return;
    const matRect = mat.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const groupIds = selectedIds.includes(instance.instanceId)
      ? selectedIds
      : [instance.instanceId];

    let movedEnough = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!movedEnough && Math.hypot(dx, dy) < 5) return;
      movedEnough = true;
      const dxPct = (dx / matRect.width) * 100;
      const dyPct = (dy / matRect.height) * 100;
      const overZone = detectDropZone(ev.clientX, ev.clientY);
      setDragVisual({ ids: groupIds, dxPct, dyPct, overZone });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);

      if (movedEnough) {
        const dropZone = detectDropZone(ev.clientX, ev.clientY);
        if (dropZone && dropZone !== 'battlefield') {
          onAction({
            type: 'MOVE_CARDS_BATCH',
            instanceIds: groupIds,
            toZone: dropZone,
            position: 'top',
          });
          setSelectedIds([]);
        } else {
          const dxPct = ((ev.clientX - startX) / matRect.width) * 100;
          const dyPct = ((ev.clientY - startY) / matRect.height) * 100;
          const moves = groupIds
            .map((id) => {
              const card = myPlayer.battlefield.find((c) => c.instanceId === id);
              if (!card) return null;
              return { instanceId: id, x: card.x + dxPct, y: card.y + dyPct };
            })
            .filter((m): m is { instanceId: string; x: number; y: number } => Boolean(m));
          if (moves.length > 0) {
            onAction({ type: 'MOVE_ON_BATTLEFIELD', moves, bringToFront: true });
          }
        }
      }
      setDragVisual(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Dragging cards from Hand / Command Zone onto Playmat or other zones
  const startZoneCardDrag = (
    card: CardInstance,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (e.button === 2) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;

    const onMove = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
      dragging = true;
      setHandDrag({
        card,
        clientX: ev.clientX,
        clientY: ev.clientY,
        shiftKey: ev.shiftKey,
      });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (dragging) {
        const dropZone = detectDropZone(ev.clientX, ev.clientY);
        const mat = myMatRef.current;
        if (dropZone && dropZone !== card.zone) {
          onAction({
            type: 'MOVE_CARD',
            instanceId: card.instanceId,
            toZone: dropZone,
            position: 'top',
            faceDown: ev.shiftKey && dropZone === 'battlefield',
          });
        } else if (mat) {
          const r = mat.getBoundingClientRect();
          if (
            ev.clientX >= r.left &&
            ev.clientX <= r.right &&
            ev.clientY >= r.top &&
            ev.clientY <= r.bottom
          ) {
            const x = ((ev.clientX - r.left) / r.width) * 100;
            const y = ((ev.clientY - r.top) / r.height) * 100;
            onAction({
              type: 'MOVE_CARD',
              instanceId: card.instanceId,
              toZone: 'battlefield',
              x,
              y,
              faceDown: ev.shiftKey,
            });
          }
        }
      }
      setHandDrag(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Marquee multi-select on empty playmat
  const handleMatPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || arrowMode) return;
    const mat = myMatRef.current;
    if (!mat) return;
    const rect = mat.getBoundingClientRect();
    const x1 = ((e.clientX - rect.left) / rect.width) * 100;
    const y1 = ((e.clientY - rect.top) / rect.height) * 100;
    setSelectedIds([]);

    const onMove = (ev: PointerEvent) => {
      const x2 = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
      const y2 = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
      setMarquee({ x1, y1, x2, y2 });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const x2 = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
      const y2 = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
      if (Math.abs(x2 - x1) > 2 || Math.abs(y2 - y1) > 2) {
        const minX = Math.min(x1, x2);
        const maxX = Math.max(x1, x2);
        const minY = Math.min(y1, y2);
        const maxY = Math.max(y1, y2);
        const hits = myPlayer.battlefield
          .filter((c) => c.x >= minX && c.x <= maxX && c.y >= minY && c.y <= maxY)
          .map((c) => c.instanceId);
        setSelectedIds(hits);
      }
      setMarquee(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Targeting Arrow Drag
  const handleArrowStart = (instance: CardInstance, e: React.PointerEvent<HTMLDivElement>) => {
    const root = tableContainerRef.current;
    if (!root) return;
    const r = root.getBoundingClientRect();
    const startX = e.clientX - r.left;
    const startY = e.clientY - r.top;
    setArrowDraft({
      fromCardId: instance.instanceId,
      startX,
      startY,
      curX: startX,
      curY: startY,
    });

    const onMove = (ev: PointerEvent) => {
      setArrowDraft((prev) =>
        prev ? { ...prev, curX: ev.clientX - r.left, curY: ev.clientY - r.top } : null
      );
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const els = document.elementsFromPoint(ev.clientX, ev.clientY);
      let targetCardId: string | undefined;
      let targetPlayerId: string | undefined;
      for (const el of els) {
        const h = el as HTMLElement;
        if (!targetCardId && h.dataset?.cardId && h.dataset.cardId !== instance.instanceId) {
          targetCardId = h.dataset.cardId;
          targetPlayerId = h.dataset.playerId;
        }
        if (!targetPlayerId && h.dataset?.playerMat) {
          targetPlayerId = h.dataset.playerMat;
        }
      }
      if (targetPlayerId) {
        onAction({
          type: 'ADD_ARROW',
          fromCardId: instance.instanceId,
          toPlayerId: targetPlayerId,
          toCardId: targetCardId,
        });
      }
      setArrowDraft(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${roomState.roomCode}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // Auto-scroll log/chat to newest entry
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomState.log.length, chatFloating, chatOnlyFilter]);

  // Drag left border of right sidebar to resize width smoothly
  const startSidebarWidthDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(240, Math.min(Math.min(620, window.innerWidth - 280), startW + (startX - ev.clientX)));
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag horizontal splitter between Card Preview and Chat/Log
  const startInspectorSplitDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = inspectorHeight;
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(110, Math.min(window.innerHeight - 240, startH + (ev.clientY - startY)));
      setInspectorHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag floating chat header to move anywhere on screen
  const startFloatingChatDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = floatBox.x;
    const origY = floatBox.y;
    const onMove = (ev: PointerEvent) => {
      setFloatBox((prev) => ({
        ...prev,
        x: Math.max(8, Math.min(window.innerWidth - 160, origX + (ev.clientX - startX))),
        y: Math.max(44, Math.min(window.innerHeight - 80, origY + (ev.clientY - startY))),
      }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag floating chat bottom-right corner to resize width & height
  const startFloatingChatResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = floatBox.w;
    const origH = floatBox.h;
    const onMove = (ev: PointerEvent) => {
      setFloatBox((prev) => ({
        ...prev,
        w: Math.max(260, Math.min(window.innerWidth - prev.x - 12, origW + (ev.clientX - startX))),
        h: Math.max(220, Math.min(window.innerHeight - prev.y - 12, origH + (ev.clientY - startY))),
      }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const visibleLogEntries = (chatOnlyFilter
    ? roomState.log.filter((e) => e.kind === 'chat' || e.kind === 'dice')
    : roomState.log
  ).slice(-80);

  const renderChatPanelContent = (isFloating: boolean) => (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        onPointerDown={isFloating ? startFloatingChatDrag : undefined}
        className={`flex items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-900/90 px-3 py-2 text-xs font-bold text-slate-200 ${
          isFloating ? 'cursor-move' : ''
        }`}
      >
        <span className="flex items-center gap-1.5 truncate">
          {isFloating ? (
            <Move className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          ) : (
            <BookOpen className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          )}
          <span>Table Log & Chat</span>
          <span className="text-[11px] font-normal text-slate-400">
            ({visibleLogEntries.length})
          </span>
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setChatOnlyFilter((v) => !v)}
            className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${
              chatOnlyFilter
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
            title="Toggle between All Game Actions and Chat/Dice Only"
          >
            {chatOnlyFilter ? 'Chat/Dice' : 'All'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isFloating) {
                setFloatBox({
                  x: Math.max(24, window.innerWidth - 420),
                  y: 72,
                  w: Math.max(360, sidebarWidth),
                  h: Math.min(520, window.innerHeight - 160),
                });
                setChatFloating(true);
              } else {
                setChatFloating(false);
                setShowSidebar(true);
              }
            }}
            className="flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-slate-700"
            title={isFloating ? 'Dock chat back to right sidebar' : 'Pop out into a movable floating chat window'}
          >
            {isFloating ? (
              <>
                <PanelRight className="h-3 w-3" />
                Dock
              </>
            ) : (
              <>
                <Move className="h-3 w-3" />
                Float
              </>
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto p-3 text-[13px] leading-relaxed select-text">
        {visibleLogEntries.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            {chatOnlyFilter ? 'No chat or dice rolls yet.' : 'Table log is empty.'}
          </div>
        ) : (
          visibleLogEntries.map((entry) => (
            <div
              key={entry.id}
              className={`rounded-lg px-2.5 py-1.5 ${
                entry.kind === 'dice'
                  ? 'border border-amber-500/35 bg-amber-500/15 text-amber-100'
                  : entry.kind === 'chat'
                    ? 'border border-slate-700/80 bg-slate-800/90 text-white'
                    : entry.kind === 'system'
                      ? 'bg-sky-950/35 text-sky-200'
                      : 'text-slate-300'
              }`}
            >
              {entry.playerName && (
                <span className="font-bold text-amber-300">{entry.playerName}: </span>
              )}
              <span className="break-words">{entry.message}</span>
            </div>
          ))
        )}
        <div ref={logEndRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!chatText.trim()) return;
          onAction({ type: 'CHAT', text: chatText });
          setChatText('');
        }}
        className="flex gap-1.5 border-t border-slate-800 bg-slate-950 p-2.5"
      >
        <input
          type="text"
          value={chatText}
          onChange={(e) => setChatText(e.target.value)}
          placeholder="Chat or declare trigger..."
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-lg bg-amber-500 px-3 text-slate-950 hover:bg-amber-400"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );

  const activeTurnPlayer = roomState.players.find((p) => p.id === roomState.activePlayerId);
  const myCardWidth = isMobile ? 64 : opponents.length > 0 ? 88 : 104;
  const oppCardWidth = isMobile
    ? 52
    : opponents.length >= 2 && !expandedOppId
      ? 62
      : 78;

  // On mobile with 2+ opponents, default focus to first opponent unless user tapped All
  const effectiveExpandedOppId = expandedOppId;

  const browserPlayer = zoneBrowser
    ? roomState.players.find((p) => p.id === zoneBrowser.playerId)
    : null;
  const browserCards =
    browserPlayer && zoneBrowser ? browserPlayer[zoneBrowser.zone] : [];

  return (
    <div
      ref={tableContainerRef}
      className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#090d14] select-none"
    >
      {/* Top Tabletop Control Bar (horizontally scrollable on small phones) */}
      <header className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar border-b border-slate-800/90 bg-slate-950/95 px-2.5 sm:px-3 py-1.5 z-30 shrink-0">
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            title="Return to Deck Workshop"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Decks</span>
          </button>

          {isSolo ? (
            <div className="flex items-center gap-1.5">
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                Solo Playtest
              </span>
              {onOpenOnlineLobby && (
                <button
                  type="button"
                  onClick={onOpenOnlineLobby}
                  className="flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500 hover:text-slate-950"
                >
                  <Users className="h-3 w-3" />
                  Play Multiplayer
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  connectionStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              <span className="text-slate-400">Room</span>
              <span className="font-mono font-bold tracking-wider text-amber-300">
                {roomState.roomCode}
              </span>
              <button
                type="button"
                onClick={() => setShowPlayersModal(true)}
                title="View seated players (Host can kick players here)"
                className="flex items-center gap-1 rounded bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-slate-800"
              >
                <Users className="h-3 w-3 text-amber-300" />
                {roomState.players.length}p{isHost ? ' · Host' : ''}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyInvite()}
                className="ml-0.5 flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500 hover:text-slate-950"
              >
                {copiedLink ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedLink ? 'Copied!' : 'Invite'}
              </button>
            </div>
          )}

          {/* Turn & Phase Manual Strip */}
          <div className="hidden md:flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-[11px]">
            <span className="px-2 font-bold text-slate-300">
              T{roomState.turnNumber} ·{' '}
              <span style={{ color: activeTurnPlayer?.color }}>
                {activeTurnPlayer?.name}
              </span>
            </span>
            {PHASES.map((ph) => (
              <button
                key={ph.id}
                type="button"
                onClick={() => onAction({ type: 'SET_PHASE', phase: ph.id })}
                title={`${ph.label} (manual indicator only)`}
                className={`rounded px-1.5 py-0.5 font-semibold transition ${
                  roomState.phase === ph.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                {ph.short}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onAction({ type: 'PASS_TURN' })}
              className="ml-1 flex items-center gap-0.5 rounded bg-slate-800 px-2 py-0.5 font-semibold text-amber-300 hover:bg-slate-700"
            >
              Pass
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>

          {/* Compact Mobile Turn + Pass Pill */}
          <button
            type="button"
            onClick={() => onAction({ type: 'PASS_TURN' })}
            className="flex md:hidden shrink-0 items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-amber-300"
            title="Pass Turn"
          >
            <span>T{roomState.turnNumber}</span>
            <span>·</span>
            <span>Pass</span>
            <ChevronRight className="h-3 w-3" />
          </button>
        </div>

        {/* Utility Items Toolbar */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowTokens(true)}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-indigo-300 hover:bg-slate-800"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Tokens
          </button>
          <button
            type="button"
            onClick={() => setShowDice(true)}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-slate-800"
          >
            <Dices className="h-3.5 w-3.5" />
            Dice/Coin
          </button>
          <button
            type="button"
            onClick={() => setArrowMode((v) => !v)}
            title="Toggle target/attack arrow drawing (or hold Alt + drag any card)"
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              arrowMode
                ? 'border-amber-400 bg-amber-500 text-slate-950'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Arrow</span>
          </button>
          {roomState.arrows.length > 0 && (
            <button
              type="button"
              onClick={() => onAction({ type: 'CLEAR_ARROWS' })}
              className="rounded-lg border border-red-500/40 bg-red-950/50 px-2 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-900/60"
            >
              Clear Arrows ({roomState.arrows.length})
            </button>
          )}
          {authUser && onSaveGameHistory && (
            <button
              type="button"
              onClick={() => {
                setWinnerChoice('');
                setGameNotes('');
                setShowSaveGameModal(true);
              }}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-slate-800"
              title="Record this match in Game History"
            >
              <Trophy className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {gameSavedFeedback ? 'Saved!' : 'Save Game'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowLoadDeckTab(savedDecks.length > 0 ? 'saved' : 'precons')}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              !hasAnyCards
                ? 'border-amber-400 bg-amber-500 text-slate-950 shadow shadow-amber-500/30 animate-pulse'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
            }`}
            title="Load, Switch, or Import a Deck"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>{hasAnyCards ? 'Switch Deck' : 'Load Deck'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowShortcuts((v) => !v)}
            className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:text-white"
            title="Manual Controls & Shortcuts"
          >
            <Keyboard className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowSidebar((v) => !v)}
            className={`rounded-lg border px-2 py-1 text-xs ${
              showSidebar
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
            title="Toggle Inspector & Log Sidebar"
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Split: Playmats (Left/Center) + Inspector & Log (Right) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Waiting for friends banner when hosting alone in an online room */}
          {!isSolo && opponents.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-950/20 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-2 text-amber-200">
                <Users className="h-3.5 w-3.5 text-amber-400" />
                <span>
                  Waiting for other players (1/8 seated) — share code{' '}
                  <strong className="font-mono text-amber-300">{roomState.roomCode}</strong> or the invite link so friends can join this table!
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyInvite()}
                className="flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
              >
                {copiedLink ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedLink ? 'Invite Link Copied!' : 'Copy Invite Link'}
              </button>
            </div>
          )}

          {/* Opponents Area (supports 2–8 player pods with Pod Grid + Focus Seat switcher) */}
          {opponents.length > 0 && (
            <div className="flex shrink-0 flex-col border-b border-slate-800/90 bg-slate-950/90">
              {/* Seat Switcher Bar for 3+ player pods */}
              {opponents.length >= 2 && (
                <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-800/70 px-2 py-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setExpandedOppId(null)}
                    className={`shrink-0 rounded-md px-2 py-0.5 font-bold transition ${
                      expandedOppId === null
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    All Opponents ({opponents.length})
                  </button>
                  {opponents.map((opp) => (
                    <button
                      key={opp.id}
                      type="button"
                      onClick={() =>
                        setExpandedOppId((cur) => (cur === opp.id ? null : opp.id))
                      }
                      className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 font-semibold transition ${
                        expandedOppId === opp.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: opp.color }}
                      />
                      <span>{opp.name}</span>
                      <span className="font-mono text-amber-300">♥{opp.life}</span>
                      {!opp.connected && (
                        <span className="text-[9px] text-red-400">(off)</span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              <div
                className={`grid gap-1.5 p-1.5 ${
                  effectiveExpandedOppId
                    ? 'h-[28dvh] md:h-[44vh] grid-cols-1'
                    : opponents.length === 1
                      ? 'h-[24dvh] md:h-[35vh] grid-cols-1'
                      : opponents.length === 2
                        ? 'h-[25dvh] md:h-[33vh] grid-cols-2'
                        : opponents.length === 3
                          ? 'h-[26dvh] md:h-[33vh] grid-cols-2 md:grid-cols-3 overflow-y-auto'
                          : 'h-[28dvh] md:h-[40vh] grid-cols-2 lg:grid-cols-3 overflow-y-auto'
                }`}
              >
              {opponents
                .filter((opp) => !expandedOppId || opp.id === expandedOppId)
                .map((opp) => {
                  const revealedHandCards = opp.hand.filter(
                    (c) => c.card.id !== 'hidden-card-back'
                  );
                  return (
                  <div
                    key={opp.id}
                    data-player-mat={opp.id}
                    className="opponent-playmat-surface relative flex min-h-[150px] flex-col overflow-hidden rounded-xl border border-slate-800/90"
                  >
                    {/* Opponent HUD strip */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800/80 bg-slate-950/85 px-2.5 py-1 text-[11px] z-10">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: opp.color }}
                        />
                        <span className="font-bold text-slate-100">{opp.name}</span>
                        {roomState.activePlayerId === opp.id && (
                          <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                            TURN
                          </span>
                        )}
                        {roomState.hostId === opp.id && (
                          <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                            HOST
                          </span>
                        )}
                        {!opp.connected && (
                          <span className="rounded bg-red-950 px-1 text-[9px] text-red-300">
                            Offline
                          </span>
                        )}
                        {opp.monarch && (
                          <Crown className="h-3.5 w-3.5 text-amber-400" />
                        )}
                        {opp.initiative && (
                          <Flame className="h-3.5 w-3.5 text-purple-400" />
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono font-bold text-amber-300">
                          ♥ {opp.life}
                        </span>
                        {opp.poison > 0 && (
                          <span className="rounded bg-emerald-950 px-1.5 py-0.5 font-mono text-emerald-300">
                            ☠ {opp.poison}
                          </span>
                        )}
                        {(myPlayer.commanderDamage[opp.id] ?? 0) > 0 && (
                          <span
                            title={`Commander damage dealt to you by ${opp.name}`}
                            className="rounded bg-red-950/80 px-1.5 py-0.5 font-mono text-red-300"
                          >
                            ⚔ {myPlayer.commanderDamage[opp.id]}
                          </span>
                        )}
                        <span className="text-slate-400">H:{opp.hand.length}</span>
                        <span className="text-slate-400">L:{opp.library.length}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setZoneBrowser({
                              playerId: opp.id,
                              zone: 'graveyard',
                              title: `${opp.name}'s Graveyard`,
                            })
                          }
                          className="rounded bg-slate-800/80 px-1.5 py-0.5 text-slate-300 hover:bg-slate-700"
                        >
                          GY ({opp.graveyard.length})
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setZoneBrowser({
                              playerId: opp.id,
                              zone: 'exile',
                              title: `${opp.name}'s Exile`,
                            })
                          }
                          className="rounded bg-slate-800/80 px-1.5 py-0.5 text-slate-300 hover:bg-slate-700"
                        >
                          Ex ({opp.exile.length})
                        </button>
                        {opp.command.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setZoneBrowser({
                                playerId: opp.id,
                                zone: 'command',
                                title: `${opp.name}'s Command Zone`,
                              })
                            }
                            className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300 hover:bg-amber-500/30"
                          >
                            Cmdr ({opp.command.length})
                          </button>
                        )}
                        {opponents.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedOppId((cur) => (cur === opp.id ? null : opp.id))
                            }
                            className="rounded p-0.5 text-slate-400 hover:text-white"
                            title="Expand / Collapse opponent playmat"
                          >
                            {expandedOppId === opp.id ? (
                              <Minimize2 className="h-3.5 w-3.5" />
                            ) : (
                              <Maximize2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        {isHost && onKickPlayer && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Kick ${opp.name} from the table?`)) {
                                onKickPlayer(opp.id);
                              }
                            }}
                            className="flex items-center gap-0.5 rounded bg-red-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-red-300 hover:bg-red-600 hover:text-white"
                            title={`Kick ${opp.name} (Host only)`}
                          >
                            <UserX className="h-3 w-3" />
                            <span className="hidden sm:inline">Kick</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Opponent Battlefield Canvas (isolated stacking context so cards never overlap popups) */}
                    <div className="relative flex-1 overflow-hidden isolate z-0">
                      {opp.battlefield.map((inst) => (
                        <BattlefieldCard
                          key={inst.instanceId}
                          instance={inst}
                          isMine={false}
                          selected={false}
                          cardWidthPx={oppCardWidth}
                          arrowMode={arrowMode}
                          onHover={(card, flipped, hidden) =>
                            setHovered({ card, flipped, hidden })
                          }
                          onSelect={() => {}}
                          onClickTap={() => {}}
                          onDragStart={() => {}}
                          onContextMenu={(c, x, y) => setContextMenu({ instance: c, x, y })}
                          onQuickCounter={() => {}}
                          onQuickFlip={() => {}}
                          onArrowPointerDown={handleArrowStart}
                        />
                      ))}

                      {/* Show opponent's revealed hand cards if they revealed any */}
                      {revealedHandCards.length > 0 && (
                        <div className="absolute left-2 bottom-2 z-20 flex items-center gap-1 rounded-lg border border-amber-400/50 bg-slate-950/90 p-1 shadow-lg">
                          <span className="px-1 text-[9px] font-bold uppercase text-amber-300">
                            Revealed:
                          </span>
                          {revealedHandCards.slice(0, 6).map((rc) => (
                            <img
                              key={rc.instanceId}
                              src={rc.card.imageUrl}
                              alt={rc.card.name}
                              onMouseEnter={() =>
                                setHovered({ card: rc.card, flipped: false, hidden: false })
                              }
                              className="h-10 w-7 cursor-pointer rounded object-cover ring-1 ring-amber-400/60"
                            />
                          ))}
                        </div>
                      )}

                      {/* Show opponent's revealed top card */}
                      {opp.topCardRevealed && opp.library[0] && opp.library[0].card.id !== 'hidden-card-back' && (
                        <div
                          onMouseEnter={() =>
                            setHovered({ card: opp.library[0].card, flipped: false, hidden: false })
                          }
                          className="absolute right-2 bottom-2 z-20 flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-slate-950/90 p-1 text-[10px] text-sky-200 shadow-lg"
                        >
                          <img
                            src={opp.library[0].card.imageUrl}
                            alt={opp.library[0].card.name}
                            className="h-10 w-7 rounded object-cover"
                          />
                          <span>Top: {opp.library[0].card.name}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Your Primary Playmat + Right-Edge Zone Stacks */}
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            {/* Your Freeform Battlefield Mat (isolated stacking context so card zIndex never covers modals!) */}
            <div
              ref={myMatRef}
              data-player-mat={myPlayer.id}
              data-drop-zone="battlefield"
              onPointerDown={handleMatPointerDown}
              className="playmat-surface relative flex-1 overflow-hidden isolate z-0"
            >
              {/* Empty Seat: Prominent Load/Import Deck Picker OR Subtle Playmat Hint */}
              {!hasAnyCards ? (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute inset-0 z-20 flex items-center justify-center p-4"
                >
                  <div className="flex max-w-md flex-col items-center gap-3 rounded-2xl border border-amber-500/40 bg-slate-950/90 p-5 text-center shadow-2xl backdrop-blur-sm">
                    <div className="rounded-full bg-amber-500/15 p-3 text-amber-400">
                      <FolderOpen className="h-6 w-6" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">
                        No Deck Loaded In Your Seat
                      </h3>
                      <p className="mt-1 text-xs text-slate-400">
                        Pick one of your saved decks, browse official precons (like Riders of Rohan / Éowyn), or import a decklist right here.
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      {savedDecks.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowLoadDeckTab('saved')}
                          className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          My Decks ({savedDecks.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowLoadDeckTab('precons')}
                        className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${
                          savedDecks.length === 0
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        <Package className="h-3.5 w-3.5" />
                        Official Precons
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowLoadDeckTab('import')}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Import URL / List
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                myPlayer.battlefield.length === 0 && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center opacity-45">
                    <p className="font-display text-lg tracking-widest text-amber-300/70">
                      {myPlayer.deckName || 'YOUR PLAYMAT'}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Drag cards from your hand here · Click any permanent to Tap/Untap · Right-click for counters & zones
                    </p>
                  </div>
                )
              )}

              {/* Floating Batch Selection Toolbar */}
              {selectedIds.length > 0 && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute top-2.5 left-1/2 z-[2000] flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-amber-400/60 bg-slate-950/95 px-3 py-1.5 text-xs shadow-2xl"
                >
                  <span className="font-bold text-amber-300">{selectedIds.length} selected</span>
                  <button
                    type="button"
                    onClick={() =>
                      onAction({ type: 'TAP_CARDS', instanceIds: selectedIds, tapped: true })
                    }
                    className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                  >
                    Tap
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAction({ type: 'TAP_CARDS', instanceIds: selectedIds, tapped: false })
                    }
                    className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    Untap
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onAction({
                        type: 'MOVE_CARDS_BATCH',
                        instanceIds: selectedIds,
                        toZone: 'graveyard',
                      });
                      setSelectedIds([]);
                    }}
                    className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700"
                  >
                    → Graveyard
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onAction({
                        type: 'MOVE_CARDS_BATCH',
                        instanceIds: selectedIds,
                        toZone: 'exile',
                      });
                      setSelectedIds([]);
                    }}
                    className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700"
                  >
                    → Exile
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="ml-1 text-slate-400 hover:text-white"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Marquee Selection Box */}
              {marquee && (
                <div
                  className="pointer-events-none absolute z-30 rounded border border-amber-400 bg-amber-400/15"
                  style={{
                    left: `${Math.min(marquee.x1, marquee.x2)}%`,
                    top: `${Math.min(marquee.y1, marquee.y2)}%`,
                    width: `${Math.abs(marquee.x2 - marquee.x1)}%`,
                    height: `${Math.abs(marquee.y2 - marquee.y1)}%`,
                  }}
                />
              )}

              {/* Your Battlefield Cards */}
              {myPlayer.battlefield.map((inst) => {
                const isBeingDragged = dragVisual?.ids.includes(inst.instanceId);
                const renderedInst = isBeingDragged
                  ? {
                      ...inst,
                      x: inst.x + (dragVisual?.dxPct ?? 0),
                      y: inst.y + (dragVisual?.dyPct ?? 0),
                      zIndex: 999,
                    }
                  : inst;
                return (
                  <BattlefieldCard
                    key={inst.instanceId}
                    instance={renderedInst}
                    isMine={true}
                    selected={selectedIds.includes(inst.instanceId)}
                    cardWidthPx={myCardWidth}
                    arrowMode={arrowMode}
                    onHover={(card, flipped, hidden) => setHovered({ card, flipped, hidden })}
                    onSelect={(id, additive) =>
                      setSelectedIds((prev) =>
                        additive
                          ? prev.includes(id)
                            ? prev.filter((x) => x !== id)
                            : [...prev, id]
                          : [id]
                      )
                    }
                    onClickTap={(id) =>
                      onAction({ type: 'TAP_CARDS', instanceIds: [id] })
                    }
                    onDragStart={handleBattlefieldDragStart}
                    onContextMenu={(c, x, y) => setContextMenu({ instance: c, x, y })}
                    onQuickCounter={(id, label, delta) =>
                      onAction({ type: 'UPDATE_COUNTER', instanceId: id, label, delta })
                    }
                    onQuickFlip={(id) => onAction({ type: 'FLIP_CARD', instanceId: id })}
                    onArrowPointerDown={handleArrowStart}
                  />
                );
              })}
            </div>

            {/* Desktop Right-Edge Zone Piles Dock (Library, Graveyard, Exile, Command Zone) */}
            <div className="hidden md:flex w-28 lg:w-32 shrink-0 flex-col gap-2 overflow-y-auto border-l border-slate-800/90 bg-slate-950/90 p-2">
              {/* Command Zone */}
              <div
                data-drop-zone="command"
                className={`rounded-xl border p-1.5 transition ${
                  dragVisual?.overZone === 'command'
                    ? 'border-amber-400 bg-amber-500/20'
                    : 'border-amber-500/30 bg-slate-900/60'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-amber-300">
                  <span className="flex items-center gap-1">
                    <Crown className="h-3 w-3" />
                    Cmdr
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onAction({ type: 'UPDATE_PLAYER_STAT', stat: 'commanderTax', delta: 2 })
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onAction({ type: 'UPDATE_PLAYER_STAT', stat: 'commanderTax', delta: -2 });
                    }}
                    title="Commander Tax (click +2, right-click -2)"
                    className="rounded bg-amber-500/20 px-1 text-[9px] text-amber-200 hover:bg-amber-500/40"
                  >
                    +{myPlayer.commanderTax}
                  </button>
                </div>
                {myPlayer.command.length === 0 ? (
                  <div className="py-2 text-center text-[10px] text-slate-500">Empty</div>
                ) : (
                  <div className="flex flex-col gap-1">
                    {myPlayer.command.map((cmd) => (
                      <div
                        key={cmd.instanceId}
                        onMouseEnter={() =>
                          setHovered({ card: cmd.card, flipped: false, hidden: false })
                        }
                        onPointerDown={(e) => startZoneCardDrag(cmd, e)}
                        onClick={() =>
                          onAction({
                            type: 'MOVE_CARD',
                            instanceId: cmd.instanceId,
                            toZone: 'battlefield',
                          })
                        }
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({ instance: cmd, x: e.clientX, y: e.clientY });
                        }}
                        title="Click or drag to play Commander"
                        className="cursor-pointer overflow-hidden rounded border border-amber-500/50 shadow hover:ring-1 hover:ring-amber-400"
                      >
                        <img
                          src={cmd.card.imageUrl}
                          alt={cmd.card.name}
                          draggable={false}
                          className="aspect-[63/88] w-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Library Stack */}
              <div
                data-drop-zone="library"
                className={`rounded-xl border p-1.5 transition ${
                  dragVisual?.overZone === 'library'
                    ? 'border-amber-400 bg-amber-500/20'
                    : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-slate-300">
                  <span>Library</span>
                  <span className="font-mono text-amber-300">{myPlayer.library.length}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onAction({ type: 'DRAW', count: 1 })}
                  onMouseEnter={() => {
                    if (myPlayer.topCardRevealed && myPlayer.library[0]) {
                      setHovered({
                        card: myPlayer.library[0].card,
                        flipped: false,
                        hidden: false,
                      });
                    }
                  }}
                  title="Click to Draw 1 (or press D)"
                  className="relative block w-full overflow-hidden rounded-[6%] hover:ring-2 hover:ring-amber-400"
                >
                  {myPlayer.topCardRevealed && myPlayer.library[0] ? (
                    <img
                      src={myPlayer.library[0].card.imageUrl}
                      alt={myPlayer.library[0].card.name}
                      className="aspect-[63/88] w-full object-cover"
                    />
                  ) : (
                    <CardBack
                      className="aspect-[63/88] w-full"
                      label={myPlayer.library.length > 0 ? 'Draw' : 'Empty'}
                    />
                  )}
                </button>
                <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'SHUFFLE_LIBRARY' })}
                    className="flex items-center justify-center gap-0.5 rounded bg-slate-800 py-1 text-slate-200 hover:bg-slate-700"
                    title="Shuffle Library (S)"
                  >
                    <Shuffle className="h-2.5 w-2.5" />
                    Shuf
                  </button>
                  <button
                    type="button"
                    onClick={() => setScryCount(3)}
                    disabled={myPlayer.library.length === 0}
                    className="rounded bg-slate-800 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                    title="Scry / Peek top 3 cards"
                  >
                    Scry 3
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setZoneBrowser({
                        playerId: myPlayer.id,
                        zone: 'library',
                        title: 'Search Library (Private)',
                      })
                    }
                    className="flex items-center justify-center gap-0.5 rounded bg-slate-800 py-1 text-slate-200 hover:bg-slate-700"
                    title="Search entire library"
                  >
                    <Search className="h-2.5 w-2.5" />
                    Find
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'MILL', count: 1 })}
                    className="rounded bg-slate-800 py-1 text-slate-200 hover:bg-slate-700"
                    title="Mill top card to graveyard"
                  >
                    Mill 1
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'EXILE_TOP', count: 1 })}
                    className="rounded bg-slate-800 py-1 text-slate-300 hover:bg-slate-700"
                    title="Exile top card (impulse draw)"
                  >
                    Exile 1
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'TOGGLE_TOP_REVEALED' })}
                    className={`rounded py-1 ${
                      myPlayer.topCardRevealed
                        ? 'bg-sky-500 text-slate-950 font-bold'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                    title="Toggle play with top card revealed"
                  >
                    {myPlayer.topCardRevealed ? 'Top On' : 'Top Off'}
                  </button>
                </div>
              </div>

              {/* Graveyard Pile */}
              <div
                data-drop-zone="graveyard"
                onClick={() =>
                  setZoneBrowser({
                    playerId: myPlayer.id,
                    zone: 'graveyard',
                    title: 'Your Graveyard',
                  })
                }
                className={`cursor-pointer rounded-xl border p-1.5 transition ${
                  dragVisual?.overZone === 'graveyard'
                    ? 'border-amber-400 bg-amber-500/20'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-slate-300">
                  <span>Graveyard</span>
                  <span className="font-mono text-slate-400">{myPlayer.graveyard.length}</span>
                </div>
                {myPlayer.graveyard[0] ? (
                  <img
                    src={myPlayer.graveyard[0].card.imageUrl}
                    alt={myPlayer.graveyard[0].card.name}
                    onMouseEnter={() =>
                      setHovered({
                        card: myPlayer.graveyard[0].card,
                        flipped: false,
                        hidden: false,
                      })
                    }
                    className="aspect-[63/88] w-full rounded-[5%] object-cover opacity-85"
                  />
                ) : (
                  <div className="flex aspect-[63/50] items-center justify-center rounded border border-dashed border-slate-800 text-[10px] text-slate-600">
                    Drop here
                  </div>
                )}
              </div>

              {/* Exile Pile */}
              <div
                data-drop-zone="exile"
                onClick={() =>
                  setZoneBrowser({
                    playerId: myPlayer.id,
                    zone: 'exile',
                    title: 'Your Exile',
                  })
                }
                className={`cursor-pointer rounded-xl border p-1.5 transition ${
                  dragVisual?.overZone === 'exile'
                    ? 'border-amber-400 bg-amber-500/20'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-slate-300">
                  <span>Exile</span>
                  <span className="font-mono text-slate-400">{myPlayer.exile.length}</span>
                </div>
                {myPlayer.exile[0] ? (
                  <img
                    src={myPlayer.exile[0].card.imageUrl}
                    alt={myPlayer.exile[0].card.name}
                    onMouseEnter={() =>
                      setHovered({
                        card: myPlayer.exile[0].card,
                        flipped: false,
                        hidden: false,
                      })
                    }
                    className="aspect-[63/88] w-full rounded-[5%] object-cover opacity-80"
                  />
                ) : (
                  <div className="flex aspect-[63/50] items-center justify-center rounded border border-dashed border-slate-800 text-[10px] text-slate-600">
                    Drop here
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Mobile Compact Horizontal Zone Bar (gives Battlefield 100% full width on phones!) */}
          <div className="flex md:hidden items-center justify-between gap-1.5 overflow-x-auto no-scrollbar border-t border-slate-800/90 bg-slate-950/95 px-2 py-1.5 text-[11px] shrink-0">
            <button
              type="button"
              data-drop-zone="library"
              onClick={() => onAction({ type: 'DRAW', count: 1 })}
              className="flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 font-bold text-slate-950"
            >
              Draw ({myPlayer.library.length})
            </button>
            <button
              type="button"
              onClick={() => setMobileLibMenuOpen((v) => !v)}
              className={`flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1.5 font-semibold ${
                mobileLibMenuOpen
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
              Lib Tools
            </button>
            {myPlayer.command.length > 0 && (
              <button
                type="button"
                data-drop-zone="command"
                onClick={() => {
                  const cmd = myPlayer.command[0];
                  if (myPlayer.command.length === 1 && cmd) {
                    setContextMenu({ instance: cmd, x: 20, y: 200 });
                  } else {
                    setZoneBrowser({
                      playerId: myPlayer.id,
                      zone: 'command',
                      title: 'Command Zone',
                    });
                  }
                }}
                className="flex shrink-0 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-1.5 font-bold text-amber-300"
              >
                <Crown className="h-3 w-3" />
                Cmdr ({myPlayer.command.length})
              </button>
            )}
            <button
              type="button"
              data-drop-zone="graveyard"
              onClick={() =>
                setZoneBrowser({
                  playerId: myPlayer.id,
                  zone: 'graveyard',
                  title: 'Your Graveyard',
                })
              }
              className={`shrink-0 rounded-lg border px-2.5 py-1.5 font-semibold ${
                dragVisual?.overZone === 'graveyard'
                  ? 'border-amber-400 bg-amber-500/30 text-amber-100'
                  : 'border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              GY ({myPlayer.graveyard.length})
            </button>
            <button
              type="button"
              data-drop-zone="exile"
              onClick={() =>
                setZoneBrowser({
                  playerId: myPlayer.id,
                  zone: 'exile',
                  title: 'Your Exile',
                })
              }
              className={`shrink-0 rounded-lg border px-2.5 py-1.5 font-semibold ${
                dragVisual?.overZone === 'exile'
                  ? 'border-amber-400 bg-amber-500/30 text-amber-100'
                  : 'border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              Exile ({myPlayer.exile.length})
            </button>
          </div>

          {/* Mobile Expandable Library Tools Drawer */}
          {mobileLibMenuOpen && (
            <div className="flex md:hidden flex-wrap items-center gap-1.5 border-t border-slate-800 bg-slate-900 px-2.5 py-2 text-[11px] shrink-0">
              <button
                type="button"
                onClick={() => {
                  onAction({ type: 'SHUFFLE_LIBRARY' });
                  setMobileLibMenuOpen(false);
                }}
                className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200"
              >
                <Shuffle className="h-3 w-3" /> Shuffle
              </button>
              <button
                type="button"
                onClick={() => {
                  setScryCount(3);
                  setMobileLibMenuOpen(false);
                }}
                disabled={myPlayer.library.length === 0}
                className="rounded-lg bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 disabled:opacity-40"
              >
                Scry 3
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoneBrowser({
                    playerId: myPlayer.id,
                    zone: 'library',
                    title: 'Search Library (Private)',
                  });
                  setMobileLibMenuOpen(false);
                }}
                className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200"
              >
                <Search className="h-3 w-3" /> Search
              </button>
              <button
                type="button"
                onClick={() => onAction({ type: 'MILL', count: 1 })}
                className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-slate-200"
              >
                Mill 1
              </button>
              <button
                type="button"
                onClick={() => onAction({ type: 'EXILE_TOP', count: 1 })}
                className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-slate-200"
              >
                Exile Top
              </button>
              <button
                type="button"
                onClick={() => onAction({ type: 'TOGGLE_TOP_REVEALED' })}
                className={`rounded-lg px-2.5 py-1.5 font-semibold ${
                  myPlayer.topCardRevealed
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 text-slate-200'
                }`}
              >
                {myPlayer.topCardRevealed ? 'Top Revealed' : 'Reveal Top'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onAction({ type: 'MULLIGAN', drawCount: 7 });
                  setMobileLibMenuOpen(false);
                }}
                className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-amber-300"
              >
                Mulligan 7
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Reset your board and shuffle your deck?')) {
                    onAction({ type: 'RESET_PLAYER_BOARD' });
                    setMobileLibMenuOpen(false);
                  }
                }}
                className="rounded-lg bg-red-950/60 px-2.5 py-1.5 text-red-300"
              >
                Reset
              </button>
            </div>
          )}

          {/* Mobile Compact Life + Untap + Mana Strip */}
          <div className="flex md:hidden flex-col border-t border-slate-800/90 bg-slate-950/95 shrink-0">
            <div className="flex items-center justify-between gap-1.5 px-2 py-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onAction({ type: 'UPDATE_PLAYER_STAT', stat: 'life', delta: -5 })
                  }
                  className="rounded bg-red-950/70 px-1.5 py-1 text-[11px] font-bold text-red-300"
                >
                  -5
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAction({ type: 'UPDATE_PLAYER_STAT', stat: 'life', delta: -1 })
                  }
                  className="rounded bg-slate-800 px-2 py-1 text-xs font-bold text-slate-200"
                >
                  -1
                </button>
                <span className="min-w-[36px] text-center font-mono text-lg font-extrabold text-amber-300">
                  {myPlayer.life}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onAction({ type: 'UPDATE_PLAYER_STAT', stat: 'life', delta: 1 })
                  }
                  className="rounded bg-slate-800 px-2 py-1 text-xs font-bold text-slate-200"
                >
                  +1
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAction({ type: 'UPDATE_PLAYER_STAT', stat: 'life', delta: 5 })
                  }
                  className="rounded bg-emerald-950/70 px-1.5 py-1 text-[11px] font-bold text-emerald-300"
                >
                  +5
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onAction({ type: 'UNTAP_ALL', alsoDraw: true })}
                  className="flex items-center gap-1 rounded-lg bg-amber-500 px-2 py-1 text-[11px] font-bold text-slate-950"
                >
                  <RotateCcw className="h-3 w-3" />
                  Untap
                </button>
                <button
                  type="button"
                  onClick={() => setMobileManaOpen((v) => !v)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    mobileManaOpen
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-200'
                  }`}
                >
                  Mana
                </button>
                <button
                  type="button"
                  onClick={() => setShowCounters(true)}
                  className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-amber-400"
                  title="Stats & Commander Damage"
                >
                  <Shield className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {mobileManaOpen && (
              <div className="flex items-center justify-between border-t border-slate-800/80 bg-slate-900/80 px-3 py-1.5">
                <div className="flex items-center gap-1.5">
                  {MANA_KEYS.map(({ key, bg, label }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        onAction({ type: 'UPDATE_MANA_POOL', color: key, delta: 1 })
                      }
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold shadow ${bg}`}
                    >
                      {myPlayer.manaPool[key] > 0 ? myPlayer.manaPool[key] : label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onAction({ type: 'UPDATE_MANA_POOL', clear: true })}
                  className="text-xs font-semibold text-amber-300"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {/* Bottom Dock: Desktop Life/Mana + Shared Responsive Private Hand */}
          <div className="flex h-32 md:h-44 shrink-0 border-t border-slate-800/90 bg-slate-950/95">
            {/* Desktop Left Player Control Cluster */}
            <div className="hidden md:flex w-64 lg:w-72 shrink-0 flex-col justify-between border-r border-slate-800/90 p-2.5">
              {/* Life Total & Badges */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onAction({ type: 'UPDATE_PLAYER_STAT', stat: 'life', delta: -5 })
                    }
                    className="rounded bg-red-950/70 px-1.5 py-1 text-[11px] font-bold text-red-300 hover:bg-red-900"
                  >
                    -5
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAction({ type: 'UPDATE_PLAYER_STAT', stat: 'life', delta: -1 })
                    }
                    className="rounded bg-slate-800 px-2 py-1 text-xs font-bold text-slate-200 hover:bg-slate-700"
                  >
                    -1
                  </button>
                  <div className="min-w-[44px] text-center font-mono text-2xl font-extrabold text-amber-300">
                    {myPlayer.life}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onAction({ type: 'UPDATE_PLAYER_STAT', stat: 'life', delta: 1 })
                    }
                    className="rounded bg-slate-800 px-2 py-1 text-xs font-bold text-slate-200 hover:bg-slate-700"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAction({ type: 'UPDATE_PLAYER_STAT', stat: 'life', delta: 5 })
                    }
                    className="rounded bg-emerald-950/70 px-1.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-900"
                  >
                    +5
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowCounters(true)}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-amber-400"
                  title="Poison, Energy, Monarch & Commander Damage"
                >
                  <Shield className="h-3.5 w-3.5 text-amber-400" />
                  Stats
                </button>
              </div>

              {/* Floating Mana Pool Tracker */}
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  {MANA_KEYS.map(({ key, bg, label }) => (
                    <button
                      key={key}
                      type="button"
                      title={`${label} mana (left-click +1, right-click -1)`}
                      onClick={() =>
                        onAction({ type: 'UPDATE_MANA_POOL', color: key, delta: 1 })
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onAction({ type: 'UPDATE_MANA_POOL', color: key, delta: -1 });
                      }}
                      className={`relative flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold shadow transition hover:scale-105 ${bg}`}
                    >
                      {myPlayer.manaPool[key] > 0 ? myPlayer.manaPool[key] : label}
                    </button>
                  ))}
                </div>
                {Object.values(myPlayer.manaPool).some((v) => v > 0) && (
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'UPDATE_MANA_POOL', clear: true })}
                    className="text-[10px] text-slate-400 hover:text-amber-300"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Quick Start-of-Turn & Utility Row */}
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => onAction({ type: 'UNTAP_ALL', alsoDraw: true })}
                  className="flex items-center justify-center gap-1 rounded-lg bg-amber-500 py-1.5 font-bold text-slate-950 hover:bg-amber-400"
                  title="Untap all permanents and draw 1"
                >
                  <RotateCcw className="h-3 w-3" />
                  Untap & Draw
                </button>
                <button
                  type="button"
                  onClick={() => onAction({ type: 'UNTAP_ALL' })}
                  className="rounded-lg border border-slate-700 bg-slate-900 py-1.5 font-semibold text-slate-200 hover:bg-slate-800"
                >
                  Untap All (U)
                </button>
                <button
                  type="button"
                  onClick={() => onAction({ type: 'MULLIGAN', drawCount: 7 })}
                  className="rounded-lg border border-slate-700 bg-slate-900 py-1 font-medium text-slate-300 hover:bg-slate-800"
                >
                  Mulligan 7
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Reset your board and shuffle your deck?')) {
                      onAction({ type: 'RESET_PLAYER_BOARD' });
                    }
                  }}
                  className="rounded-lg border border-slate-800 bg-slate-900 py-1 font-medium text-slate-400 hover:bg-red-950/50 hover:text-red-300"
                >
                  Reset Board
                </button>
              </div>
            </div>

            {/* Private Hand Area */}
            <div
              data-drop-zone="hand"
              className="flex min-w-0 flex-1 flex-col overflow-hidden p-2"
            >
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-200">
                    Hand ({myPlayer.hand.length})
                  </span>
                  <span className="hidden sm:inline text-[10px] text-slate-500">
                    Drag onto playmat to play · Hold Shift while dragging for Face-Down · Right-click for menu
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'DRAW', count: 1 })}
                    className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-slate-700"
                  >
                    + Draw (D)
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'TOGGLE_HAND_REVEALED' })}
                    className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                      myPlayer.handRevealed
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {myPlayer.handRevealed ? (
                      <>
                        <Eye className="h-3 w-3" /> Hand Revealed
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3 w-3" /> Private
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-1 items-center gap-1.5 overflow-x-auto pb-1">
                {myPlayer.hand.length === 0 ? (
                  <div className="flex w-full items-center justify-center text-xs text-slate-600">
                    Hand is empty — click Library or press <kbd className="mx-1 rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">D</kbd> to draw
                  </div>
                ) : (
                  myPlayer.hand.map((card) => (
                    <div
                      key={card.instanceId}
                      onMouseEnter={() =>
                        setHovered({ card: card.card, flipped: false, hidden: false })
                      }
                      onPointerDown={(e) => startZoneCardDrag(card, e)}
                      onClick={(e) => {
                        if (isMobile) {
                          e.stopPropagation();
                          setContextMenu({ instance: card, x: e.clientX, y: e.clientY });
                        }
                      }}
                      onDoubleClick={() =>
                        onAction({
                          type: 'MOVE_CARD',
                          instanceId: card.instanceId,
                          toZone: 'battlefield',
                        })
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({ instance: card, x: e.clientX, y: e.clientY });
                      }}
                      className="group relative h-full shrink-0 cursor-grab transition-transform hover:-translate-y-1.5 active:cursor-grabbing"
                      style={{ aspectRatio: '63 / 88' }}
                    >
                      <img
                        src={card.card.imageUrl}
                        alt={card.card.name}
                        draggable={false}
                        className={`h-full w-full rounded-[6%] object-cover shadow-lg ring-1 ${
                          card.revealedToAll ? 'ring-amber-400' : 'ring-slate-700'
                        }`}
                      />
                      {card.revealedToAll && (
                        <span className="absolute top-1 left-1 rounded bg-amber-500 px-1 text-[8px] font-bold text-slate-950">
                          Shown
                        </span>
                      )}
                      <div className="absolute inset-x-1 bottom-1 flex justify-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onAction({
                              type: 'MOVE_CARD',
                              instanceId: card.instanceId,
                              toZone: 'battlefield',
                            });
                          }}
                          className="rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-slate-950 shadow hover:bg-emerald-400"
                        >
                          Play
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onAction({
                              type: 'MOVE_CARD',
                              instanceId: card.instanceId,
                              toZone: 'graveyard',
                            });
                          }}
                          className="rounded bg-slate-950/90 px-1.5 py-0.5 text-[9px] font-semibold text-red-300 shadow hover:bg-red-950"
                        >
                          Disc
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Collapsible & Resizable Right Sidebar (Slide-over Drawer on Mobile, Resizable Dock on Desktop) */}
        {showSidebar && (
          <>
            {isMobile && (
              <div
                onClick={() => setShowSidebar(false)}
                className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-xs"
              />
            )}
            <aside
              style={isMobile ? undefined : { width: `${sidebarWidth}px` }}
              className={
                isMobile
                  ? 'fixed inset-y-0 right-0 z-[120] flex w-[92vw] max-w-sm flex-col border-l border-slate-700 bg-slate-950 shadow-2xl'
                  : 'relative z-20 flex shrink-0 flex-col border-l border-slate-800/90 bg-slate-950/95'
              }
            >
              {/* Draggable Left Border Resize Handle (Desktop) */}
              {!isMobile && (
                <div
                  onPointerDown={startSidebarWidthDrag}
                  title="Drag left or right to resize sidebar width"
                  className="group absolute inset-y-0 -left-1.5 z-30 flex w-3 cursor-col-resize items-center justify-center"
                >
                  <div className="h-full w-0.5 bg-transparent transition group-hover:bg-amber-400" />
                  <div className="absolute rounded-full border border-slate-700 bg-slate-900 p-0.5 text-slate-400 shadow group-hover:border-amber-400 group-hover:text-amber-300">
                    <GripVertical className="h-3.5 w-3.5" />
                  </div>
                </div>
              )}

              {/* Collapsible & Height-Resizable Card Inspector */}
              <div className="flex shrink-0 flex-col border-b border-slate-800">
                <div className="flex items-center justify-between bg-slate-900/70 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Card Inspector</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInspectorCollapsed((v) => !v)}
                      className="flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:bg-slate-700"
                    >
                      {inspectorCollapsed ? (
                        <>
                          <ChevronDown className="h-3 w-3" /> Show
                        </>
                      ) : (
                        <>
                          <ChevronUp className="h-3 w-3" /> Hide
                        </>
                      )}
                    </button>
                    {isMobile && (
                      <button
                        type="button"
                        onClick={() => setShowSidebar(false)}
                        className="rounded bg-slate-800 p-1 text-slate-300 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {!inspectorCollapsed && (
                  <div
                    style={{
                      height: chatFloating
                        ? 'auto'
                        : `${isMobile ? Math.min(240, inspectorHeight) : inspectorHeight}px`,
                    }}
                    className="overflow-y-auto p-3"
                  >
                    <CardPreviewPane
                      card={hovered.card}
                      initialFlipped={hovered.flipped}
                      hidden={hovered.hidden}
                    />
                  </div>
                )}
              </div>

              {/* Horizontal Resize Splitter (only when Inspector is open and Chat is docked) */}
              {!inspectorCollapsed && !chatFloating && (
                <div
                  onPointerDown={startInspectorSplitDrag}
                  title="Drag up or down to resize Card Inspector vs Chat"
                  className="group flex h-2.5 shrink-0 cursor-row-resize items-center justify-center border-b border-slate-800 bg-slate-900/80 hover:bg-amber-500/20"
                >
                  <GripHorizontal className="h-3.5 w-3.5 text-slate-500 group-hover:text-amber-300" />
                </div>
              )}

              {/* Docked Chat & Log Panel (or notice when popped out) */}
              {!chatFloating ? (
                renderChatPanelContent(false)
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-xs text-slate-500">
                  <Move className="h-5 w-5 text-amber-400/70" />
                  <p>Chat is floating on the table.</p>
                  <button
                    type="button"
                    onClick={() => setChatFloating(false)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-slate-800"
                  >
                    Dock Chat Back Here
                  </button>
                </div>
              )}
            </aside>
          </>
        )}
      </div>

      {/* Movable & Resizable Floating Chat Window */}
      {chatFloating && (
        <div
          style={{
            left: `${floatBox.x}px`,
            top: `${floatBox.y}px`,
            width: `${floatBox.w}px`,
            height: `${floatBox.h}px`,
          }}
          className="fixed z-[120] flex flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-slate-950/95 shadow-2xl backdrop-blur-md"
        >
          {renderChatPanelContent(true)}
          {/* Bottom-right corner resize handle */}
          <div
            onPointerDown={startFloatingChatResize}
            title="Drag corner to resize chat window"
            className="absolute right-0 bottom-0 h-4 w-4 cursor-nwse-resize"
          >
            <div className="absolute right-1 bottom-1 h-2 w-2 border-r-2 border-b-2 border-amber-400/70" />
          </div>
        </div>
      )}

      {/* Live Targeting Arrows SVG Overlay */}
      {(renderedArrows.length > 0 || arrowDraft) && (
        <svg className="pointer-events-none absolute inset-0 z-40 h-full w-full overflow-visible">
          <defs>
            <marker
              id="arrowhead"
              markerWidth="10"
              markerHeight="7"
              refX="8"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 10 3.5, 0 7" fill="#f59e0b" />
            </marker>
          </defs>
          {renderedArrows.map((a) => (
            <line
              key={a.id}
              x1={a.x1}
              y1={a.y1}
              x2={a.x2}
              y2={a.y2}
              stroke={a.color || '#f59e0b'}
              strokeWidth="3.5"
              strokeDasharray="8 6"
              markerEnd="url(#arrowhead)"
              className="animate-arrow-dash drop-shadow-[0_0_6px_rgba(245,158,11,0.7)]"
            />
          ))}
          {arrowDraft && (
            <line
              x1={arrowDraft.startX}
              y1={arrowDraft.startY}
              x2={arrowDraft.curX}
              y2={arrowDraft.curY}
              stroke="#fbbf24"
              strokeWidth="3.5"
              strokeDasharray="6 4"
              markerEnd="url(#arrowhead)"
            />
          )}
        </svg>
      )}

      {/* Floating Ghost Card While Dragging from Hand / Command Zone */}
      {handDrag && (
        <div
          className="pointer-events-none fixed z-[150] w-24 -translate-x-1/2 -translate-y-1/2 opacity-90 shadow-2xl"
          style={{ left: handDrag.clientX, top: handDrag.clientY }}
        >
          {handDrag.shiftKey ? (
            <CardBack className="aspect-[63/88] w-full" label="Face-Down" />
          ) : (
            <img
              src={handDrag.card.card.imageUrl}
              alt={handDrag.card.card.name}
              className="aspect-[63/88] w-full rounded-[6%] object-cover ring-2 ring-amber-400"
            />
          )}
        </div>
      )}

      {/* Context Menu / Mobile Action Sheet */}
      {contextMenu && (
        <CardContextMenu
          instance={contextMenu.instance}
          x={contextMenu.x}
          y={contextMenu.y}
          players={roomState.players}
          myPlayerId={myPlayer.id}
          onAction={onAction}
          onInspectFull={(inst) =>
            setFullInspect({ card: inst.card, flipped: inst.flipped })
          }
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Full-Screen Mobile/Desktop Card Reader Modal */}
      {fullInspect && (
        <div
          onClick={() => setFullInspect(null)}
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-950 p-4 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Card Reader
              </span>
              <button
                type="button"
                onClick={() => setFullInspect(null)}
                className="rounded-lg bg-slate-800 p-1 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CardPreviewPane
              card={fullInspect.card}
              initialFlipped={fullInspect.flipped}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      {showTokens && (
        <TokenModal
          player={myPlayer}
          onSpawn={(card, count) => onAction({ type: 'SPAWN_TOKEN', card, count })}
          onClose={() => setShowTokens(false)}
        />
      )}

      {showDice && (
        <DiceModal onAction={onAction} onClose={() => setShowDice(false)} />
      )}

      {showCounters && (
        <CountersModal
          players={roomState.players}
          myPlayer={myPlayer}
          onAction={onAction}
          onClose={() => setShowCounters(false)}
        />
      )}

      {showLoadDeckTab && (
        <LoadDeckModal
          decks={savedDecks}
          initialTab={showLoadDeckTab}
          onSaveDeck={onSaveDeck}
          onSelect={(deck, resetLife, drawSeven) => {
            onAction({ type: 'LOAD_DECK', deck, resetLife });
            if (drawSeven) {
              onAction({ type: 'DRAW', count: 7 });
            }
          }}
          onClose={() => setShowLoadDeckTab(null)}
        />
      )}

      {scryCount !== null && (
        <ScryPeekModal
          cards={myPlayer.library.slice(0, scryCount)}
          onApply={(dispositions) =>
            onAction({
              type: 'REORDER_TOP_LIBRARY',
              peekCount: scryCount,
              dispositions,
            })
          }
          onClose={() => setScryCount(null)}
        />
      )}

      {zoneBrowser && (
        <ZoneBrowserModal
          title={zoneBrowser.title}
          zone={zoneBrowser.zone}
          cards={browserCards}
          canAct={zoneBrowser.playerId === myPlayer.id}
          onAction={onAction}
          onHoverCard={(card) => setHovered({ card, flipped: false, hidden: false })}
          onClose={() => setZoneBrowser(null)}
        />
      )}

      {/* Seated Players & Host Kick Modal */}
      {showPlayersModal && (
        <div
          onClick={() => setShowPlayersModal(false)}
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 p-4 text-xs shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Users className="h-4 w-4 text-amber-400" />
                Seated Players ({roomState.players.length}/8)
              </h3>
              <button
                type="button"
                onClick={() => setShowPlayersModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Inactive players are auto-kicked after 5 minutes (or 45s after closing the tab).
              {isHost && ' As host, you can also kick players immediately below.'}
            </p>
            <div className="space-y-1.5">
              {roomState.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-bold text-slate-100">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="truncate">{p.name}</span>
                      {p.id === myPlayer.id && (
                        <span className="rounded bg-slate-800 px-1 text-[9px] text-slate-300">
                          You
                        </span>
                      )}
                      {p.id === roomState.hostId && (
                        <span className="rounded bg-amber-500/20 px-1 text-[9px] text-amber-300">
                          HOST
                        </span>
                      )}
                      {!p.connected && (
                        <span className="rounded bg-red-950 px-1 text-[9px] text-red-300">
                          Offline
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-400">
                      ♥ {p.life} · {p.deckName || 'No deck loaded'}
                    </div>
                  </div>

                  {isHost && onKickPlayer && p.id !== myPlayer.id && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Kick ${p.name} from the table?`)) {
                          onKickPlayer(p.id);
                        }
                      }}
                      className="flex shrink-0 items-center gap-1 rounded-lg bg-red-600/90 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-500"
                    >
                      <UserX className="h-3.5 w-3.5" />
                      Kick
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* In-App Friend Invites directly from the table */}
            {!isSolo && authUser && onInviteFriend && (
              <div className="border-t border-slate-800 pt-3 space-y-2">
                <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  <UserPlus className="h-3.5 w-3.5" />
                  Invite Friends In-App
                </h4>
                {friends.filter((f) => f.status === 'accepted').length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    Add friends from the main bar's Friends menu to invite them directly with 1 click.
                  </p>
                ) : (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {friends
                      .filter((f) => f.status === 'accepted')
                      .sort((a, b) => Number(b.online) - Number(a.online))
                      .map((f) => (
                        <div
                          key={f.userId}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/50 px-2.5 py-1.5"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`h-2 w-2 rounded-full shrink-0 ${
                                f.online ? 'bg-emerald-400' : 'bg-slate-600'
                              }`}
                            />
                            <span className="truncate font-semibold text-slate-200">
                              {f.displayName}
                            </span>
                            <span className="text-[10px] text-slate-500">@{f.username}</span>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await onInviteFriend(f.userId);
                              setInvitedFriendIds((prev) => ({ ...prev, [f.userId]: true }));
                              setTimeout(() => {
                                setInvitedFriendIds((prev) => ({ ...prev, [f.userId]: false }));
                              }, 4000);
                            }}
                            className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                          >
                            {invitedFriendIds[f.userId] ? 'Sent ✓' : 'Invite'}
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Save Finished Game to Match History Modal */}
      {showSaveGameModal && onSaveGameHistory && (
        <div
          onClick={() => setShowSaveGameModal(false)}
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 p-4 text-xs shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-amber-300">
                <Trophy className="h-4 w-4" />
                Save Game to Match History
              </h3>
              <button
                type="button"
                onClick={() => setShowSaveGameModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Records Turn {roomState.turnNumber}, decks played, and final life totals to the history of every logged-in player at this table.
            </p>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Winner (optional)</label>
              <select
                value={winnerChoice}
                onChange={(e) => setWinnerChoice(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100"
              >
                <option value="">— Draw / No Winner Recorded —</option>
                {roomState.players.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name} (♥ {p.life})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">
                Match Note (optional)
              </label>
              <input
                type="text"
                maxLength={180}
                value={gameNotes}
                onChange={(e) => setGameNotes(e.target.value)}
                placeholder="e.g. Éowyn human army lethal on turn 8!"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSaveGameModal(false)}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingGame}
                onClick={async () => {
                  setSavingGame(true);
                  try {
                    await onSaveGameHistory(
                      winnerChoice || undefined,
                      gameNotes.trim() || undefined
                    );
                    setGameSavedFeedback(true);
                    setTimeout(() => setGameSavedFeedback(false), 3000);
                    setShowSaveGameModal(false);
                  } finally {
                    setSavingGame(false);
                  }
                }}
                className="rounded-lg bg-amber-500 px-4 py-2 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
              >
                {savingGame ? 'Saving...' : 'Save to History'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showShortcuts && (
        <div
          onClick={() => setShowShortcuts(false)}
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 p-5 text-xs shadow-2xl space-y-3"
          >
            <h3 className="text-sm font-bold text-amber-300 flex items-center gap-2">
              <Keyboard className="h-4 w-4" />
              Manual Tabletop Controls & Shortcuts
            </h3>
            <ul className="space-y-1.5 text-slate-300">
              <li><strong className="text-white">Click permanent</strong> — Tap / Untap immediately</li>
              <li><strong className="text-white">Drag permanent</strong> — Reposition freely or drop into Graveyard / Exile / Library / Command Zone</li>
              <li><strong className="text-white">Drag on empty playmat</strong> — Multi-select box (tap or move many cards at once)</li>
              <li><strong className="text-white">Right-click any card</strong> — Counters (+1/+1, Loyalty, Custom), Transform, Face-Down, Clone, Give Control, Zones</li>
              <li><strong className="text-white">Shift + Drag from Hand</strong> — Play card Face-Down (Morph / Cloak)</li>
              <li><strong className="text-white">Alt + Drag any card</strong> — Draw glowing targeting/attack arrow</li>
              <li><strong className="text-white">D / U / S</strong> — Draw 1 · Untap All · Shuffle Library</li>
              <li><strong className="text-white">T / F / M</strong> — Tap · Flip/Transform · Morph selected card(s)</li>
            </ul>
            <button
              type="button"
              onClick={() => setShowShortcuts(false)}
              className="w-full rounded-lg bg-amber-500 py-2 font-bold text-slate-950"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
