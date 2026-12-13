import { createFinding, FINDING_STATUS, SEVERITY } from '../normalizer.mjs';

const PROVIDER_NAME = 'DeFiLlama';

/**
 * Query DeFiLlama Coins API for token price, symbol, and market confidence.
 */
export async function scanWithDefiLlama({ chain, address, fetchFn }) {
  const timestamp = new Date().toISOString();
  const coinKey = `${chain.llamaPrefix}:${address}`;
  const url = `https://coins.llama.fi/prices/current/${encodeURIComponent(coinKey)}`;

  try {
    const res = await fetchFn(url, { headers: { Accept: 'application/json' } });
    if (res.status === 429) throw new Error('Rate limit exceeded (HTTP 429)');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const json = await res.json();
    const coin = json?.coins?.[coinKey];

    if (!coin) {
      return {
        provider: PROVIDER_NAME,
        role: 'market',
        status: 'unavailable',
        message: 'No DeFiLlama price feed found for this token.',
        findings: [
          createFinding({
            id: 'defillama-unavailable',
            category: 'market',
            severity: SEVERITY.UNKNOWN,
            status: FINDING_STATUS.UNAVAILABLE,
            title: 'No DeFiLlama Price Feed',
            description: 'Token does not currently have an active DeFiLlama market price feed.',
            provider: PROVIDER_NAME,
            timestamp,
          }),
        ],
        market: null,
        tokenMeta: {},
      };
    }

    return {
      provider: PROVIDER_NAME,
      role: 'market',
      status: 'completed',
      message: `Price $${Number(coin.price).toPrecision(4)} (confidence ${coin.confidence ?? 'N/A'}).`,
      findings: [
        createFinding({
          id: 'defillama-market',
          category: 'market',
          severity: SEVERITY.INFO,
          status: FINDING_STATUS.PASS,
          title: 'DeFiLlama Market Feed Active',
          description: `Current price: $${coin.price} USD (confidence: ${coin.confidence ?? 'N/A'}).`,
          evidence: {
            priceUsd: coin.price,
            symbol: coin.symbol,
            decimals: coin.decimals,
            confidence: coin.confidence,
            feedTimestamp: coin.timestamp,
          },
          provider: PROVIDER_NAME,
          timestamp,
        }),
      ],
      market: {
        priceUsd: coin.price,
        symbol: coin.symbol || null,
        decimals: coin.decimals ?? null,
        confidence: coin.confidence ?? null,
      },
      tokenMeta: {
        symbol: coin.symbol || null,
        decimals: coin.decimals ?? null,
      },
    };
  } catch (err) {
    return {
      provider: PROVIDER_NAME,
      role: 'market',
      status: 'failed',
      message: err.message || 'DeFiLlama request failed',
      findings: [
        createFinding({
          id: 'defillama-failed',
          category: 'market',
          severity: SEVERITY.UNKNOWN,
          status: FINDING_STATUS.FAILED,
          title: 'DeFiLlama Lookup Failed',
          description: `Unable to fetch market price: ${err.message}`,
          provider: PROVIDER_NAME,
          timestamp,
        }),
      ],
      market: null,
      tokenMeta: {},
    };
  }
}
