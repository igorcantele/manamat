import React, { useState, useEffect } from 'react';
import { RotateCw, Sparkles } from 'lucide-react';
import type { CardDefinition } from '@shared/types';
import { CardBack } from './CardBack';
import { ManaSymbols } from './ManaSymbols';

interface CardPreviewPaneProps {
  card: CardDefinition | null;
  initialFlipped?: boolean;
  hidden?: boolean;
  compact?: boolean;
}

export const CardPreviewPane: React.FC<CardPreviewPaneProps> = ({
  card,
  initialFlipped = false,
  hidden = false,
  compact = false,
}) => {
  const [showBack, setShowBack] = useState(initialFlipped);

  useEffect(() => {
    setShowBack(initialFlipped);
  }, [card?.id, initialFlipped]);

  if (!card) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-xl border border-slate-800/80 bg-slate-900/40 p-4 text-center text-slate-500">
        <Sparkles className="mb-2 h-6 w-6 text-slate-600" />
        <p className="text-xs font-medium">Hover or click any card to inspect it up close</p>
      </div>
    );
  }

  if (hidden || card.id === 'hidden-card-back') {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <CardBack className="aspect-[63/88] w-full max-w-[230px]" label="Hidden" />
        <p className="text-center text-xs text-slate-400">Face-down or hidden card</p>
      </div>
    );
  }

  const face = showBack && card.backFace ? card.backFace : null;
  const displayName = face ? face.name : card.name;
  const displayImage = face ? face.imageUrl : card.imageUrl;
  const displayType = face ? face.typeLine : card.typeLine;
  const displayMana = face ? face.manaCost : card.manaCost;
  const displayOracle = face ? face.oracleText : card.oracleText;
  const displayPower = face ? face.power : card.power;
  const displayToughness = face ? face.toughness : card.toughness;
  const displayLoyalty = face ? face.loyalty : card.loyalty;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="relative mx-auto w-full max-w-[260px]">
        {displayImage ? (
          <img
            src={displayImage}
            alt={displayName}
            className="aspect-[63/88] w-full rounded-[4.8%] border border-slate-700/80 object-cover shadow-xl"
          />
        ) : (
          <div className="flex aspect-[63/88] w-full flex-col justify-between rounded-xl border border-amber-500/40 bg-gradient-to-b from-slate-800 to-slate-950 p-3 shadow-xl">
            <div className="flex items-start justify-between gap-1">
              <span className="text-sm font-bold text-amber-200">{displayName}</span>
              <ManaSymbols cost={displayMana} />
            </div>
            <div className="my-2 text-xs text-slate-300 whitespace-pre-line">{displayOracle}</div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{displayType}</span>
              {displayPower !== undefined && displayToughness !== undefined && (
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-bold text-slate-100">
                  {displayPower}/{displayToughness}
                </span>
              )}
            </div>
          </div>
        )}

        {card.backFace && (
          <button
            type="button"
            onClick={() => setShowBack((v) => !v)}
            className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full border border-amber-400/50 bg-slate-950/90 px-2.5 py-1 text-[11px] font-semibold text-amber-300 shadow-lg hover:bg-amber-500 hover:text-slate-950"
          >
            <RotateCw className="h-3.5 w-3.5" />
            {showBack ? 'Front' : 'Back'}
          </button>
        )}
      </div>

      {!compact && (
        <div className="rounded-lg border border-slate-800/90 bg-slate-900/70 p-2.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <h4 className="font-semibold text-slate-100 leading-snug">{displayName}</h4>
            <ManaSymbols cost={displayMana} size="sm" />
          </div>
          <p className="mt-0.5 text-[11px] text-amber-300/90">{displayType}</p>
          {displayOracle && (
            <p className="mt-2 max-h-36 overflow-y-auto whitespace-pre-line text-[11px] leading-relaxed text-slate-300">
              {displayOracle}
            </p>
          )}
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {card.setCode ? `${card.setCode.toUpperCase()} #${card.collectorNumber ?? ''}` : ''}
            </span>
            {displayPower !== undefined && displayToughness !== undefined && (
              <span className="font-bold text-slate-200">
                {displayPower} / {displayToughness}
              </span>
            )}
            {displayLoyalty !== undefined && (
              <span className="font-bold text-amber-300">Loyalty: {displayLoyalty}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
