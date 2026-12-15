import React from 'react';
import { Activity } from 'lucide-react';
import { CollectibleCard } from './CollectibleCard';
import { ProviderStatus } from './ProviderStatus';

export function ScanProgress({ isScanning, chain, providerStatuses, error }) {
  if (!isScanning && !error && (!providerStatuses || providerStatuses.length === 0)) {
    return null;
  }

  const pendingProviders =
    chain?.family === 'solana'
      ? [
          { provider: 'Sense1 Solana Engine', role: 'security', status: 'scanning', message: 'Querying Solana mint report...' },
          { provider: 'Sense1 Market Feed', role: 'market', status: 'scanning', message: 'Checking price & feed confidence...' },
        ]
      : [
          { provider: 'Sense1 Security Engine', role: 'security', status: 'scanning', message: 'Checking EVM contract security...' },
          { provider: 'Sense1 Honeypot Check', role: 'security', status: 'scanning', message: 'Running DEX swap simulation...' },
          { provider: 'Sense1 Market Feed', role: 'market', status: 'scanning', message: 'Checking price & feed confidence...' },
        ];

  const items = isScanning ? pendingProviders : providerStatuses;

  return (
    <CollectibleCard className="mb-6">
      <div className="flex items-center justify-between border-b-[3px] border-[#111111] bg-[#2563EB] px-5 py-3 text-white">
        <div className="flex items-center gap-2">
          <Activity className={`h-5 w-5 ${isScanning ? 'animate-pulse' : ''}`} />
          <h3 className="font-display text-sm font-extrabold uppercase tracking-wide">
            {isScanning ? `Live Scan — ${chain?.name || ''}` : 'Provider Execution Summary'}
          </h3>
        </div>
        {!isScanning && providerStatuses?.length > 0 && (
          <span className="rounded-full border-2 border-[#111111] bg-[#FFD600] px-2.5 py-0.5 text-[11px] font-extrabold text-[#111111]">
            {providerStatuses.filter((p) => p.status === 'completed').length}/{providerStatuses.length} Completed
          </span>
        )}
      </div>
      <div className="bg-white p-4">
        {error ? (
          <div className="rounded-xl border-[2.5px] border-[#111111] bg-[#FF4D8D]/15 p-3 text-sm font-bold text-[#111111]">
            {error}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            {items.map((item) => (
              <ProviderStatus key={item.provider} item={item} />
            ))}
          </div>
        )}
      </div>
    </CollectibleCard>
  );
}
