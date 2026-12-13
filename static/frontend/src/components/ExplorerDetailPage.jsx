import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Star,
  Shield,
  ExternalLink,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import { CollectibleCard } from './CollectibleCard';
import { TokenArtwork } from './TokenArtwork';
import { RiskBadge } from './RiskBadge';
import { PriceChart } from './PriceChart';
import { apiBridge } from '../lib/bridge';
import { formatUsd, shortAddress } from '../lib/utils';

function formatSupply(n) {
  if (n === null || n === undefined) return null;
  const num = Number(n);
  if (Number.isNaN(num)) return null;
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  return num.toLocaleString();
}

export function ExplorerDetailPage({
  detail,
  scanHistory,
  isWatchlisted,
  onToggleWatchlist,
  onBack,
  onRunSecurityScan,
  onOpenSecurityReport,
}) {
  const [days, setDays] = useState('7');
  const [chartPoints, setChartPoints] = useState([]);
  const [chartLoading, setChartLoading] = useState(false);
  const [selectedPlatformIdx, setSelectedPlatformIdx] = useState(0);

  const contracts = detail.platformContracts || [];
  const activeContract = contracts[selectedPlatformIdx] || detail.primaryContract || null;

  const existingScan = useMemo(() => {
    if (!activeContract) return null;
    return (
      scanHistory.find(
        (h) =>
          h.chain?.id === activeContract.chainId &&
          h.address?.toLowerCase() === activeContract.address?.toLowerCase()
      ) || null
    );
  }, [scanHistory, activeContract]);

  useEffect(() => {
    let cancelled = false;
    setChartLoading(true);

    const topPool = detail.dexPairs?.[0];
    apiBridge
      .explorerChart({
        source: detail.source,
        id: detail.id,
        chainId: activeContract?.chainId || topPool?.chainId,
        address: activeContract?.address || null,
        poolAddress: topPool?.pairAddress,
        days,
      })
      .then((res) => {
        if (!cancelled) setChartPoints(res.points || []);
      })
      .catch(() => {
        if (!cancelled) setChartPoints([]);
      })
      .finally(() => {
        if (!cancelled) setChartLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [detail.id, detail.source, days, activeContract?.chainId, detail.dexPairs]);

  const pct24 = detail.priceChange24h;
  const isPos = typeof pct24 === 'number' && pct24 >= 0;

  const stats = [
    { label: 'Market Cap', value: detail.marketCap ? formatUsd(detail.marketCap) : null },
    { label: 'FDV', value: detail.fdv ? formatUsd(detail.fdv) : null },
    { label: '24h Volume', value: detail.volume24h ? formatUsd(detail.volume24h) : null },
    { label: 'DEX Liquidity', value: detail.liquidityUsd ? formatUsd(detail.liquidityUsd) : null },
    { label: 'Circulating', value: formatSupply(detail.circulatingSupply) },
    { label: 'Total Supply', value: formatSupply(detail.totalSupply) },
    { label: 'Max Supply', value: formatSupply(detail.maxSupply) },
    { label: 'Rank', value: detail.marketCapRank ? `#${detail.marketCapRank}` : null },
  ].filter((s) => s.value !== null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="vault-btn inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-extrabold uppercase"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Explorer
        </button>

        <button
          type="button"
          onClick={() =>
            onToggleWatchlist({
              source: detail.source,
              id: detail.id,
              name: detail.name,
              symbol: detail.symbol,
              logo: detail.logo,
              chainId: activeContract?.chainId || null,
              address: activeContract?.address || null,
              priceUsd: detail.priceUsd,
              priceChange24h: detail.priceChange24h,
            })
          }
          className={`vault-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold uppercase ${
            isWatchlisted ? 'bg-[#FFD600] text-[#111111]' : 'bg-white text-[#111111]'
          }`}
        >
          <Star className={`h-4 w-4 ${isWatchlisted ? 'fill-[#111111]' : ''}`} />
          {isWatchlisted ? 'Watchlisted' : 'Add to Watchlist'}
        </button>
      </div>

      {/* Hero Market Card */}
      <CollectibleCard>
        <div className="grid md:grid-cols-[240px_1fr]">
          <div className="flex items-center justify-center border-b-[3px] border-[#111111] bg-[#2563EB] p-6 md:border-b-0 md:border-r-[3px]">
            {detail.logo ? (
              <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-3xl border-[3px] border-[#111111] bg-white p-2 shadow-[5px_5px_0px_#111111]">
                <img
                  src={detail.logo}
                  alt={detail.name}
                  className="h-full w-full rounded-2xl object-contain"
                />
              </div>
            ) : (
              <TokenArtwork symbol={detail.symbol} seed={detail.id} className="h-40 w-full rounded-2xl border-[3px] border-[#111111]" />
            )}
          </div>

          <div className="bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {(detail.sources || []).map((src) => (
                    <span
                      key={src}
                      className="rounded-lg border-2 border-[#111111] bg-[#FFD600] px-2.5 py-0.5 text-[11px] font-extrabold uppercase"
                    >
                      {src}
                    </span>
                  ))}
                  {activeContract && (
                    <span className="rounded-lg border-2 border-[#111111] bg-[#FF4D8D] px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-white">
                      {activeContract.chainName}
                    </span>
                  )}
                </div>
                <h2 className="mt-2 font-display text-3xl font-extrabold text-[#111111]">
                  {detail.name}{' '}
                  <span className="text-slate-500">(${detail.symbol})</span>
                </h2>
                {activeContract && (
                  <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-600">
                    {activeContract.address}
                  </p>
                )}
              </div>

              <div className="text-right">
                <div className="font-display text-3xl font-extrabold text-[#111111]">
                  {detail.priceUsd !== null && detail.priceUsd !== undefined
                    ? formatUsd(detail.priceUsd)
                    : 'N/A'}
                </div>
                {typeof pct24 === 'number' && (
                  <span
                    className={`mt-1 inline-flex items-center gap-1 rounded-full border-2 border-[#111111] px-2.5 py-0.5 text-xs font-extrabold ${
                      isPos ? 'bg-[#10B981] text-white' : 'bg-[#FF4D8D] text-white'
                    }`}
                  >
                    {isPos ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                    {pct24 >= 0 ? '+' : ''}
                    {pct24.toFixed(2)}% (24h)
                  </span>
                )}
              </div>
            </div>

            {stats.length > 0 && (
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {stats.map((s) => (
                  <div
                    key={s.label}
                    className="rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] p-3 shadow-[3px_3px_0px_#111111]"
                  >
                    <div className="text-[10px] font-extrabold uppercase text-slate-500">
                      {s.label}
                    </div>
                    <div className="mt-0.5 font-display text-base font-extrabold text-[#111111]">
                      {s.value}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="mt-4 text-[11px] font-semibold text-slate-500">
              Last updated: {new Date(detail.lastUpdated).toLocaleString()}
            </p>
          </div>
        </div>
      </CollectibleCard>

      {/* Connected Security Scanner Bridge */}
      <CollectibleCard>
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FFD600] p-5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-extrabold uppercase text-[#111111]">
                Security Scanner Connection
              </h3>
              {existingScan && (
                <RiskBadge
                  verdict={existingScan.assessment?.verdict}
                  label={existingScan.assessment?.label}
                />
              )}
            </div>
            <p className="flex items-center gap-1.5 text-xs font-bold text-[#111111]/85">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Market cap, volume, and liquidity do not guarantee a token is safe. Always run a security scan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {contracts.length > 1 && (
              <select
                value={selectedPlatformIdx}
                onChange={(e) => setSelectedPlatformIdx(Number(e.target.value))}
                className="rounded-xl border-[2.5px] border-[#111111] bg-white px-3 py-2 text-xs font-extrabold"
              >
                {contracts.map((c, idx) => (
                  <option key={`${c.chainId}-${c.address}`} value={idx}>
                    {c.chainName} ({shortAddress(c.address)})
                  </option>
                ))}
              </select>
            )}

            {existingScan && (
              <button
                type="button"
                onClick={() => onOpenSecurityReport(existingScan)}
                className="vault-btn rounded-xl bg-white px-4 py-2 text-xs font-extrabold uppercase"
              >
                View Security Report
              </button>
            )}

            {activeContract?.scannerSupported ? (
              <button
                type="button"
                onClick={() => onRunSecurityScan(activeContract.chainId, activeContract.address)}
                className="vault-btn inline-flex items-center gap-2 rounded-xl bg-[#FF4D8D] px-4 py-2 text-xs font-extrabold uppercase text-white"
              >
                <Shield className="h-4 w-4" />
                {existingScan ? 'Rescan Security' : 'Run Security Scan'}
              </button>
            ) : (
              <span className="rounded-xl border-2 border-[#111111] bg-white px-3 py-2 text-xs font-bold">
                {activeContract
                  ? `Scanner not supported on ${activeContract.chainName}`
                  : 'Native L1 coin (no token contract)'}
              </span>
            )}
          </div>
        </div>
      </CollectibleCard>

      {/* Historical Price Chart */}
      <PriceChart
        points={chartPoints}
        loading={chartLoading}
        days={days}
        onDaysChange={setDays}
        isDexOnly={detail.source !== 'coingecko'}
      />

      {/* DEX Pools & Trading Pairs */}
      {(detail.dexPairs?.length > 0 || detail.tickers?.length > 0) && (
        <CollectibleCard>
          <div className="border-b-[3px] border-[#111111] bg-[#FF7A00] px-5 py-3 text-[#111111]">
            <h3 className="font-display text-base font-extrabold uppercase">
              Trading Pairs &amp; DEX Pools
            </h3>
          </div>
          <div className="divide-y-2 divide-slate-200 bg-white">
            {(detail.dexPairs || []).slice(0, 10).map((p) => (
              <div
                key={`${p.chainId}-${p.pairAddress}`}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
              >
                <div>
                  <span className="font-display text-sm font-extrabold">
                    {p.baseToken.symbol}/{p.quoteToken.symbol}
                  </span>
                  <span className="ml-2 rounded border border-[#111111] bg-[#FFFDF7] px-1.5 py-0.5 text-[10px] font-extrabold uppercase">
                    {p.chainShort} • {p.dexId}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono font-bold">
                  <span>Price: {p.priceUsd ? formatUsd(p.priceUsd) : 'N/A'}</span>
                  <span>Liq: {p.liquidityUsd ? formatUsd(p.liquidityUsd) : 'N/A'}</span>
                  <span>Vol: {p.volume24h ? formatUsd(p.volume24h) : 'N/A'}</span>
                  {p.url && (
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-sans font-extrabold text-[#2563EB] hover:underline"
                    >
                      Pair <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}

            {(detail.dexPairs?.length || 0) === 0 &&
              (detail.tickers || []).slice(0, 8).map((t, i) => (
                <div
                  key={`${t.exchange}-${t.pair}-${i}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                >
                  <div>
                    <span className="font-display text-sm font-extrabold">{t.pair}</span>
                    <span className="ml-2 rounded border border-[#111111] bg-[#FFFDF7] px-1.5 py-0.5 text-[10px] font-extrabold uppercase">
                      {t.exchange}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 font-mono font-bold">
                    <span>Price: {t.priceUsd ? formatUsd(t.priceUsd) : 'N/A'}</span>
                    <span>Vol: {t.volume24h ? formatUsd(t.volume24h) : 'N/A'}</span>
                  </div>
                </div>
              ))}
          </div>
        </CollectibleCard>
      )}
    </div>
  );
}
