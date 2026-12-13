import React from 'react';
import { ShieldCheck, ShieldAlert, AlertTriangle, HelpCircle, Crown } from 'lucide-react';
import { cn } from '../lib/utils';

const VERDICT_STYLES = {
  EXCELLENT: {
    bg: 'bg-gradient-to-r from-[#FFD700] via-[#FACC15] to-[#F59E0B] text-[#111111]',
    Icon: Crown,
    text: 'Excellent',
  },
  VERY_GOOD: {
    bg: 'bg-[#10B981] text-white',
    Icon: ShieldCheck,
    text: 'Very Good',
  },
  GOOD: {
    bg: 'bg-[#2563EB] text-white',
    Icon: ShieldCheck,
    text: 'Good',
  },
  FAIR: {
    bg: 'bg-[#FF7A00] text-white',
    Icon: AlertTriangle,
    text: 'Fair',
  },
  BAD: {
    bg: 'bg-[#EA580C] text-white',
    Icon: ShieldAlert,
    text: 'Bad',
  },
  VERY_BAD: {
    bg: 'bg-[#EF4444] text-white',
    Icon: ShieldAlert,
    text: 'Very Bad',
  },
  LOW_RISK: {
    bg: 'bg-gradient-to-r from-[#FFD700] via-[#FACC15] to-[#F59E0B] text-[#111111]',
    Icon: Crown,
    text: 'Excellent',
  },
  PARTIAL_PASS: {
    bg: 'bg-[#10B981] text-white',
    Icon: ShieldCheck,
    text: 'Very Good',
  },
  MODERATE_RISK: {
    bg: 'bg-[#2563EB] text-white',
    Icon: ShieldCheck,
    text: 'Good',
  },
  HIGH_RISK: {
    bg: 'bg-[#EA580C] text-white',
    Icon: ShieldAlert,
    text: 'Bad',
  },
  CRITICAL_RISK: {
    bg: 'bg-[#EF4444] text-white',
    Icon: ShieldAlert,
    text: 'Very Bad',
  },
  INCOMPLETE: {
    bg: 'bg-slate-200 text-[#111111]',
    Icon: HelpCircle,
    text: 'Incomplete',
  },
};

export function RiskBadge({ verdict, label, qualityTier, qualityLabel, className = '' }) {
  const key = qualityTier || verdict;
  const cfg = VERDICT_STYLES[key] || VERDICT_STYLES.INCOMPLETE;
  const Icon = cfg.Icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border-[2.5px] border-[#111111] px-3 py-1 text-xs font-extrabold uppercase tracking-wide shadow-[2px_2px_0px_#111111]',
        cfg.bg,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 stroke-[2.75]" />
      {qualityLabel || cfg.text || label}
    </span>
  );
}
