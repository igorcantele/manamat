import React from 'react';

const SYMBOL_STYLES: Record<string, string> = {
  W: 'bg-amber-100 text-amber-950 border-amber-300',
  U: 'bg-sky-500 text-white border-sky-300',
  B: 'bg-zinc-800 text-purple-200 border-purple-400/60',
  R: 'bg-red-600 text-white border-red-400',
  G: 'bg-emerald-600 text-white border-emerald-400',
  C: 'bg-slate-400 text-slate-950 border-slate-200',
};

export const ManaSymbols: React.FC<{ cost?: string; size?: 'sm' | 'md' }> = ({
  cost,
  size = 'sm',
}) => {
  if (!cost) return null;
  const tokens = Array.from(cost.matchAll(/\{([^}]+)\}/g)).map((m) => m[1]);
  if (tokens.length === 0) return null;

  const sizeClass = size === 'sm' ? 'h-4 min-w-4 text-[10px] px-0.5' : 'h-5 min-w-5 text-xs px-1';

  return (
    <span className="inline-flex flex-wrap items-center gap-0.5 align-middle">
      {tokens.map((sym, i) => {
        const key = sym.toUpperCase();
        const colorStyle =
          SYMBOL_STYLES[key] ??
          (key.includes('/') ? 'bg-gradient-to-br from-amber-500 to-purple-600 text-white border-amber-200' : 'bg-slate-600 text-slate-100 border-slate-400');
        return (
          <span
            key={`${sym}-${i}`}
            className={`inline-flex items-center justify-center rounded-full border font-bold leading-none shadow-xs ${sizeClass} ${colorStyle}`}
          >
            {sym}
          </span>
        );
      })}
    </span>
  );
};
