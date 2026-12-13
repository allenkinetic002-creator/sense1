import { findNetworkByProviderId } from '../networks.mjs';

const BASE_URL = 'https://api.geckoterminal.com/api/v2';

async function gtGet(path, fetchFn) {
  const res = await fetchFn(`${BASE_URL}${path}`, {
    headers: { Accept: 'application/json;version=20230302' },
  });
  if (res.status === 429) throw new Error('GeckoTerminal rate limit reached (429)');
  if (!res.ok) throw new Error(`GeckoTerminal HTTP ${res.status}`);
  return res.json();
}

function normalizePool(item) {
  const attr = item.attributes || {};
  const rel = item.relationships || {};
  const gtNetworkId = rel.network?.data?.id || item.id?.split('_')[0];
  const net = findNetworkByProviderId('geckoTerminalId', gtNetworkId);
  const baseTokenId = rel.base_token?.data?.id || '';
  const baseAddress = baseTokenId.includes('_') ? baseTokenId.split('_').slice(1).join('_') : '';
  const [baseSym] = (attr.name || '').split('/').map((s) => s.trim());

  return {
    source: 'geckoterminal',
    poolAddress: attr.address,
    chainId: net?.id || gtNetworkId,
    chainName: net?.name || gtNetworkId,
    chainShort: net?.shortName || (gtNetworkId || '').toUpperCase(),
    gtNetworkId,
    name: attr.name || 'DEX Pool',
    symbol: baseSym || 'POOL',
    address: baseAddress || attr.address,
    dexName: rel.dex?.data?.id || 'DEX',
    priceUsd: attr.base_token_price_usd ? Number(attr.base_token_price_usd) : null,
    priceChange24h: attr.price_change_percentage?.h24 ? Number(attr.price_change_percentage.h24) : null,
    volume24h: attr.volume_usd?.h24 ? Number(attr.volume_usd.h24) : null,
    liquidityUsd: attr.reserve_in_usd ? Number(attr.reserve_in_usd) : null,
    fdv: attr.fdv_usd ? Number(attr.fdv_usd) : null,
    marketCap: attr.market_cap_usd ? Number(attr.market_cap_usd) : null,
    poolCreatedAt: attr.pool_created_at || null,
  };
}

export async function getGeckoTerminalTrendingPools(gtNetworkId, fetchFn) {
  const path = gtNetworkId
    ? `/networks/${encodeURIComponent(gtNetworkId)}/trending_pools`
    : '/networks/trending_pools';
  const json = await gtGet(path, fetchFn);
  return (json.data || []).slice(0, 12).map(normalizePool);
}

export async function getGeckoTerminalNewPools(gtNetworkId, fetchFn) {
  const path = gtNetworkId
    ? `/networks/${encodeURIComponent(gtNetworkId)}/new_pools`
    : '/networks/new_pools';
  const json = await gtGet(path, fetchFn);
  return (json.data || []).slice(0, 12).map(normalizePool);
}

export async function getGeckoTerminalOhlcv(gtNetworkId, poolAddress, timeframe = 'hour', fetchFn) {
  const json = await gtGet(
    `/networks/${encodeURIComponent(gtNetworkId)}/pools/${encodeURIComponent(poolAddress)}/ohlcv/${timeframe}?limit=48`,
    fetchFn
  );
  const list = json?.data?.attributes?.ohlcv_list || [];
  return list
    .map(([ts, , , , close]) => ({ timestamp: ts * 1000, price: Number(close) }))
    .sort((a, b) => a.timestamp - b.timestamp);
}
