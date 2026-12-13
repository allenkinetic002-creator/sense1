/**
 * Resilient multi-chain JSON-RPC client with automatic fallback,
 * on-chain token metadata readers, and lock transaction verifiers.
 */

const EVM_ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
const SOL_ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// ERC-20 function selectors
const SEL_NAME = '0x06fdde03';
const SEL_SYMBOL = '0x95d89b41';
const SEL_DECIMALS = '0x313ce567';
const SEL_TOTAL_SUPPLY = '0x18160ddd';
const SEL_BALANCE_OF = '0x70a08231';

// keccak256("TokensLocked(uint256,address,address,uint256,uint256,bool)")
export const TOKENS_LOCKED_TOPIC =
  '0xd994e5e5f969d38a2d0f2d76aa80298b0b5a42586e03e11a7a150a9186f66832';

export async function rpcCallWithFallback(rpcUrls, method, params, fetchFn = globalThis.fetch) {
  let lastErr = null;
  for (const url of rpcUrls) {
    if (!url) continue;
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
      const json = await res.json();
      if (json.error) throw new Error(json.error.message || 'RPC JSON error');
      return { result: json.result, rpcUsed: url };
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`All RPC endpoints failed: ${lastErr?.message || 'Unknown RPC error'}`);
}

function decodeAbiString(hex) {
  if (!hex || hex === '0x') return '';
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (clean.length === 64) {
    // bytes32 fallback (e.g. MKR)
    return Buffer.from(clean, 'hex').toString('utf8').replace(/\0/g, '').trim();
  }
  if (clean.length < 128) return '';
  const lenHex = clean.slice(64, 128);
  const len = parseInt(lenHex, 16);
  if (!len || Number.isNaN(len)) return '';
  const strHex = clean.slice(128, 128 + len * 2);
  return Buffer.from(strHex, 'hex').toString('utf8').replace(/\0/g, '').trim();
}

function decodeUint256(hex) {
  if (!hex || hex === '0x') return '0';
  return BigInt(hex).toString();
}

