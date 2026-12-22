/**
 * Non-custodial browser wallet connector (EVM EIP-1193 & Solana).
 * Never requests or stores private keys or seed phrases.
 */

// Verified keccak256 4-byte selectors:
// approve(address,uint256) -> 0x095ea7b3
// lockTokens(address,uint256,uint256) -> 0xa25983e5
// lockTokensPermanent(address,uint256) -> 0x72f10bb9
const SEL_APPROVE = '0x095ea7b3';
const SEL_ALLOWANCE = '0xdd62ed3e';
const SEL_TRANSFER = '0xa9059cbb';
const SEL_LOCK_TIMED = '0xa25983e5';
const SEL_LOCK_PERMANENT = '0x72f10bb9';
const SEL_CURVE_BUY = '0xd96a094a';
const SEL_CURVE_SELL = '0xd79875eb';

function padHex(hexNoPrefix, bytes = 32) {
  return hexNoPrefix.padStart(bytes * 2, '0');
}

function encodeAddress(addr) {
  return padHex(addr.toLowerCase().replace(/^0x/, ''));
}

function encodeUint(valBigInt) {
  return padHex(BigInt(valBigInt).toString(16));
}

function encodeUtf8Bytes(str) {
  const bytes = new TextEncoder().encode(String(str || ''));
  const lenHex = encodeUint(bytes.length);
  const dataHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const padLen = Math.ceil(bytes.length / 32) * 32;
  return lenHex + dataHex.padEnd(padLen * 2, '0');
}

function encodeTokenConstructorArgs({
  name,
  symbol,
  decimals,
  totalSupplyRaw,
  recipient,
  creator,
  description,
  logoUri,
}) {
  const s1 = encodeUtf8Bytes(name);
  const s2 = encodeUtf8Bytes(symbol);
  const s3 = encodeUtf8Bytes(description);
  const s4 = encodeUtf8Bytes(logoUri);

  // 8 head slots * 32 bytes = 256 bytes
  const offset1 = 8 * 32;
  const offset2 = offset1 + s1.length / 2;
  const offset3 = offset2 + s2.length / 2;
  const offset4 = offset3 + s3.length / 2;

  return (
    encodeUint(offset1) +
    encodeUint(offset2) +
    encodeUint(decimals) +
    encodeUint(totalSupplyRaw) +
    encodeAddress(recipient) +
    encodeAddress(creator) +
    encodeUint(offset3) +
    encodeUint(offset4) +
    s1 +
    s2 +
    s3 +
    s4
  );
}

export async function deployTokenWithEvmWallet({
  owner,
  bytecode,
  name,
  symbol,
  decimals,
  totalSupplyRaw,
  recipient,
  description,
  logoUri,
}) {
  if (!window.ethereum) throw new Error('EVM wallet not connected.');
  const encodedArgs = encodeTokenConstructorArgs({
    name,
    symbol,
    decimals,
    totalSupplyRaw,
    recipient: recipient || owner,
    creator: owner,
    description,
    logoUri,
  });
  const txHash = await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [{ from: owner, data: bytecode + encodedArgs }],
  });
  const receipt = await waitForEvmReceipt(txHash);
  if (!receipt.contractAddress) {
    throw new Error('Token deployed but contractAddress missing from receipt.');
  }
  return { txHash, tokenAddress: receipt.contractAddress };
}

export async function deployBondingCurveWithEvmWallet({
  owner,
  curveBytecode,
  tokenAddress,
  virtualNativeRaw,
  totalSupplyRaw,
  graduationTargetRaw,
}) {
  if (!window.ethereum) throw new Error('EVM wallet not connected.');
  const args =
    encodeAddress(tokenAddress) +
    encodeAddress(owner) +
    encodeAddress(owner) +
    encodeUint(virtualNativeRaw) +
    encodeUint(totalSupplyRaw) +
    encodeUint(graduationTargetRaw);

  const txHash = await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [{ from: owner, data: curveBytecode + args }],
  });
  const receipt = await waitForEvmReceipt(txHash);
  if (!receipt.contractAddress) {
    throw new Error('Curve deployed but contractAddress missing from receipt.');
  }
  // Transfer totalSupplyRaw tokens from owner to curveAddress
  const transferData = `${SEL_TRANSFER}${encodeAddress(receipt.contractAddress)}${encodeUint(totalSupplyRaw)}`;
  const transferTx = await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [{ from: owner, to: tokenAddress, data: transferData }],
  });
  await waitForEvmReceipt(transferTx);
  return { txHash, curveAddress: receipt.contractAddress, transferTx };
}

