import React, { useState } from 'react';
import { Repeat, ArrowLeftRight, Rocket } from 'lucide-react';
import { DexSwap } from './DexSwap';
import { CexExchange } from './CexExchange';
import { Launchpad } from './Launchpad';
import { CollectibleCard } from './CollectibleCard';

export function UnifiedExchange({ onRunSecurityScan, onOpenLocker }) {
  const [mode, setMode] = useState('dex'); // 'dex' | 'cex' | 'launchpad'

  return (
    <div className="space-y-6">
      <CollectibleCard className="p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('dex')}
              className={`vault-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold uppercase ${
                mode === 'dex' ? 'bg-[#10B981] text-white' : 'bg-white text-[#111111]'
              }`}
            >
              <Repeat className="h-4 w-4" />
              DEX Swap (On-Chain)
            </button>
            <button
              type="button"
              onClick={() => setMode('cex')}
              className={`vault-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold uppercase ${
                mode === 'cex' ? 'bg-[#111111] text-white' : 'bg-white text-[#111111]'
              }`}
            >
              <ArrowLeftRight className="h-4 w-4" />
              CEX Spot (Order Book)
            </button>
            <button
              type="button"
              onClick={() => setMode('launchpad')}
              className={`vault-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold uppercase ${
                mode === 'launchpad' ? 'bg-[#2563EB] text-white' : 'bg-white text-[#111111]'
              }`}
            >
              <Rocket className="h-4 w-4" />
              Launchpad (Factory &amp; Curves)
            </button>
          </div>
          <span className="text-xs font-bold text-slate-600">
            {mode === 'dex'
              ? 'Non-custodial wallet swaps (ParaSwap / 0x v2 / Jupiter)'
              : mode === 'cex'
                ? 'Centralized Price-Time order book & double-entry ledger'
                : 'Create tokens, launch bonding curves & trade'}
          </span>
        </div>
      </CollectibleCard>

      {mode === 'dex' && <DexSwap onRunSecurityScan={onRunSecurityScan} />}
      {mode === 'cex' && <CexExchange />}
      {mode === 'launchpad' && (
        <Launchpad onRunSecurityScan={onRunSecurityScan} onOpenLocker={onOpenLocker} />
      )}
    </div>
  );
}
