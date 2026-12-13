import React from 'react';

const PALETTES = [
  { bg: '#FF4D8D', shape: '#FFD600', accent: '#2563EB' },
  { bg: '#FF7A00', shape: '#FFFFFF', accent: '#FF4D8D' },
  { bg: '#2563EB', shape: '#FFD600', accent: '#FF4D8D' },
  { bg: '#FFD600', shape: '#FF4D8D', accent: '#2563EB' },
];

export function getArtworkPalette(seed = '') {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return PALETTES[hash % PALETTES.length];
}

export function TokenArtwork({ symbol = 'TKN', seed = '', className = '' }) {
  const palette = getArtworkPalette(seed || symbol);
  const ticker = (symbol || 'TKN').slice(0, 5).toUpperCase();

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden ${className}`}
      style={{ backgroundColor: palette.bg }}
    >
      {/* Decorative collectible geometric background */}
      <svg
        viewBox="0 0 200 130"
        className="absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <circle cx="32" cy="28" r="22" fill={palette.accent} stroke="#111111" strokeWidth="4" />
        <rect
          x="144"
          y="78"
          width="42"
          height="42"
          rx="10"
          transform="rotate(14 165 99)"
          fill={palette.shape}
          stroke="#111111"
          strokeWidth="4"
        />
        <polygon
          points="162,14 186,44 138,44"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4"
          strokeLinejoin="round"
        />
      </svg>

      {/* Center Emblem */}
      <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-2xl border-[3px] border-[#111111] bg-white shadow-[4px_4px_0px_#111111]">
        <span className="font-display text-sm font-extrabold tracking-tight text-[#111111]">
          {ticker}
        </span>
      </div>
    </div>
  );
}
