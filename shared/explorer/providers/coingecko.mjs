const BASE_URL = 'https://api.coingecko.com/api/v3';

function buildHeaders() {
  const headers = { Accept: 'application/json' };
  const apiKey = typeof process !== 'undefined' ? process.env?.COINGECKO_DEMO_API_KEY : null;
  if (apiKey) headers['x-cg-demo-api-key'] = apiKey;
  return headers;
}

async function cgGet(path, fetchFn) {
  const res = await fetchFn(`${BASE_URL}${path}`, { headers: buildHeaders() });
  if (res.status === 429) throw new Error('CoinGecko rate limit reached (429)');
  if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
  return res.json();
}

export async function searchCoinGecko(query, fetchFn) {
  const data = await cgGet(`/search?query=${encodeURIComponent(query)}`, fetchFn);
  return (data.coins || []).slice(0, 15).map((c) => ({
    source: 'coingecko',
    id: c.id,
    name: c.name,
    symbol: (c.symbol || '').toUpperCase(),
    logo: c.large || c.thumb || null,
    marketCapRank: c.market_cap_rank ?? null,
  }));
}

export async function getCoinGeckoTrending(fetchFn) {
  const data = await cgGet('/search/trending', fetchFn);
  return (data.coins || []).slice(0, 12).map(({ item }) => ({
    source: 'coingecko',
    id: item.id,
    name: item.name,
    symbol: (item.symbol || '').toUpperCase(),
    logo: item.large || item.small || item.thumb || null,
    marketCapRank: item.market_cap_rank ?? null,
    priceUsd: item.data?.price ?? null,
    priceChange24h: item.data?.price_change_percentage_24h?.usd ?? null,
    volume24h: item.data?.total_volume ? parseFloat(String(item.data.total_volume).replace(/[^0-9.-]/g, '')) : null,
    marketCap: item.data?.market_cap ? parseFloat(String(item.data.market_cap).replace(/[^0-9.-]/g, '')) : null,
  }));
}

export async function getCoinGeckoMarkets(fetchFn, perPage = 60) {
  const data = await cgGet(
    `/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${perPage}&page=1&sparkline=false&price_change_percentage=24h`,
    fetchFn
  );
  return (data || []).map((c) => ({
    source: 'coingecko',
    id: c.id,
    name: c.name,
    symbol: (c.symbol || '').toUpperCase(),
    logo: c.image || null,
    marketCapRank: c.market_cap_rank ?? null,
    priceUsd: c.current_price ?? null,
    priceChange24h: c.price_change_percentage_24h ?? null,
    marketCap: c.market_cap ?? null,
    fdv: c.fully_diluted_valuation ?? null,
    volume24h: c.total_volume ?? null,
    circulatingSupply: c.circulating_supply ?? null,
    totalSupply: c.total_supply ?? null,
    maxSupply: c.max_supply ?? null,
    lastUpdated: c.last_updated || null,
  }));
}

export async function getCoinGeckoDetail(coinId, fetchFn) {
  const c = await cgGet(
    `/coins/${encodeURIComponent(coinId)}?localization=false&tickers=true&market_data=true&community_data=false&developer_data=false`,
    fetchFn
  );
  const md = c.market_data || {};
  return {
    source: 'coingecko',
    id: c.id,
    name: c.name,
    symbol: (c.symbol || '').toUpperCase(),
    logo: c.image?.large || c.image?.small || c.image?.thumb || null,
    description: c.description?.en || null,
    platforms: c.platforms || {},
    marketCapRank: c.market_cap_rank ?? null,
    priceUsd: md.current_price?.usd ?? null,
    priceChange24h: md.price_change_percentage_24h ?? null,
    priceChange7d: md.price_change_percentage_7d ?? null,
    priceChange30d: md.price_change_percentage_30d ?? null,
    marketCap: md.market_cap?.usd ?? null,
    fdv: md.fully_diluted_valuation?.usd ?? null,
    volume24h: md.total_volume?.usd ?? null,
    circulatingSupply: md.circulating_supply ?? null,
    totalSupply: md.total_supply ?? null,
    maxSupply: md.max_supply ?? null,
    tickers: (c.tickers || []).slice(0, 12).map((t) => ({
      exchange: t.market?.name || 'Exchange',
      pair: `${t.base}/${t.target}`,
      priceUsd: t.converted_last?.usd ?? null,
      volume24h: t.converted_volume?.usd ?? null,
      tradeUrl: t.trade_url || null,
    })),
    lastUpdated: c.last_updated || null,
  };
}

export async function getCoinGeckoChart(coinId, days = '7', fetchFn) {
  const data = await cgGet(
    `/coins/${encodeURIComponent(coinId)}/market_chart?vs_currency=usd&days=${encodeURIComponent(days)}`,
    fetchFn
  );
  return (data.prices || []).map(([ts, price]) => ({
    timestamp: ts,
    price,
  }));
}
