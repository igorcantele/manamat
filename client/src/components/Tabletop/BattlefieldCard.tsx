import React, { useRef } from 'react';
import { EyeOff, MoreHorizontal, Plus, RotateCw } from 'lucide-react';
import type { CardDefinition, CardInstance } from '@shared/types';
import { CardBack } from '../common/CardBack';

interface BattlefieldCardProps {
  instance: CardInstance;
  isMine: boolean;
  selected: boolean;
  cardWidthPx: number;
  arrowMode: boolean;
  onHover: (card: CardDefinition, flipped: boolean, hidden: boolean) => void;
  onSelect: (instanceId: string, additive: boolean) => void;
  onClickTap: (instanceId: string) => void;
  onDragStart: (
    instance: CardInstance,
    e: React.PointerEvent<HTMLDivElement>
  ) => void;
  onContextMenu: (
    instance: CardInstance,
    x: number,
    y: number
  ) => void;
  onQuickCounter: (instanceId: string, label: string, delta: number) => void;
  onQuickFlip: (instanceId: string) => void;
  onArrowPointerDown?: (instance: CardInstance, e: React.PointerEvent<HTMLDivElement>) => void;
  onArrowPointerUp?: (instance: CardInstance) => void;
}

export const BattlefieldCard: React.FC<BattlefieldCardProps> = ({
  instance,
  isMine,
  selected,
  cardWidthPx,
  arrowMode,
  onHover,
  onSelect,
  onClickTap,
  onDragStart,
  onContextMenu,
  onQuickCounter,
  onQuickFlip,
  onArrowPointerDown,
  onArrowPointerUp,
}) => {
  const downPosRef = useRef<{ x: number; y: number } | null>(null);
  const draggedRef = useRef(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const isHiddenFromViewer =
    instance.faceDown && (!isMine || instance.card.id === 'hidden-card-back');
  const activeFace =
    instance.flipped && instance.card.backFace ? instance.card.backFace : null;
  const displayName = isHiddenFromViewer
    ? 'Face-Down Card'
    : activeFace
      ? activeFace.name
      : instance.card.name;
  const displayImg = activeFace ? activeFace.imageUrl : instance.card.imageUrl;

  const heightPx = Math.round(cardWidthPx * (88 / 63));

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return; // handled by contextmenu
    e.stopPropagation();

    if (arrowMode || e.altKey) {
      onArrowPointerDown?.(instance, e);
      return;
    }

    onHover(instance.card, instance.flipped, isHiddenFromViewer);

    // Long-press on touchscreens opens the Card Context Menu (since there's no right-click!)
    clearLongPress();
    longPressTriggeredRef.current = false;
    const pressX = e.clientX;
    const pressY = e.clientY;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTriggeredRef.current = true;
        onContextMenu(instance, pressX, pressY);
      }, 450);
    }

    if (!isMine) {
      return;
    }

    downPosRef.current = { x: e.clientX, y: e.clientY };
    draggedRef.current = false;

    if (e.shiftKey) {
      clearLongPress();
      onSelect(instance.instanceId, true);
      return;
    }

    onDragStart(instance, e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!downPosRef.current) return;
    if (
      Math.hypot(e.clientX - downPosRef.current.x, e.clientY - downPosRef.current.y) >= 8
    ) {
      draggedRef.current = true;
      clearLongPress();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    clearLongPress();

    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      downPosRef.current = null;
      return;
    }

    if (arrowMode || e.altKey) {
      e.stopPropagation();
      onArrowPointerUp?.(instance);
      return;
    }

    if (!isMine || !downPosRef.current) return;
    const dx = Math.abs(e.clientX - downPosRef.current.x);
    const dy = Math.abs(e.clientY - downPosRef.current.y);
    downPosRef.current = null;

    if (dx < 6 && dy < 6 && !e.shiftKey && !draggedRef.current) {
      // Single click/tap = Tap / Untap directly!
      onClickTap(instance.instanceId);
    }
  };

  return (
    <div
      data-card-id={instance.instanceId}
      data-player-id={instance.controllerId}
      onMouseEnter={() => onHover(instance.card, instance.flipped, isHiddenFromViewer)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={clearLongPress}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onContextMenu(instance, e.clientX, e.clientY);
      }}
      style={{
        left: `${instance.x}%`,
        top: `${instance.y}%`,
        width: `${cardWidthPx}px`,
        height: `${heightPx}px`,
        zIndex: instance.zIndex,
        transform: `translate(-50%, -50%) rotate(${instance.tapped ? 90 : 0}deg)`,
      }}
      className={`group mtg-card-transform absolute select-none touch-none ${
        arrowMode ? 'cursor-crosshair' : isMine ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
      }`}
    >
      <div
        className={`relative h-full w-full overflow-hidden rounded-[6%] shadow-lg transition-shadow ${
          selected
            ? 'ring-2 ring-amber-400 shadow-amber-500/30'
            : 'ring-1 ring-black/70 hover:ring-amber-400/70'
        }`}
      >
        {instance.faceDown ? (
          <div className="relative h-full w-full">
            <CardBack className="h-full w-full" />
            {isMine && instance.card.id !== 'hidden-card-back' && (
              <div className="absolute inset-x-1 bottom-1 flex items-center justify-center gap-1 rounded bg-slate-950/90 px-1 py-0.5 text-[9px] font-semibold text-amber-300 border border-amber-500/40">
                <EyeOff className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">{instance.card.name}</span>
              </div>
            )}
          </div>
        ) : displayImg ? (
          <img
            src={displayImg}
            alt={displayName}
            draggable={false}
            className="h-full w-full object-cover pointer-events-none"
          />
        ) : (
          /* Stylized Custom Token / Text Fallback Card */
          <div className="flex h-full w-full flex-col justify-between bg-gradient-to-b from-slate-800 via-slate-900 to-slate-950 p-1.5 border border-amber-500/50 text-left">
            <div className="truncate text-[10px] font-bold text-amber-200 leading-tight">
              {displayName}
            </div>
            <div className="my-0.5 line-clamp-4 text-[8px] leading-tight text-slate-300">
              {instance.card.oracleText || instance.card.typeLine}
            </div>
            <div className="flex items-center justify-between gap-1 text-[9px]">
              <span className="truncate text-slate-400">
                {instance.isTokenInstance ? 'Token' : instance.card.typeLine}
              </span>
              {instance.card.power !== undefined && instance.card.toughness !== undefined && (
                <span className="rounded bg-amber-500/20 px-1 font-bold text-amber-200 border border-amber-400/40">
                  {instance.card.power}/{instance.card.toughness}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Token Corner Ribbon */}
        {instance.isTokenInstance && !instance.faceDown && (
          <span className="pointer-events-none absolute top-1 left-1 rounded bg-indigo-600/90 px-1 py-0.2 text-[8px] font-bold uppercase tracking-wider text-white shadow">
            Token
          </span>
        )}

        {/* Custom Annotation / P-T Note Pill */}
        {instance.annotation && (
          <div className="pointer-events-none absolute inset-x-1 top-5 flex justify-center">
            <span className="max-w-full truncate rounded-full border border-sky-400/60 bg-slate-950/90 px-1.5 py-0.5 text-[9px] font-bold text-sky-200 shadow">
              {instance.annotation}
            </span>
          </div>
        )}

        {/* Counters Strip */}
        {instance.counters.length > 0 && (
          <div
            className="absolute inset-x-1 bottom-1 flex flex-wrap gap-0.5"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
          >
            {instance.counters.map((ctr) => (
              <button
                key={ctr.id}
                type="button"
                title={
                  isMine
                    ? `${ctr.label}: left-click +1, right-click -1`
                    : `${ctr.label}: ${ctr.count}`
                }
                onClick={(e) => {
                  e.stopPropagation();
                  if (isMine) onQuickCounter(instance.instanceId, ctr.label, 1);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (isMine) onQuickCounter(instance.instanceId, ctr.label, -1);
                }}
                style={{ backgroundColor: ctr.color }}
                className="rounded-full px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow ring-1 ring-black/60 hover:brightness-110"
              >
                {ctr.label === '+1/+1' || ctr.label === '-1/-1'
                  ? `${ctr.label} ×${ctr.count}`
                  : `${ctr.label}: ${ctr.count}`}
              </button>
            ))}
          </div>
        )}

        {/* Hover Quick-Action Controls (Owner only) */}
        {isMine && !arrowMode && (
          <div
            className="absolute top-1 right-1 flex flex-col gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              title="Card menu (or right-click)"
              onClick={(e) => {
                e.stopPropagation();
                onContextMenu(instance, e.clientX, e.clientY);
              }}
              className="rounded bg-slate-950/85 p-0.5 text-slate-200 hover:bg-amber-500 hover:text-slate-950 shadow"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Add +1/+1 counter"
              onClick={(e) => {
                e.stopPropagation();
                onQuickCounter(instance.instanceId, '+1/+1', 1);
              }}
              className="rounded bg-emerald-600/90 p-0.5 text-white hover:bg-emerald-500 shadow"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            {instance.card.backFace && !instance.faceDown && (
              <button
                type="button"
                title="Transform / Flip Face"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickFlip(instance.instanceId);
                }}
                className="rounded bg-amber-500/90 p-0.5 text-slate-950 hover:bg-amber-400 shadow"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
