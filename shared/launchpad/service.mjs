/**
 * Multi-Chain Token Launchpad & Bonding Curve Service.
 * Supports EVM (Ethereum, Base, BSC, Sepolia, Base Sepolia, Arbitrum, Polygon, Avalanche, Optimism)
 * and Solana (SPL + Anchor Bonding Curve architecture).
 */

import { findLockerChain, getLockerChains } from '../locker/chains.mjs';
import { rpcCallWithFallback } from '../locker/rpc.mjs';

const NATIVE_SYMBOLS = {
  ethereum: 'ETH',
  sepolia: 'ETH',
  base: 'ETH',
  'base-sepolia': 'ETH',
  arbitrum: 'ETH',
  optimism: 'ETH',
  bsc: 'BNB',
  polygon: 'POL',
  avalanche: 'AVAX',
  solana: 'SOL',
  'solana-devnet': 'SOL',
};

export function getLaunchpadChains() {
  return getLockerChains().map((c) => ({
    ...c,
    nativeSymbol: NATIVE_SYMBOLS[c.id] || 'ETH',
    // Direct token deployment from browser wallet works on all EVM chains without a pre-deployed factory
    tokenFactoryEnabled: c.family === 'evm',
  }));
}

export function getNativeSymbol(chainId) {
  return NATIVE_SYMBOLS[chainId] || 'ETH';
}

export function computeBuyQuote(launch, nativeInNum) {
  const nativeIn = Number(nativeInNum);
  if (!Number.isFinite(nativeIn) || nativeIn <= 0) {
    throw new Error('Enter a positive buy amount.');
  }
  const curve = launch.curve;
  if (!curve || !curve.enabled) {
    throw new Error('This token does not have an active bonding curve.');
  }
  if (curve.graduated) {
    throw new Error('Bonding curve has already graduated.');
  }

  const fee = nativeIn * 0.01;
  const netIn = nativeIn - fee;
  const x = Number(curve.virtualNativeReserve);
  const y = Number(curve.virtualTokenReserve);
  const realTokens = Number(curve.realTokenReserve);

  let tokensOut = (y * netIn) / (x + netIn);
  if (tokensOut > realTokens) tokensOut = realTokens;

  const spotBefore = x / y;
  const xAfter = x + netIn;
  const yAfter = y - tokensOut;
  const spotAfter = yAfter > 0 ? xAfter / yAfter : spotBefore;
  const priceImpactPct = spotBefore > 0 ? ((spotAfter - spotBefore) / spotBefore) * 100 : 0;

  return {
    side: 'buy',
    nativeIn,
    fee,
    netIn,
    tokensOut,
    spotBefore,
    spotAfter,
    priceImpactPct: Number(priceImpactPct.toFixed(2)),
  };
}

export function computeSellQuote(launch, tokensInNum) {
  const tokensIn = Number(tokensInNum);
  if (!Number.isFinite(tokensIn) || tokensIn <= 0) {
    throw new Error('Enter a positive token amount to sell.');
  }
  const curve = launch.curve;
  if (!curve || !curve.enabled) {
    throw new Error('This token does not have an active bonding curve.');
  }
  if (curve.graduated) {
    throw new Error('Bonding curve has already graduated.');
  }

  const x = Number(curve.virtualNativeReserve);
  const y = Number(curve.virtualTokenReserve);
  const realNative = Number(curve.realNativeReserve);

  let grossOut = (x * tokensIn) / (y + tokensIn);
  if (grossOut > realNative) grossOut = realNative;
  const fee = grossOut * 0.01;
  const nativeOut = Math.max(0, grossOut - fee);

  const spotBefore = x / y;
  const xAfter = x - grossOut;
  const yAfter = y + tokensIn;
  const spotAfter = yAfter > 0 ? xAfter / yAfter : spotBefore;
  const priceImpactPct = spotBefore > 0 ? ((spotBefore - spotAfter) / spotBefore) * 100 : 0;

  return {
    side: 'sell',
    tokensIn,
    grossOut,
    fee,
    nativeOut,
    spotBefore,
    spotAfter,
    priceImpactPct: Number(priceImpactPct.toFixed(2)),
  };
}

