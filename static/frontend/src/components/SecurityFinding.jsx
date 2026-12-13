import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '../lib/utils';

const STATUS_BADGE = {
  pass: 'bg-[#10B981] text-white',
  risk: 'bg-[#FF4D8D] text-white',
  failed: 'bg-[#FF7A00] text-white',
  unavailable: 'bg-slate-200 text-[#111111]',
};

const SEVERITY_BORDER = {
  critical: 'border-l-[8px] border-l-[#FF4D8D]',
  high: 'border-l-[8px] border-l-[#FF7A00]',
  medium: 'border-l-[8px] border-l-[#FFD600]',
  info: 'border-l-[8px] border-l-[#2563EB]',
  safe: 'border-l-[8px] border-l-[#10B981]',
  unknown: 'border-l-[8px] border-l-slate-400',
};

export function SecurityFinding({ finding }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={cn(
        'rounded-2xl border-[3px] border-[#111111] bg-white p-4 shadow-[4px_4px_0px_#111111]',
        SEVERITY_BORDER[finding.severity] || SEVERITY_BORDER.unknown
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'rounded-full border-2 border-[#111111] px-2.5 py-0.5 text-[10px] font-extrabold uppercase',
                STATUS_BADGE[finding.status] || STATUS_BADGE.unavailable
              )}
            >
              {finding.status}
            </span>
            <span className="rounded-md border border-[#111111] bg-[#FFFDF7] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#111111]">
              {finding.severity}
            </span>
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {finding.category.replace('_', ' ')}
            </span>
          </div>
          <h4 className="mt-2 font-display text-base font-extrabold text-[#111111]">
            {finding.title}
          </h4>
        </div>
        <span className="rounded-lg border-2 border-[#111111] bg-[#FFD600] px-2.5 py-1 text-[11px] font-extrabold text-[#111111]">
          {finding.provider}
        </span>
      </div>

      <p className="mt-1.5 text-sm font-medium text-slate-700">{finding.description}</p>

      <div className="mt-3 flex items-center justify-between text-[11px] font-semibold text-slate-500">
        <span>Checked: {new Date(finding.timestamp).toLocaleTimeString()}</span>
        {finding.evidence && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 font-extrabold text-[#111111] hover:underline"
          >
            Evidence {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>

      {expanded && finding.evidence && (
        <pre className="mt-2 overflow-x-auto rounded-xl border-2 border-[#111111] bg-slate-900 p-3 font-mono text-xs text-emerald-300">
          {JSON.stringify(finding.evidence, null, 2)}
        </pre>
      )}
    </div>
  );
}
