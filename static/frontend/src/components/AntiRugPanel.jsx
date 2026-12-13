import React, { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, Lock, AlertTriangle, Bell } from 'lucide-react';
import { apiBridge } from '../lib/bridge';
import { CollectibleCard } from './CollectibleCard';
import { BlockchainSelector } from './BlockchainSelector';
import { SearchBar } from './SearchBar';

const RISK_STYLES = {
  Low: 'bg-[#10B981] text-white',
  Moderate: 'bg-[#FFD600] text-[#111111]',
  High: 'bg-[#FF7A00] text-white',
  Critical: 'bg-[#FF4D8D] text-white',
  'Insufficient Data': 'bg-slate-200 text-[#111111]',
};

export function AntiRugPanel({ chains, initialChainId, initialAddress, onOpenLocker }) {
  const [chainId, setChainId] = useState(initialChainId || 'ethereum');
  const [address, setAddress] = useState(initialAddress || '');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (initialChainId && initialAddress) {
      setChainId(initialChainId);
      setAddress(initialAddress);
      runAssessment(initialChainId, initialAddress);
    }
  }, [initialChainId, initialAddress]);

  async function runAssessment(cId = chainId, addr = address) {
    if (!addr.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiBridge.getAntiRugAssessment({ chainId: cId, address: addr.trim() });
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to compute Anti-Rug assessment.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <CollectibleCard>
        <div className="border-b-[3px] border-[#111111] bg-[#111111] px-6 py-5 text-white">
          <h2 className="font-display text-2xl font-extrabold md:text-3xl">
            Anti-Rug Protection Assessment
          </h2>
          <p className="mt-1 text-sm font-bold text-white/80">
            Separate evaluation of verified founder locks vs. remaining contract, liquidity, and holder vulnerabilities.
          </p>
        </div>
        <div className="space-y-4 bg-white p-6">
          <BlockchainSelector chains={chains} selectedChainId={chainId} onSelect={setChainId} />
          <div className="flex flex-col gap-3 sm:flex-row">
            <SearchBar value={address} onChange={setAddress} onSubmit={() => runAssessment()} />
            <button
              type="button"
              onClick={() => runAssessment()}
              disabled={loading}
              className="vault-btn rounded-2xl bg-[#FF4D8D] px-6 py-3.5 font-display text-sm font-extrabold uppercase text-white"
            >
              {loading ? 'Analyzing...' : 'Evaluate Anti-Rug'}
            </button>
          </div>
          {error && <p className="text-xs font-extrabold text-rose-700">{error}</p>}
        </div>
      </CollectibleCard>

      {data && (
        <>
          {/* Two Separate Scores */}
          <div className="grid gap-5 md:grid-cols-2">
            <CollectibleCard className="p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-slate-500">
                  A. Anti-Rug Protection Score
                </span>
                <ShieldCheck className="h-5 w-5 text-[#10B981]" />
              </div>
              <div className="mt-2 font-display text-5xl font-extrabold text-[#111111]">
                {data.assessment.protectionScore}
                <span className="text-xl text-slate-400">/100</span>
              </div>
              <p className="mt-2 text-xs font-bold text-slate-600">
                Confidence: {data.assessment.confidence} ({data.assessment.verifiedChecks}/{data.assessment.totalChecks} checks verified)
              </p>
            </CollectibleCard>

            <CollectibleCard className="p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-slate-500">
                  B. Remaining Rug Risk Assessment
                </span>
                <ShieldAlert className="h-5 w-5 text-[#FF4D8D]" />
              </div>
              <div className="mt-3">
                <span
                  className={`inline-block rounded-full border-[3px] border-[#111111] px-4 py-1.5 font-display text-xl font-extrabold uppercase shadow-[3px_3px_0px_#111111] ${
                    RISK_STYLES[data.assessment.rugRiskRating] || RISK_STYLES['Insufficient Data']
                  }`}
                >
                  {data.assessment.rugRiskRating}
                </span>
              </div>
              <p className="mt-3 text-xs font-bold text-slate-700">
                {data.assessment.rugRiskReason}
              </p>
            </CollectibleCard>
          </div>

          {/* Disclaimer + Lock Shortcut */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[3px] border-[#111111] bg-[#FFD600] p-4 text-xs font-extrabold">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {data.assessment.disclaimer}
            </span>
            {onOpenLocker && (
              <button
                type="button"
                onClick={() => onOpenLocker(chainId, address)}
                className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs font-extrabold uppercase text-white"
              >
                <Lock className="h-3.5 w-3.5" /> Lock Your Tokens
              </button>
            )}
          </div>

          {/* Monitoring Alerts */}
          {data.alerts?.length > 0 && (
            <CollectibleCard>
              <div className="flex items-center gap-2 border-b-[3px] border-[#111111] bg-[#FF7A00] px-5 py-3 text-[#111111]">
                <Bell className="h-4 w-4" />
                <h3 className="font-display text-sm font-extrabold uppercase">
                  Lock &amp; Permission Alerts ({data.alerts.length})
                </h3>
              </div>
              <div className="divide-y-2 divide-slate-200 bg-white">
                {data.alerts.map((a) => (
                  <div key={a.id} className="px-5 py-3 text-xs">
                    <div className="font-display text-sm font-extrabold">{a.title}</div>
                    <p className="font-semibold text-slate-600">{a.message}</p>
                  </div>
                ))}
              </div>
            </CollectibleCard>
          )}

          {/* Documented Check Breakdown */}
          <div className="grid gap-3">
            {data.assessment.checks.map((c) => (
              <CollectibleCard key={c.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="rounded border border-[#111111] bg-[#FFFDF7] px-2 py-0.5 text-[10px] font-extrabold uppercase">
                      {c.group}
                    </span>
                    <h4 className="mt-1 font-display text-base font-extrabold">{c.title}</h4>
                  </div>
                  <span className="rounded-xl border-2 border-[#111111] bg-[#FFD600] px-3 py-1 font-mono text-xs font-extrabold">
                    +{c.points}/{c.maxPoints} pts
                  </span>
                </div>
                <p className="mt-1 text-xs font-semibold text-slate-600">{c.detail}</p>
              </CollectibleCard>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
