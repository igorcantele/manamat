import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCw,
  EyeOff,
  Eye,
  Plus,
  Minus,
  Copy,
  Trash2,
  ArrowUpToLine,
  ArrowDownToLine,
  StickyNote,
  Crown,
  Send,
  Layers,
  ZoomIn,
  X,
} from 'lucide-react';
import type { CardInstance, PlayerState, TableAction } from '@shared/types';
import { CardBack } from '../common/CardBack';

interface CardContextMenuProps {
  instance: CardInstance;
  x: number;
  y: number;
  players: PlayerState[];
  myPlayerId: string;
  onAction: (action: TableAction) => void;
  onInspectFull?: (instance: CardInstance) => void;
  onClose: () => void;
}

export const CardContextMenu: React.FC<CardContextMenuProps> = ({
  instance,
  x,
  y,
  players,
  myPlayerId,
  onAction,
  onInspectFull,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [customCounterName, setCustomCounterName] = useState('');
  const [noteInput, setNoteInput] = useState(instance.annotation ?? '');
  const [showCustomCounter, setShowCustomCounter] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [previewBack, setPreviewBack] = useState(instance.flipped);

  const isMine = instance.controllerId === myPlayerId;
  const opponents = players.filter((p) => p.id !== myPlayerId);
  const isMobileSheet = typeof window !== 'undefined' && window.innerWidth < 640;

  useEffect(() => {
    setPreviewBack(instance.flipped);
  }, [instance.instanceId, instance.flipped]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (isMobileSheet) return; // Mobile overlay handles backdrop clicks directly
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [isMobileSheet, onClose]);

  // Clamp desktop popover position inside viewport
  const left = Math.min(window.innerWidth - 255, Math.max(10, x));
  const top = Math.min(window.innerHeight - 430, Math.max(10, y));

  const run = (action: TableAction, keepOpen = false) => {
    onAction(action);
    if (!keepOpen) onClose();
  };

  const isHiddenFromViewer =
    (instance.faceDown && !isMine) || instance.card.id === 'hidden-card-back';
  const activePreviewFace =
    previewBack && instance.card.backFace ? instance.card.backFace : null;
  const previewImageUrl = activePreviewFace
    ? activePreviewFace.imageUrl
    : instance.card.imageUrl;
  const previewName = isHiddenFromViewer
    ? 'Face-Down Card'
    : activePreviewFace
      ? activePreviewFace.name
      : instance.card.name;

  const sheetBody = (
    <div
      ref={menuRef}
      onClick={(e) => e.stopPropagation()}
      style={isMobileSheet ? undefined : { left, top }}
      className={
        isMobileSheet
          ? 'w-full max-h-[46dvh] shrink-0 overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950/98 p-3 text-sm text-slate-200 shadow-2xl'
          : 'fixed z-[200] w-60 rounded-xl border border-slate-700/90 bg-slate-950/95 p-1.5 text-xs text-slate-200 shadow-2xl backdrop-blur-md'
      }
    >
        <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-800 px-2 py-1.5">
          <div className="min-w-0">
            <div className="truncate font-bold text-amber-300">
              {instance.faceDown && !isMine ? 'Face-Down Card' : instance.card.name}
            </div>
            <div className="text-[10px] capitalize text-slate-500">Zone: {instance.zone}</div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onInspectFull && !(instance.faceDown && !isMine) && (
              <button
                type="button"
                onClick={() => {
                  onInspectFull(instance);
                  onClose();
                }}
                className="flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-slate-700"
              >
                <ZoomIn className="h-3.5 w-3.5" />
                Read
              </button>
            )}
            {isMobileSheet && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

      {!isMine ? (
        <div className="px-2 py-2 text-[11px] text-slate-400">
          Controlled by another player. You can clone a copy onto your own battlefield:
          <button
            type="button"
            onClick={() => run({ type: 'CLONE_CARD', instanceId: instance.instanceId })}
            className="mt-2 flex w-full items-center gap-2 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
          >
            <Copy className="h-3.5 w-3.5 text-amber-400" />
            Create Copy on My Board
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-0.5 max-h-[380px] overflow-y-auto">
          {instance.zone === 'battlefield' && (
            <>
              <button
                type="button"
                onClick={() =>
                  run({ type: 'TAP_CARDS', instanceIds: [instance.instanceId] })
                }
                className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-800"
              >
                <span className="flex items-center gap-2">
                  <RotateCw className="h-3.5 w-3.5 text-amber-400" />
                  {instance.tapped ? 'Untap' : 'Tap'}
                </span>
                <span className="text-[10px] text-slate-500">Click / T</span>
              </button>

              {instance.card.backFace && (
                <button
                  type="button"
                  onClick={() =>
                    run({ type: 'FLIP_CARD', instanceId: instance.instanceId })
                  }
                  className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-800"
                >
                  <span className="flex items-center gap-2">
                    <Layers className="h-3.5 w-3.5 text-sky-400" />
                    Transform / Flip Face
                  </span>
                  <span className="text-[10px] text-slate-500">F</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  run({ type: 'TOGGLE_FACE_DOWN', instanceId: instance.instanceId })
                }
                className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-800"
              >
                <span className="flex items-center gap-2">
                  {instance.faceDown ? (
                    <Eye className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                  )}
                  {instance.faceDown ? 'Turn Face-Up' : 'Turn Face-Down (Morph)'}
                </span>
                <span className="text-[10px] text-slate-500">M</span>
              </button>

              {/* Quick Counters Row */}
              <div className="my-1 rounded-lg border border-slate-800/80 bg-slate-900/70 p-1.5 space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-emerald-300 font-medium">+1/+1</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        run(
                          { type: 'UPDATE_COUNTER', instanceId: instance.instanceId, label: '+1/+1', delta: -1 },
                          true
                        )
                      }
                      className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        run(
                          { type: 'UPDATE_COUNTER', instanceId: instance.instanceId, label: '+1/+1', delta: 1 },
                          true
                        )
                      }
                      className="rounded bg-emerald-600 px-1.5 py-0.5 text-white hover:bg-emerald-500"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-red-300 font-medium">-1/-1</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        run(
                          { type: 'UPDATE_COUNTER', instanceId: instance.instanceId, label: '-1/-1', delta: -1 },
                          true
                        )
                      }
                      className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        run(
                          { type: 'UPDATE_COUNTER', instanceId: instance.instanceId, label: '-1/-1', delta: 1 },
                          true
                        )
                      }
                      className="rounded bg-red-600 px-1.5 py-0.5 text-white hover:bg-red-500"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-amber-300 font-medium">Loyalty</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        run(
                          { type: 'UPDATE_COUNTER', instanceId: instance.instanceId, label: 'Loyalty', delta: -1 },
                          true
                        )
                      }
                      className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        run(
                          { type: 'UPDATE_COUNTER', instanceId: instance.instanceId, label: 'Loyalty', delta: 1 },
                          true
                        )
                      }
                      className="rounded bg-amber-600 px-1.5 py-0.5 text-white hover:bg-amber-500"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {!showCustomCounter ? (
                  <button
                    type="button"
                    onClick={() => setShowCustomCounter(true)}
                    className="w-full rounded bg-slate-800/80 py-1 text-[10px] text-indigo-300 hover:bg-slate-800"
                  >
                    + Custom Counter (Charge, Shield, Oil...)
                  </button>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!customCounterName.trim()) return;
                      run(
                        {
                          type: 'UPDATE_COUNTER',
                          instanceId: instance.instanceId,
                          label: customCounterName.trim(),
                          delta: 1,
                        },
                        true
                      );
                      setCustomCounterName('');
                      setShowCustomCounter(false);
                    }}
                    className="flex gap-1"
                  >
                    <input
                      autoFocus
                      type="text"
                      value={customCounterName}
                      onChange={(e) => setCustomCounterName(e.target.value)}
                      placeholder="Counter label..."
                      className="min-w-0 flex-1 rounded bg-slate-950 px-1.5 py-1 text-[11px] border border-slate-700 focus:border-indigo-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded bg-indigo-500 px-2 py-1 text-[10px] font-bold text-white"
                    >
                      Add
                    </button>
                  </form>
                )}
              </div>

              {/* Custom Annotation / Note */}
              {!showNote ? (
                <button
                  type="button"
                  onClick={() => setShowNote(true)}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-800"
                >
                  <StickyNote className="h-3.5 w-3.5 text-sky-400" />
                  {instance.annotation ? 'Edit Note / P-T Tag' : 'Add Note / P-T Tag'}
                </button>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    run({
                      type: 'SET_ANNOTATION',
                      instanceId: instance.instanceId,
                      annotation: noteInput,
                    });
                  }}
                  className="flex gap-1 px-1 py-1"
                >
                  <input
                    autoFocus
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="e.g. Hexproof, 5/5..."
                    className="min-w-0 flex-1 rounded bg-slate-900 px-1.5 py-1 text-[11px] border border-slate-700"
                  />
                  <button
                    type="submit"
                    className="rounded bg-sky-500 px-2 py-1 text-[10px] font-bold text-slate-950"
                  >
                    Save
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => run({ type: 'CLONE_CARD', instanceId: instance.instanceId })}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5 text-indigo-400" />
                Clone / Create Copy
              </button>

              <div className="flex gap-1 px-1 py-0.5">
                <button
                  type="button"
                  onClick={() =>
                    run({ type: 'SET_Z_ORDER', instanceId: instance.instanceId, direction: 'front' })
                  }
                  className="flex flex-1 items-center justify-center gap-1 rounded bg-slate-900 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
                >
                  <ArrowUpToLine className="h-3 w-3" />
                  Front
                </button>
                <button
                  type="button"
                  onClick={() =>
                    run({ type: 'SET_Z_ORDER', instanceId: instance.instanceId, direction: 'back' })
                  }
                  className="flex flex-1 items-center justify-center gap-1 rounded bg-slate-900 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
                >
                  <ArrowDownToLine className="h-3 w-3" />
                  Back
                </button>
              </div>
            </>
          )}

          {instance.zone === 'hand' && (
            <>
              <button
                type="button"
                onClick={() =>
                  run({ type: 'MOVE_CARD', instanceId: instance.instanceId, toZone: 'battlefield' })
                }
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 font-semibold text-emerald-300 hover:bg-slate-800"
              >
                Play to Battlefield
              </button>
              <button
                type="button"
                onClick={() =>
                  run({
                    type: 'MOVE_CARD',
                    instanceId: instance.instanceId,
                    toZone: 'battlefield',
                    faceDown: true,
                  })
                }
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-800"
              >
                <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                Play Face-Down (Morph/Cloak)
              </button>
              <button
                type="button"
                onClick={() => run({ type: 'REVEAL_CARD', instanceId: instance.instanceId })}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-800"
              >
                <Eye className="h-3.5 w-3.5 text-amber-400" />
                {instance.revealedToAll ? 'Hide From Opponents' : 'Reveal Card to Table'}
              </button>
            </>
          )}

          <div className="my-1 border-t border-slate-800" />
          <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Move to Zone
          </div>

          <div className="grid grid-cols-2 gap-1 px-1">
            {instance.zone !== 'battlefield' && (
              <button
                type="button"
                onClick={() =>
                  run({ type: 'MOVE_CARD', instanceId: instance.instanceId, toZone: 'battlefield' })
                }
                className="rounded bg-slate-900 px-2 py-1 text-left text-[11px] hover:bg-slate-800"
              >
                Battlefield
              </button>
            )}
            {instance.zone !== 'hand' && (
              <button
                type="button"
                onClick={() =>
                  run({ type: 'MOVE_CARD', instanceId: instance.instanceId, toZone: 'hand' })
                }
                className="rounded bg-slate-900 px-2 py-1 text-left text-[11px] hover:bg-slate-800"
              >
                Hand
              </button>
            )}
            {instance.zone !== 'graveyard' && (
              <button
                type="button"
                onClick={() =>
                  run({ type: 'MOVE_CARD', instanceId: instance.instanceId, toZone: 'graveyard' })
                }
                className="rounded bg-slate-900 px-2 py-1 text-left text-[11px] hover:bg-slate-800"
              >
                Graveyard
              </button>
            )}
            {instance.zone !== 'exile' && (
              <button
                type="button"
                onClick={() =>
                  run({ type: 'MOVE_CARD', instanceId: instance.instanceId, toZone: 'exile' })
                }
                className="rounded bg-slate-900 px-2 py-1 text-left text-[11px] hover:bg-slate-800"
              >
                Exile
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                run({
                  type: 'MOVE_CARD',
                  instanceId: instance.instanceId,
                  toZone: 'library',
                  position: 'top',
                })
              }
              className="rounded bg-slate-900 px-2 py-1 text-left text-[11px] hover:bg-slate-800"
            >
              Top of Library
            </button>
            <button
              type="button"
              onClick={() =>
                run({
                  type: 'MOVE_CARD',
                  instanceId: instance.instanceId,
                  toZone: 'library',
                  position: 'bottom',
                })
              }
              className="rounded bg-slate-900 px-2 py-1 text-left text-[11px] hover:bg-slate-800"
            >
              Bottom of Lib
            </button>
            {instance.zone !== 'command' && (
              <button
                type="button"
                onClick={() =>
                  run({ type: 'MOVE_CARD', instanceId: instance.instanceId, toZone: 'command' })
                }
                className="col-span-2 flex items-center gap-1.5 rounded bg-slate-900 px-2 py-1 text-left text-[11px] text-amber-300 hover:bg-slate-800"
              >
                <Crown className="h-3 w-3" />
                Command Zone
              </button>
            )}
          </div>

          {opponents.length > 0 && instance.zone === 'battlefield' && (
            <>
              <div className="my-1 border-t border-slate-800" />
              <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Give Control To
              </div>
              {opponents.map((opp) => (
                <button
                  key={opp.id}
                  type="button"
                  onClick={() =>
                    run({
                      type: 'MOVE_CARD',
                      instanceId: instance.instanceId,
                      toZone: 'battlefield',
                      targetPlayerId: opp.id,
                    })
                  }
                  className="flex items-center gap-2 rounded-lg px-2 py-1 text-[11px] hover:bg-slate-800"
                >
                  <Send className="h-3 w-3 text-sky-400" />
                  {opp.name}
                </button>
              ))}
            </>
          )}

          {instance.isTokenInstance && (
            <>
              <div className="my-1 border-t border-slate-800" />
              <button
                type="button"
                onClick={() => run({ type: 'DELETE_TOKEN', instanceId: instance.instanceId })}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-red-400 hover:bg-red-950/60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Token
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );

  if (!isMobileSheet) {
    return sheetBody;
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[200] flex flex-col justify-between gap-2.5 bg-black/75 p-2.5 backdrop-blur-xs"
    >
      {/* Top half: Large, crisp Card Image only (no description box) */}
      <div className="flex min-h-0 flex-1 items-center justify-center pt-1">
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative flex h-full max-h-full items-center justify-center"
        >
          {isHiddenFromViewer ? (
            <CardBack
              className="aspect-[63/88] h-full max-h-full w-auto max-w-[72vw] shadow-2xl"
              label="Face-Down"
            />
          ) : previewImageUrl ? (
            <img
              src={previewImageUrl}
              alt={previewName}
              onClick={onClose}
              className="max-h-full max-w-[82vw] aspect-[63/88] rounded-[4.8%] border border-slate-700/80 object-contain shadow-2xl"
            />
          ) : (
            <div className="flex aspect-[63/88] h-full max-h-[44dvh] flex-col justify-between rounded-2xl border border-amber-500/50 bg-gradient-to-b from-slate-800 to-slate-950 p-4 shadow-2xl">
              <div className="text-base font-bold text-amber-200">{previewName}</div>
              <div className="text-xs text-slate-300 whitespace-pre-line">
                {instance.card.oracleText}
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{instance.card.typeLine}</span>
                {instance.card.power !== undefined && instance.card.toughness !== undefined && (
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-bold text-slate-100">
                    {instance.card.power}/{instance.card.toughness}
                  </span>
                )}
              </div>
            </div>
          )}

          {!isHiddenFromViewer && instance.card.backFace && (
            <button
              type="button"
              onClick={() => setPreviewBack((v) => !v)}
              className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full border border-amber-400/60 bg-slate-950/90 px-3 py-1 text-xs font-bold text-amber-300 shadow-lg"
            >
              <RotateCw className="h-3.5 w-3.5" />
              {previewBack ? 'Front' : 'Back'}
            </button>
          )}
        </div>
      </div>

      {/* Bottom half: Thumb-friendly Card Action Sheet */}
      {sheetBody}
    </div>
  );
};
