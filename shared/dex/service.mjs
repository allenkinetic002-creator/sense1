/**
 * Multi-Chain DEX Swap & Liquidity Discovery Engine.
 * - EVM: 0x Swap API v2 (when ZEROX_API_KEY is set) + ParaSwap v5/v6 public aggregator
 * - Solana: Jupiter Swap API v1 (lite-api.jup.ag)
 * - Pool Analytics: GeckoTerminal live DEX pools
 * - On-Chain Verification: Never marks a swap confirmed without RPC receipt verification
 */

import { rpcCallWithFallback } from '../locker/rpc.mjs';
import { findLockerChain } from '../locker/chains.mjs';

const EVM_NATIVE_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
const SOL_NATIVE_MINT = 'So11111111111111111111111111111111111111112';

export const DEX_CHAINS = [
  {
    id: 'ethereum',
    name: 'Ethereum',
    shortName: 'ETH',
    family: 'evm',
    chainIdNum: 1,
    chainIdHex: '0x1',
    geckoNetwork: 'eth',
    explorerTxUrl: 'https://etherscan.io/tx/',
    tokens: [
      { symbol: 'ETH', name: 'Ether', address: EVM_NATIVE_ADDRESS, decimals: 18, isNative: true },
      { symbol: 'USDC', name: 'USD Coin', address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6 },
      { symbol: 'USDT', name: 'Tether USD', address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', decimals: 6 },
      { symbol: 'WETH', name: 'Wrapped Ether', address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', decimals: 18 },
      { symbol: 'UNI', name: 'Uniswap', address: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', decimals: 18 },
    ],
  },
  {
    id: 'base',
    name: 'Base',
    shortName: 'BASE',
    family: 'evm',
    chainIdNum: 8453,
    chainIdHex: '0x2105',
    geckoNetwork: 'base',
    explorerTxUrl: 'https://basescan.org/tx/',
    tokens: [
      { symbol: 'ETH', name: 'Ether', address: EVM_NATIVE_ADDRESS, decimals: 18, isNative: true },
      { symbol: 'USDC', name: 'USD Coin', address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', decimals: 6 },
      { symbol: 'WETH', name: 'Wrapped Ether', address: '0x4200000000000000000000000000000000000006', decimals: 18 },
    ],
  },
  {
    id: 'bsc',
    name: 'BNB Smart Chain',
    shortName: 'BSC',
    family: 'evm',
    chainIdNum: 56,
    chainIdHex: '0x38',
    geckoNetwork: 'bsc',
    explorerTxUrl: 'https://bscscan.com/tx/',
    tokens: [
      { symbol: 'BNB', name: 'BNB', address: EVM_NATIVE_ADDRESS, decimals: 18, isNative: true },
      { symbol: 'USDT', name: 'Tether USD', address: '0x55d398326f99059fF775485246999027B3197955', decimals: 18 },
      { symbol: 'USDC', name: 'USD Coin', address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', decimals: 18 },
      { symbol: 'WBNB', name: 'Wrapped BNB', address: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', decimals: 18 },
    ],
  },
  {
    id: 'arbitrum',
    name: 'Arbitrum',
    shortName: 'ARB',
    family: 'evm',
    chainIdNum: 42161,
    chainIdHex: '0xa4b1',
    geckoNetwork: 'arbitrum',
    explorerTxUrl: 'https://arbiscan.io/tx/',
    tokens: [
      { symbol: 'ETH', name: 'Ether', address: EVM_NATIVE_ADDRESS, decimals: 18, isNative: true },
      { symbol: 'USDC', name: 'USD Coin', address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', decimals: 6 },
      { symbol: 'ARB', name: 'Arbitrum', address: '0x912CE59144191C1204E64559FE8253a0e49E6548', decimals: 18 },
    ],
  },
  {
    id: 'polygon',
    name: 'Polygon',
    shortName: 'POL',
    family: 'evm',
    chainIdNum: 137,
    chainIdHex: '0x89',
    geckoNetwork: 'polygon_pos',
    explorerTxUrl: 'https://polygonscan.com/tx/',
    tokens: [
      { symbol: 'POL', name: 'POL', address: EVM_NATIVE_ADDRESS, decimals: 18, isNative: true },
      { symbol: 'USDC', name: 'USD Coin', address: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', decimals: 6 },
      { symbol: 'USDT', name: 'Tether USD', address: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', decimals: 6 },
    ],
  },
  {
    id: 'solana',
    name: 'Solana',
    shortName: 'SOL',
    family: 'solana',
    chainIdNum: null,
    chainIdHex: null,
    geckoNetwork: 'solana',
    explorerTxUrl: 'https://solscan.io/tx/',
    tokens: [
      { symbol: 'SOL', name: 'Solana', address: SOL_NATIVE_MINT, decimals: 9, isNative: true },
      { symbol: 'USDC', name: 'USD Coin', address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 },
      { symbol: 'JUP', name: 'Jupiter', address: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', decimals: 6 },
      { symbol: 'BONK', name: 'Bonk', address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', decimals: 5 },
    ],
  },
];

export function findDexChain(chainId) {
  return DEX_CHAINS.find((c) => c.id === chainId) || null;
}

export function toBaseUnits(amountStr, decimals) {
  const clean = String(amountStr || '').trim();
  if (!/^\d+(\.\d+)?$/.test(clean) || Number(clean) <= 0) {
    throw new Error('Enter a valid positive swap amount.');
  }
  const [whole, frac = ''] = clean.split('.');
  const dec = Number(decimals ?? 18);
  const padded = frac.slice(0, dec).padEnd(dec, '0');
  return BigInt(whole + padded).toString();
}

export function fromBaseUnits(rawStr, decimals) {
  const dec = Number(decimals ?? 18);
  const s = BigInt(rawStr || '0').toString().padStart(dec + 1, '0');
  const whole = s.slice(0, s.length - dec) || '0';
  const frac = s.slice(s.length - dec).replace(/0+$/, '');
  return frac ? `${whole}.${frac.slice(0, 8)}` : whole;
}

export async function getDexQuote(
  { chainId, sellToken, buyToken, sellDecimals = 18, buyDecimals = 6, sellAmount, slippageBps = 50, takerAddress },
  fetchFn = globalThis.fetch
) {
  const chain = findDexChain(chainId);
  if (!chain) throw new Error(`Unsupported DEX chain: ${chainId}`);
  if (!sellToken || !buyToken || sellToken.toLowerCase() === buyToken.toLowerCase()) {
    throw new Error('Select two different tokens to swap.');
  }

  const sellAmountRaw = toBaseUnits(sellAmount, sellDecimals);

  if (chain.family === 'solana') {
    const url = `https://lite-api.jup.ag/swap/v1/quote?inputMint=${encodeURIComponent(
      sellToken
    )}&outputMint=${encodeURIComponent(buyToken)}&amount=${sellAmountRaw}&slippageBps=${Number(
      slippageBps || 50
    )}`;
    const res = await fetchFn(url);
    if (!res.ok) {
      throw new Error(`Jupiter quote failed (${res.status}): ${await res.text()}`);
    }
    const q = await res.json();
    const routeLabels = (q.routePlan || [])
      .map((r) => r.swapInfo?.label)
      .filter(Boolean)
      .join(' → ');
    return {
      provider: 'Jupiter Swap API v1',
      chainId: chain.id,
      family: 'solana',
      sellToken,
      buyToken,
      sellAmountRaw,
      buyAmountRaw: q.outAmount,
      buyAmountFormatted: fromBaseUnits(q.outAmount, buyDecimals),
      priceImpactPct: Number((Number(q.priceImpactPct || 0) * 100).toFixed(2)),
      estimatedGas: '5000 lamports (~0.000005 SOL)',
      gasUsd: null,
      allowanceTarget: null,
      routeSummary: routeLabels || 'Jupiter Best Route',
      rawQuote: q,
    };
  }

  // EVM: Try 0x Swap API v2 first if ZEROX_API_KEY is configured server-side
  const zeroExKey = typeof process !== 'undefined' ? process.env.ZEROX_API_KEY : null;
  if (zeroExKey && takerAddress) {
    try {
      const zUrl = `https://api.0x.org/swap/allowance-holder/quote?chainId=${chain.chainIdNum}&sellToken=${sellToken}&buyToken=${buyToken}&sellAmount=${sellAmountRaw}&taker=${takerAddress}&slippageBps=${Number(
        slippageBps || 50
      )}`;
      const zr = await fetchFn(zUrl, {
        headers: { '0x-api-key': zeroExKey, '0x-version': 'v2' },
      });
      if (zr.ok) {
        const z = await zr.json();
        return {
          provider: '0x Swap API v2',
          chainId: chain.id,
          family: 'evm',
          sellToken,
          buyToken,
          sellAmountRaw,
          buyAmountRaw: z.buyAmount,
          buyAmountFormatted: fromBaseUnits(z.buyAmount, buyDecimals),
          priceImpactPct: Number(z.totalNetworkFee ? 0.1 : 0),
          estimatedGas: z.transaction?.gas || '180000',
          gasUsd: null,
          allowanceTarget: z.issues?.allowance?.spender || '0x0000000000001fF3684f28c67538d4D072C22734',
          routeSummary: (z.route?.fills || []).map((f) => f.source).join(' + ') || '0x v2 Best Route',
          rawQuote: z,
        };
      }
    } catch {
      // Fall back to ParaSwap
    }
  }

  // EVM Public Aggregator: ParaSwap
  const pUrl = `https://api.paraswap.io/prices?srcToken=${encodeURIComponent(
    sellToken
  )}&destToken=${encodeURIComponent(
    buyToken
  )}&amount=${sellAmountRaw}&srcDecimals=${sellDecimals}&destDecimals=${buyDecimals}&side=SELL&network=${
    chain.chainIdNum
  }`;
  const pr = await fetchFn(pUrl);
  if (!pr.ok) {
    throw new Error(`ParaSwap quote failed (${pr.status}): ${await pr.text()}`);
  }
  const pj = await pr.json();
  const route = pj.priceRoute;
  if (!route?.destAmount) {
    throw new Error('No liquidity route found for this token pair.');
  }

  const srcUsd = Number(route.srcUSD || 0);
  const destUsd = Number(route.destUSD || 0);
  const impact = srcUsd > 0 && destUsd > 0 ? Math.max(0, ((srcUsd - destUsd) / srcUsd) * 100) : 0;
  const exchanges = (route.bestRoute || [])
    .flatMap((r) => (r.swaps || []).flatMap((s) => (s.swapExchanges || []).map((e) => e.exchange)))
    .filter(Boolean);

  return {
    provider: 'ParaSwap Aggregator',
    chainId: chain.id,
    family: 'evm',
    sellToken,
    buyToken,
    sellAmountRaw,
    buyAmountRaw: route.destAmount,
    buyAmountFormatted: fromBaseUnits(route.destAmount, buyDecimals),
    priceImpactPct: Number(impact.toFixed(2)),
    estimatedGas: route.gasCost || '180000',
    gasUsd: route.gasCostUSD ? Number(route.gasCostUSD).toFixed(2) : null,
    allowanceTarget: route.tokenTransferProxy || null,
    routeSummary: [...new Set(exchanges)].join(' → ') || 'ParaSwap Best Route',
    rawQuote: route,
  };
}

export async function buildDexSwapTx(
  { chainId, userAddress, quote, slippageBps = 50 },
  fetchFn = globalThis.fetch
) {
  const chain = findDexChain(chainId);
  if (!chain) throw new Error(`Unsupported DEX chain: ${chainId}`);
  if (!userAddress) throw new Error('Connect your wallet before building a swap transaction.');

  if (chain.family === 'solana') {
    const res = await fetchFn('https://lite-api.jup.ag/swap/v1/swap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quoteResponse: quote.rawQuote,
        userPublicKey: userAddress,
        wrapAndUnwrapSol: true,
      }),
    });
    if (!res.ok) {
      throw new Error(`Jupiter swap build failed (${res.status}): ${await res.text()}`);
    }
    const data = await res.json();
    return {
      family: 'solana',
      swapTransaction: data.swapTransaction,
      lastValidBlockHeight: data.lastValidBlockHeight,
    };
  }

  // 0x v2 already includes transaction in quote
  if (quote.provider === '0x Swap API v2' && quote.rawQuote?.transaction) {
    return {
      family: 'evm',
      tx: quote.rawQuote.transaction,
      allowanceTarget: quote.allowanceTarget,
    };
  }

  // ParaSwap transaction builder
  const body = {
    srcToken: quote.sellToken,
    destToken: quote.buyToken,
    srcAmount: quote.sellAmountRaw,
    slippage: Number(slippageBps || 50),
    priceRoute: quote.rawQuote,
    userAddress,
    partner: 'TokenVault',
  };
  const res = await fetchFn(
    `https://api.paraswap.io/transactions/${chain.chainIdNum}?ignoreChecks=true`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    throw new Error(`ParaSwap tx build failed (${res.status}): ${await res.text()}`);
  }
  const tx = await res.json();
  return {
    family: 'evm',
    tx: {
      to: tx.to,
      data: tx.data,
      value: tx.value || '0',
      gas: tx.gas,
    },
    allowanceTarget: quote.allowanceTarget,
  };
}

export async function verifyDexSwapTx({ chainId, txHash }, fetchFn = globalThis.fetch) {
  const chain = findLockerChain(chainId);
  if (!chain || !txHash) return { verified: false };
  try {
    if (chain.family === 'evm') {
      const { result: receipt } = await rpcCallWithFallback(
        chain.rpcUrls,
        'eth_getTransactionReceipt',
        [txHash],
        fetchFn
      );
      return {
        verified: Boolean(receipt && receipt.status === '0x1'),
        blockNumber: receipt?.blockNumber ? parseInt(receipt.blockNumber, 16) : null,
      };
    }
    const { result } = await rpcCallWithFallback(
      chain.rpcUrls,
      'getSignatureStatuses',
      [[txHash], { searchTransactionHistory: true }],
      fetchFn
    );
    const st = result?.value?.[0];
    return {
      verified: Boolean(st && !st.err),
      slot: st?.slot || null,
    };
  } catch {
    return { verified: false };
  }
}

export async function getDexPools(chainId = 'ethereum', fetchFn = globalThis.fetch) {
  const chain = findDexChain(chainId) || DEX_CHAINS[0];
  try {
    const res = await fetchFn(
      `https://api.geckoterminal.com/api/v2/networks/${chain.geckoNetwork}/trending_pools?page=1`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return [];
    const json = await res.json();
    return (json.data || []).slice(0, 12).map((p) => {
      const a = p.attributes || {};
      return {
        id: p.id,
        name: a.name || 'Pool',
        address: a.address,
        dex: p.relationships?.dex?.data?.id || 'DEX',
        tvlUsd: Number(a.reserve_in_usd || 0),
        volume24hUsd: Number(a.volume_usd?.h24 || 0),
        priceChange24h: Number(a.price_change_percentage?.h24 || 0),
        basePriceUsd: Number(a.base_token_price_usd || 0),
      };
    });
  } catch {
    return [];
  }
}