export async function verifyLaunchDeployment({ chainId, tokenAddress, curveAddress, txHash }) {
  const chain = findLockerChain(chainId);
  if (!chain) throw new Error(`Unsupported chain: ${chainId}`);

  if (chain.family === 'evm') {
    if (!/^0x[a-fA-F0-9]{40}$/.test(tokenAddress || '')) {
      throw new Error('Invalid EVM token contract address.');
    }
    const { result: code } = await rpcCallWithFallback(chain.rpcUrls, 'eth_getCode', [
      tokenAddress,
      'latest',
    ]);
    if (!code || code === '0x' || code === '0x0') {
      throw new Error(`No deployed contract found at ${tokenAddress} on ${chain.name}.`);
    }
    if (curveAddress) {
      const { result: curveCode } = await rpcCallWithFallback(chain.rpcUrls, 'eth_getCode', [
        curveAddress,
        'latest',
      ]);
      if (!curveCode || curveCode === '0x' || curveCode === '0x0') {
        throw new Error(`No bonding curve contract found at ${curveAddress} on ${chain.name}.`);
      }
    }
    if (txHash && /^0x[a-fA-F0-9]{64}$/.test(txHash)) {
      const { result: receipt } = await rpcCallWithFallback(
        chain.rpcUrls,
        'eth_getTransactionReceipt',
        [txHash]
      );
      if (receipt && receipt.status !== '0x1') {
        throw new Error('Deployment transaction reverted on-chain.');
      }
    }
  }
  return true;
}

export function createLaunchRecord(payload) {
  const chain = findLockerChain(payload.chainId);
  if (!chain) throw new Error(`Unsupported chain: ${payload.chainId}`);

  const totalSupply = Number(payload.totalSupply || 1000000);
  const virtualNative = Number(payload.virtualNativeReserve || 1.5);
  const graduationTarget = Number(payload.graduationTarget || 10);
  const hasCurve = Boolean(payload.withBondingCurve);
  const initialSpot = hasCurve ? virtualNative / totalSupply : 0;
  const now = new Date().toISOString();

  return {
    id: `${chain.id}:${(payload.tokenAddress || '').toLowerCase()}`,
    chainId: chain.id,
    chainName: chain.name,
    chainShortName: chain.shortName,
    family: chain.family,
    nativeSymbol: getNativeSymbol(chain.id),
    tokenAddress: payload.tokenAddress,
    curveAddress: payload.curveAddress || null,
    txHash: payload.txHash || null,
    creatorWallet: payload.creatorWallet,
    name: String(payload.name || '').trim(),
    symbol: String(payload.symbol || '').trim().toUpperCase(),
    description: String(payload.description || '').trim(),
    logoUrl: payload.logoUrl || '',
    decimals: Number(payload.decimals ?? 18),
    totalSupply,
    createdAt: now,
    verifiedOnChain: Boolean(payload.verifiedOnChain),
    explorerTokenUrl: `${chain.explorerAddressUrl}${payload.tokenAddress}`,
    explorerTxUrl: payload.txHash ? `${chain.explorerTxUrl}${payload.txHash}` : null,
    curve: {
      enabled: hasCurve,
      virtualNativeReserve: virtualNative,
      virtualTokenReserve: totalSupply,
      realNativeReserve: 0,
      realTokenReserve: totalSupply,
      graduationTarget,
      graduated: false,
      spotPriceNative: initialSpot,
      progressPct: 0,
    },
    stats: {
      volumeNative: 0,
      tradeCount: 0,
      holdersCount: 1,
      liquidityNative: hasCurve ? virtualNative : 0,
    },
    trades: [],
    priceHistory: hasCurve
      ? [{ time: now, priceNative: initialSpot, volumeNative: 0 }]
      : [],
  };
}

