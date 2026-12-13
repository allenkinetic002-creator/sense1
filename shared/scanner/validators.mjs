/**
 * Supported blockchain definitions and strict contract/mint address validators.
 */

export const CHAINS = {
  ethereum: {
    id: 'ethereum',
    name: 'Ethereum',
    shortName: 'ETH',
    family: 'evm',
    goplusChainId: '1',
    honeypotChainId: 1,
    llamaPrefix: 'ethereum',
    accentColor: '#2563EB',
    explorerUrl: 'https://etherscan.io/token/',
  },
  bsc: {
    id: 'bsc',
    name: 'BNB Chain',
    shortName: 'BSC',
    family: 'evm',
    goplusChainId: '56',
    honeypotChainId: 56,
    llamaPrefix: 'bsc',
    accentColor: '#FFD600',
    explorerUrl: 'https://bscscan.com/token/',
  },
  base: {
    id: 'base',
    name: 'Base',
    shortName: 'BASE',
    family: 'evm',
    goplusChainId: '8453',
    honeypotChainId: 8453,
    llamaPrefix: 'base',
    accentColor: '#2563EB',
    explorerUrl: 'https://basescan.org/token/',
  },
  arbitrum: {
    id: 'arbitrum',
    name: 'Arbitrum',
    shortName: 'ARB',
    family: 'evm',
    goplusChainId: '42161',
    honeypotChainId: null,
    llamaPrefix: 'arbitrum',
    accentColor: '#FF7A00',
    explorerUrl: 'https://arbiscan.io/token/',
  },
  polygon: {
    id: 'polygon',
    name: 'Polygon',
    shortName: 'POL',
    family: 'evm',
    goplusChainId: '137',
    honeypotChainId: null,
    llamaPrefix: 'polygon',
    accentColor: '#FF4D8D',
    explorerUrl: 'https://polygonscan.com/token/',
  },
  solana: {
    id: 'solana',
    name: 'Solana',
    shortName: 'SOL',
    family: 'solana',
    goplusChainId: null,
    honeypotChainId: null,
    llamaPrefix: 'solana',
    accentColor: '#FF4D8D',
    explorerUrl: 'https://solscan.io/token/',
  },
};

const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const SOLANA_MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Validate a blockchain ID and token address pair.
 * @param {string} chainId
 * @param {string} rawAddress
 * @returns {{ valid: boolean, chain?: object, address?: string, error?: string }}
 */
export function validateTokenInput(chainId, rawAddress) {
  const chain = CHAINS[chainId];
  if (!chain) {
    return { valid: false, error: `Unsupported blockchain: "${chainId}".` };
  }

  const address = typeof rawAddress === 'string' ? rawAddress.trim() : '';
  if (!address) {
    return { valid: false, error: 'Please enter a token contract or mint address.' };
  }

  if (chain.family === 'evm') {
    if (!EVM_ADDRESS_RE.test(address)) {
      return {
        valid: false,
        error: `Invalid ${chain.name} address. Expected a 42-character 0x... hex contract address.`,
      };
    }
    return { valid: true, chain, address: address.toLowerCase() };
  }

  if (chain.family === 'solana') {
    if (!SOLANA_MINT_RE.test(address)) {
      return {
        valid: false,
        error: 'Invalid Solana mint address. Expected a 32-44 character Base58 address.',
      };
    }
    return { valid: true, chain, address };
  }

  return { valid: false, error: 'Unsupported blockchain family.' };
}
