/**
 * Modular multi-chain registry for the TokenVault Locker & Public Lock Explorer.
 * Only networks with a configured/deployed lockerContractAddress have lockingEnabled = true.
 */

function env(key, fallback = null) {
  if (typeof process !== 'undefined' && process.env && process.env[key]) {
    return process.env[key];
  }
  return fallback;
}

export const LOCKER_CHAINS = [
  {
    id: 'sepolia',
    scannerChainId: 'ethereum',
    name: 'Ethereum Sepolia (Testnet)',
    shortName: 'SEP',
    family: 'evm',
    chainIdNum: 11155111,
    chainIdHex: '0xaa36a7',
    isTestnet: true,
    rpcUrls: [
      env('RPC_SEPOLIA', 'https://ethereum-sepolia-rpc.publicnode.com'),
      'https://rpc.sepolia.org',
    ],
    explorerTxUrl: 'https://sepolia.etherscan.io/tx/',
    explorerAddressUrl: 'https://sepolia.etherscan.io/address/',
    contractEnvKey: 'LOCKER_CONTRACT_SEPOLIA',
    lockerContractAddress: env('LOCKER_CONTRACT_SEPOLIA', null),
  },
  {
    id: 'base-sepolia',
    scannerChainId: 'base',
    name: 'Base Sepolia (Testnet)',
    shortName: 'BASE-SEP',
    family: 'evm',
    chainIdNum: 84532,
    chainIdHex: '0x14a34',
    isTestnet: true,
    rpcUrls: [
      env('RPC_BASE_SEPOLIA', 'https://sepolia.base.org'),
      'https://base-sepolia-rpc.publicnode.com',
    ],
    explorerTxUrl: 'https://sepolia.basescan.org/tx/',
    explorerAddressUrl: 'https://sepolia.basescan.org/address/',
    contractEnvKey: 'LOCKER_CONTRACT_BASE_SEPOLIA',
    lockerContractAddress: env('LOCKER_CONTRACT_BASE_SEPOLIA', null),
  },
  {
    id: 'ethereum',
    scannerChainId: 'ethereum',
    name: 'Ethereum',
    shortName: 'ETH',
    family: 'evm',
    chainIdNum: 1,
    chainIdHex: '0x1',
    isTestnet: false,
    rpcUrls: [
      env('RPC_ETHEREUM', 'https://ethereum-rpc.publicnode.com'),
      'https://eth.llamarpc.com',
    ],
    explorerTxUrl: 'https://etherscan.io/tx/',
    explorerAddressUrl: 'https://etherscan.io/address/',
    contractEnvKey: 'LOCKER_CONTRACT_ETHEREUM',
    lockerContractAddress: env('LOCKER_CONTRACT_ETHEREUM', null),
  },
  {
    id: 'bsc',
    scannerChainId: 'bsc',
    name: 'BNB Smart Chain',
    shortName: 'BSC',
    family: 'evm',
    chainIdNum: 56,
    chainIdHex: '0x38',
    isTestnet: false,
    rpcUrls: [
      env('RPC_BSC', 'https://bsc-rpc.publicnode.com'),
      'https://bsc-dataseed.binance.org',
    ],
    explorerTxUrl: 'https://bscscan.com/tx/',
    explorerAddressUrl: 'https://bscscan.com/address/',
    contractEnvKey: 'LOCKER_CONTRACT_BSC',
    lockerContractAddress: env('LOCKER_CONTRACT_BSC', null),
  },
  {
    id: 'base',
    scannerChainId: 'base',
    name: 'Base',
    shortName: 'BASE',
    family: 'evm',
    chainIdNum: 8453,
    chainIdHex: '0x2105',
    isTestnet: false,
    rpcUrls: [
      env('RPC_BASE', 'https://base-rpc.publicnode.com'),
      'https://mainnet.base.org',
    ],
    explorerTxUrl: 'https://basescan.org/tx/',
    explorerAddressUrl: 'https://basescan.org/address/',
    contractEnvKey: 'LOCKER_CONTRACT_BASE',
    lockerContractAddress: env('LOCKER_CONTRACT_BASE', null),
  },
  {
    id: 'arbitrum',
    scannerChainId: 'arbitrum',
    name: 'Arbitrum',
    shortName: 'ARB',
    family: 'evm',
    chainIdNum: 42161,
    chainIdHex: '0xa4b1',
    isTestnet: false,
    rpcUrls: [
      env('RPC_ARBITRUM', 'https://arbitrum-one-rpc.publicnode.com'),
      'https://arb1.arbitrum.io/rpc',
    ],
    explorerTxUrl: 'https://arbiscan.io/tx/',
    explorerAddressUrl: 'https://arbiscan.io/address/',
    contractEnvKey: 'LOCKER_CONTRACT_ARBITRUM',
    lockerContractAddress: env('LOCKER_CONTRACT_ARBITRUM', null),
  },
  {
    id: 'polygon',
    scannerChainId: 'polygon',
    name: 'Polygon',
    shortName: 'POL',
    family: 'evm',
    chainIdNum: 137,
    chainIdHex: '0x89',
    isTestnet: false,
    rpcUrls: [
      env('RPC_POLYGON', 'https://polygon-bor-rpc.publicnode.com'),
      'https://polygon-rpc.com',
    ],
    explorerTxUrl: 'https://polygonscan.com/tx/',
    explorerAddressUrl: 'https://polygonscan.com/address/',
    contractEnvKey: 'LOCKER_CONTRACT_POLYGON',
    lockerContractAddress: env('LOCKER_CONTRACT_POLYGON', null),
  },
  {
    id: 'avalanche',
    scannerChainId: 'avalanche',
    name: 'Avalanche',
    shortName: 'AVAX',
    family: 'evm',
    chainIdNum: 43114,
    chainIdHex: '0xa86a',
    isTestnet: false,
    rpcUrls: [
      env('RPC_AVALANCHE', 'https://avalanche-c-chain-rpc.publicnode.com'),
      'https://api.avax.network/ext/bc/C/rpc',
    ],
    explorerTxUrl: 'https://snowtrace.io/tx/',
    explorerAddressUrl: 'https://snowtrace.io/address/',
    contractEnvKey: 'LOCKER_CONTRACT_AVALANCHE',
    lockerContractAddress: env('LOCKER_CONTRACT_AVALANCHE', null),
  },
  {
    id: 'optimism',
    scannerChainId: 'optimism',
    name: 'Optimism',
    shortName: 'OP',
    family: 'evm',
    chainIdNum: 10,
    chainIdHex: '0xa',
    isTestnet: false,
    rpcUrls: [
      env('RPC_OPTIMISM', 'https://optimism-rpc.publicnode.com'),
      'https://mainnet.optimism.io',
    ],
    explorerTxUrl: 'https://optimistic.etherscan.io/tx/',
    explorerAddressUrl: 'https://optimistic.etherscan.io/address/',
    contractEnvKey: 'LOCKER_CONTRACT_OPTIMISM',
    lockerContractAddress: env('LOCKER_CONTRACT_OPTIMISM', null),
  },
  {
    id: 'solana-devnet',
    scannerChainId: 'solana',
    name: 'Solana Devnet (Testnet)',
    shortName: 'SOL-DEV',
    family: 'solana',
    chainIdNum: null,
    chainIdHex: null,
    isTestnet: true,
    rpcUrls: [env('RPC_SOLANA_DEVNET', 'https://api.devnet.solana.com')],
    explorerTxUrl: 'https://solscan.io/tx/',
    explorerAddressUrl: 'https://solscan.io/account/',
    contractEnvKey: 'LOCKER_PROGRAM_SOLANA_DEVNET',
    lockerContractAddress: env('LOCKER_PROGRAM_SOLANA_DEVNET', null),
  },
  {
    id: 'solana',
    scannerChainId: 'solana',
    name: 'Solana',
    shortName: 'SOL',
    family: 'solana',
    chainIdNum: null,
    chainIdHex: null,
    isTestnet: false,
    rpcUrls: [env('RPC_SOLANA', 'https://api.mainnet-beta.solana.com')],
    explorerTxUrl: 'https://solscan.io/tx/',
    explorerAddressUrl: 'https://solscan.io/account/',
    contractEnvKey: 'LOCKER_PROGRAM_SOLANA',
    lockerContractAddress: env('LOCKER_PROGRAM_SOLANA', null),
  },
];

export function getLockerChains() {
  return LOCKER_CHAINS.map((c) => {
    const dynamicAddr = env(c.contractEnvKey, c.lockerContractAddress);
    return {
      ...c,
      lockerContractAddress: dynamicAddr,
      lockingEnabled: Boolean(dynamicAddr),
    };
  });
}

export function findLockerChain(chainId) {
  const found = LOCKER_CHAINS.find((c) => c.id === chainId);
  if (!found) return null;
  const dynamicAddr = env(found.contractEnvKey, found.lockerContractAddress);
  return {
    ...found,
    lockerContractAddress: dynamicAddr,
    lockingEnabled: Boolean(dynamicAddr),
  };
}