export function applyCurveTrade(launch, { trader, side, nativeAmount, tokenAmount, txHash }) {
  const quote =
    side === 'buy'
      ? computeBuyQuote(launch, nativeAmount)
      : computeSellQuote(launch, tokenAmount);

  const curve = { ...launch.curve };
  const stats = { ...launch.stats };
  const now = new Date().toISOString();

  let tradeNative = 0;
  let tradeTokens = 0;

  if (side === 'buy') {
    curve.virtualNativeReserve += quote.netIn;
    curve.realNativeReserve += quote.netIn;
    curve.virtualTokenReserve -= quote.tokensOut;
    curve.realTokenReserve -= quote.tokensOut;
    tradeNative = quote.nativeIn;
    tradeTokens = quote.tokensOut;
  } else {
    curve.virtualTokenReserve += quote.tokensIn;
    curve.realTokenReserve += quote.tokensIn;
    curve.virtualNativeReserve = Math.max(0.000001, curve.virtualNativeReserve - (quote.nativeOut + quote.fee));
    curve.realNativeReserve = Math.max(0, curve.realNativeReserve - (quote.nativeOut + quote.fee));
    tradeNative = quote.nativeOut;
    tradeTokens = quote.tokensIn;
  }

  curve.spotPriceNative =
    curve.virtualTokenReserve > 0
      ? curve.virtualNativeReserve / curve.virtualTokenReserve
      : curve.spotPriceNative;
  curve.progressPct =
    curve.graduationTarget > 0
      ? Math.min(100, Number(((curve.realNativeReserve / curve.graduationTarget) * 100).toFixed(2)))
      : 0;
  if (curve.graduationTarget > 0 && curve.realNativeReserve >= curve.graduationTarget) {
    curve.graduated = true;
  }

  stats.volumeNative = Number((stats.volumeNative + tradeNative).toFixed(6));
  stats.tradeCount += 1;
  stats.liquidityNative = Number((curve.virtualNativeReserve + curve.realNativeReserve).toFixed(6));

  const existingTraders = new Set((launch.trades || []).map((t) => t.trader?.toLowerCase()));
  if (trader && !existingTraders.has(trader.toLowerCase())) {
    stats.holdersCount += 1;
  }

  const tradeRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    side,
    trader,
    nativeAmount: Number(tradeNative.toFixed(6)),
    tokenAmount: Number(tradeTokens.toFixed(4)),
    feeNative: Number(quote.fee.toFixed(6)),
    priceNative: curve.spotPriceNative,
    txHash: txHash || null,
    timestamp: now,
  };

  return {
    ...launch,
    curve,
    stats,
    trades: [tradeRecord, ...(launch.trades || [])].slice(0, 100),
    priceHistory: [
      ...(launch.priceHistory || []),
      { time: now, priceNative: curve.spotPriceNative, volumeNative: tradeNative },
    ].slice(-120),
  };
}

export function queryLaunches(allLaunches, { query = '', chainId = 'all', status = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return allLaunches.filter((item) => {
    if (chainId !== 'all' && item.chainId !== chainId) return false;
    if (status === 'curve' && !item.curve?.enabled) return false;
    if (status === 'graduated' && !item.curve?.graduated) return false;
    if (q) {
      const hay = [item.name, item.symbol, item.tokenAddress, item.creatorWallet, item.chainName]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function buildCreatorProfile(allLaunches, walletAddress) {
  const addr = String(walletAddress || '').toLowerCase();
  const created = allLaunches.filter((l) => l.creatorWallet?.toLowerCase() === addr);
  const totalVolumeNative = created.reduce((acc, l) => acc + (l.stats?.volumeNative || 0), 0);
  const activeCurves = created.filter((l) => l.curve?.enabled && !l.curve?.graduated).length;
  const graduated = created.filter((l) => l.curve?.graduated).length;

  return {
    walletAddress,
    totalCreated: created.length,
    activeCurves,
    graduated,
    totalVolumeNative: Number(totalVolumeNative.toFixed(6)),
    tokens: created,
  };
}
