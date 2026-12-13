import assert from 'node:assert/strict';
import { validateTokenInput } from '../shared/scanner/validators.mjs';
import { summarizeAssessment, FINDING_STATUS, SEVERITY, createFinding } from '../shared/scanner/normalizer.mjs';
import { runSecurityScan } from '../shared/scanner/engine.mjs';

async function runTests() {
  console.log('1. Testing address validators...');
  assert.equal(validateTokenInput('ethereum', '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48').valid, true);
  assert.equal(validateTokenInput('ethereum', 'not-an-address').valid, false);
  assert.equal(validateTokenInput('solana', 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263').valid, true);
  assert.equal(validateTokenInput('solana', '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48').valid, false);
  console.log('   Validators OK.');

  console.log('2. Testing normalizer incomplete-scan safety rule...');
  const incomplete = summarizeAssessment(
    [
      createFinding({
        id: 't1',
        category: 'honeypot',
        severity: SEVERITY.UNKNOWN,
        status: FINDING_STATUS.FAILED,
        title: 'Failed',
        description: 'Provider timeout',
        provider: 'Test',
      }),
    ],
    [{ provider: 'Test', role: 'security', status: 'failed' }]
  );
  assert.equal(incomplete.verdict, 'INCOMPLETE');
  assert.equal(incomplete.riskScore, null);
  console.log('   Normalizer safety rule OK.');

  console.log('3. Testing live Ethereum USDC scan (GoPlus + Honeypot.is + DeFiLlama)...');
  const ethReport = await runSecurityScan({
    chainId: 'ethereum',
    address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  });
  console.log('   ETH Providers:', ethReport.providerStatuses.map((p) => `${p.provider}:${p.status}`).join(', '));
  console.log('   ETH Assessment:', ethReport.assessment.verdict, 'Score:', ethReport.assessment.riskScore);
  assert.equal(ethReport.chain.id, 'ethereum');
  assert.ok(ethReport.findings.length > 0);

  console.log('4. Testing live Solana BONK scan (RugCheck + DeFiLlama)...');
  const solReport = await runSecurityScan({
    chainId: 'solana',
    address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  });
  console.log('   SOL Providers:', solReport.providerStatuses.map((p) => `${p.provider}:${p.status}`).join(', '));
  console.log('   SOL Assessment:', solReport.assessment.verdict, 'Score:', solReport.assessment.riskScore);
  assert.equal(solReport.chain.id, 'solana');
  assert.ok(solReport.providerStatuses.every((p) => p.provider !== 'GoPlus Security' && p.provider !== 'Honeypot.is'));
  assert.ok(solReport.findings.length > 0);

  console.log('All scanner tests passed!');
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
