import { EXPLORER_NETWORKS, findNetworkById, findNetworkByProviderId } from './networks.mjs';
import {
  searchCoinGecko,
  getCoinGeckoTrending,
  getCoinGeckoMarkets,
  getCoinGeckoDetail,
  getCoinGeckoChart,
} from './providers/coingecko.mjs';
import { searchDexScreener, getDexScreenerTokenPairs } from './providers/dexscreener.mjs';
import {
  getGeckoTerminalTrendingPools,
  getGeckoTerminalNewPools,
  getGeckoTerminalOhlcv,
} from './providers/geckoterminal.mjs';
import { searchCoinPaprika, getCoinPaprikaTicker } from './providers/coinpaprika.mjs';

const CACHE = new Map();

function getCached(key, ttlMs) {
  const hit = CACHE.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > ttlMs) {
    CACHE.delete(key);
    return null;
  }
  return hit.value;
}

function setCached(key, value) {
  CACHE.set(key, { ts: Date.now(), value });
  return value;
}

const EVM_RE = /^0x[a-fA-F0-9]{40}$/;
const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Market Overview: Trending, Top Market Cap, Gainers, Losers, Volume, DEX Trending & New Pools.
 */
export async function getMarketOverview({ chainId = 'all', fetchFn = globalThis.fetch } = {}) {
  const cacheKey = `overview:${chainId}`;
  const cached = getCached(cacheKey, 90_000);
  if (cached) return { ...cached, fromCache: true };

  const net = chainId !== 'all' ? findNetworkById(chainId) : null;
  const gtNet = net?.geckoTerminalId || null;

  const [trendingRes, marketsRes, trendingPoolsRes, newPoolsRes] = await Promise.allSettled([
    getCoinGeckoTrending(fetchFn),
    getCoinGeckoMarkets(fetchFn, 60),
    getGeckoTerminalTrendingPools(gtNet, fetchFn),
    getGeckoTerminalNewPools(gtNet, fetchFn),
  ]);

  const markets = marketsRes.status === 'fulfilled' ? marketsRes.value : [];
  const trending = trendingRes.status === 'fulfilled' ? trendingRes.value : [];
  const trendingPools = trendingPoolsRes.status === 'fulfilled' ? trendingPoolsRes.value : [];
  const newPools = newPoolsRes.status === 'fulfilled' ? newPoolsRes.value : [];

  const withChange = markets.filter((c) => typeof c.priceChange24h === 'number');
  const gainers = [...withChange].sort((a, b) => b.priceChange24h - a.priceChange24h).slice(0, 8);
  const losers = [...withChange].sort((a, b) => a.priceChange24h - b.priceChange24h).slice(0, 8);
  const topVolume = [...markets]
    .filter((c) => typeof c.volume24h === 'number')
    .sort((a, b) => b.volume24h - a.volume24h)
    .slice(0, 10);

  return setCached(cacheKey, {
    networks: EXPLORER_NETWORKS,
    trending,
    topMarketCap: markets.slice(0, 15),
    gainers,
    losers,
    topVolume,
    trendingPools,
    newPools,
    providerErrors: [
      trendingRes.status === 'rejected' ? trendingRes.reason?.message : null,
      marketsRes.status === 'rejected' ? marketsRes.reason?.message : null,
      trendingPoolsRes.status === 'rejected' ? trendingPoolsRes.reason?.message : null,
      newPoolsRes.status === 'rejected' ? newPoolsRes.reason?.message : null,
    ].filter(Boolean),
    updatedAt: new Date().toISOString(),
    fromCache: false,
  });
}

/**
 * Universal search across CoinGecko + DEX Screener (with CoinPaprika fallback).
 */
