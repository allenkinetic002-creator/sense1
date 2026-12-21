import { findLockerChain } from './chains.mjs';
import { readOnChainTokenMetadata, verifyEvmLockTx, formatUnitsStr } from './rpc.mjs';

/**
 * Normalizes a verified on-chain lock record for storage in Forge KVS / local DB.
 */
export function buildVerifiedLockRecord({ chain, tokenMeta, verifiedTx, lockerContractAddress }) {
  const totalSup = BigInt(tokenMeta.totalSupplyRaw || '0');
  const lockedAmt = BigInt(verifiedTx.amountRaw || '0');
  const pctOfSupply =
    totalSup > 0n ? Number((lockedAmt * 10000n) / totalSup) / 100 : 0;

  return {
    id: `${chain.id}:${verifiedTx.txHash}:${verifiedTx.lockId}`,
    lockIdOnChain: verifiedTx.lockId,
    chainId: chain.id,
    chainName: chain.name,
    chainShort: chain.shortName,
    family: chain.family,
    tokenAddress: verifiedTx.token,
    tokenName: tokenMeta.name,
    tokenSymbol: tokenMeta.symbol,
    tokenDecimals: tokenMeta.decimals,
    totalSupplyRaw: tokenMeta.totalSupplyRaw,
    totalSupplyFormatted: tokenMeta.totalSupplyFormatted,
    ownerWallet: verifiedTx.owner,
    amountRaw: verifiedTx.amountRaw,
    amountFormatted: formatUnitsStr(verifiedTx.amountRaw, tokenMeta.decimals),
    percentOfTotalSupply: pctOfSupply,
    isPermanent: Boolean(verifiedTx.isPermanent),
    unlockTime: verifiedTx.isPermanent ? null : verifiedTx.unlockTime,
    unlockDateIso: verifiedTx.isPermanent
      ? null
      : new Date(verifiedTx.unlockTime * 1000).toISOString(),
    withdrawn: false,
    lockerContractAddress,
    txHash: verifiedTx.txHash,
    explorerTxUrl: `${chain.explorerTxUrl}${verifiedTx.txHash}`,
    explorerContractUrl: `${chain.explorerAddressUrl}${lockerContractAddress}`,
    blockNumber: verifiedTx.blockNumber,
    verifiedOnChain: true,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Verify a newly submitted lock transaction on-chain before persisting.
 */
export async function verifyAndCreateLockRecord({
  chainId,
  txHash,
  tokenAddress,
  lockerContractAddress: overrideLockerAddress = null,
  fetchFn = globalThis.fetch,
}) {
  const chain = findLockerChain(chainId);
  if (!chain) throw new Error(`Unsupported chain: ${chainId}`);
  const effectiveLocker = overrideLockerAddress || chain.lockerContractAddress;
  if (!effectiveLocker) {
    throw new Error(`Locking contract is not deployed on ${chain.name} yet.`);
  }
  if (chain.family !== 'evm') {
    throw new Error(`On-chain verifier for ${chain.name} requires a deployed Solana program.`);
  }

  const verifiedTx = await verifyEvmLockTx({
    chain,
    txHash,
    lockerContractAddress: effectiveLocker,
    fetchFn,
  });

  if (tokenAddress && verifiedTx.token !== tokenAddress.toLowerCase()) {
    throw new Error('Verified lock token address does not match submitted token.');
  }

  const tokenMeta = await readOnChainTokenMetadata({
    chain,
    tokenAddress: verifiedTx.token,
    walletAddress: verifiedTx.owner,
    fetchFn,
  });

  return buildVerifiedLockRecord({
    chain,
    tokenMeta,
    verifiedTx,
    lockerContractAddress: effectiveLocker,
  });
}

/**
 * Query locks for Founder Dashboard or Public Lock Explorer.
 */
export function queryLocks(locks = [], filters = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const q = (filters.query || '').trim().toLowerCase();

  return locks.filter((l) => {
    if (filters.ownerWallet && l.ownerWallet?.toLowerCase() !== filters.ownerWallet.toLowerCase()) {
      return false;
    }
    if (filters.chainId && filters.chainId !== 'all' && l.chainId !== filters.chainId) {
      return false;
    }
    if (filters.status === 'permanent' && !l.isPermanent) return false;
    if (filters.status === 'active') {
      if (l.withdrawn) return false;
      if (!l.isPermanent && l.unlockTime <= nowSec) return false;
    }
    if (filters.status === 'expired') {
      if (l.isPermanent || l.withdrawn || l.unlockTime > nowSec) return false;
    }
    if (q) {
      const hay = [l.tokenName, l.tokenSymbol, l.tokenAddress, l.ownerWallet, l.chainName, l.txHash]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Aggregate public lock statistics for a specific token contract across verified records.
 */
export function summarizeTokenLocks(locks = [], tokenAddress, chainId = null) {
  const addr = (tokenAddress || '').toLowerCase();
  const matching = locks.filter(
    (l) =>
      l.tokenAddress?.toLowerCase() === addr &&
      (!chainId || l.chainId === chainId || l.chainId?.includes(chainId))
  );

  const nowSec = Math.floor(Date.now() / 1000);
  let totalLockedRaw = 0n;
  let activeCount = 0;
  let expiredCount = 0;
  let permanentCount = 0;
  let maxDurationDays = 0;

  for (const l of matching) {
    if (!l.withdrawn) {
      totalLockedRaw += BigInt(l.amountRaw || '0');
    }
    if (l.isPermanent) {
      permanentCount += 1;
      activeCount += 1;
      maxDurationDays = Math.max(maxDurationDays, 3650);
    } else if (l.unlockTime > nowSec && !l.withdrawn) {
      activeCount += 1;
      const daysLeft = Math.max(0, Math.round((l.unlockTime - nowSec) / 86400));
      maxDurationDays = Math.max(maxDurationDays, daysLeft);
    } else {
      expiredCount += 1;
    }
  }

  const ref = matching[0] || null;
  const totalSupRaw = ref ? BigInt(ref.totalSupplyRaw || '0') : 0n;
  const percentSupplyLocked =
    totalSupRaw > 0n ? Number((totalLockedRaw * 10000n) / totalSupRaw) / 100 : 0;

  return {
    tokenAddress: addr,
    lockCount: matching.length,
    activeCount,
    expiredCount,
    permanentCount,
    totalLockedFormatted: ref ? formatUnitsStr(totalLockedRaw.toString(), ref.tokenDecimals) : '0',
    totalSupplyFormatted: ref?.totalSupplyFormatted || null,
    percentSupplyLocked,
    maxDurationDays,
    hasPermanentLock: permanentCount > 0,
    records: matching,
  };
}

/**
 * Generate lock monitoring & security alerts from lock records and scan findings.
 */
export function buildLockAlerts(locks = [], scanReport = null) {
  const nowSec = Math.floor(Date.now() / 1000);
  const alerts = [];

  for (const l of locks) {
    if (!l.isPermanent && !l.withdrawn && l.unlockTime) {
      const hoursLeft = (l.unlockTime - nowSec) / 3600;
      if (hoursLeft <= 0) {
        alerts.push({
          id: `exp-${l.id}`,
          severity: 'high',
          type: 'LOCK_EXPIRED',
          title: `${l.tokenSymbol} Lock Expired`,
          message: `${l.amountFormatted} ${l.tokenSymbol} on ${l.chainName} is now unlockable by ${l.ownerWallet}.`,
          timestamp: l.unlockDateIso,
        });
      } else if (hoursLeft <= 72) {
        alerts.push({
          id: `soon-${l.id}`,
          severity: 'medium',
          type: 'LOCK_EXPIRING_SOON',
          title: `${l.tokenSymbol} Lock Expiring in ${Math.ceil(hoursLeft)}h`,
          message: `${l.amountFormatted} ${l.tokenSymbol} on ${l.chainName} unlocks on ${new Date(l.unlockDateIso).toLocaleDateString()}.`,
          timestamp: l.unlockDateIso,
        });
      }
    }
  }

  if (scanReport?.findings) {
    for (const f of scanReport.findings) {
      if (f.status === 'risk' && ['high', 'critical'].includes(f.severity)) {
        alerts.push({
          id: `risk-${f.id}`,
          severity: f.severity,
          type: 'CONTRACT_PERMISSION_RISK',
          title: f.title,
          message: f.description,
          timestamp: f.timestamp,
        });
      }
    }
  }

  return alerts;
}
