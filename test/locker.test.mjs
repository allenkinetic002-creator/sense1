import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { ethers } from 'ethers';
import { TOKENS_LOCKED_TOPIC, rpcCallWithFallback, readOnChainTokenMetadata } from '../shared/locker/rpc.mjs';
import { findLockerChain } from '../shared/locker/chains.mjs';
import { buildVerifiedLockRecord, queryLocks, summarizeTokenLocks, buildLockAlerts } from '../shared/locker/service.mjs';
import { computeAntiRugAssessment } from '../shared/antirug/engine.mjs';

const ROOT = path.resolve('.');

function compileSolidity() {
  const lockerSrc = fs.readFileSync(path.join(ROOT, 'contracts', 'TokenVaultLocker.sol'), 'utf8');
  const mockSrc = fs.readFileSync(path.join(ROOT, 'contracts', 'MockERC20.sol'), 'utf8');

  const input = {
    language: 'Solidity',
    sources: {
      'TokenVaultLocker.sol': { content: lockerSrc },
      'MockERC20.sol': { content: mockSrc },
    },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode'] } },
    },
  };

  function findImports(importPath) {
    const nmPath = path.join(ROOT, 'node_modules', importPath);
    if (fs.existsSync(nmPath)) {
      return { contents: fs.readFileSync(nmPath, 'utf8') };
    }
    return { error: `File not found: ${importPath}` };
  }

  const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));
  const errors = (output.errors || []).filter((e) => e.severity === 'error');
  assert.equal(errors.length, 0, `Solidity compile errors: ${JSON.stringify(errors)}`);
  return output.contracts;
}

async function runTests() {
  console.log('1. Compiling TokenVaultLocker.sol + MockERC20.sol with OpenZeppelin...');
  const contracts = compileSolidity();
  const lockerArtifact = contracts['TokenVaultLocker.sol']['TokenVaultLocker'];
  assert.ok(lockerArtifact.abi.length > 0);
  assert.ok(lockerArtifact.evm.bytecode.object.length > 100);

  // Verify ABI event topic matches rpc.mjs TOKENS_LOCKED_TOPIC
  const iface = new ethers.Interface(lockerArtifact.abi);
  const eventTopic = iface.getEvent('TokensLocked').topicHash;
  assert.equal(eventTopic.toLowerCase(), TOKENS_LOCKED_TOPIC.toLowerCase());
  console.log('   Solidity compiled cleanly & TokensLocked topic verified:', eventTopic);

  console.log('2. Testing RPC fallback & retry handling...');
  let calls = 0;
  const mockFetch = async (url) => {
    calls += 1;
    if (url.includes('bad-rpc')) throw new Error('Connection refused');
    return { ok: true, json: async () => ({ jsonrpc: '2.0', id: 1, result: '0x12' }) };
  };
  const rpcRes = await rpcCallWithFallback(['https://bad-rpc.local', 'https://good-rpc.local'], 'eth_blockNumber', [], mockFetch);
  assert.equal(calls, 2);
  assert.equal(rpcRes.result, '0x12');
  console.log('   RPC fallback OK.');

  console.log('3. Testing invalid token address & wrong network guards...');
  await assert.rejects(
    () => readOnChainTokenMetadata({ chain: findLockerChain('ethereum'), tokenAddress: 'bad-address' }),
    /Invalid Ethereum contract address/
  );
  await assert.rejects(
    () => readOnChainTokenMetadata({ chain: findLockerChain('solana'), tokenAddress: '0x1234567890123456789012345678901234567890' }),
    /Invalid Solana SPL mint address/
  );
  console.log('   Address & network guards OK.');

  console.log('4. Testing Lock Record normalization, Founder Filters & Public Explorer...');
  const nowSec = Math.floor(Date.now() / 1000);
  const sepolia = findLockerChain('sepolia');
  const timedRec = buildVerifiedLockRecord({
    chain: sepolia,
    tokenMeta: { name: 'DemoToken', symbol: 'DEMO', decimals: 18, totalSupplyRaw: '1000000000000000000000000', totalSupplyFormatted: '1000000' },
    verifiedTx: { txHash: '0x' + '1'.repeat(64), blockNumber: 100, lockId: '1', token: '0x' + 'a'.repeat(40), owner: '0x' + 'b'.repeat(40), amountRaw: '910000000000000000000000', unlockTime: nowSec + 86400 * 180, isPermanent: false },
    lockerContractAddress: '0x' + 'c'.repeat(40),
  });
  const permRec = buildVerifiedLockRecord({
    chain: sepolia,
    tokenMeta: { name: 'DemoToken', symbol: 'DEMO', decimals: 18, totalSupplyRaw: '1000000000000000000000000', totalSupplyFormatted: '1000000' },
    verifiedTx: { txHash: '0x' + '2'.repeat(64), blockNumber: 101, lockId: '2', token: '0x' + 'a'.repeat(40), owner: '0x' + 'b'.repeat(40), amountRaw: '50000000000000000000000', unlockTime: 0, isPermanent: true },
    lockerContractAddress: '0x' + 'c'.repeat(40),
  });
  const expiredRec = buildVerifiedLockRecord({
    chain: sepolia,
    tokenMeta: { name: 'DemoToken', symbol: 'DEMO', decimals: 18, totalSupplyRaw: '1000000000000000000000000', totalSupplyFormatted: '1000000' },
    verifiedTx: { txHash: '0x' + '3'.repeat(64), blockNumber: 90, lockId: '3', token: '0x' + 'a'.repeat(40), owner: '0x' + 'b'.repeat(40), amountRaw: '10000000000000000000000', unlockTime: nowSec - 100, isPermanent: false },
    lockerContractAddress: '0x' + 'c'.repeat(40),
  });

  const allLocks = [timedRec, permRec, expiredRec];
  assert.equal(queryLocks(allLocks, { status: 'active' }).length, 2);
  assert.equal(queryLocks(allLocks, { status: 'permanent' }).length, 1);
  assert.equal(queryLocks(allLocks, { status: 'expired' }).length, 1);
  assert.equal(queryLocks(allLocks, { query: 'DEMO' }).length, 3);

  const summary = summarizeTokenLocks(allLocks, '0x' + 'a'.repeat(40));
  assert.equal(summary.percentSupplyLocked, 97);
  assert.equal(summary.hasPermanentLock, true);

  const alerts = buildLockAlerts(allLocks);
  assert.ok(alerts.some((a) => a.type === 'LOCK_EXPIRED'));
  console.log('   Locker filters, summary & alerts OK.');

  console.log('5. Testing Anti-Rug Assessment Engine (never 100 - locked%)...');
  const antiRugWithHoneypot = computeAntiRugAssessment({
    lockSummary: summary,
    scanReport: {
      assessment: { verdict: 'CRITICAL_RISK' },
      findings: [{ category: 'honeypot', status: 'risk', severity: 'critical', title: 'Honeypot', description: 'Cannot sell' }],
    },
  });
  assert.equal(antiRugWithHoneypot.rugRiskRating, 'Critical');
  assert.ok(antiRugWithHoneypot.protectionScore >= 0 && antiRugWithHoneypot.protectionScore <= 100);
  console.log(`   Anti-Rug Protection Score: ${antiRugWithHoneypot.protectionScore}/100, Remaining Risk: ${antiRugWithHoneypot.rugRiskRating}`);

  console.log('All Locker & Anti-Rug tests passed!');
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