export async function sendCurveBuyTx({ owner, curveAddress, nativeWei, minTokensOut = 1n }) {
  const data = `${SEL_CURVE_BUY}${encodeUint(minTokensOut)}`;
  const valueHex = '0x' + BigInt(nativeWei).toString(16);
  const txHash = await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [{ from: owner, to: curveAddress, value: valueHex, data }],
  });
  await waitForEvmReceipt(txHash);
  return txHash;
}

export async function sendCurveSellTx({
  owner,
  tokenAddress,
  curveAddress,
  tokensInRaw,
  minNativeOut = 1n,
}) {
  await sendErc20Approve({ owner, tokenAddress, spender: curveAddress, amountRaw: tokensInRaw });
  const data = `${SEL_CURVE_SELL}${encodeUint(tokensInRaw)}${encodeUint(minNativeOut)}`;
  const txHash = await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [{ from: owner, to: curveAddress, data }],
  });
  await waitForEvmReceipt(txHash);
  return txHash;
}

export async function checkErc20Allowance({ owner, tokenAddress, spender }) {
  if (!window.ethereum || !owner || !tokenAddress || !spender) return 0n;
  try {
    const data = `${SEL_ALLOWANCE}${encodeAddress(owner)}${encodeAddress(spender)}`;
    const hex = await window.ethereum.request({
      method: 'eth_call',
      params: [{ to: tokenAddress, data }, 'latest'],
    });
    if (!hex || hex === '0x' || !/^0x[0-9a-fA-F]+$/.test(hex)) return 0n;
    return BigInt(hex);
  } catch {
    // Fall back to 0n so the caller proceeds to prompt an approval tx
    return 0n;
  }
}

export async function sendEvmSwapTx({ owner, tx }) {
  if (!window.ethereum) throw new Error('EVM wallet not connected.');
  const valueHex = '0x' + BigInt(tx.value || '0').toString(16);
  const txHash = await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [
      {
        from: owner,
        to: tx.to,
        data: tx.data,
        value: valueHex,
      },
    ],
  });
  await waitForEvmReceipt(txHash);
  return txHash;
}

export async function signAndSendSolanaBase64Tx({ base64Tx }) {
  const provider =
    typeof window !== 'undefined' ? window.solana || window.phantom?.solana : null;
  if (!provider) throw new Error('No Solana wallet detected.');
  const bytes = Uint8Array.from(atob(base64Tx), (c) => c.charCodeAt(0));
  if (typeof provider.signAndSendTransaction === 'function') {
    const res = await provider.signAndSendTransaction({ serialize: () => bytes });
    return res.signature || res;
  }
  throw new Error('Connected Solana wallet does not support VersionedTransaction signing.');
}

export function parseUnitsToBigInt(amountStr, decimals) {
  const clean = String(amountStr || '').trim();
  if (!/^\d+(\.\d+)?$/.test(clean)) {
    throw new Error('Enter a valid positive token amount.');
  }
  const [whole, frac = ''] = clean.split('.');
  const dec = Number(decimals || 0);
  const paddedFrac = frac.slice(0, dec).padEnd(dec, '0');
  return BigInt(whole + paddedFrac);
}

export async function connectEvmWallet() {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('No EVM wallet detected. Install MetaMask, Rabby, or Coinbase Wallet.');
  }
  const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
  const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
  if (!accounts || accounts.length === 0) {
    throw new Error('Wallet connection rejected.');
  }
  return { family: 'evm', address: accounts[0], chainIdHex };
}

export async function connectSolanaWallet() {
  const provider =
    typeof window !== 'undefined' ? window.solana || window.phantom?.solana : null;
  if (!provider) {
    throw new Error('No Solana wallet detected. Install Phantom or Solflare.');
  }
  const resp = await provider.connect();
  return { family: 'solana', address: resp.publicKey.toString(), chainIdHex: null };
}

