import assert from 'node:assert/strict';
import {
  getMarketOverview,
  universalSearch,
  getTokenDetail,
  getHistoricalChart,
} from '../shared/explorer/engine.mjs';

async function runTests() {
  console.log('1. Testing live Market Overview (CoinGecko + GeckoTerminal)...');
  const overview = await getMarketOverview({ chainId: 'all' });
  console.log(
    `   Trending: ${overview.trending.length}, TopMC: ${overview.topMarketCap.length}, Gainers: ${overview.gainers.length}, TrendingPools: ${overview.trendingPools.length}, NewPools: ${overview.newPools.length}`
  );
  assert.ok(overview.trending.length > 0 || overview.topMarketCap.length > 0);
  assert.ok(overview.networks.length >= 6);

  console.log('2. Testing search by coin name ("bitcoin")...');
  const btcSearch = await universalSearch({ query: 'bitcoin' });
  assert.ok(btcSearch.coins.some((c) => c.id === 'bitcoin'));
  console.log(`   Found ${btcSearch.coins.length} coins & ${btcSearch.dexTokens.length} DEX tokens.`);

  console.log('3. Testing search by ticker ("SOL")...');
  const solSearch = await universalSearch({ query: 'SOL' });
  assert.ok(solSearch.coins.length > 0 || solSearch.dexTokens.length > 0);
  console.log(`   SOL coins: ${solSearch.coins.length}, DEX: ${solSearch.dexTokens.length}`);

  console.log('4. Testing search by contract address (Ethereum USDC)...');
  const usdcSearch = await universalSearch({
    query: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  });
  assert.ok(usdcSearch.isContractQuery);
  assert.ok(usdcSearch.dexTokens.length > 0);
  console.log(`   Matched DEX tokens: ${usdcSearch.dexTokens.length}, ambiguousChains: ${usdcSearch.ambiguousChains.length}`);

  console.log('5. Testing CoinGecko Token Detail + Platform Contracts + Historical Chart...');
  const ethDetail = await getTokenDetail({ source: 'coingecko', id: 'usd-coin' });
  assert.equal(ethDetail.symbol, 'USDC');
  assert.ok(ethDetail.priceUsd > 0);
  assert.ok(ethDetail.platformContracts.length > 0);
  console.log(`   USDC price: $${ethDetail.priceUsd}, platforms: ${ethDetail.platformContracts.map((p) => p.chainShort).join(', ')}`);

  const chart = await getHistoricalChart({ source: 'coingecko', id: 'bitcoin', days: '7' });
  assert.ok(chart.points.length > 5);
  console.log(`   BTC 7D chart points: ${chart.points.length}`);

  console.log('All Crypto Explorer engine tests passed!');
}

runTests().catch((err) => {
  console.error('Explorer test failed:', err);
  process.exit(1);
});
