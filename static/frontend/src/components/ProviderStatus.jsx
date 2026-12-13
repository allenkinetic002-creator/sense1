import React from 'react';
import { CheckCircle2, XCircle, MinusCircle, Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';

const STATUS_CFG = {
  completed: {
    bg: 'bg-[#10B981]/15 border-[#10B981]',
    text: 'text-emerald-900',
    Icon: CheckCircle2,
    label: 'Completed',
  },
  failed: {
    bg: 'bg-[#FF4D8D]/15 border-[#FF4D8D]',
    text: 'text-rose-950',
    Icon: XCircle,
    label: 'Failed',
  },
  unavailable: {
    bg: 'bg-slate-100 border-slate-400',
    text: 'text-slate-700',
    Icon: MinusCircle,
    label: 'Unavailable',
  },
  scanning: {
    bg: 'bg-[#FFD600]/30 border-[#111111]',
    text: 'text-[#111111]',
    Icon: Loader2,
    label: 'Querying...',
  },
};

export function ProviderStatus({ item }) {
  const cfg = STATUS_CFG[item.status] || STATUS_CFG.unavailable;
  const Icon = cfg.Icon;

  return (
    <div
      className={cn(
        'flex items-start justify-between gap-3 rounded-xl border-[2.5px] border-[#111111] bg-white p-3 shadow-[3px_3px_0px_#111111]'
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-display text-sm font-extrabold text-[#111111]">
            {item.provider}
          </span>
          <span className="rounded-md border border-[#111111] bg-[#FFFDF7] px-1.5 py-0.5 text-[10px] font-bold uppercase">
            {item.role}
          </span>
        </div>
        <p className="mt-1 text-xs font-medium text-slate-600">{item.message}</p>
      </div>
      <span
        className={cn(
          'inline-flex shrink-0 items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-[11px] font-extrabold uppercase',
          cfg.bg,
          cfg.text
        )}
      >
        <Icon className={cn('h-3.5 w-3.5', item.status === 'scanning' && 'animate-spin')} />
        {cfg.label}
      </span>
    </div>
  );
}
