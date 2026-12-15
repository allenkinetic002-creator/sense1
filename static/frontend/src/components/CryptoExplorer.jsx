import React, { useEffect, useState } from 'react';
import {
  Search,
  Flame,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Sparkles,
  Star,
  Clock,
  Shield,
  ArrowUpRight,
  Rocket,
  Wallet,
} from 'lucide-react';
import { apiBridge } from '../lib/bridge';
import { connectEvmWallet, connectSolanaWallet } from '../lib/wallet';
import { CollectibleCard } from './CollectibleCard';
import { TokenArtwork } from './TokenArtwork';
import { ExplorerDetailPage } from './ExplorerDetailPage';
import { formatUsd, shortAddress } from '../lib/utils';

const EXPLORER_SECTIONS = [
  { id: 'overview', label: 'Overview', Icon: Sparkles },
  { id: 'leaderboard', label: "People's Choice Top 100", Icon: Rocket },
  { id: 'markets', label: 'Top Market Cap', Icon: BarChart3 },
  { id: 'movers', label: 'Gainers & Losers', Icon: TrendingUp },
  { id: 'pools', label: 'DEX Pools', Icon: Flame },
  { id: 'watchlist', label: 'Watchlist', Icon: Star },
  { id: 'recent', label: 'Recent Searches', Icon: Clock },
];

