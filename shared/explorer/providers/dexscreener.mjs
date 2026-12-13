import { findNetworkByProviderId } from '../networks.mjs';

const BASE_URL = 'https://api.dexscreener.com';

function normalizePair(p) {
  const net = findNetworkByProviderId('dexScreenerId', p.chainId);
  return {
    pairAddress: p.pairAddress,
    chainId: net?.id || p.chainId,
    chainName: net?.name || p.chainId,
    chainShort: net?.shortName || (p.chainId || '').toUpperCase(),
    dexId: p.dexId,
    url: p.url,
    baseToken: {
      address: p.baseToken?.address,
      name: p.baseToken?.name,
      symbol: (p.baseToken?.symbol || '').toUpperCase(),
    },
    quoteToken: {
      address: p.quoteToken?.address,
      name: p.quoteToken?.name,
      symbol: (p.quoteToken?.symbol || '').toUpperCase(),
    },
    priceUsd: p.priceUsd ? Number(p.priceUsd) : null,
    priceChange24h: p.priceChange?.h24 ?? null,
    volume24h: p.volume?.h24 ?? null,
    liquidityUsd: p.liquidity?.usd ?? null,
    fdv: p.fdv ?? null,
    marketCap: p.marketCap ?? null,
    logo: p.info?.imageUrl || null,
    pairCreatedAt: p.pairCreatedAt || null,
  };
}

export async function searchDexScreener(query, fetchFn) {
  const res = await fetchFn(`${BASE_URL}/latest/dex/search?q=${encodeURIComponent(query)}`, {
    headers: { Accept: 'application/json' },
  });
  if (res.status === 429) throw new Error('DEX Screener rate limit reached (429)');
  if (!res.ok) throw new Error(`DEX Screener HTTP ${res.status}`);
  const data = await res.json();
  return (data.pairs || []).slice(0, 25).map(normalizePair);
}

export async function getDexScreenerTokenPairs(dexScreenerChainId, address, fetchFn) {
  const res = await fetchFn(
    `${BASE_URL}/tokens/v1/${encodeURIComponent(dexScreenerChainId)}/${encodeURIComponent(address)}`,
    { headers: { Accept: 'application/json' } }
  );
  if (res.status === 429) throw new Error('DEX Screener rate limit reached (429)');
  if (!res.ok) throw new Error(`DEX Screener HTTP ${res.status}`);
  const data = await res.json();
  const pairs = Array.isArray(data) ? data : data.pairs || [];
  return pairs.slice(0, 20).map(normalizePair);
}
