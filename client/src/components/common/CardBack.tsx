import React from 'react';

interface CardBackProps {
  className?: string;
  label?: string;
}

export const CardBack: React.FC<CardBackProps> = ({ className = '', label }) => {
  return (
    <div
      className={`relative select-none overflow-hidden rounded-[6%] border border-amber-700/60 bg-gradient-to-br from-[#231914] via-[#171219] to-[#0f131f] shadow-md ${className}`}
    >
      {/* Ornate inner border */}
      <div className="absolute inset-[6%] rounded-[5%] border border-amber-500/40 bg-gradient-to-b from-amber-950/40 via-[#151826] to-amber-950/30">
        <svg
          viewBox="0 0 100 140"
          className="h-full w-full opacity-85"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <ellipse
            cx="50"
            cy="70"
            rx="34"
            ry="50"
            stroke="#b45309"
            strokeWidth="1.5"
            fill="url(#cardBackGrad)"
          />
          <ellipse
            cx="50"
            cy="70"
            rx="27"
            ry="42"
            stroke="#f59e0b"
            strokeOpacity="0.45"
            strokeWidth="0.9"
            strokeDasharray="3 2"
          />
          {/* Five-point mana compass */}
          <circle cx="50" cy="41" r="4.2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="0.8" />
          <circle cx="71" cy="59" r="4.2" fill="#38bdf8" stroke="#0369a1" strokeWidth="0.8" />
          <circle cx="63" cy="86" r="4.2" fill="#6b21a8" stroke="#c084fc" strokeWidth="0.8" />
          <circle cx="37" cy="86" r="4.2" fill="#ef4444" stroke="#fca5a5" strokeWidth="0.8" />
          <circle cx="29" cy="59" r="4.2" fill="#10b981" stroke="#6ee7b7" strokeWidth="0.8" />
          <polygon
            points="50,55 55,66 67,66 57,73 61,85 50,78 39,85 43,73 33,66 45,66"
            fill="#f59e0b"
            fillOpacity="0.3"
            stroke="#fbbf24"
            strokeWidth="0.8"
          />
          <defs>
            <radialGradient id="cardBackGrad" cx="50%" cy="45%" r="55%">
              <stop offset="0%" stopColor="#3b2618" />
              <stop offset="65%" stopColor="#1c1829" />
              <stop offset="100%" stopColor="#0f121c" />
            </radialGradient>
          </defs>
        </svg>
      </div>
      {label && (
        <div className="absolute inset-x-0 bottom-1.5 flex justify-center">
          <span className="rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-200">
            {label}
          </span>
        </div>
      )}
    </div>
  );
};
