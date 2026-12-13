import React from 'react';
import { Crown, ShieldCheck, AlertTriangle, ShieldAlert, HelpCircle } from 'lucide-react';
import { cn } from '../lib/utils';

const QUALITY_TIERS = [
  {
    id: 'VERY_BAD',
    label: 'Very Bad',
    bgClass: 'bg-[#EF4444]',
    textClass: 'text-white',
    Icon: ShieldAlert,
  },
  {
    id: 'BAD',
    label: 'Bad',
    bgClass: 'bg-[#EA580C]',
    textClass: 'text-white',
    Icon: ShieldAlert,
  },
  {
    id: 'FAIR',
    label: 'Fair',
    bgClass: 'bg-[#FF7A00]',
    textClass: 'text-white',
    Icon: AlertTriangle,
  },
  {
    id: 'GOOD',
    label: 'Good',
    bgClass: 'bg-[#2563EB]',
    textClass: 'text-white',
    Icon: ShieldCheck,
  },
  {
    id: 'VERY_GOOD',
    label: 'Very Good',
    bgClass: 'bg-[#10B981]',
    textClass: 'text-white',
    Icon: ShieldCheck,
  },
  {
    id: 'EXCELLENT',
    label: 'Excellent',
    bgClass: 'bg-gradient-to-r from-[#FFD700] via-[#FACC15] to-[#F59E0B]',
    textClass: 'text-[#111111]',
    Icon: Crown,
  },
];

function inferQualityTier(score, verdict, qualityTier) {
  if (qualityTier) return qualityTier;
  if (score === null || score === undefined || verdict === 'INCOMPLETE') return 'INCOMPLETE';
  if (verdict === 'CRITICAL_RISK' || score >= 70) return 'VERY_BAD';
  if (score >= 45) return 'BAD';
  if (verdict === 'HIGH_RISK' || score >= 25) return 'FAIR';
  if (score >= 10) return 'GOOD';
  if (score >= 5 || verdict === 'PARTIAL_PASS') return 'VERY_GOOD';
  return 'EXCELLENT';
}

export function SecurityScore({ score, verdict, qualityTier }) {
  const isUnknown = score === null || score === undefined;
  const activeTierId = inferQualityTier(score, verdict, qualityTier);
  const activeIdx = QUALITY_TIERS.findIndex((t) => t.id === activeTierId);
  const activeTier = activeIdx >= 0 ? QUALITY_TIERS[activeIdx] : null;
  const ActiveIcon = activeTier ? activeTier.Icon : HelpCircle;
  const safetyScore = isUnknown ? null : Math.max(0, 100 - score);

  return (
    <div className="overflow-hidden rounded-2xl border-[3px] border-[#111111] bg-white shadow-[5px_5px_0px_#111111]">
      {/* Bold Tier Header Banner */}
      <div
        className={cn(
          'flex items-center justify-between border-b-[3px] border-[#111111] px-4 py-3',
          activeTier ? `${activeTier.bgClass} ${activeTier.textClass}` : 'bg-slate-200 text-[#111111]'
        )}
      >
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[#111111] bg-white text-[#111111] shadow-[2px_2px_0px_#111111]">
            <ActiveIcon className="h-4 w-4 stroke-[2.5]" />
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-85">
              Security Grade
            </div>
            <div className="font-display text-lg font-extrabold uppercase leading-tight">
              {activeTier ? activeTier.label : 'Incomplete'}
            </div>
          </div>
        </div>

        <div className="rounded-xl border-2 border-[#111111] bg-white px-3 py-1.5 text-right text-[#111111] shadow-[2px_2px_0px_#111111]">
          <div className="text-[9px] font-extrabold uppercase text-slate-500">Safety / Risk</div>
          <div className="font-display text-sm font-extrabold">
            {isUnknown ? 'N/A' : `${safetyScore}% • ${score} Risk`}
          </div>
        </div>
      </div>

      {/* 6-Segment Power Tier Meter */}
      <div className="bg-[#FFFDF7] p-4">
        <div className="grid grid-cols-6 gap-1.5">
          {QUALITY_TIERS.map((tier, idx) => {
            const lit = activeIdx >= 0 && idx <= activeIdx;
            const isCurrent = idx === activeIdx;
            return (
              <div key={tier.id} className="flex flex-col items-center gap-1.5">
                <div
                  className={cn(
                    'h-5 w-full rounded-lg border-[2.5px] border-[#111111] transition-all',
                    lit ? tier.bgClass : 'bg-slate-100 opacity-50',
                    isCurrent && '-translate-y-0.5 shadow-[2px_2px_0px_#111111] ring-2 ring-[#111111]/20'
                  )}
                />
                <span
                  className={cn(
                    'text-center text-[9px] font-extrabold uppercase leading-tight',
                    isCurrent ? 'text-[#111111]' : 'text-slate-400'
                  )}
                >
                  {tier.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