function padAddress(addr) {
  return addr.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

export function formatUnitsStr(rawStr, decimals) {
  const val = BigInt(rawStr || '0');
  const dec = Number(decimals || 0);
  if (dec === 0) return val.toString();
  const base = 10n ** BigInt(dec);
  const whole = val / base;
  const frac = (val % base).toString().padStart(dec, '0').slice(0, 4).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
}

export async function readOnChainTokenMetadata({ chain, tokenAddress, walletAddress = null, fetchFn = globalThis.fetch }) {
  if (!chain) throw new Error('Unsupported blockchain.');
  const addr = (tokenAddress || '').trim();

  if (chain.family === 'evm') {
    if (!EVM_ADDR_RE.test(addr)) {
      throw new Error(`Invalid ${chain.name} contract address.`);
    }

    const calls = [
      rpcCallWithFallback(chain.rpcUrls, 'eth_call', [{ to: addr, data: SEL_NAME }, 'latest'], fetchFn),
      rpcCallWithFallback(chain.rpcUrls, 'eth_call', [{ to: addr, data: SEL_SYMBOL }, 'latest'], fetchFn),
      rpcCallWithFallback(chain.rpcUrls, 'eth_call', [{ to: addr, data: SEL_DECIMALS }, 'latest'], fetchFn),
      rpcCallWithFallback(chain.rpcUrls, 'eth_call', [{ to: addr, data: SEL_TOTAL_SUPPLY }, 'latest'], fetchFn),
    ];

    if (walletAddress && EVM_ADDR_RE.test(walletAddress)) {
      calls.push(
        rpcCallWithFallback(
          chain.rpcUrls,
          'eth_call',
          [{ to: addr, data: `${SEL_BALANCE_OF}${padAddress(walletAddress)}` }, 'latest'],
          fetchFn
        )
      );
    }

    const [nameRes, symRes, decRes, supRes, balRes] = await Promise.all(calls);
    const decimals = Number(BigInt(decRes.result || '0x12'));
    const totalSupplyRaw = decodeUint256(supRes.result);
    const balanceRaw = balRes ? decodeUint256(balRes.result) : null;

    const name = decodeAbiString(nameRes.result);
    const symbol = decodeAbiString(symRes.result);
    if (!symbol && totalSupplyRaw === '0') {
      throw new Error(`Address ${addr} does not appear to be an ERC-20 token on ${chain.name}.`);
    }

    return {
      chainId: chain.id,
      chainName: chain.name,
      address: addr.toLowerCase(),
      name: name || 'ERC20 Token',
      symbol: symbol || 'TOKEN',
      decimals,
      totalSupplyRaw,
      totalSupplyFormatted: formatUnitsStr(totalSupplyRaw, decimals),
      walletBalanceRaw: balanceRaw,
      walletBalanceFormatted: balanceRaw !== null ? formatUnitsStr(balanceRaw, decimals) : null,
      rpcUsed: supRes.rpcUsed,
    };
  }

  if (chain.family === 'solana') {
    if (!SOL_ADDR_RE.test(addr)) {
      throw new Error('Invalid Solana SPL mint address.');
    }
    const infoRes = await rpcCallWithFallback(
      chain.rpcUrls,
      'getAccountInfo',
      [addr, { encoding: 'jsonParsed' }],
      fetchFn
    );
    const parsed = infoRes.result?.value?.data?.parsed;
    if (!parsed || parsed.type !== 'mint') {
      throw new Error(`Address ${addr} is not an SPL token mint on ${chain.name}.`);
    }
    const mintInfo = parsed.info || {};
    const decimals = Number(mintInfo.decimals ?? 0);
    const totalSupplyRaw = String(mintInfo.supply || '0');

    let walletBalanceRaw = null;
    if (walletAddress && SOL_ADDR_RE.test(walletAddress)) {
      const balRes = await rpcCallWithFallback(
        chain.rpcUrls,
        'getTokenAccountsByOwner',
        [walletAddress, { mint: addr }, { encoding: 'jsonParsed' }],
        fetchFn
      );
      const accts = balRes.result?.value || [];
      let sum = 0n;
      for (const a of accts) {
        const amt = a.account?.data?.parsed?.info?.tokenAmount?.amount || '0';
        sum += BigInt(amt);
      }
      walletBalanceRaw = sum.toString();
    }

    return {
      chainId: chain.id,
      chainName: chain.name,
      address: addr,
      name: 'Solana SPL Token',
      symbol: addr.slice(0, 4).toUpperCase(),
      decimals,
      totalSupplyRaw,
      totalSupplyFormatted: formatUnitsStr(totalSupplyRaw, decimals),
      walletBalanceRaw,
      walletBalanceFormatted: walletBalanceRaw !== null ? formatUnitsStr(walletBalanceRaw, decimals) : null,
      rpcUsed: infoRes.rpcUsed,
    };
  }

  throw new Error('Unsupported chain family.');
}

/**
 * Independently verify an EVM lock transaction on-chain from its receipt & TokensLocked event log.
 */
export async function verifyEvmLockTx({ chain, txHash, lockerContractAddress, fetchFn = globalThis.fetch }) {
  if (!txHash || !/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
    throw new Error('Invalid EVM transaction hash.');
  }
  const { result: receipt } = await rpcCallWithFallback(
    chain.rpcUrls,
    'eth_getTransactionReceipt',
    [txHash],
    fetchFn
  );

  if (!receipt) {
    throw new Error('Transaction receipt not found yet on-chain.');
  }
  if (receipt.status !== '0x1') {
    throw new Error('Transaction reverted on-chain (status 0x0).');
  }

  const targetAddr = (lockerContractAddress || '').toLowerCase();
  const lockLog = (receipt.logs || []).find(
    (l) =>
      l.address?.toLowerCase() === targetAddr &&
      l.topics?.[0]?.toLowerCase() === TOKENS_LOCKED_TOPIC
  );

  if (!lockLog) {
    throw new Error('No verified TokensLocked event found from the configured locker contract.');
  }

  const lockId = BigInt(lockLog.topics[1]).toString();
  const token = '0x' + lockLog.topics[2].slice(26).toLowerCase();
  const owner = '0x' + lockLog.topics[3].slice(26).toLowerCase();
  const dataHex = lockLog.data.slice(2);
  const amountRaw = BigInt('0x' + dataHex.slice(0, 64)).toString();
  const unlockTime = Number(BigInt('0x' + dataHex.slice(64, 128)));
  const isPermanent = BigInt('0x' + dataHex.slice(128, 192)) === 1n;

  return {
    verified: true,
    txHash,
    blockNumber: parseInt(receipt.blockNumber, 16),
    lockId,
    token,
    owner,
    amountRaw,
    unlockTime,
    isPermanent,
  };
}
