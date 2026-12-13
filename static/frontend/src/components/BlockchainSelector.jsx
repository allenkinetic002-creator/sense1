import React from 'react';
import { cn } from '../lib/utils';
import { ChainLogo } from './ChainLogo';

export function BlockchainSelector({ chains, selectedChainId, onSelect }) {
  return (
    <div className="flex flex-wrap gap-2">
      {chains.map((chain) => {
        const active = chain.id === selectedChainId;
        return (
          <button
            key={chain.id}
            type="button"
            onClick={() => onSelect(chain.id)}
            className={cn(
              'vault-btn flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold uppercase tracking-wide',
              active
                ? 'bg-[#FFD600] text-[#111111]'
                : 'bg-white text-[#111111] hover:bg-slate-50'
            )}
          >
            <ChainLogo chainId={chain.id} className="h-5 w-5 shrink-0" />
            {chain.name}
            <span className="rounded bg-[#111111] px-1.5 py-0.5 text-[10px] text-white">
              {chain.family === 'solana' ? 'SOL' : 'EVM'}
            </span>
          </button>
        );
      })}
    </div>
  );
}