export async function universalSearch({ query, chainId = 'all', fetchFn = globalThis.fetch }) {
  const q = typeof query === 'string' ? query.trim() : '';
  if (!q) return { query: '', coins: [], dexTokens: [], ambiguousChains: [] };

  const cacheKey = `search:${chainId}:${q.toLowerCase()}`;
  const cached = getCached(cacheKey, 60_000);
  if (cached) return cached;

  const isEvmAddr = EVM_RE.test(q);
  const isSolAddr = !isEvmAddr && SOL_RE.test(q);

  const [cgRes, dexRes] = await Promise.allSettled([
    isEvmAddr || isSolAddr ? Promise.resolve([]) : searchCoinGecko(q, fetchFn),
    searchDexScreener(q, fetchFn),
  ]);

  let coins = cgRes.status === 'fulfilled' ? cgRes.value : [];
  if (cgRes.status === 'rejected' && !isEvmAddr && !isSolAddr) {
    try {
      coins = await searchCoinPaprika(q, fetchFn);
    } catch {
      coins = [];
    }
  }

  let pairs = dexRes.status === 'fulfilled' ? dexRes.value : [];
  if (chainId !== 'all') {
    pairs = pairs.filter((p) => p.chainId === chainId);
  }

  // Deduplicate DEX tokens by (chainId, baseToken.address) so duplicate tickers are distinguished
  const seen = new Set();
  const dexTokens = [];
  const matchedChains = new Set();

  for (const p of pairs) {
    const addr = p.baseToken?.address;
    if (!addr) continue;
    const key = `${p.chainId}:${addr.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (isEvmAddr && addr.toLowerCase() === q.toLowerCase()) {
      matchedChains.add(p.chainId);
    }

    dexTokens.push({
      source: 'dexscreener',
      id: `${p.chainId}:${addr}`,
      name: p.baseToken.name || p.baseToken.symbol,
      symbol: p.baseToken.symbol,
      chainId: p.chainId,
      chainName: p.chainName,
      chainShort: p.chainShort,
      address: addr,
      pairAddress: p.pairAddress,
      dexId: p.dexId,
      logo: p.logo,
      priceUsd: p.priceUsd,
      priceChange24h: p.priceChange24h,
      volume24h: p.volume24h,
      liquidityUsd: p.liquidityUsd,
      marketCap: p.marketCap,
      fdv: p.fdv,
    });
  }

  const ambiguousChains =
    isEvmAddr && matchedChains.size > 1
      ? Array.from(matchedChains).map((id) => findNetworkById(id) || { id, name: id })
      : [];

  return setCached(cacheKey, {
    query: q,
    isContractQuery: isEvmAddr || isSolAddr,
    ambiguousChains,
    coins,
    dexTokens: dexTokens.slice(0, 15),
  });
}

/**
 * Detailed coin or DEX token profile.
 */
export async function getTokenDetail({
  source = 'coingecko',
  id,
  chainId,
  address,
  fetchFn = globalThis.fetch,
}) {
  const cacheKey = `detail:${source}:${id || ''}:${chainId || ''}:${address || ''}`;
  const cached = getCached(cacheKey, 120_000);
  if (cached) return { ...cached, fromCache: true };

  // 1. CoinGecko / CoinPaprika coin
  if (source === 'coingecko' || source === 'coinpaprika') {
    let coin;
    try {
      coin =
        source === 'coinpaprika'
          ? await getCoinPaprikaTicker(id, fetchFn)
          : await getCoinGeckoDetail(id, fetchFn);
    } catch (err) {
      if (source === 'coingecko' && id) {
        try {
          coin = await getCoinPaprikaTicker(id, fetchFn);
        } catch {
          throw err;
        }
      } else {
        throw err;
      }
    }

    // Map CoinGecko platforms to our supported chains for 1-click Security Scanner
    const platformContracts = [];
    for (const [cgPlatform, addr] of Object.entries(coin.platforms || {})) {
      if (!addr) continue;
      const net = findNetworkByProviderId('coingeckoPlatform', cgPlatform);
      if (net) {
        platformContracts.push({
          chainId: net.id,
          chainName: net.name,
          chainShort: net.shortName,
          address: addr,
          scannerSupported: net.scannerSupported,
        });
      }
    }

    // Fetch DEX pairs for the primary platform contract if available
    let dexPairs = [];
    const primary = platformContracts[0];
    if (primary) {
      const net = findNetworkById(primary.chainId);
      if (net?.dexScreenerId) {
        try {
          dexPairs = await getDexScreenerTokenPairs(net.dexScreenerId, primary.address, fetchFn);
        } catch {
          dexPairs = [];
        }
      }
    }

    const totalLiquidityUsd = dexPairs.reduce((sum, p) => sum + Number(p.liquidityUsd || 0), 0);

    return setCached(cacheKey, {
      source: coin.source,
      id: coin.id,
      name: coin.name,
      symbol: coin.symbol,
      logo: coin.logo,
      description: coin.description || null,
      marketCapRank: coin.marketCapRank,
      priceUsd: coin.priceUsd,
      priceChange24h: coin.priceChange24h,
      priceChange7d: coin.priceChange7d ?? null,
      priceChange30d: coin.priceChange30d ?? null,
      marketCap: coin.marketCap,
      fdv: coin.fdv,
      volume24h: coin.volume24h,
      circulatingSupply: coin.circulatingSupply,
      totalSupply: coin.totalSupply,
      maxSupply: coin.maxSupply,
      liquidityUsd: dexPairs.length > 0 ? totalLiquidityUsd : null,
      primaryContract: primary || null,
      platformContracts,
      tickers: coin.tickers || [],
      dexPairs,
      sources: [coin.source === 'coinpaprika' ? 'CoinPaprika' : 'CoinGecko', ...(dexPairs.length ? ['DEX Screener'] : [])],
      lastUpdated: coin.lastUpdated || new Date().toISOString(),
      fromCache: false,
    });
  }

  // 2. DEX Screener / GeckoTerminal on-chain token
  const net = findNetworkById(chainId);
  if (!net || !address) {
    throw new Error('Missing chainId or contract address for DEX token detail.');
  }

  const pairs = await getDexScreenerTokenPairs(net.dexScreenerId, address, fetchFn);
  const topPair = pairs[0];
  if (!topPair) {
    throw new Error(`No DEX trading pairs found on ${net.name} for ${address}.`);
  }

  const totalLiquidityUsd = pairs.reduce((sum, p) => sum + Number(p.liquidityUsd || 0), 0);
  const totalVol24h = pairs.reduce((sum, p) => sum + Number(p.volume24h || 0), 0);

  return setCached(cacheKey, {
    source: 'dexscreener',
    id: `${net.id}:${address}`,
    name: topPair.baseToken.name || topPair.baseToken.symbol,
    symbol: topPair.baseToken.symbol,
    logo: topPair.logo,
    description: null,
    marketCapRank: null,
    priceUsd: topPair.priceUsd,
    priceChange24h: topPair.priceChange24h,
    priceChange7d: null,
    priceChange30d: null,
    marketCap: topPair.marketCap,
    fdv: topPair.fdv,
    volume24h: totalVol24h || topPair.volume24h,
    circulatingSupply: null,
    totalSupply: null,
    maxSupply: null,
    liquidityUsd: totalLiquidityUsd || topPair.liquidityUsd,
    primaryContract: {
      chainId: net.id,
      chainName: net.name,
      chainShort: net.shortName,
      address,
      scannerSupported: net.scannerSupported,
    },
    platformContracts: [
      {
        chainId: net.id,
        chainName: net.name,
        chainShort: net.shortName,
        address,
        scannerSupported: net.scannerSupported,
      },
    ],
    tickers: [],
    dexPairs: pairs,
    sources: ['DEX Screener'],
    lastUpdated: new Date().toISOString(),
    fromCache: false,
  });
}

/**
 * Historical price chart (CoinGecko market_chart, DeFiLlama multi-year chart for 2022-2026, or GeckoTerminal OHLCV).
 */
const YEAR_RANGES = {
  '2022': { start: Math.floor(Date.UTC(2022, 0, 1) / 1000), span: 53, period: '1w' },
  '2023': { start: Math.floor(Date.UTC(2023, 0, 1) / 1000), span: 53, period: '1w' },
  '2024': { start: Math.floor(Date.UTC(2024, 0, 1) / 1000), span: 53, period: '1w' },
  '2025': { start: Math.floor(Date.UTC(2025, 0, 1) / 1000), span: 53, period: '1w' },
  '2026': { start: Math.floor(Date.UTC(2026, 0, 1) / 1000), span: 53, period: '1w' },
  all_years: { start: Math.floor(Date.UTC(2022, 0, 1) / 1000), span: 150, period: '2w' },
};

const RELATIVE_LLAMA_RANGES = {
  '1': { seconds: 86400, span: 48, period: '30m' },
  '7': { seconds: 7 * 86400, span: 84, period: '2h' },
  '30': { seconds: 30 * 86400, span: 60, period: '12h' },
  '90': { seconds: 90 * 86400, span: 90, period: '1d' },
  '180': { seconds: 180 * 86400, span: 90, period: '2d' },
  '365': { seconds: 365 * 86400, span: 92, period: '4d' },
};

async function fetchLlamaChart(llamaCoin, startSec, span, period, fetchFn) {
  if (!llamaCoin) return [];
  const url = `https://coins.llama.fi/chart/${encodeURIComponent(llamaCoin)}?start=${startSec}&span=${span}&period=${period}`;
  const res = await fetchFn(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return [];
  const json = await res.json();
  const raw = json?.coins?.[llamaCoin]?.prices || [];
  return raw.map((p) => ({ timestamp: p.timestamp * 1000, price: p.price }));
}

export async function getHistoricalChart({
  source = 'coingecko',
  id,
  chainId,
  address,
  poolAddress,
  days = '7',
  fetchFn = globalThis.fetch,
}) {
  const cacheKey = `chart:${source}:${id || ''}:${chainId || ''}:${address || ''}:${poolAddress || ''}:${days}`;
  const cached = getCached(cacheKey, 180_000);
  if (cached) return cached;

  const net = chainId ? findNetworkById(chainId) : null;
  const llamaCoin =
    source === 'coingecko' && id
      ? `coingecko:${id}`
      : net && address
        ? `${net.id}:${address}`
        : null;

  let points = [];

  if (YEAR_RANGES[days]) {
    const cfg = YEAR_RANGES[days];
    points = await fetchLlamaChart(llamaCoin, cfg.start, cfg.span, cfg.period, fetchFn);
  } else {
    if (source === 'coingecko' && id) {
      try {
        points = await getCoinGeckoChart(id, days, fetchFn);
      } catch {
        points = [];
      }
    }

    if (points.length < 2 && chainId && poolAddress && net?.geckoTerminalId) {
      try {
        const timeframe = days === '1' ? 'minute' : days === '30' || days === '90' ? 'day' : 'hour';
        points = await getGeckoTerminalOhlcv(net.geckoTerminalId, poolAddress, timeframe, fetchFn);
      } catch {
        points = [];
      }
    }

    // Fallback to DeFiLlama chart if CoinGecko rate-limited or GeckoTerminal had no pool data
    if (points.length < 2 && llamaCoin && RELATIVE_LLAMA_RANGES[days]) {
      const rel = RELATIVE_LLAMA_RANGES[days];
      const startSec = Math.floor(Date.now() / 1000) - rel.seconds;
      points = await fetchLlamaChart(llamaCoin, startSec, rel.span, rel.period, fetchFn);
    }
  }

  return setCached(cacheKey, { points });
}