const CHAIN_NATIVE_CURRENCIES = {
  '0x1': { name: 'Ether', symbol: 'ETH', decimals: 18 },
  '0xaa36a7': { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
  '0x14a34': { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
  '0x2105': { name: 'Ether', symbol: 'ETH', decimals: 18 },
  '0xa4b1': { name: 'Ether', symbol: 'ETH', decimals: 18 },
  '0xa': { name: 'Ether', symbol: 'ETH', decimals: 18 },
  '0x38': { name: 'BNB', symbol: 'BNB', decimals: 18 },
  '0x89': { name: 'POL', symbol: 'POL', decimals: 18 },
  '0xa86a': { name: 'Avalanche', symbol: 'AVAX', decimals: 18 },
};

export async function ensureEvmChain(chainIdHex, chainMeta = null) {
  if (!window.ethereum) throw new Error('EVM wallet not connected.');
  const current = await window.ethereum.request({ method: 'eth_chainId' });
  if (current?.toLowerCase() === chainIdHex?.toLowerCase()) return;
  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: chainIdHex }],
    });
  } catch (err) {
    if (err?.code === 4902 && chainMeta?.rpcUrls?.length) {
      const explorerBase = chainMeta.explorerTxUrl
        ? chainMeta.explorerTxUrl.replace(/\/tx\/?$/, '')
        : undefined;
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: chainIdHex,
            chainName: chainMeta.name,
            nativeCurrency: CHAIN_NATIVE_CURRENCIES[chainIdHex.toLowerCase()] || {
              name: 'ETH',
              symbol: 'ETH',
              decimals: 18,
            },
            rpcUrls: chainMeta.rpcUrls,
            ...(explorerBase ? { blockExplorerUrls: [explorerBase] } : {}),
          },
        ],
      });
      return;
    }
    throw err;
  }
}

export async function sendErc20Approve({ owner, tokenAddress, spender, amountRaw }) {
  if (!window.ethereum) throw new Error('EVM wallet not connected.');
  const data = `${SEL_APPROVE}${encodeAddress(spender)}${encodeUint(amountRaw)}`;
  const txHash = await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [{ from: owner, to: tokenAddress, data }],
  });
  await waitForEvmReceipt(txHash);
  return txHash;
}

export async function sendEvmLockTx({
  owner,
  lockerAddress,
  tokenAddress,
  amountRaw,
  unlockTime,
  isPermanent,
}) {
  if (!window.ethereum) throw new Error('EVM wallet not connected.');
  if (!lockerAddress) throw new Error('Locker contract address is missing for this network.');
  const safeUnlockTime = Math.floor(Number(unlockTime || 0));
  const data = isPermanent
    ? `${SEL_LOCK_PERMANENT}${encodeAddress(tokenAddress)}${encodeUint(amountRaw)}`
    : `${SEL_LOCK_TIMED}${encodeAddress(tokenAddress)}${encodeUint(amountRaw)}${encodeUint(safeUnlockTime)}`;

  const txHash = await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [{ from: owner, to: lockerAddress, data }],
  });
  await waitForEvmReceipt(txHash);
  return txHash;
}

export async function deployLockerContractWithEvmWallet({ owner, bytecode }) {
  if (!window.ethereum) throw new Error('EVM wallet not connected.');
  const txHash = await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [{ from: owner, data: bytecode }],
  });
  const receipt = await waitForEvmReceipt(txHash);
  if (!receipt.contractAddress) {
    throw new Error('Deployment succeeded but contractAddress missing from receipt.');
  }
  return { txHash, contractAddress: receipt.contractAddress };
}

async function waitForEvmReceipt(txHash) {
  for (let i = 0; i < 90; i += 1) {
    try {
      const receipt = await window.ethereum.request({
        method: 'eth_getTransactionReceipt',
        params: [txHash],
      });
      if (receipt) {
        if (receipt.status !== '0x1' && receipt.status !== 1) {
          throw new Error('Transaction reverted on-chain.');
        }
        return receipt;
      }
    } catch (err) {
      if (err?.message === 'Transaction reverted on-chain.') throw err;
      // Ignore transient RPC polling errors and retry
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error('Timed out waiting for on-chain confirmation. Check your wallet activity.');
}
