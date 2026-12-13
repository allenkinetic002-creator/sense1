/**
 * Multi-chain network registry mapping Explorer providers (CoinGecko, DEX Screener, GeckoTerminal)
 * to our Security Scanner chains.
 */

export const EXPLORER_NETWORKS = [
  {
    id: 'ethereum',
    name: 'Ethereum',
    shortName: 'ETH',
    family: 'evm',
    accentColor: '#2563EB',
    coingeckoPlatform: 'ethereum',
    geckoTerminalId: 'eth',
    dexScreenerId: 'ethereum',
    scannerSupported: true,
  },
  {
    id: 'bsc',
    name: 'BNB Smart Chain',
    shortName: 'BSC',
    family: 'evm',
    accentColor: '#FFD600',
    coingeckoPlatform: 'binance-smart-chain',
    geckoTerminalId: 'bsc',
    dexScreenerId: 'bsc',
    scannerSupported: true,
  },
  {
    id: 'solana',
    name: 'Solana',
    shortName: 'SOL',
    family: 'solana',
    accentColor: '#FF4D8D',
    coingeckoPlatform: 'solana',
    geckoTerminalId: 'solana',
    dexScreenerId: 'solana',
    scannerSupported: true,
  },
  {
    id: 'base',
    name: 'Base',
    shortName: 'BASE',
    family: 'evm',
    accentColor: '#2563EB',
    coingeckoPlatform: 'base',
    geckoTerminalId: 'base',
    dexScreenerId: 'base',
    scannerSupported: true,
  },
  {
    id: 'arbitrum',
    name: 'Arbitrum',
    shortName: 'ARB',
    family: 'evm',
    accentColor: '#FF7A00',
    coingeckoPlatform: 'arbitrum-one',
    geckoTerminalId: 'arbitrum',
    dexScreenerId: 'arbitrum',
    scannerSupported: true,
  },
  {
    id: 'polygon',
    name: 'Polygon',
    shortName: 'POL',
    family: 'evm',
    accentColor: '#FF4D8D',
    coingeckoPlatform: 'polygon-pos',
    geckoTerminalId: 'polygon_pos',
    dexScreenerId: 'polygon',
    scannerSupported: true,
  },
  {
    id: 'avalanche',
    name: 'Avalanche',
    shortName: 'AVAX',
    family: 'evm',
    accentColor: '#FF4D8D',
    coingeckoPlatform: 'avalanche',
    geckoTerminalId: 'avax',
    dexScreenerId: 'avalanche',
    scannerSupported: false,
  },
];

export function findNetworkById(id) {
  return EXPLORER_NETWORKS.find((n) => n.id === id) || null;
}

export function findNetworkByProviderId(providerKey, value) {
  if (!value) return null;
  return EXPLORER_NETWORKS.find((n) => n[providerKey] === value) || null;
}
