import React, { useEffect, useState } from 'react';
import { formatUsd } from '../lib/utils';

const TIMEFRAMES = [
  { id: '1', label: '24H', group: 'Hours' },
  { id: '7', label: '7D', group: 'Days' },
  { id: '30', label: '1M', group: 'Months' },
  { id: '90', label: '3M', group: 'Months' },
  { id: '180', label: '6M', group: 'Months' },
  { id: '365', label: '1Y', group: 'Years' },
  { id: '2022', label: '2022', group: 'Year 2022' },
  { id: '2023', label: '2023', group: 'Year 2023' },
  { id: '2024', label: '2024', group: 'Year 2024' },
  { id: '2025', label: '2025', group: 'Year 2025' },
  { id: '2026', label: '2026', group: 'Year 2026' },
  { id: 'all_years', label: '2022-26', group: 'Multi-Year' },
];

export function PriceChart({ points = [], loading, days, onDaysChange, isDexOnly }) {
  const [selectedIdx, setSelectedIdx] = useState(null);

  const valid = points.filter((p) => typeof p.price === 'number' && !Number.isNaN(p.price));

  useEffect(() => {
    setSelectedIdx(valid.length > 0 ? valid.length - 1 : null);
  }, [points.length, days]);

  const min = valid.length ? Math.min(...valid.map((p) => p.price)) : 0;
  const max = valid.length ? Math.max(...valid.map((p) => p.price)) : 0;
  const range = max - min || 1;
  const isUp = valid.length >= 2 ? valid[valid.length - 1].price >= valid[0].price : true;

  const width = 640;
  const height = 190;
  const pad = 12;

  const coords = valid.map((p, i) => {
    const x = pad + (i / Math.max(1, valid.length - 1)) * (width - pad * 2);
    const y = height - pad - ((p.price - min) / range) * (height - pad * 2);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const activeIndex =
    selectedIdx !== null && coords[selectedIdx] ? selectedIdx : Math.max(0, coords.length - 1);
  const activePoint = coords[activeIndex] || null;

  const firstPrice = coords[0]?.price;
  const deltaPct =
    activePoint && firstPrice
      ? ((activePoint.price - firstPrice) / firstPrice) * 100
      : null;

  const availableTimeframes = isDexOnly
    ? TIMEFRAMES.filter((t) => ['1', '7', '30', '90', '2022', '2023', '2024', '2025', '2026', 'all_years'].includes(t.id))
    : TIMEFRAMES;

  const tfSliderIdx = Math.max(
    0,
    availableTimeframes.findIndex((t) => t.id === days)
  );

  return (
    <div className="rounded-2xl border-[3px] border-[#111111] bg-[#FFFDF7] p-4 shadow-[4px_4px_0px_#111111]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Historical Price (Hours • Days • Months • 2022–2026)
          </span>
          {activePoint && (
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
              <span className="font-display text-2xl font-extrabold text-[#111111]">
                {formatUsd(activePoint.price)}
              </span>
              {deltaPct !== null && (
                <span
                  className={`rounded-md border border-[#111111] px-1.5 py-0.5 text-[11px] font-extrabold ${
                    deltaPct >= 0 ? 'bg-[#10B981] text-white' : 'bg-[#FF4D8D] text-white'
                  }`}
                >
                  {deltaPct >= 0 ? '+' : ''}
                  {deltaPct.toFixed(2)}%
                </span>
              )}
              <span className="font-mono text-xs font-semibold text-slate-600">
                {new Date(activePoint.timestamp).toLocaleString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {availableTimeframes.map((tf) => (
            <button
              key={tf.id}
              type="button"
              onClick={() => onDaysChange(tf.id)}
              title={tf.group}
              className={`rounded-lg border-2 border-[#111111] px-2 py-1 text-[11px] font-extrabold ${
                days === tf.id ? 'bg-[#FFD600] text-[#111111]' : 'bg-white text-[#111111]'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>
      </div>

      {/* Timeframe Range Slider (Hours -> Days -> Months -> Years 2022-2026) */}
      <div className="mb-3 rounded-xl border-2 border-[#111111] bg-white px-3 py-2">
        <div className="mb-1 flex items-center justify-between text-[10px] font-extrabold uppercase text-slate-500">
          <span>Slide Range: Hours → Days → Months → Years (2022–2026)</span>
          <span className="rounded bg-[#FFD600] px-1.5 py-0.5 text-[#111111]">
            {availableTimeframes[tfSliderIdx]?.label} ({availableTimeframes[tfSliderIdx]?.group})
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={availableTimeframes.length - 1}
          value={tfSliderIdx}
          onChange={(e) => onDaysChange(availableTimeframes[Number(e.target.value)].id)}
          aria-label="Timeframe range slider"
          className="h-2 w-full cursor-pointer accent-[#2563EB]"
        />
      </div>

      {loading ? (
        <div className="flex h-[190px] items-center justify-center text-xs font-extrabold uppercase text-slate-500">
          Loading chart data...
        </div>
      ) : coords.length < 2 ? (
        <div className="flex h-[190px] items-center justify-center px-4 text-center text-xs font-bold text-slate-600">
          No historical price data recorded for this timeframe ({availableTimeframes[tfSliderIdx]?.label}). The token may have launched after this period — try 24H, 7D, 1M, or 2024–2026.
        </div>
      ) : (
        <div className="space-y-3">
          <svg viewBox={`0 0 ${width} ${height}`} className="h-[190px] w-full overflow-visible">
            {activePoint && (
              <line
                x1={activePoint.x}
                y1={pad}
                x2={activePoint.x}
                y2={height - pad}
                stroke="#111111"
                strokeWidth="2"
                strokeDasharray="4 4"
              />
            )}
            <polyline
              fill="none"
              stroke={isUp ? '#10B981' : '#FF4D8D'}
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polyline}
            />
            {coords.map((c, idx) => (
              <rect
                key={c.timestamp + '-' + idx}
                x={c.x - width / coords.length / 2}
                y={0}
                width={Math.max(4, width / coords.length)}
                height={height}
                fill="transparent"
                onMouseEnter={() => setSelectedIdx(idx)}
              />
            ))}
            {activePoint && (
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="6.5"
                fill="#FFD600"
                stroke="#111111"
                strokeWidth="3"
              />
            )}
          </svg>

          {/* Interactive Timeline Scrubber Slider */}
          <div className="rounded-xl border-2 border-[#111111] bg-white px-3 py-2">
            <div className="mb-1 flex items-center justify-between text-[10px] font-extrabold uppercase text-slate-500">
              <span>Slide to inspect exact hour / day / month / year</span>
              <span>
                Point {activeIndex + 1} / {coords.length}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={coords.length - 1}
              value={activeIndex}
              onChange={(e) => setSelectedIdx(Number(e.target.value))}
              aria-label="Chart timeline slider"
              className="h-2 w-full cursor-pointer accent-[#FF4D8D]"
            />
            <div className="mt-1 flex justify-between font-mono text-[10px] font-bold text-slate-500">
              <span>Low: {formatUsd(min)}</span>
              <span>High: {formatUsd(max)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
