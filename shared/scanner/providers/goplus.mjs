import { createFinding, FINDING_STATUS, SEVERITY } from '../normalizer.mjs';

const PROVIDER_NAME = 'GoPlus Security';

function flagToBool(val) {
  return val === '1' || val === 1 || val === true;
}

/**
 * Query GoPlus Token Security API for an EVM token.
 */
export async function scanWithGoPlus({ chain, address, fetchFn }) {
  const timestamp = new Date().toISOString();

  if (chain.family !== 'evm' || !chain.goplusChainId) {
    return {
      provider: PROVIDER_NAME,
      role: 'security',
      status: 'unavailable',
      message: `${PROVIDER_NAME} EVM scanner is not applicable to ${chain.name}.`,
      findings: [
        createFinding({
          id: 'goplus-unavailable',
          category: 'contract_security',
          severity: SEVERITY.UNKNOWN,
          status: FINDING_STATUS.UNAVAILABLE,
          title: 'GoPlus EVM Scan Not Applicable',
          description: `${PROVIDER_NAME} EVM endpoint is skipped for ${chain.name}.`,
          provider: PROVIDER_NAME,
          timestamp,
        }),
      ],
      tokenMeta: {},
      liquidity: null,
      holders: null,
    };
  }

  const url = `https://api.gopluslabs.io/api/v1/token_security/${chain.goplusChainId}?contract_addresses=${encodeURIComponent(address)}`;

  try {
    const res = await fetchFn(url, { headers: { Accept: 'application/json' } });
    if (res.status === 429) {
      throw new Error('Rate limit exceeded (HTTP 429)');
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    const record = json?.result?.[address.toLowerCase()] || json?.result?.[address];

    if (!record) {
      return {
        provider: PROVIDER_NAME,
        role: 'security',
        status: 'unavailable',
        message: 'Token not indexed by GoPlus yet.',
        findings: [
          createFinding({
            id: 'goplus-not-indexed',
            category: 'contract_security',
            severity: SEVERITY.UNKNOWN,
            status: FINDING_STATUS.UNAVAILABLE,
            title: 'No GoPlus Index Data',
            description: 'GoPlus returned no security record for this contract address.',
            evidence: { code: json?.code, message: json?.message },
            provider: PROVIDER_NAME,
            timestamp,
          }),
        ],
        tokenMeta: {},
        liquidity: null,
        holders: null,
      };
    }

    const findings = [];

    // 1. Open Source
    if (record.is_open_source !== undefined) {
      const open = flagToBool(record.is_open_source);
      findings.push(
        createFinding({
          id: 'goplus-open-source',
          category: 'contract_security',
          severity: open ? SEVERITY.SAFE : SEVERITY.HIGH,
          status: open ? FINDING_STATUS.PASS : FINDING_STATUS.RISK,
          title: open ? 'Contract Source Verified' : 'Unverified Contract Source',
          description: open
            ? 'Contract source code is verified and open source.'
            : 'Contract source code is not verified, hiding implementation logic.',
          evidence: { is_open_source: record.is_open_source },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    // 2. Honeypot
    if (record.is_honeypot !== undefined) {
      const hp = flagToBool(record.is_honeypot);
      findings.push(
        createFinding({
          id: 'goplus-honeypot',
          category: 'honeypot',
          severity: hp ? SEVERITY.CRITICAL : SEVERITY.SAFE,
          status: hp ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: hp ? 'Honeypot Detected' : 'No Honeypot Flagged',
          description: hp
            ? 'Token exhibits honeypot behavior preventing normal selling.'
            : 'GoPlus did not flag honeypot behavior on this contract.',
          evidence: { is_honeypot: record.is_honeypot },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    // 3. Buy & Sell Taxes
    const buyTax = record.buy_tax !== undefined && record.buy_tax !== '' ? Number(record.buy_tax) * 100 : null;
    const sellTax = record.sell_tax !== undefined && record.sell_tax !== '' ? Number(record.sell_tax) * 100 : null;
    if (buyTax !== null || sellTax !== null) {
      const highTax = (buyTax ?? 0) > 10 || (sellTax ?? 0) > 10;
      const modTax = (buyTax ?? 0) > 3 || (sellTax ?? 0) > 3;
      findings.push(
        createFinding({
          id: 'goplus-taxes',
          category: 'tax_restrictions',
          severity: highTax ? SEVERITY.HIGH : modTax ? SEVERITY.MEDIUM : SEVERITY.SAFE,
          status: highTax || modTax ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: highTax ? 'High Buy/Sell Tax' : modTax ? 'Moderate Buy/Sell Tax' : 'Normal Transfer Taxes',
          description: `Observed buy tax: ${buyTax !== null ? buyTax.toFixed(2) + '%' : 'N/A'}, sell tax: ${sellTax !== null ? sellTax.toFixed(2) + '%' : 'N/A'}.`,
          evidence: { buy_tax: record.buy_tax, sell_tax: record.sell_tax },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    // 4. Mintable
    if (record.is_mintable !== undefined) {
      const mintable = flagToBool(record.is_mintable);
      findings.push(
        createFinding({
          id: 'goplus-mintable',
          category: 'permissions',
          severity: mintable ? SEVERITY.HIGH : SEVERITY.SAFE,
          status: mintable ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: mintable ? 'Mint Function Enabled' : 'Supply Not Mintable',
          description: mintable
            ? 'Privileged address can mint new tokens, risking supply dilution.'
            : 'No active mint function detected by GoPlus.',
          evidence: { is_mintable: record.is_mintable },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    // 5. Ownership & Hidden Owner / Proxy
    const hiddenOwner = flagToBool(record.hidden_owner);
    const isProxy = flagToBool(record.is_proxy);
    const canTakeBackOwnership = flagToBool(record.can_take_back_ownership);
    if (hiddenOwner || canTakeBackOwnership) {
      findings.push(
        createFinding({
          id: 'goplus-ownership',
          category: 'ownership',
          severity: SEVERITY.CRITICAL,
          status: FINDING_STATUS.RISK,
          title: 'Dangerous Ownership Privilege',
          description: 'Contract has a hidden owner or ownership can be reclaimed after renouncement.',
          evidence: {
            owner_address: record.owner_address,
            hidden_owner: record.hidden_owner,
            can_take_back_ownership: record.can_take_back_ownership,
          },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    } else if (record.owner_address !== undefined) {
      const renounced =
        !record.owner_address ||
        record.owner_address === '0x0000000000000000000000000000000000000000';
      findings.push(
        createFinding({
          id: 'goplus-ownership',
          category: 'ownership',
          severity: renounced ? SEVERITY.SAFE : SEVERITY.INFO,
          status: renounced ? FINDING_STATUS.PASS : FINDING_STATUS.RISK,
          title: renounced ? 'Ownership Renounced' : 'Active Contract Owner',
          description: renounced
            ? 'Contract owner is the zero address.'
            : `Contract has an active owner (${record.owner_address}).`,
          evidence: { owner_address: record.owner_address, is_proxy: record.is_proxy },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    if (isProxy) {
      findings.push(
        createFinding({
          id: 'goplus-proxy',
          category: 'contract_security',
          severity: SEVERITY.MEDIUM,
          status: FINDING_STATUS.RISK,
          title: 'Upgradeable Proxy Contract',
          description: 'Contract uses a proxy pattern; implementation logic can be changed by admin.',
          evidence: { is_proxy: record.is_proxy },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    // 6. Trading Restrictions (Blacklist / Pausable)
    const isBlacklisted = flagToBool(record.is_blacklisted);
    const transferPausable = flagToBool(record.transfer_pausable);
    if (isBlacklisted || transferPausable) {
      findings.push(
        createFinding({
          id: 'goplus-restrictions',
          category: 'tax_restrictions',
          severity: SEVERITY.MEDIUM,
          status: FINDING_STATUS.RISK,
          title: 'Transfer Restriction Controls',
          description: 'Contract includes blacklist or transfer-pause mechanisms.',
          evidence: {
            is_blacklisted: record.is_blacklisted,
            transfer_pausable: record.transfer_pausable,
          },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    // 7. Holder Concentration
    const topHolders = Array.isArray(record.holders) ? record.holders.slice(0, 10) : [];
    const top10Pct = topHolders.reduce((sum, h) => sum + Number(h.percent || 0) * 100, 0);
    if (topHolders.length > 0) {
      const concentrated = top10Pct > 50;
      findings.push(
        createFinding({
          id: 'goplus-holders',
          category: 'holders',
          severity: concentrated ? SEVERITY.HIGH : SEVERITY.SAFE,
          status: concentrated ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: concentrated ? 'High Top-10 Holder Concentration' : 'Distributed Top-10 Holders',
          description: `Top 10 holders control ${top10Pct.toFixed(1)}% of tracked supply.`,
          evidence: { holder_count: record.holder_count, top10Percent: Number(top10Pct.toFixed(2)) },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    // 8. Liquidity Pools
    const dexList = Array.isArray(record.dex) ? record.dex : [];
    const totalLiquidityUsd = dexList.reduce((sum, d) => sum + Number(d.liquidity || 0), 0);
    const lpHolders = Array.isArray(record.lp_holders) ? record.lp_holders : [];
    const lockedLpPct = lpHolders
      .filter((lp) => lp.is_locked === 1 || lp.is_locked === '1')
      .reduce((sum, lp) => sum + Number(lp.percent || 0) * 100, 0);

    if (dexList.length > 0) {
      const lowLiq = totalLiquidityUsd < 10000;
      findings.push(
        createFinding({
          id: 'goplus-liquidity',
          category: 'liquidity',
          severity: lowLiq ? SEVERITY.HIGH : SEVERITY.SAFE,
          status: lowLiq ? FINDING_STATUS.RISK : FINDING_STATUS.PASS,
          title: lowLiq ? 'Low DEX Liquidity' : 'Active DEX Liquidity',
          description: `Total observed DEX liquidity: $${Math.round(totalLiquidityUsd).toLocaleString()} (${lockedLpPct.toFixed(1)}% LP locked).`,
          evidence: { dexCount: dexList.length, totalLiquidityUsd, lockedLpPct: Number(lockedLpPct.toFixed(2)) },
          provider: PROVIDER_NAME,
          timestamp,
        })
      );
    }

    return {
      provider: PROVIDER_NAME,
      role: 'security',
      status: 'completed',
      message: `Completed ${findings.length} checks via GoPlus.`,
      findings,
      tokenMeta: {
        name: record.token_name || null,
        symbol: record.token_symbol || null,
        totalSupply: record.total_supply || null,
      },
      liquidity: dexList.length > 0 ? { totalUsd: totalLiquidityUsd, lockedPct: lockedLpPct, pools: dexList.slice(0, 5) } : null,
      holders: record.holder_count ? { count: Number(record.holder_count), top10Percent: Number(top10Pct.toFixed(2)), top: topHolders } : null,
    };
  } catch (err) {
    return {
      provider: PROVIDER_NAME,
      role: 'security',
      status: 'failed',
      message: err.message || 'GoPlus request failed',
      findings: [
        createFinding({
          id: 'goplus-failed',
          category: 'contract_security',
          severity: SEVERITY.UNKNOWN,
          status: FINDING_STATUS.FAILED,
          title: 'GoPlus Scan Failed',
          description: `Unable to retrieve GoPlus data: ${err.message}`,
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
