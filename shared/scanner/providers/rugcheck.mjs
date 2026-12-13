import { createFinding, FINDING_STATUS, SEVERITY } from '../normalizer.mjs';

const PROVIDER_NAME = 'RugCheck';

/**
 * Query RugCheck Solana token report endpoint.
 */
export async function scanWithRugCheck({ chain, address, fetchFn }) {
  const timestamp = new Date().toISOString();

  if (chain.family !== 'solana') {
    return {
      provider: PROVIDER_NAME,
      role: 'security',
      status: 'unavailable',
      message: `${PROVIDER_NAME} is Solana-only.`,
      findings: [],
      tokenMeta: {},
      liquidity: null,
      holders: null,
    };
  }

  const fullUrl = `https://api.rugcheck.xyz/v1/tokens/${encodeURIComponent(address)}/report`;
  const summaryUrl = `https://api.rugcheck.xyz/v1/tokens/${encodeURIComponent(address)}/report/summary`;

  try {
    let res = await fetchFn(fullUrl, { headers: { Accept: 'application/json' } });
    let isSummaryOnly = false;
    if (!res.ok && res.status !== 404 && res.status !== 400) {
      res = await fetchFn(summaryUrl, { headers: { Accept: 'application/json' } });
      isSummaryOnly = true;
    }
    if (res.status === 429) throw new Error('Rate limit exceeded (HTTP 429)');
    if (res.status === 404 || res.status === 400) {
      return {
        provider: PROVIDER_NAME,
        role: 'security',
        status: 'unavailable',
        message: 'Solana mint not found on RugCheck.',
        findings: [
          createFinding({
            id: 'rugcheck-not-found',
            category: 'contract_security',
            severity: SEVERITY.UNKNOWN,
            status: FINDING_STATUS.UNAVAILABLE,
            title: 'RugCheck Report Unavailable',
            description: 'RugCheck has no report for this Solana mint address.',
            provider: PROVIDER_NAME,
            timestamp,
          }),
        ],
        tokenMeta: {},
        liquidity: null,
        holders: null,
      };
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    const findings = [];

    // 1. Mint & Freeze Authority (only when full report fields exist; never treat omitted summary fields as revoked)
    if (!isSummaryOnly && 'mintAuthority' in data) {
      const hasMintAuth = Boolean(data.mintAuthority);
      findings.push(
        createFinding({
          id: 'rugcheck-mint-auth',
          category: 'permissions',
          severity: hasMintAuth ? SEVERITY.HIGH : SEVERITY.SAFE,
          status: hasMintAuth ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: hasMintAuth ? 'Mint Authority Active' : 'Mint Authority Revoked',
          description: hasMintAuth
            ? `Mint authority is still held by ${data.mintAuthority}; additional tokens can be minted.`
            : 'Mint authority is disabled/revoked.',
          evidence: { mintAuthority: data.mintAuthority || null },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    } else {
      findings.push(
        createFinding({
          id: 'rugcheck-mint-auth',
          category: 'permissions',
          severity: SEVERITY.UNKNOWN,
          status: FINDING_STATUS.UNAVAILABLE,
          title: 'Mint Authority Check Unavailable',
          description: 'Full RugCheck authority fields were not included in summary response.',
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    if (!isSummaryOnly && 'freezeAuthority' in data) {
      const hasFreezeAuth = Boolean(data.freezeAuthority);
      findings.push(
        createFinding({
          id: 'rugcheck-freeze-auth',
          category: 'tax_restrictions',
          severity: hasFreezeAuth ? SEVERITY.HIGH : SEVERITY.SAFE,
          status: hasFreezeAuth ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: hasFreezeAuth ? 'Freeze Authority Active' : 'Freeze Authority Revoked',
          description: hasFreezeAuth
            ? `Freeze authority (${data.freezeAuthority}) can freeze user token accounts.`
            : 'Freeze authority is disabled/revoked.',
          evidence: { freezeAuthority: data.freezeAuthority || null },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    } else {
      findings.push(
        createFinding({
          id: 'rugcheck-freeze-auth',
          category: 'tax_restrictions',
          severity: SEVERITY.UNKNOWN,
          status: FINDING_STATUS.UNAVAILABLE,
          title: 'Freeze Authority Check Unavailable',
          description: 'Full RugCheck freeze authority field was not included in summary response.',
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    if (data.lpLockedPct !== undefined) {
      const locked = Number(data.lpLockedPct);
      findings.push(
        createFinding({
          id: 'rugcheck-lp-locked',
          category: 'liquidity',
          severity: locked < 20 ? SEVERITY.MEDIUM : SEVERITY.SAFE,
          status: locked < 20 ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: locked < 20 ? 'Low Locked LP Percentage' : 'LP Lock Verified',
          description: `RugCheck reports ${locked.toFixed(1)}% LP locked.`,
          evidence: { lpLockedPct: locked },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    // 2. RugCheck Risk Items
    const risks = Array.isArray(data.risks) ? data.risks : [];
    for (let i = 0; i < risks.length; i += 1) {
      const r = risks[i];
      const lvl = (r.level || '').toLowerCase();
      const sev =
        lvl === 'danger' || lvl === 'critical'
          ? SEVERITY.CRITICAL
          : lvl === 'warn' || lvl === 'warning'
            ? SEVERITY.MEDIUM
            : SEVERITY.INFO;
      findings.push(
        createFinding({
          id: `rugcheck-risk-${i}`,
          category: 'contract_security',
          severity: sev,
          status: FINDING_STATUS.RISK,
          title: r.name || 'RugCheck Risk Flag',
          description: r.description || r.value || 'Flagged by RugCheck.',
          evidence: { level: r.level, value: r.value, score: r.score },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    // 3. Top Holders
    const topHolders = Array.isArray(data.topHolders) ? data.topHolders.slice(0, 10) : [];
    const top10Pct = topHolders.reduce((sum, h) => sum + Number(h.pct || 0), 0);
    if (topHolders.length > 0) {
      const highConc = top10Pct > 50;
      findings.push(
        createFinding({
          id: 'rugcheck-holders',
          category: 'holders',
          severity: highConc ? SEVERITY.HIGH : SEVERITY.SAFE,
          status: highConc ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: highConc ? 'High Solana Holder Concentration' : 'Balanced Solana Holder Distribution',
          description: `Top 10 holders account for ${top10Pct.toFixed(1)}% of supply.`,
          evidence: { top10Percent: Number(top10Pct.toFixed(2)) },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    const totalLiq = Number(data.totalMarketLiquidity || 0);
    if (data.totalMarketLiquidity !== undefined) {
      const lowLiq = totalLiq < 10000;
      findings.push(
        createFinding({
          id: 'rugcheck-liquidity',
          category: 'liquidity',
          severity: lowLiq ? SEVERITY.HIGH : SEVERITY.SAFE,
          status: lowLiq ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: lowLiq ? 'Low Market Liquidity' : 'Healthy Market Liquidity',
          description: `Observed Solana market liquidity: $${Math.round(totalLiq).toLocaleString()}.`,
          evidence: { totalMarketLiquidity: totalLiq },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    return {
      provider: PROVIDER_NAME,
      role: 'security',
      status: 'completed',
      message: `Completed RugCheck scan (score: ${data.score ?? 'N/A'}).`,
      findings,
      tokenMeta: {
        name: data.tokenMeta?.name || null,
        symbol: data.tokenMeta?.symbol || null,
        decimals: data.token?.decimals ?? null,
      },
      liquidity: data.totalMarketLiquidity !== undefined ? { totalUsd: totalLiq, lockedPct: null, pools: [] } : null,
      holders: topHolders.length > 0 ? { count: data.totalHolders || null, top10Percent: Number(top10Pct.toFixed(2)), top: topHolders } : null,
    };
  } catch (err) {
    return {
      provider: PROVIDER_NAME,
      role: 'security',
      status: 'failed',
      message: err.message || 'RugCheck request failed',
      findings: [
        createFinding({
          id: 'rugcheck-failed',
          category: 'contract_security',
          severity: SEVERITY.UNKNOWN,
          status: FINDING_STATUS.FAILED,
          title: 'RugCheck Scan Failed',
          description: `Unable to fetch RugCheck report: ${err.message}`,
          provider: PROVIDER_NAME,
          timestamp,
        }),
      ],
      tokenMeta: {},
      liquidity: null,
      holders: null,
    };
  }
}
