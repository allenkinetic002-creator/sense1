import assert from 'node:assert/strict';
import {
  DEX_CHAINS,
  toBaseUnits,
  fromBaseUnits,
  getDexQuote,
  getDexPools,
  verifyDexSwapTx,
} from '../shared/dex/service.mjs';

async function runTests() {
  console.log('1. Testing DEX Chain Registry & Base Unit Conversions...');
  assert.ok(DEX_CHAINS.some((c) => c.id === 'ethereum'));
  assert.ok(DEX_CHAINS.some((c) => c.id === 'base'));
  assert.ok(DEX_CHAINS.some((c) => c.id === 'bsc'));
  assert.ok(DEX_CHAINS.some((c) => c.id === 'arbitrum'));
  assert.ok(DEX_CHAINS.some((c) => c.id === 'polygon'));
  assert.ok(DEX_CHAINS.some((c) => c.id === 'solana'));
  assert.equal(toBaseUnits('0.5', 18), '500000000000000000');
  assert.equal(fromBaseUnits('1000000', 6), '1');
  console.log('   Registry & unit math OK.');

  console.log('2. Testing Live EVM Swap Quote (ParaSwap: ETH -> USDC on Ethereum)...');
  const ethQuote = await getDexQuote({
    chainId: 'ethereum',
    sellToken: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
    buyToken: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    sellDecimals: 18,
    buyDecimals: 6,
    sellAmount: '0.1',
  });
  assert.ok(Number(ethQuote.buyAmountFormatted) > 0);
  console.log('   EVM Quote OK:', ethQuote.provider, '0.1 ETH ->', ethQuote.buyAmountFormatted, 'USDC');

  console.log('3. Testing Live Solana Swap Quote (Jupiter: SOL -> USDC)...');
  const solQuote = await getDexQuote({
    chainId: 'solana',
    sellToken: 'So11111111111111111111111111111111111111112',
    buyToken: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    sellDecimals: 9,
    buyDecimals: 6,
    sellAmount: '0.1',
  });
  assert.ok(Number(solQuote.buyAmountFormatted) > 0);
  console.log('   Solana Quote OK:', solQuote.provider, '0.1 SOL ->', solQuote.buyAmountFormatted, 'USDC');

  console.log('4. Testing Live GeckoTerminal Liquidity Pool Discovery...');
  const pools = await getDexPools('ethereum');
  assert.ok(Array.isArray(pools) && pools.length > 0);
  console.log('   Pool Discovery OK:', pools.length, 'pools loaded.');

  console.log('5. Testing Invalid Token / Swap Guards...');
  await assert.rejects(
    () =>
      getDexQuote({
        chainId: 'ethereum',
        sellToken: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
        buyToken: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
        sellAmount: '1',
      }),
    /two different tokens/
  );
  const badVerify = await verifyDexSwapTx({
    chainId: 'ethereum',
    txHash: '0x' + '0'.repeat(64),
  });
  assert.equal(badVerify.verified, false);
  console.log('   Guards & unconfirmed tx check OK.');

  console.log('All DEX tests passed!');
}

runTests().catch((err) => {
  console.error('DEX test failed:', err);
  process.exit(1);
});
