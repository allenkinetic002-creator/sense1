const BASE_URL = 'https://api.coinpaprika.com/v1';

export async function searchCoinPaprika(query, fetchFn) {
  const res = await fetchFn(`${BASE_URL}/search?q=${encodeURIComponent(query)}&c=currencies&limit=10`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`CoinPaprika HTTP ${res.status}`);
  const data = await res.json();
  return (data.currencies || []).map((c) => ({
    source: 'coinpaprika',
    id: c.id,
    name: c.name,
    symbol: (c.symbol || '').toUpperCase(),
    logo: null,
    marketCapRank: c.rank ?? null,
  }));
}

export async function getCoinPaprikaTicker(coinId, fetchFn) {
  const res = await fetchFn(`${BASE_URL}/tickers/${encodeURIComponent(coinId)}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`CoinPaprika HTTP ${res.status}`);
  const c = await res.json();
  const usd = c.quotes?.USD || {};
  return {
    source: 'coinpaprika',
    id: c.id,
    name: c.name,
    symbol: (c.symbol || '').toUpperCase(),
    logo: null,
    marketCapRank: c.rank ?? null,
    priceUsd: usd.price ?? null,
    priceChange24h: usd.percent_change_24h ?? null,
    marketCap: usd.market_cap ?? null,
    volume24h: usd.volume_24h ?? null,
    circulatingSupply: c.circulating_supply ?? null,
    totalSupply: c.total_supply ?? null,
    maxSupply: c.max_supply ?? null,
    lastUpdated: c.last_updated || null,
  };
}
