import assert from 'node:assert/strict';
import { compileLaunchpadContracts } from '../scripts/compile-launchpad.mjs';
import {
  getLaunchpadChains,
  computeBuyQuote,
  computeSellQuote,
  createLaunchRecord,
  applyCurveTrade,
  queryLaunches,
  buildCreatorProfile,
  verifyLaunchDeployment,
} from '../shared/launchpad/service.mjs';

async function runTests() {
  console.log('1. Compiling TokenVaultToken.sol, TokenVaultBondingCurve.sol & TokenVaultFactory.sol...');
  const { tokenArtifact, curveArtifact, factoryArtifact } = await compileLaunchpadContracts();
  assert.ok(tokenArtifact.bytecode.startsWith('0x'));
  assert.ok(curveArtifact.bytecode.startsWith('0x'));
  assert.ok(factoryArtifact.bytecode.startsWith('0x'));
  console.log('   Launchpad Solidity contracts compiled cleanly.');

  console.log('2. Testing Launchpad Multi-Chain Registry (EVM + Solana)...');
  const chains = getLaunchpadChains();
  assert.ok(chains.some((c) => c.id === 'ethereum' && c.tokenFactoryEnabled));
  assert.ok(chains.some((c) => c.id === 'base' && c.tokenFactoryEnabled));
  assert.ok(chains.some((c) => c.id === 'bsc' && c.tokenFactoryEnabled));
  assert.ok(chains.some((c) => c.id === 'solana'));
  console.log('   Multi-chain registry OK:', chains.length, 'networks.');

  console.log('3. Testing Bonding Curve Math (x * y = k), Quotes, Trades & Graduation...');
  let launch = createLaunchRecord({
    chainId: 'sepolia',
    tokenAddress: '0x1111111111111111111111111111111111111111',
    curveAddress: '0x2222222222222222222222222222222222222222',
    creatorWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    name: 'VaultLaunch',
    symbol: 'VLT',
    decimals: 18,
    totalSupply: 1000000,
    withBondingCurve: true,
    virtualNativeReserve: 2,
    graduationTarget: 5,
    verifiedOnChain: true,
  });

  const buyQuote = computeBuyQuote(launch, 1);
  assert.ok(buyQuote.tokensOut > 0);
  assert.equal(Number(buyQuote.fee.toFixed(4)), 0.01);

  launch = applyCurveTrade(launch, {
    trader: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    side: 'buy',
    nativeAmount: 1,
    txHash: '0x' + 'a'.repeat(64),
  });
  assert.equal(launch.stats.tradeCount, 1);
  assert.equal(launch.stats.holdersCount, 2);
  assert.ok(launch.curve.realNativeReserve > 0.98);

  const sellQuote = computeSellQuote(launch, 10000);
  assert.ok(sellQuote.nativeOut > 0);
  launch = applyCurveTrade(launch, {
    trader: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    side: 'sell',
    tokenAmount: 10000,
    txHash: '0x' + 'b'.repeat(64),
  });
  assert.equal(launch.stats.tradeCount, 2);
  assert.equal(launch.priceHistory.length, 3);
  console.log('   Bonding curve quotes & trades OK.');

  console.log('4. Testing Discovery Filters & Creator Profile Aggregation...');
  const found = queryLaunches([launch], { query: 'VLT', chainId: 'sepolia', status: 'curve' });
  assert.equal(found.length, 1);
  const profile = buildCreatorProfile([launch], '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert.equal(profile.totalCreated, 1);
  assert.equal(profile.activeCurves, 1);
  console.log('   Discovery & Creator Profile OK.');

  console.log('5. Testing On-Chain Deployment Verification Guard (rejects non-contract)...');
  await assert.rejects(
    () =>
      verifyLaunchDeployment({
        chainId: 'sepolia',
        tokenAddress: '0x000000000000000000000000000000000000dead',
      }),
    /No deployed contract found/
  );
  console.log('   On-chain verification guard OK.');

  console.log('All Launchpad tests passed!');
}

runTests().catch((err) => {
  console.error('Launchpad test failed:', err);
  process.exit(1);
});
