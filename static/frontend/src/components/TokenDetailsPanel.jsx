import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  RefreshCw,
  Send,
  Droplets,
  Users,
  DollarSign,
  CheckCircle2,
  Lock,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { CollectibleCard } from './CollectibleCard';
import { TokenArtwork } from './TokenArtwork';
import { RiskBadge } from './RiskBadge';
import { SecurityScore } from './SecurityScore';
import { SecurityFinding } from './SecurityFinding';
import { ProviderStatus } from './ProviderStatus';
import { apiBridge } from '../lib/bridge';
import { formatUsd } from '../lib/utils';

export function TokenDetailsPanel({
  report,
  onBack,
  onRescan,
  rescanning,
  onViewLockDetails,
  onLockTokens,
}) {
  const [projects, setProjects] = useState([]);
  const [selectedProject, setSelectedProject] = useState('');
  const [jiraLoading, setJiraLoading] = useState(false);
  const [jiraResult, setJiraResult] = useState(null);
  const [jiraError, setJiraError] = useState(null);
  const [antiRug, setAntiRug] = useState(null);
  const [antiRugLoading, setAntiRugLoading] = useState(false);

  useEffect(() => {
    apiBridge
      .getJiraProjects()
      .then((list) => {
        setProjects(list);
        if (list.length > 0) setSelectedProject(list[0].key);
      })
      .catch(() => {
        setProjects([]);
      });
  }, []);

  useEffect(() => {
    if (!report?.chain?.id || !report?.address) return;
    setAntiRugLoading(true);
    apiBridge
      .getAntiRugAssessment({ chainId: report.chain.id, address: report.address })
      .then(setAntiRug)
      .catch(() => setAntiRug(null))
      .finally(() => setAntiRugLoading(false));
  }, [report?.chain?.id, report?.address]);

  async function handleCreateJiraIssue() {
    if (!selectedProject) return;
    setJiraLoading(true);
    setJiraError(null);
    setJiraResult(null);
    try {
      const created = await apiBridge.createJiraAlert({
        projectKey: selectedProject,
        report,
      });
      setJiraResult(created);
    } catch (err) {
      setJiraError(err.message);
    } finally {
      setJiraLoading(false);
    }
  }

  const { token, chain, address, assessment, findings, providerStatuses, liquidity, holders, market } =
    report;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="vault-btn inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-extrabold uppercase"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={chain.explorerUrl}
            target="_blank"
            rel="noreferrer"
            className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-extrabold uppercase"
          >
            Explorer <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={() => onRescan(chain.id, address)}
            disabled={rescanning}
            className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FFD600] px-4 py-2 text-xs font-extrabold uppercase disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${rescanning ? 'animate-spin' : ''}`} />
            {rescanning ? 'Rescanning...' : 'Fresh Scan'}
          </button>
        </div>
      </div>

      {/* Hero Token Identity Card */}
      <CollectibleCard>
        <div className="grid md:grid-cols-[280px_1fr]">
          <div className="border-b-[3px] border-[#111111] md:border-b-0 md:border-r-[3px]">
            <TokenArtwork symbol={token.symbol} seed={address} className="h-full min-h-[200px] w-full" />
          </div>
          <div className="bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg border-2 border-[#111111] bg-[#2563EB] px-2.5 py-0.5 text-xs font-extrabold uppercase text-white">
                    {chain.name}
                  </span>
                  {report.fromCache && (
                    <span className="rounded-lg border-2 border-[#111111] bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase">
                      Cached
                    </span>
                  )}
                </div>
                <h2 className="mt-2 font-display text-3xl font-extrabold text-[#111111]">
                  {token.name} <span className="text-slate-500">(${token.symbol})</span>
                </h2>
                <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-600">
                  {address}
                </p>
              </div>
              <RiskBadge
                verdict={assessment.verdict}
                label={assessment.label}
                qualityTier={assessment.qualityTier}
                qualityLabel={assessment.qualityLabel}
              />
            </div>

            <p className="mt-4 text-sm font-semibold text-slate-700">{assessment.summary}</p>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <SecurityScore
                score={assessment.riskScore}
                verdict={assessment.verdict}
                qualityTier={assessment.qualityTier}
              />
              <div className="grid grid-cols-3 gap-2 rounded-2xl border-[3px] border-[#111111] bg-[#FFFDF7] p-4 shadow-[4px_4px_0px_#111111]">
                <div>
                  <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase text-slate-500">
                    <DollarSign className="h-3 w-3" /> Price
                  </div>
                  <div className="mt-1 font-display text-base font-extrabold">
                    {market?.priceUsd ? formatUsd(market.priceUsd) : 'N/A'}
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase text-slate-500">
                    <Droplets className="h-3 w-3" /> Liquidity
                  </div>
                  <div className="mt-1 font-display text-base font-extrabold">
                    {liquidity?.totalUsd !== undefined ? formatUsd(liquidity.totalUsd) : 'N/A'}
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase text-slate-500">
                    <Users className="h-3 w-3" /> Top 10
                  </div>
                  <div className="mt-1 font-display text-base font-extrabold">
                    {holders?.top10Percent !== undefined ? `${holders.top10Percent}%` : 'N/A'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </CollectibleCard>

      {/* Founder Lock Summary & Anti-Rug Protection */}
      <CollectibleCard>
        <div className="border-b-[3px] border-[#111111] bg-[#2563EB] px-5 py-4 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5" />
              <h3 className="font-display text-lg font-extrabold uppercase">
                Token Lock &amp; Anti-Rug Verification
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onViewLockDetails?.(chain.id, address)}
                className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold uppercase text-[#111111]"
              >
                <Lock className="h-3.5 w-3.5" /> View Full Lock Details
              </button>
              <button
                type="button"
                onClick={() => onLockTokens?.(chain.id, address)}
                className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FFD600] px-3.5 py-2 text-xs font-extrabold uppercase text-[#111111]"
              >
                <Lock className="h-3.5 w-3.5" /> Lock Your Tokens
              </button>
            </div>
          </div>
        </div>
        <div className="bg-white p-5">
          {antiRugLoading ? (
            <p className="text-xs font-bold text-slate-600">Checking on-chain locks &amp; Anti-Rug protection...</p>
          ) : antiRug ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Anti-Rug Score
                  </div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-[#111111]">
                    {antiRug.assessment?.protectionScore ?? 0}/100
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Remaining Rug Risk
                  </div>
                  <div className="mt-1 font-display text-base font-extrabold text-[#FF4D8D]">
                    {antiRug.assessment?.rugRiskRating || 'Insufficient Data'}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Founder Supply Locked
                  </div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-[#111111]">
                    {antiRug.lockSummary?.lockedSupplyPercent ?? 0}%
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Active / Permanent Locks
                  </div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-[#111111]">
                    {antiRug.lockSummary?.activeLockCount ?? 0}
                    <span className="ml-1 text-xs font-bold text-slate-500">
                      ({antiRug.lockSummary?.permanentLockCount ?? 0} perm)
                    </span>
                  </div>
                </div>
              </div>
              {antiRug.assessment?.disclaimer && (
                <div className="flex items-center gap-2 rounded-xl border-2 border-[#111111] bg-[#FFD600]/40 px-3 py-2 text-xs font-bold text-[#111111]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{antiRug.assessment.disclaimer}</span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs font-bold text-slate-500">
              No verified locks found yet for this token on {chain.name}. Founders can lock supply directly using the Multi-Chain Locker.
            </p>
          )}
        </div>
      </CollectibleCard>

      {/* Jira Security Alert Action */}
      <CollectibleCard>
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FF7A00] p-4 text-[#111111]">
          <div>
            <h3 className="font-display text-base font-extrabold uppercase">
              Create Jira Security Alert
            </h3>
            <p className="text-xs font-bold">
              Log this token report directly to a Jira project for security triage.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {projects.length > 0 ? (
              <>
                <select
                  value={selectedProject}
                  onChange={(e) => setSelectedProject(e.target.value)}
                  className="rounded-xl border-[2.5px] border-[#111111] bg-white px-3 py-2 text-xs font-extrabold"
                >
                  {projects.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.key} — {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleCreateJiraIssue}
                  disabled={jiraLoading}
                  className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs font-extrabold uppercase text-white disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  {jiraLoading ? 'Creating...' : 'Send to Jira'}
                </button>
              </>
            ) : (
              <span className="rounded-xl border-2 border-[#111111] bg-white px-3 py-1.5 text-xs font-bold">
                No Jira projects available
              </span>
            )}
          </div>
        </div>
        {(jiraResult || jiraError) && (
          <div className="border-t-[3px] border-[#111111] bg-white px-4 py-3 text-xs font-bold">
            {jiraResult ? (
              <div className="flex items-center gap-2 text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                Created Jira issue <span className="font-mono">{jiraResult.key}</span>
                {jiraResult.url && (
                  <a
                    href={jiraResult.url}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    Open in Jira
                  </a>
                )}
              </div>
            ) : (
              <div className="text-rose-700">{jiraError}</div>
            )}
          </div>
        )}
      </CollectibleCard>

      {/* Provider Statuses */}
      <div>
        <h3 className="mb-3 font-display text-lg font-extrabold uppercase">Provider Coverage</h3>
        <div className="grid gap-3 md:grid-cols-3">
          {providerStatuses.map((item) => (
            <ProviderStatus key={item.provider} item={item} />
          ))}
        </div>
      </div>

      {/* Individual Findings */}
      <div>
        <h3 className="mb-3 font-display text-lg font-extrabold uppercase">
          Security Findings ({findings.length})
        </h3>
        <div className="grid gap-3">
          {findings.map((f) => (
            <SecurityFinding key={f.id} finding={f} />
          ))}
        </div>
      </div>
    </div>
  );
}
