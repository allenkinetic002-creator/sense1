import { validateTokenInput } from './validators.mjs';
import { summarizeAssessment } from './normalizer.mjs';
import { scanWithGoPlus } from './providers/goplus.mjs';
import { scanWithHoneypot } from './providers/honeypot.mjs';
import { scanWithRugCheck } from './providers/rugcheck.mjs';
import { scanWithDefiLlama } from './providers/defillama.mjs';

const MEMORY_CACHE = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Run a unified multi-provider security scan for a given blockchain & address.
 * @param {object} params
 * @param {string} params.chainId
 * @param {string} params.address
 * @param {Function} params.fetchFn
 * @param {boolean} [params.forceRefresh]
 */
export async function runSecurityScan({ chainId, address, fetchFn = globalThis.fetch, forceRefresh = false }) {
  const validation = validateTokenInput(chainId, address);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const { chain, address: normalizedAddress } = validation;
  const cacheKey = `${chain.id}:${normalizedAddress}`;

  if (!forceRefresh && MEMORY_CACHE.has(cacheKey)) {
    const cached = MEMORY_CACHE.get(cacheKey);
    if (Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      return { ...cached.report, fromCache: true };
    }
  }

  const startedAt = new Date().toISOString();

  // Route strictly by blockchain family (never run EVM-only scanners on Solana)
  const providerCalls =
    chain.family === 'evm'
      ? [
          scanWithGoPlus({ chain, address: normalizedAddress, fetchFn }),
          scanWithHoneypot({ chain, address: normalizedAddress, fetchFn }),
          scanWithDefiLlama({ chain, address: normalizedAddress, fetchFn }),
        ]
      : [
          scanWithRugCheck({ chain, address: normalizedAddress, fetchFn }),
          scanWithDefiLlama({ chain, address: normalizedAddress, fetchFn }),
        ];

  const results = await Promise.all(providerCalls);

  const findings = results.flatMap((r) => r.findings || []);
  const providerStatuses = results.map((r) => ({
    provider: r.provider,
    role: r.role,
    status: r.status,
    message: r.message,
  }));

  const mergedMeta = results.reduce(
    (acc, r) => ({
      name: acc.name || r.tokenMeta?.name || null,
      symbol: acc.symbol || r.tokenMeta?.symbol || null,
      decimals: acc.decimals ?? r.tokenMeta?.decimals ?? null,
      totalSupply: acc.totalSupply || r.tokenMeta?.totalSupply || null,
    }),
    { name: null, symbol: null, decimals: null, totalSupply: null }
  );

  const liquidity = results.find((r) => r.liquidity)?.liquidity || null;
  const holders = results.find((r) => r.holders)?.holders || null;
  const market = results.find((r) => r.market)?.market || null;
  const assessment = summarizeAssessment(findings, providerStatuses);

  const report = {
    id: `${chain.id}:${normalizedAddress}:${Date.now()}`,
    chain: {
      id: chain.id,
      name: chain.name,
      shortName: chain.shortName,
      family: chain.family,
      explorerUrl: `${chain.explorerUrl}${normalizedAddress}`,
    },
    address: normalizedAddress,
    token: {
      name: mergedMeta.name || 'Unknown Token',
      symbol: mergedMeta.symbol || 'TOKEN',
      decimals: mergedMeta.decimals,
      totalSupply: mergedMeta.totalSupply,
    },
    assessment,
    providerStatuses,
    findings,
    liquidity,
    holders,
    market,
    scannedAt: startedAt,
    completedAt: new Date().toISOString(),
    fromCache: false,
  };

  MEMORY_CACHE.set(cacheKey, { cachedAt: Date.now(), report });
  return report;
}