export function CryptoExplorer({ scanHistory, onRunSecurityScan, onOpenSecurityReport }) {
  const [section, setSection] = useState('overview');
  const [chainFilter, setChainFilter] = useState('all');
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [searching, setSearching] = useState(false);

  const [watchlist, setWatchlist] = useState([]);
  const [searchHistory, setSearchHistory] = useState([]);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(null);

  // Daily People's Choice Top 10 -> 100 Rocket Leaderboard (starts empty, community-driven)
  const [voteWallet, setVoteWallet] = useState(null);
  const [topLimit, setTopLimit] = useState(100);
  const [leaderboard, setLeaderboard] = useState(null);
  const [voteBusyId, setVoteBusyId] = useState(null);
  const [voteError, setVoteError] = useState(null);
  const [importChainId, setImportChainId] = useState('ethereum');
  const [importAddress, setImportAddress] = useState('');
  const [importingVote, setImportingVote] = useState(false);

  useEffect(() => {
    setLoadingOverview(true);
    apiBridge
      .explorerOverview(chainFilter)
      .then(setOverview)
      .catch(console.error)
      .finally(() => setLoadingOverview(false));
  }, [chainFilter]);

  useEffect(() => {
    apiBridge
      .getTrendingLeaderboard({
        chainId: chainFilter,
        limit: topLimit,
        walletAddress: voteWallet?.address || '',
      })
      .then(setLeaderboard)
      .catch(console.error);
  }, [chainFilter, topLimit, voteWallet?.address]);

  async function handleConnectVoteWallet(family) {
    setVoteError(null);
    try {
      const conn = family === 'solana' ? await connectSolanaWallet() : await connectEvmWallet();
      setVoteWallet(conn);
    } catch (err) {
      setVoteError(err.message);
    }
  }

  async function handleRocketVote(token) {
    setVoteError(null);
    let activeWallet = voteWallet;
    if (!activeWallet) {
      try {
        activeWallet = await connectEvmWallet();
        setVoteWallet(activeWallet);
      } catch (err) {
        setVoteError(err.message || 'Connect your wallet first to cast a rocket vote.');
        return;
      }
    }
    setVoteBusyId(token.id);
    try {
      const updated = await apiBridge.voteTrendingToken({
        walletAddress: activeWallet.address,
        token,
        chainId: chainFilter,
        limit: topLimit,
      });
      setLeaderboard(updated);
    } catch (err) {
      setVoteError(err.message || 'Unable to cast rocket vote.');
    } finally {
      setVoteBusyId(null);
    }
  }

  useEffect(() => {
    apiBridge.getWatchlist().then(setWatchlist).catch(() => {});
    apiBridge.getSearchHistory().then(setSearchHistory).catch(() => {});
  }, []);

  // Debounced live search suggestions
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      setSearching(true);
      apiBridge
        .explorerSearch(q, chainFilter)
        .then(setSearchResults)
        .catch(() => setSearchResults(null))
        .finally(() => setSearching(false));
    }, 320);

    return () => clearTimeout(timer);
  }, [query, chainFilter]);

  async function handleImportAndVote(e) {
    e.preventDefault();
    const addr = importAddress.trim();
    if (!addr) {
      setVoteError('Enter a token contract or Solana mint address to import & vote.');
      return;
    }
    setVoteError(null);
    let activeWallet = voteWallet;
    if (!activeWallet) {
      try {
        activeWallet =
          importChainId === 'solana' ? await connectSolanaWallet() : await connectEvmWallet();
        setVoteWallet(activeWallet);
      } catch (err) {
        setVoteError(err.message || 'Connect your wallet first to import & vote.');
        return;
      }
    }
    setImportingVote(true);
    try {
      const meta = await apiBridge.readTokenMetadata({
        chainId: importChainId,
        tokenAddress: addr,
      });
      const tokenObj = {
        id: `${importChainId}:${(meta.address || addr).toLowerCase()}`,
        source: 'geckoterminal',
        name: meta.name || meta.symbol || 'Imported Token',
        symbol: meta.symbol || 'TOKEN',
        chainId: importChainId,
        address: meta.address || addr,
      };
      const updated = await apiBridge.voteTrendingToken({
        walletAddress: activeWallet.address,
        token: tokenObj,
        chainId: chainFilter,
        limit: topLimit,
      });
      setLeaderboard(updated);
      setImportAddress('');
    } catch (err) {
      setVoteError(err.message || 'Unable to verify & vote for that token address.');
    } finally {
      setImportingVote(false);
    }
  }

  async function openToken(item) {
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const detail = await apiBridge.explorerDetail({
        source: item.source,
        id: item.id,
        chainId: item.chainId,
        address: item.address,
      });
      setSelectedDetail(detail);
      setSearchResults(null);
      const updatedHistory = await apiBridge.addSearchHistory({
        source: detail.source,
        id: detail.id,
        name: detail.name,
        symbol: detail.symbol,
        logo: detail.logo,
        chainId: detail.primaryContract?.chainId || null,
        address: detail.primaryContract?.address || null,
        priceUsd: detail.priceUsd,
        priceChange24h: detail.priceChange24h,
      });
      setSearchHistory(updatedHistory);
    } catch (err) {
      setDetailError(err.message || 'Unable to load token details');
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleToggleWatchlist(item) {
    const updated = await apiBridge.toggleWatchlist(item);
    setWatchlist(updated);
  }

  if (selectedDetail) {
    const isWatchlisted = watchlist.some((w) => w.id === selectedDetail.id);
    return (
      <ExplorerDetailPage
        detail={selectedDetail}
        scanHistory={scanHistory}
        isWatchlisted={isWatchlisted}
        onToggleWatchlist={handleToggleWatchlist}
        onBack={() => setSelectedDetail(null)}
        onRunSecurityScan={onRunSecurityScan}
        onOpenSecurityReport={onOpenSecurityReport}
      />
    );
  }

  const networks = overview?.networks || [];

  return (
    <div className="space-y-6">
      {/* Universal Search Hero */}
      <CollectibleCard>
        <div className="border-b-[3px] border-[#111111] bg-[#2563EB] px-6 py-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-extrabold md:text-3xl">
              Crypto Explorer &amp; Market Discovery
            </h2>
            <span className="rounded-xl border-2 border-[#111111] bg-[#FFD600] px-3 py-1 text-xs font-extrabold uppercase text-[#111111] shadow-[2px_2px_0px_#111111]">
              Sense1 Multi-Chain Market Feed
            </span>
          </div>
          <p className="mt-1 text-sm font-bold text-white/90">
            Search any coin, ticker, or contract address across 7 blockchains — then run a 1-click Security Scan.
          </p>
        </div>

        <div className="space-y-4 bg-white p-6">
          {/* Universal Search Input + Live Dropdown */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#111111]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Bitcoin, SOL, PEPE, or paste 0x... / Solana mint address..."
              className="w-full rounded-2xl border-[3px] border-[#111111] bg-[#FFFDF7] py-3.5 pl-12 pr-28 text-sm font-bold text-[#111111] shadow-[4px_4px_0px_#111111] focus:outline-none focus:ring-4 focus:ring-[#FFD600]"
            />
            {searching && (
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-extrabold uppercase text-slate-500">
                Searching...
              </span>
            )}
          </div>

          {/* Search Suggestions Panel */}
          {searchResults && (
            <div className="rounded-2xl border-[3px] border-[#111111] bg-[#FFFDF7] p-4 shadow-[4px_4px_0px_#111111]">
              {searchResults.ambiguousChains?.length > 1 && (
                <div className="mb-3 rounded-xl border-2 border-[#111111] bg-[#FFD600] p-3 text-xs font-extrabold">
                  This contract address appears on multiple chains. Select the exact network:
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {searchResults.ambiguousChains.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setChainFilter(c.id)}
                        className="rounded-lg border-2 border-[#111111] bg-white px-2.5 py-1 text-[11px] font-extrabold"
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <h4 className="mb-2 text-xs font-extrabold uppercase text-slate-500">
                    Global Coins ({searchResults.coins?.length || 0})
                  </h4>
                  <div className="space-y-1.5">
                    {(searchResults.coins || []).slice(0, 6).map((c) => (
                      <button
                        key={`${c.source}-${c.id}`}
                        type="button"
                        onClick={() => openToken(c)}
                        className="flex w-full items-center justify-between rounded-xl border-2 border-[#111111] bg-white px-3 py-2 text-left text-xs font-bold hover:bg-[#FFD600]"
                      >
                        <div className="flex items-center gap-2">
                          {c.logo && (
                            <img src={c.logo} alt="" className="h-5 w-5 rounded-full border border-[#111111]" />
                          )}
                          <span>{c.name}</span>
                          <span className="font-mono text-slate-500">${c.symbol}</span>
                        </div>
                        {c.marketCapRank && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-extrabold">
                            #{c.marketCapRank}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-extrabold uppercase text-slate-500">
                    DEX Tokens &amp; Pairs ({searchResults.dexTokens?.length || 0})
                  </h4>
                  <div className="space-y-1.5">
                    {(searchResults.dexTokens || []).slice(0, 6).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => openToken(t)}
                        className="flex w-full items-center justify-between rounded-xl border-2 border-[#111111] bg-white px-3 py-2 text-left text-xs font-bold hover:bg-[#FFD600]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate">{t.name}</span>
                            <span className="font-mono text-slate-500">${t.symbol}</span>
                            <span className="rounded border border-[#111111] bg-[#FF4D8D] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                              {t.chainShort}
                            </span>
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {shortAddress(t.address)} • Liq {t.liquidityUsd ? formatUsd(t.liquidityUsd) : 'N/A'}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-extrabold">
                          {t.priceUsd ? formatUsd(t.priceUsd) : 'N/A'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Multi-chain filter pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setChainFilter('all')}
              className={`vault-btn rounded-xl px-3 py-1.5 text-xs font-extrabold uppercase ${
                chainFilter === 'all' ? 'bg-[#111111] text-white' : 'bg-white'
              }`}
            >
              All Chains
            </button>
            {networks.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setChainFilter(n.id)}
                className={`vault-btn rounded-xl px-3 py-1.5 text-xs font-extrabold uppercase ${
                  chainFilter === n.id ? 'bg-[#FFD600]' : 'bg-white'
                }`}
              >
                {n.name}
              </button>
            ))}
          </div>
        </div>
      </CollectibleCard>

      {detailError && (
        <div className="rounded-2xl border-[3px] border-[#111111] bg-[#FF4D8D]/20 p-4 text-sm font-bold">
          {detailError}
        </div>
      )}

      {loadingDetail && (
        <div className="rounded-2xl border-[3px] border-[#111111] bg-[#FFD600] p-4 text-center text-xs font-extrabold uppercase">
          Loading token market profile &amp; DEX pairs...
        </div>
      )}

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2">
        {EXPLORER_SECTIONS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`vault-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold uppercase ${
              section === id ? 'bg-[#FF4D8D] text-white' : 'bg-white'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {loadingOverview && !overview ? (
        <CollectibleCard className="p-8 text-center">
          <p className="font-display text-lg font-extrabold">Loading live market data...</p>
        </CollectibleCard>
      ) : (
        <>
          {section === 'leaderboard' && leaderboard && (
            <CollectibleCard className="mb-8 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-[3px] border-[#111111] bg-[#111111] px-5 py-4 text-white">
                <div>
                  <h3 className="flex items-center gap-2 font-display text-lg font-extrabold uppercase">
                    <Rocket className="h-5 w-5 text-[#FFD600]" />
                    People&apos;s Choice Top {topLimit} ({leaderboard.day})
                  </h3>
                  <p className="text-xs font-bold text-white/80">
                    Import any token or pick from the board — connect wallet and press the rocket to vote daily (Top 10 to Top 100).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {[10, 25, 50, 100].map((lim) => (
                    <button
                      key={lim}
                      type="button"
                      onClick={() => setTopLimit(lim)}
                      className={`vault-btn rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                        topLimit === lim
                          ? 'bg-[#FFD600] text-[#111111]'
                          : 'bg-white text-[#111111]'
                      }`}
                    >
                      Top {lim}
                    </button>
                  ))}

                  {voteWallet ? (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-white px-3 py-1 font-mono text-[11px] font-extrabold text-[#111111]">
                      <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                      {shortAddress(voteWallet.address)} • {leaderboard.votesUsedToday}/
                      {leaderboard.maxDailyVotes} Votes
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleConnectVoteWallet('evm')}
                        className="vault-btn inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1 text-[11px] font-extrabold uppercase text-[#111111]"
                      >
                        <Wallet className="h-3.5 w-3.5" /> EVM
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConnectVoteWallet('solana')}
                        className="vault-btn inline-flex items-center gap-1 rounded-xl bg-[#FFD600] px-3 py-1 text-[11px] font-extrabold uppercase text-[#111111]"
                      >
                        <Wallet className="h-3.5 w-3.5" /> SOL
                      </button>
                    </>
                  )}
                </div>
              </div>

              {voteError && (
                <div className="border-b-2 border-[#111111] bg-[#FF4D8D]/20 px-4 py-2 text-xs font-extrabold text-rose-800">
                  {voteError}
                </div>
              )}

              <form
                onSubmit={handleImportAndVote}
                className="flex flex-wrap items-center gap-2 border-b-2 border-[#111111] bg-[#FFFDF7] px-4 py-3"
              >
                <select
                  value={importChainId}
                  onChange={(e) => setImportChainId(e.target.value)}
                  className="rounded-xl border-2 border-[#111111] bg-white px-3 py-2 text-xs font-extrabold"
                >
                  <option value="ethereum">Ethereum</option>
                  <option value="base">Base</option>
                  <option value="bsc">BNB Smart Chain</option>
                  <option value="arbitrum">Arbitrum</option>
                  <option value="polygon">Polygon</option>
                  <option value="avalanche">Avalanche</option>
                  <option value="optimism">Optimism</option>
                  <option value="solana">Solana</option>
                </select>
                <input
                  type="text"
                  value={importAddress}
                  onChange={(e) => setImportAddress(e.target.value)}
                  placeholder="Paste any token contract or Solana mint to import & vote..."
                  className="min-w-[220px] flex-1 rounded-xl border-2 border-[#111111] bg-white px-3 py-2 font-mono text-xs font-bold"
                />
                <button
                  type="submit"
                  disabled={importingVote}
                  className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FF4D8D] px-4 py-2 text-xs font-extrabold uppercase text-white disabled:opacity-60"
                >
                  <Rocket className="h-3.5 w-3.5" />
                  {importingVote ? 'Importing...' : 'Import & Vote'}
                </button>
              </form>

              <div className="divide-y-2 divide-slate-200 bg-white">
                {leaderboard.items.length === 0 ? (
                  <div className="p-8 text-center">
                    <Rocket className="mx-auto h-9 w-9 text-[#FF4D8D]" />
                    <h4 className="mt-2 font-display text-lg font-extrabold text-[#111111]">
                      People&apos;s Choice Top 100 Is Empty Today
                    </h4>
                    <p className="mt-1 text-xs font-bold text-slate-500">
                      Be the first to import any token contract or Solana mint above and press Rocket Vote to put it #1!
                    </p>
                  </div>
                ) : (
                  leaderboard.items.map((tok, idx) => (
                  <div
                    key={`lb-${tok.id}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[#FFFDF7]"
                  >
                    <button
                      type="button"
                      onClick={() => openToken(tok)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span className="w-7 text-center font-display text-sm font-extrabold text-slate-500">
                        #{idx + 1}
                      </span>
                      {tok.logo || tok.image ? (
                        <img
                          src={tok.logo || tok.image}
                          alt=""
                          className="h-8 w-8 rounded-lg border-2 border-[#111111] bg-white object-contain"
                        />
                      ) : (
                        <TokenArtwork
                          symbol={tok.symbol}
                          seed={tok.id}
                          className="h-8 w-8 rounded-lg border-2 border-[#111111]"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-display text-sm font-extrabold text-[#111111]">
                          {tok.name}{' '}
                          <span className="font-mono text-xs text-slate-500">${tok.symbol}</span>
                        </div>
                        <div className="text-[11px] font-bold text-slate-500">
                          {tok.priceUsd ? formatUsd(tok.priceUsd) : 'Live DEX'}
                          {typeof tok.priceChange24h === 'number' && (
                            <span
                              className={`ml-2 ${
                                tok.priceChange24h >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                              }`}
                            >
                              {tok.priceChange24h >= 0 ? '+' : ''}
                              {tok.priceChange24h.toFixed(2)}%
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={voteBusyId === tok.id || tok.hasVotedToday}
                      onClick={() => handleRocketVote(tok)}
                      className={`vault-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold uppercase ${
                        tok.hasVotedToday
                          ? 'bg-[#10B981] text-white'
                          : 'bg-[#FFD600] text-[#111111]'
                      } disabled:opacity-75`}
                      title={
                        tok.hasVotedToday
                          ? 'You already voted for this token today'
                          : 'Press rocket to vote this token up today'
                      }
                    >
                      <Rocket className="h-3.5 w-3.5" />
                      <span>{tok.rocketVotes}</span>
                      {tok.hasVotedToday && <span className="text-[10px]">Voted</span>}
                    </button>
                  </div>
                  ))
                )}
              </div>
            </CollectibleCard>
          )}

          {section === 'overview' && (
            <div className="space-y-8">
              {/* Trending Collectible Cards */}
              <div>
                <h3 className="mb-4 flex items-center gap-2 font-display text-xl font-extrabold uppercase">
                  <Flame className="h-5 w-5 text-[#FF7A00]" /> Trending Coins
                </h3>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {(overview?.trending || []).slice(0, 8).map((c) => (
                    <CollectibleCard key={c.id} interactive onClick={() => openToken(c)}>
                      <div className="flex items-center justify-between border-b-[3px] border-[#111111] bg-[#FF7A00] p-3">
                        <div className="flex items-center gap-2">
                          {c.logo ? (
                            <img src={c.logo} alt="" className="h-9 w-9 rounded-xl border-2 border-[#111111] bg-white object-contain" />
                          ) : (
                            <TokenArtwork symbol={c.symbol} seed={c.id} className="h-9 w-9 rounded-xl border-2 border-[#111111]" />
                          )}
                          <span className="rounded-lg border-2 border-[#111111] bg-white px-2 py-0.5 text-[10px] font-extrabold">
                            #{c.marketCapRank || '—'}
                          </span>
                        </div>
                        <ArrowUpRight className="h-4 w-4 text-[#111111]" />
                      </div>
                      <div className="bg-white p-3.5">
                        <div className="truncate font-display text-base font-extrabold">{c.name}</div>
                        <div className="font-mono text-xs text-slate-500">${c.symbol}</div>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="font-display text-sm font-extrabold">
                            {c.priceUsd ? formatUsd(c.priceUsd) : 'N/A'}
                          </span>
                          {typeof c.priceChange24h === 'number' && (
                            <span
                              className={`text-xs font-extrabold ${
                                c.priceChange24h >= 0 ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              {c.priceChange24h >= 0 ? '+' : ''}
                              {c.priceChange24h.toFixed(1)}%
                            </span>
                          )}
                        </div>
                      </div>
                    </CollectibleCard>
                  ))}
                </div>
              </div>

              {/* Highest Volume */}
              <div>
                <h3 className="mb-4 flex items-center gap-2 font-display text-xl font-extrabold uppercase">
                  <BarChart3 className="h-5 w-5 text-[#2563EB]" /> Highest 24h Volume
                </h3>
                <CoinTable coins={overview?.topVolume || []} onOpen={openToken} />
              </div>
            </div>
          )}

          {section === 'markets' && (
            <CoinTable coins={overview?.topMarketCap || []} onOpen={openToken} />
          )}

          {section === 'movers' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <h3 className="mb-3 flex items-center gap-2 font-display text-lg font-extrabold uppercase text-emerald-700">
                  <TrendingUp className="h-5 w-5" /> Top Gainers (24h)
                </h3>
                <CoinTable coins={overview?.gainers || []} onOpen={openToken} compact />
              </div>
              <div>
                <h3 className="mb-3 flex items-center gap-2 font-display text-lg font-extrabold uppercase text-rose-700">
                  <TrendingDown className="h-5 w-5" /> Top Losers (24h)
                </h3>
                <CoinTable coins={overview?.losers || []} onOpen={openToken} compact />
              </div>
            </div>
          )}

          {section === 'pools' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <PoolList title="Trending DEX Pools" pools={overview?.trendingPools || []} onOpen={openToken} onScan={onRunSecurityScan} />
              <PoolList title="Newly Discovered Pools" pools={overview?.newPools || []} onOpen={openToken} onScan={onRunSecurityScan} />
            </div>
          )}

          {section === 'watchlist' && (
            <SavedList
              title="Watchlist"
              items={watchlist}
              emptyText="Star any coin or DEX token to track it here."
              onOpen={openToken}
            />
          )}

          {section === 'recent' && (
            <SavedList
              title="Recently Searched"
              items={searchHistory}
              emptyText="Tokens you open from Crypto Explorer will appear here."
              onOpen={openToken}
            />
          )}
        </>
      )}
    </div>
  );
}

function CoinTable({ coins, onOpen, compact = false }) {
  return (
    <CollectibleCard>
      <div className="overflow-x-auto bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b-[3px] border-[#111111] bg-[#FFD600] font-extrabold uppercase">
            <tr>
              <th className="px-4 py-3">Coin</th>
              <th className="px-4 py-3">Price</th>
              <th className="px-4 py-3">24h</th>
              {!compact && <th className="px-4 py-3">Market Cap</th>}
              {!compact && <th className="px-4 py-3">24h Volume</th>}
            </tr>
          </thead>
          <tbody className="divide-y-2 divide-slate-200 font-bold">
            {coins.map((c) => (
              <tr
                key={c.id}
                onClick={() => onOpen(c)}
                className="cursor-pointer transition-colors hover:bg-[#FFFDF7]"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    {c.logo && (
                      <img src={c.logo} alt="" className="h-6 w-6 rounded-full border border-[#111111]" />
                    )}
                    <span className="font-display text-sm font-extrabold">{c.name}</span>
                    <span className="font-mono text-slate-500">${c.symbol}</span>
                  </div>
                </td>
                <td className="px-4 py-3 font-mono">{c.priceUsd ? formatUsd(c.priceUsd) : 'N/A'}</td>
                <td className="px-4 py-3">
                  {typeof c.priceChange24h === 'number' ? (
                    <span className={c.priceChange24h >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                      {c.priceChange24h >= 0 ? '+' : ''}
                      {c.priceChange24h.toFixed(2)}%
                    </span>
                  ) : (
                    'N/A'
                  )}
                </td>
                {!compact && (
                  <td className="px-4 py-3 font-mono">{c.marketCap ? formatUsd(c.marketCap) : 'N/A'}</td>
                )}
                {!compact && (
                  <td className="px-4 py-3 font-mono">{c.volume24h ? formatUsd(c.volume24h) : 'N/A'}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CollectibleCard>
  );
}

function PoolList({ title, pools, onOpen, onScan }) {
  return (
    <CollectibleCard>
      <div className="border-b-[3px] border-[#111111] bg-[#FF4D8D] px-5 py-3 text-white">
        <h3 className="font-display text-base font-extrabold uppercase">{title}</h3>
      </div>
      <div className="divide-y-2 divide-slate-200 bg-white">
        {pools.map((p) => (
          <div key={`${p.chainId}-${p.poolAddress}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
            <button
              type="button"
              onClick={() => onOpen({ source: 'dexscreener', chainId: p.chainId, address: p.address })}
              className="text-left hover:underline"
            >
              <div className="font-display text-sm font-extrabold">{p.name}</div>
              <div className="font-mono text-[11px] text-slate-500">
                {p.chainShort} • {p.dexName} • Liq {p.liquidityUsd ? formatUsd(p.liquidityUsd) : 'N/A'}
              </div>
            </button>
            <div className="flex items-center gap-2">
              <span className="font-mono font-extrabold">{p.priceUsd ? formatUsd(p.priceUsd) : 'N/A'}</span>
              {p.address && (
                <button
                  type="button"
                  onClick={() => onScan(p.chainId, p.address)}
                  className="rounded-lg border-2 border-[#111111] bg-[#FFD600] px-2.5 py-1 text-[10px] font-extrabold uppercase"
                >
                  <Shield className="mr-1 inline h-3 w-3" />
                  Scan
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </CollectibleCard>
  );
}

function SavedList({ title, items, emptyText, onOpen }) {
  if (!items || items.length === 0) {
    return (
      <CollectibleCard className="p-8 text-center">
        <p className="font-display text-lg font-extrabold">{title} is empty</p>
        <p className="mt-1 text-sm font-medium text-slate-600">{emptyText}</p>
      </CollectibleCard>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <CollectibleCard key={item.id} interactive onClick={() => onOpen(item)}>
          <div className="flex items-center gap-3 border-b-[3px] border-[#111111] bg-[#FFD600] p-3">
            {item.logo ? (
              <img src={item.logo} alt="" className="h-9 w-9 rounded-xl border-2 border-[#111111] bg-white object-contain" />
            ) : (
              <TokenArtwork symbol={item.symbol} seed={item.id} className="h-9 w-9 rounded-xl border-2 border-[#111111]" />
            )}
            <div className="min-w-0">
              <div className="truncate font-display text-sm font-extrabold">{item.name}</div>
              <div className="font-mono text-[11px] font-bold">${item.symbol}</div>
            </div>
          </div>
          <div className="bg-white p-3 text-xs font-bold">
            Price: {item.priceUsd ? formatUsd(item.priceUsd) : 'N/A'}
          </div>
        </CollectibleCard>
      ))}
    </div>
  );
}
