import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { CollectibleCard } from './CollectibleCard';
import { TokenArtwork } from './TokenArtwork';
import { RiskBadge } from './RiskBadge';
import { shortAddress, formatUsd } from '../lib/utils';

export function TokenCard({ report, onSelect }) {
  const { token, chain, address, assessment, market, liquidity } = report;

  return (
    <CollectibleCard interactive onClick={() => onSelect(report)}>
      {/* Colorful collectible artwork panel */}
      <div className="relative border-b-[3px] border-[#111111]">
        <TokenArtwork symbol={token?.symbol} seed={address} className="h-32 w-full" />
        <div className="absolute left-3 top-3 rounded-lg border-2 border-[#111111] bg-white px-2.5 py-0.5 text-[11px] font-extrabold uppercase shadow-[2px_2px_0px_#111111]">
          {chain?.shortName}
        </div>
        <div className="absolute right-3 top-3">
          <RiskBadge
            verdict={assessment?.verdict}
            label={assessment?.label}
            qualityTier={assessment?.qualityTier}
            qualityLabel={assessment?.qualityLabel}
          />
        </div>
      </div>

      {/* Crisp white information panel */}
      <div className="bg-white p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate font-display text-lg font-extrabold text-[#111111]">
              {token?.name || 'Unknown Token'}
            </h3>
            <p className="font-mono text-xs font-semibold text-slate-500">
              ${token?.symbol || 'TOKEN'} • {shortAddress(address)}
            </p>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FFD600]">
            <ArrowUpRight className="h-4 w-4 stroke-[2.75]" />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 border-t-2 border-dashed border-slate-200 pt-3 text-center">
          <div>
            <div className="text-[10px] font-extrabold uppercase text-slate-400">Risk</div>
            <div className="font-display text-sm font-extrabold text-[#111111]">
              {assessment?.riskScore !== null && assessment?.riskScore !== undefined
                ? `${assessment.riskScore}/100`
                : 'N/A'}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase text-slate-400">Price</div>
            <div className="font-display text-sm font-extrabold text-[#111111]">
              {market?.priceUsd ? formatUsd(market.priceUsd) : 'N/A'}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase text-slate-400">Liquidity</div>
            <div className="font-display text-sm font-extrabold text-[#111111]">
              {liquidity?.totalUsd !== undefined ? formatUsd(liquidity.totalUsd) : 'N/A'}
            </div>
          </div>
        </div>
      </div>
    </CollectibleCard>
  );
}
