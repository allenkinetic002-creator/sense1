import { createFinding, FINDING_STATUS, SEVERITY } from '../normalizer.mjs';

const PROVIDER_NAME = 'Honeypot.is';

/**
 * Query Honeypot.is v2 IsHoneypot simulation endpoint (ETH, BSC, Base).
 */
export async function scanWithHoneypot({ chain, address, fetchFn }) {
  const timestamp = new Date().toISOString();

  if (chain.family !== 'evm' || !chain.honeypotChainId) {
    return {
      provider: PROVIDER_NAME,
      role: 'security',
      status: 'unavailable',
      message: `${PROVIDER_NAME} supports Ethereum, BSC, and Base only (skipped for ${chain.name}).`,
      findings: [
        createFinding({
          id: 'honeypot-unavailable',
          category: 'honeypot',
          severity: SEVERITY.UNKNOWN,
          status: FINDING_STATUS.UNAVAILABLE,
          title: 'Honeypot Simulation Unavailable on Chain',
          description: `${PROVIDER_NAME} does not support ${chain.name}.`,
          provider: PROVIDER_NAME,
          timestamp,
        }),
      ],
      tokenMeta: {},
    };
  }

  const url = `https://api.honeypot.is/v2/IsHoneypot?address=${encodeURIComponent(address)}&chainID=${chain.honeypotChainId}`;

  try {
    const res = await fetchFn(url, { headers: { Accept: 'application/json' } });
    if (res.status === 429) throw new Error('Rate limit exceeded (HTTP 429)');
    if (res.status === 404) {
      return {
        provider: PROVIDER_NAME,
        role: 'security',
        status: 'unavailable',
        message: 'No liquidity pair found for swap simulation.',
        findings: [
          createFinding({
            id: 'honeypot-no-pair',
            category: 'honeypot',
            severity: SEVERITY.UNKNOWN,
            status: FINDING_STATUS.UNAVAILABLE,
            title: 'Honeypot Simulation Unavailable (No Pair)',
            description: 'Honeypot.is could not locate an active DEX pair to simulate buy/sell.',
            provider: PROVIDER_NAME,
            timestamp,
          }),
        ],
        tokenMeta: {},
      };
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    const findings = [];
    const isHp = data?.honeypotResult?.isHoneypot;

    if (typeof isHp === 'boolean') {
      findings.push(
        createFinding({
          id: 'honeypot-sim',
          category: 'honeypot',
          severity: isHp ? SEVERITY.CRITICAL : SEVERITY.SAFE,
          status: isHp ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: isHp ? 'Swap Simulation Failed (Honeypot)' : 'Swap Simulation Passed',
          description: isHp
            ? `Simulated buy/sell failed: ${data?.honeypotResult?.honeypotReason || 'Cannot sell token.'}`
            : 'Simulated buy and sell transactions succeeded on DEX.',
          evidence: {
            isHoneypot: isHp,
            reason: data?.honeypotResult?.honeypotReason || null,
            riskLevel: data?.summary?.risk || null,
          },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    const sim = data?.simulationResult;
    if (sim && (sim.buyTax !== undefined || sim.sellTax !== undefined)) {
      const bTax = Number(sim.buyTax ?? 0);
      const sTax = Number(sim.sellTax ?? 0);
      const risky = bTax > 10 || sTax > 10;
      findings.push(
        createFinding({
          id: 'honeypot-sim-tax',
          category: 'tax_restrictions',
          severity: risky ? SEVERITY.HIGH : bTax > 3 || sTax > 3 ? SEVERITY.MEDIUM : SEVERITY.SAFE,
          status: risky || bTax > 3 || sTax > 3 ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: 'Simulated Swap Taxes',
          description: `Live swap simulation measured ${bTax.toFixed(2)}% buy tax, ${sTax.toFixed(2)}% sell tax, and ${Number(sim.transferTax ?? 0).toFixed(2)}% transfer tax.`,
          evidence: { buyTax: bTax, sellTax: sTax, transferTax: sim.transferTax },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    return {
      provider: PROVIDER_NAME,
      role: 'security',
      status: 'completed',
      message: `Completed swap simulation (${data?.summary?.risk || 'ok'}).`,
      findings,
      tokenMeta: {
        name: data?.token?.name || null,
        symbol: data?.token?.symbol || null,
        decimals: data?.token?.decimals ?? null,
      },
    };
  } catch (err) {
    return {
      provider: PROVIDER_NAME,
      role: 'security',
      status: 'failed',
      message: err.message || 'Honeypot.is request failed',
      findings: [
        createFinding({
          id: 'honeypot-failed',
          category: 'honeypot',
          severity: SEVERITY.UNKNOWN,
          status: FINDING_STATUS.FAILED,
          title: 'Honeypot Simulation Failed',
          description: `Honeypot.is simulation error: ${err.message}`,
          provider: PROVIDER_NAME,
          timestamp,
        }),
      ],
      tokenMeta: {},
    };
  }
}
