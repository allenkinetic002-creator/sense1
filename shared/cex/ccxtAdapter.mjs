/**
 * External Exchange Connectivity Adapter (CCXT + REST fallback).
 * Keeps all API keys and signing secrets strictly server-side.
 * Falls back cleanly to public REST endpoints inside Forge's nodejs22.x sandbox
 * so the Forge Lambda bundle stays lightweight.
 */

export async function fetchExternalTicker(pair = 'BTC/USDT', fetchFn = globalThis.fetch) {
  const cleanPair = String(pair || 'BTC/USDT').toUpperCase();
  const binanceSymbol = cleanPair.replace('/', '');

  // Try CCXT when running in full Node.js backend (server/local-server.mjs)
  // Use dynamic specifier so Atlassian Forge bundler does not bundle 80MB+ ccxt into Lambda
  try {
    const isForge = typeof process !== 'undefined' && Boolean(process.env?.FORGE_APP_ID);
    if (!isForge) {
      const pkg = ['cc', 'xt'].join('');
      const ccxtMod = await import(pkg);
      const ccxt = ccxtMod.default || ccxtMod;
    const apiKey = typeof process !== 'undefined' ? process.env.CEX_EXTERNAL_API_KEY : undefined;
    const secret = typeof process !== 'undefined' ? process.env.CEX_EXTERNAL_SECRET : undefined;
    const exchange = new ccxt.binance({
      enableRateLimit: true,
      ...(apiKey && secret ? { apiKey, secret } : {}),
    });
    const t = await exchange.fetchTicker(cleanPair);
      return {
        provider: 'ccxt:binance',
        pair: cleanPair,
        last: Number(t.last || 0),
        bid: Number(t.bid || 0),
        ask: Number(t.ask || 0),
        high24h: Number(t.high || 0),
        low24h: Number(t.low || 0),
        volume24h: Number(t.baseVolume || 0),
        changePct24h: Number(t.percentage || 0),
        timestamp: t.datetime || new Date().toISOString(),
      };
    }
  } catch {
    // Fallback to public Binance REST API (works inside Atlassian Forge sandbox too)
  }

  try {
    const res = await fetchFn(
      `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(binanceSymbol)}`
    );
    if (res.ok) {
      const j = await res.json();
      return {
        provider: 'binance-rest',
        pair: cleanPair,
        last: Number(j.lastPrice || 0),
        bid: Number(j.bidPrice || 0),
        ask: Number(j.askPrice || 0),
        high24h: Number(j.highPrice || 0),
        low24h: Number(j.lowPrice || 0),
        volume24h: Number(j.volume || 0),
        changePct24h: Number(j.priceChangePercent || 0),
        timestamp: new Date().toISOString(),
      };
    }
  } catch {
    // ignore
  }

  return {
    provider: 'unavailable',
    pair: cleanPair,
    last: null,
    bid: null,
    ask: null,
    high24h: null,
    low24h: null,
    volume24h: null,
    changePct24h: null,
    timestamp: new Date().toISOString(),
  };
}
