import React, { useEffect, useMemo, useState } from 'react';
import {
  Lock,
  Wallet,
  Search,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Infinity as InfinityIcon,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { apiBridge } from '../lib/bridge';
import {
  connectEvmWallet,
  connectSolanaWallet,
  ensureEvmChain,
  parseUnitsToBigInt,
  checkErc20Allowance,
  sendErc20Approve,
  sendEvmLockTx,
  deployLockerContractWithEvmWallet,
} from '../lib/wallet';
import lockerArtifact from '../lib/lockerArtifact.json';
import { CollectibleCard } from './CollectibleCard';
import { TokenArtwork } from './TokenArtwork';
import { ChainLogo } from './ChainLogo';
import { shortAddress } from '../lib/utils';

const DURATION_PRESETS = [
  { id: '30', label: '30 Days', days: 30 },
  { id: '90', label: '90 Days', days: 90 },
  { id: '180', label: '180 Days', days: 180 },
  { id: '365', label: '1 Year', days: 365 },
  { id: '730', label: '2 Years', days: 730 },
  { id: '1095', label: '3 Years', days: 1095 },
  { id: '1825', label: '5 Years', days: 1825 },
  { id: 'custom', label: 'Custom Date', days: null },
  { id: 'permanent', label: 'Permanent Lock', days: null },
];

const LOCKER_CONTRACTS_STORAGE_KEY = 'sense1-locker-contracts';

function readLocalLockerContracts() {
  try {
    return JSON.parse(window.localStorage.getItem(LOCKER_CONTRACTS_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveLocalLockerContract(chainId, contractAddress) {
  try {
    const existing = readLocalLockerContracts();
    existing[chainId] = contractAddress;
    window.localStorage.setItem(LOCKER_CONTRACTS_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage errors
  }
}

function mergeLocalLockerContracts(chainList = []) {
  const localMap = readLocalLockerContracts();
  return chainList.map((c) => {
    const addr = c.lockerContractAddress || localMap[c.id] || null;
    return {
      ...c,
      lockerContractAddress: addr,
      lockingEnabled: Boolean(addr),
    };
  });
}

export function MultiChainLocker({
  prefillChainId,
  prefillAddress,
  initialSubTab = 'create',
  initialExplorerQuery = '',
  onRunSecurityScan,
}) {
  const [subTab, setSubTab] = useState(initialSubTab); // 'create' | 'dashboard' | 'explorer'
  const [chains, setChains] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [walletError, setWalletError] = useState(null);

  // Create Lock Wizard State
  const [selectedChainId, setSelectedChainId] = useState(prefillChainId || 'sepolia');
  const [tokenAddress, setTokenAddress] = useState(prefillAddress || '');
  const [tokenMeta, setTokenMeta] = useState(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [metaError, setMetaError] = useState(null);

  const [inputMode, setInputMode] = useState('amount'); // 'amount' | 'percent'
  const [amountInput, setAmountInput] = useState('');
  const [percentInput, setPercentInput] = useState('50');

  const [durationId, setDurationId] = useState('180');
  const [customDate, setCustomDate] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);

  const [txStage, setTxStage] = useState(null); // null | 'approving' | 'locking' | 'verifying' | 'done'
  const [txError, setTxError] = useState(null);
  const [verifiedLock, setVerifiedLock] = useState(null);
  const [deployingContract, setDeployingContract] = useState(false);
  const [deployError, setDeployError] = useState(null);
  const [deploySuccess, setDeploySuccess] = useState(null);
  const [manualLockerAddr, setManualLockerAddr] = useState('');

  // Dashboard & Public Explorer
  const [dashboardFilter, setDashboardFilter] = useState('all');
  const [dashboardChain, setDashboardChain] = useState('all');
  const [dashboardLocks, setDashboardLocks] = useState([]);

  const [explorerQuery, setExplorerQuery] = useState(initialExplorerQuery);
  const [explorerChain, setExplorerChain] = useState('all');
  const [explorerLocks, setExplorerLocks] = useState([]);

  useEffect(() => {
    apiBridge
      .getLockerChains()
      .then((list) => setChains(mergeLocalLockerContracts(list)))
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (prefillChainId) setSelectedChainId(prefillChainId);
    if (prefillAddress) setTokenAddress(prefillAddress);
  }, [prefillChainId, prefillAddress]);

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (initialExplorerQuery !== undefined) setExplorerQuery(initialExplorerQuery);
  }, [initialExplorerQuery]);

  const selectedChain = useMemo(
    () => chains.find((c) => c.id === selectedChainId) || chains[0],
    [chains, selectedChainId]
  );

  useEffect(() => {
    if (subTab === 'dashboard' && wallet?.address) {
      apiBridge
        .getLocks({
          ownerWallet: wallet.address,
          status: dashboardFilter,
          chainId: dashboardChain,
        })
        .then(setDashboardLocks)
        .catch(console.error);
    }
  }, [subTab, wallet?.address, dashboardFilter, dashboardChain]);

  useEffect(() => {
    if (subTab === 'explorer') {
      apiBridge
        .getLocks({ query: explorerQuery, chainId: explorerChain })
        .then(setExplorerLocks)
        .catch(console.error);
    }
  }, [subTab, explorerQuery, explorerChain]);

  async function handleDeployLockerContract() {
    if (!selectedChain || selectedChain.family !== 'evm') return;
    setDeployingContract(true);
    setDeployError(null);
    setDeploySuccess(null);
    try {
      let activeWallet = wallet;
      if (!activeWallet || activeWallet.family !== 'evm') {
        activeWallet = await connectEvmWallet();
        setWallet(activeWallet);
      }
      await ensureEvmChain(selectedChain.chainIdHex, selectedChain);
      const { contractAddress, txHash } = await deployLockerContractWithEvmWallet({
        owner: activeWallet.address,
        bytecode: lockerArtifact.bytecode,
      });
      saveLocalLockerContract(selectedChain.id, contractAddress);
      await apiBridge.registerLockerContract({
        chainId: selectedChain.id,
        contractAddress,
      });
      const updatedChains = await apiBridge.getLockerChains();
      setChains(mergeLocalLockerContracts(updatedChains));
      setDeploySuccess({ contractAddress, txHash });
    } catch (err) {
      setDeployError(err.message || 'Contract deployment failed.');
    } finally {
      setDeployingContract(false);
    }
  }

  async function handleRegisterExistingLocker() {
    if (!selectedChain || selectedChain.family !== 'evm') return;
    const addr = manualLockerAddr.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(addr)) {
      setDeployError('Enter a valid 0x... deployed locker contract address.');
      return;
    }
    setDeployingContract(true);
    setDeployError(null);
    setDeploySuccess(null);
    try {
      await apiBridge.registerLockerContract({
        chainId: selectedChain.id,
        contractAddress: addr,
      });
      saveLocalLockerContract(selectedChain.id, addr);
      const updatedChains = await apiBridge.getLockerChains();
      setChains(mergeLocalLockerContracts(updatedChains));
      setDeploySuccess({ contractAddress: addr, txHash: null });
      setManualLockerAddr('');
    } catch (err) {
      setDeployError(err.message || 'Failed to verify existing locker contract.');
    } finally {
      setDeployingContract(false);
    }
  }

  useEffect(() => {
    if (!wallet?.address || !tokenMeta?.address || !selectedChain) return;
    apiBridge
      .readTokenMetadata({
        chainId: selectedChain.id,
        tokenAddress: tokenMeta.address,
        walletAddress: wallet.address,
      })
      .then(setTokenMeta)
      .catch(() => {});
  }, [wallet?.address]);

  async function handleConnectWallet(family) {
    setWalletError(null);
    try {
      const conn = family === 'solana' ? await connectSolanaWallet() : await connectEvmWallet();
      setWallet(conn);
    } catch (err) {
      setWalletError(err.message);
    }
  }

  async function handleVerifyToken() {
    if (!selectedChain || !tokenAddress.trim()) return;
    setMetaLoading(true);
    setMetaError(null);
    setTokenMeta(null);
    try {
      const meta = await apiBridge.readTokenMetadata({
        chainId: selectedChain.id,
        tokenAddress: tokenAddress.trim(),
        walletAddress: wallet?.address || null,
      });
      setTokenMeta(meta);
    } catch (err) {
      setMetaError(err.message);
    } finally {
      setMetaLoading(false);
    }
  }

  const computedLockAmount = useMemo(() => {
    if (!tokenMeta) return { raw: 0n, formatted: '0', pctOfSupply: 0 };
    try {
      let raw = 0n;
      if (inputMode === 'amount' && amountInput) {
        raw = parseUnitsToBigInt(amountInput, tokenMeta.decimals);
      } else if (inputMode === 'percent' && tokenMeta.walletBalanceRaw) {
        const bal = BigInt(tokenMeta.walletBalanceRaw);
        const pct = Math.min(100, Math.max(0, Number(percentInput || 0)));
        raw = (bal * BigInt(Math.round(pct * 100))) / 10000n;
      }
      const totalSup = BigInt(tokenMeta.totalSupplyRaw || '0');
      const pctOfSupply = totalSup > 0n ? Number((raw * 10000n) / totalSup) / 100 : 0;
      const dec = Number(tokenMeta.decimals || 0);
      const base = 10n ** BigInt(dec);
      const whole = base > 0n ? raw / base : raw;
      const frac = dec > 0 ? (raw % base).toString().padStart(dec, '0').replace(/0+$/, '') : '';
      const formatted = frac ? `${whole}.${frac.slice(0, 6)}` : `${whole}`;
      return { raw, formatted, pctOfSupply };
    } catch {
      return { raw: 0n, formatted: '0', pctOfSupply: 0 };
    }
  }, [tokenMeta, inputMode, amountInput, percentInput]);

  const unlockTimestamp = useMemo(() => {
    if (durationId === 'permanent') return 0;
    if (durationId === 'custom') {
      if (!customDate) return 0;
      return Math.floor(new Date(customDate).getTime() / 1000);
    }
    const preset = DURATION_PRESETS.find((d) => d.id === durationId);
    return Math.floor(Date.now() / 1000) + (preset?.days || 30) * 86400;
  }, [durationId, customDate]);

  async function handleExecuteLock() {
    if (!selectedChain?.lockingEnabled || !selectedChain?.lockerContractAddress) {
      setTxError(
        `Locker contract is not deployed on ${selectedChain?.name}. Click "Deploy Locker" or paste an existing locker address above first.`
      );
      return;
    }
    if (selectedChain.family !== 'evm') {
      setTxError(`${selectedChain.name} locking requires deploying its Anchor program first.`);
      return;
    }
    if (!tokenMeta || computedLockAmount.raw <= 0n) {
      setTxError('Enter a valid positive token amount to lock.');
      return;
    }
    if (
      tokenMeta.walletBalanceRaw !== null &&
      tokenMeta.walletBalanceRaw !== undefined &&
      computedLockAmount.raw > BigInt(tokenMeta.walletBalanceRaw)
    ) {
      setTxError('Insufficient wallet token balance.');
      return;
    }
    if (durationId !== 'permanent' && unlockTimestamp <= Math.floor(Date.now() / 1000)) {
      setTxError('Unlock date must be in the future.');
      return;
    }

    setTxError(null);
    try {
      let activeWallet = wallet;
      if (!activeWallet || activeWallet.family !== 'evm') {
        activeWallet = await connectEvmWallet();
        setWallet(activeWallet);
      }

      setTxStage('checking');
      await ensureEvmChain(selectedChain.chainIdHex, selectedChain);
      const currentAllowance = await checkErc20Allowance({
        owner: activeWallet.address,
        tokenAddress: tokenMeta.address,
        spender: selectedChain.lockerContractAddress,
      });

      if (currentAllowance < computedLockAmount.raw) {
        setTxStage('approving');
        // USDT-style ERC-20 tokens revert on non-zero -> non-zero approve, so reset to 0 first if needed
        if (currentAllowance > 0n) {
          await sendErc20Approve({
            owner: activeWallet.address,
            tokenAddress: tokenMeta.address,
            spender: selectedChain.lockerContractAddress,
            amountRaw: 0n,
          });
        }
        await sendErc20Approve({
          owner: activeWallet.address,
          tokenAddress: tokenMeta.address,
          spender: selectedChain.lockerContractAddress,
          amountRaw: computedLockAmount.raw,
        });
      }

      setTxStage('locking');
      const txHash = await sendEvmLockTx({
        owner: activeWallet.address,
        lockerAddress: selectedChain.lockerContractAddress,
        tokenAddress: tokenMeta.address,
        amountRaw: computedLockAmount.raw,
        unlockTime: unlockTimestamp,
        isPermanent: durationId === 'permanent',
      });

      setTxStage('verifying');
      const record = await apiBridge.verifyAndSaveLock({
        chainId: selectedChain.id,
        txHash,
        tokenAddress: tokenMeta.address,
        lockerContractAddress: selectedChain.lockerContractAddress,
      });

      setVerifiedLock(record);
      setTxStage('done');
    } catch (err) {
      setTxError(err?.message || 'Transaction failed.');
      setTxStage(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Locker Header & Sub-Navigation */}
      <CollectibleCard>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b-[3px] border-[#111111] bg-[#FF7A00] px-6 py-5">
          <div>
            <h2 className="font-display text-2xl font-extrabold text-[#111111] md:text-3xl">
              Multi-Chain Token Locker
            </h2>
            <p className="text-sm font-bold text-[#111111]/85">
              Non-custodial smart-contract locks with independent on-chain verification.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {wallet ? (
              <span className="inline-flex items-center gap-2 rounded-xl border-[2.5px] border-[#111111] bg-white px-3.5 py-2 font-mono text-xs font-extrabold">
                <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                {shortAddress(wallet.address)} ({wallet.family.toUpperCase()})
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleConnectWallet('evm')}
                  className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold uppercase"
                >
                  <Wallet className="h-4 w-4" /> Connect EVM
                </button>
                <button
                  type="button"
                  onClick={() => handleConnectWallet('solana')}
                  className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FFD600] px-3.5 py-2 text-xs font-extrabold uppercase"
                >
                  <Wallet className="h-4 w-4" /> Connect Solana
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 bg-white p-4">
          {[
            { id: 'create', label: 'Create Lock', Icon: Lock },
            { id: 'dashboard', label: 'Founder Dashboard', Icon: ShieldCheck },
            { id: 'explorer', label: 'Public Lock Explorer', Icon: Search },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`vault-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold uppercase ${
                subTab === id ? 'bg-[#111111] text-white' : 'bg-[#FFFDF7] text-[#111111]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </CollectibleCard>

      {walletError && (
        <div className="rounded-2xl border-[3px] border-[#111111] bg-[#FF4D8D]/20 p-4 text-xs font-extrabold">
          {walletError}
        </div>
      )}

      {/* SUBTAB 1: CREATE LOCK */}
      {subTab === 'create' && (
        <CollectibleCard className="p-6">
          {verifiedLock && txStage === 'done' ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-700">
                <CheckCircle2 className="h-6 w-6" />
                <h3 className="font-display text-2xl font-extrabold">
                  On-Chain Lock Verified &amp; Recorded!
                </h3>
              </div>
              <LockRecordCard lock={verifiedLock} onRunSecurityScan={onRunSecurityScan} />
              <button
                type="button"
                onClick={() => {
                  setVerifiedLock(null);
                  setTxStage(null);
                  setShowConfirm(false);
                }}
                className="vault-btn rounded-xl bg-[#FFD600] px-4 py-2 text-xs font-extrabold uppercase"
              >
                Create Another Lock
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Step 2: Select Blockchain */}
              <div>
                <label className="mb-2 block text-xs font-extrabold uppercase text-slate-600">
                  1. Select Blockchain Network
                </label>
                <div className="flex flex-wrap gap-2">
                  {chains.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedChainId(c.id);
                        setTokenMeta(null);
                        setMetaError(null);
                      }}
                      className={`vault-btn flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold ${
                        selectedChainId === c.id ? 'bg-[#FFD600]' : 'bg-white'
                      }`}
                    >
                      <ChainLogo chainId={c.id} className="h-5 w-5 shrink-0" />
                      <span>{c.name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] text-white ${
                          c.lockingEnabled ? 'bg-[#10B981]' : 'bg-slate-400'
                        }`}
                      >
                        {c.lockingEnabled ? 'Ready' : 'Deploy Needed'}
                      </span>
                    </button>
                  ))}
                </div>
                {selectedChain && !selectedChain.lockingEnabled && (
                  <div className="mt-3 rounded-xl border-2 border-[#111111] bg-[#FFD600]/30 p-3.5 text-xs font-bold text-[#111111]">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-800" />
                        Token metadata reading is live on {selectedChain.name}. Deploy `TokenVaultLocker` on {selectedChain.name} to activate on-chain locking.
                      </p>
                      {selectedChain.family === 'evm' && (
                        <button
                          type="button"
                          onClick={handleDeployLockerContract}
                          disabled={deployingContract}
                          className="vault-btn rounded-xl bg-[#111111] px-4 py-2 text-xs font-extrabold uppercase text-white disabled:opacity-60"
                        >
                          {deployingContract
                            ? 'Deploying Contract...'
                            : `Deploy Locker on ${selectedChain.shortName}`}
                        </button>
                      )}
                    </div>
                    {deployError && (
                      <p className="mt-2 font-extrabold text-rose-700">{deployError}</p>
                    )}
                    {selectedChain.family === 'evm' && (
                      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={manualLockerAddr}
                          onChange={(e) => setManualLockerAddr(e.target.value)}
                          placeholder="Already deployed? Paste 0x... locker address"
                          className="flex-1 rounded-xl border-2 border-[#111111] bg-white px-3 py-2 font-mono text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={handleRegisterExistingLocker}
                          disabled={deployingContract}
                          className="vault-btn rounded-xl bg-white px-4 py-2 text-xs font-extrabold uppercase text-[#111111] disabled:opacity-60"
                        >
                          Use Existing
                        </button>
                      </div>
                    )}
                    {deploySuccess && (
                      <p className="mt-2 font-extrabold text-emerald-800">
                        Deployed at {deploySuccess.contractAddress} — {selectedChain.name} is now LIVE!
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Step 3 & 4: Token Contract Address + On-Chain Verify */}
              <div>
                <label className="mb-2 block text-xs font-extrabold uppercase text-slate-600">
                  2. Token Contract / SPL Mint Address
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={tokenAddress}
                    onChange={(e) => setTokenAddress(e.target.value)}
                    placeholder={
                      selectedChain?.family === 'solana'
                        ? 'Solana SPL mint address...'
                        : '0x... ERC-20 token contract address'
                    }
                    className="flex-1 rounded-xl border-[3px] border-[#111111] bg-[#FFFDF7] px-4 py-3 font-mono text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={handleVerifyToken}
                    disabled={metaLoading}
                    className="vault-btn rounded-xl bg-[#2563EB] px-5 py-3 text-xs font-extrabold uppercase text-white"
                  >
                    {metaLoading ? 'Verifying...' : 'Verify Token On-Chain'}
                  </button>
                </div>
                {metaError && (
                  <p className="mt-2 text-xs font-extrabold text-rose-700">{metaError}</p>
                )}
              </div>

              {tokenMeta && (
                <>
                  {/* Verified Token Details */}
                  <div className="grid gap-3 rounded-2xl border-[3px] border-[#111111] bg-[#FFFDF7] p-4 sm:grid-cols-4">
                    <div>
                      <div className="text-[10px] font-extrabold uppercase text-slate-500">Token</div>
                      <div className="font-display text-base font-extrabold">
                        {tokenMeta.name} (${tokenMeta.symbol})
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-extrabold uppercase text-slate-500">Decimals</div>
                      <div className="font-mono text-sm font-extrabold">{tokenMeta.decimals}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-extrabold uppercase text-slate-500">Total Supply</div>
                      <div className="font-mono text-sm font-extrabold">{tokenMeta.totalSupplyFormatted}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-extrabold uppercase text-slate-500">Your Balance</div>
                      <div className="font-mono text-sm font-extrabold">
                        {tokenMeta.walletBalanceFormatted ?? 'Connect wallet'}
                      </div>
                    </div>
                  </div>

                  {/* Step 5: Amount or % */}
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="mb-2 block text-xs font-extrabold uppercase text-slate-600">
                        3. Amount to Lock
                      </label>
                      <div className="mb-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() => setInputMode('amount')}
                          className={`rounded-lg border-2 border-[#111111] px-3 py-1 text-xs font-extrabold ${
                            inputMode === 'amount' ? 'bg-[#FFD600]' : 'bg-white'
                          }`}
                        >
                          Exact Amount
                        </button>
                        <button
                          type="button"
                          onClick={() => setInputMode('percent')}
                          className={`rounded-lg border-2 border-[#111111] px-3 py-1 text-xs font-extrabold ${
                            inputMode === 'percent' ? 'bg-[#FFD600]' : 'bg-white'
                          }`}
                        >
                          % of Balance
                        </button>
                      </div>
                      {inputMode === 'amount' ? (
                        <input
                          type="text"
                          value={amountInput}
                          onChange={(e) => setAmountInput(e.target.value)}
                          placeholder={`Amount in ${tokenMeta.symbol}`}
                          className="w-full rounded-xl border-[3px] border-[#111111] bg-white px-4 py-2.5 font-mono text-sm font-bold"
                        />
                      ) : (
                        <div className="space-y-2">
                          <input
                            type="range"
                            min={1}
                            max={100}
                            value={percentInput}
                            onChange={(e) => setPercentInput(e.target.value)}
                            className="w-full accent-[#FF4D8D]"
                          />
                          <div className="flex justify-between text-xs font-extrabold">
                            <span>{percentInput}% of available balance</span>
                            <span>{computedLockAmount.formatted} {tokenMeta.symbol}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Step 6: Lock Duration */}
                    <div>
                      <label className="mb-2 block text-xs font-extrabold uppercase text-slate-600">
                        4. Lock Duration
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {DURATION_PRESETS.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setDurationId(d.id)}
                            className={`rounded-lg border-2 border-[#111111] px-2.5 py-1 text-[11px] font-extrabold ${
                              durationId === d.id
                                ? d.id === 'permanent'
                                  ? 'bg-[#FF4D8D] text-white'
                                  : 'bg-[#FFD600]'
                                : 'bg-white'
                            }`}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                      {durationId === 'custom' && (
                        <input
                          type="datetime-local"
                          value={customDate}
                          onChange={(e) => setCustomDate(e.target.value)}
                          className="mt-2 w-full rounded-xl border-2 border-[#111111] bg-white px-3 py-2 text-xs font-bold"
                        />
                      )}
                      {durationId === 'permanent' && (
                        <p className="mt-2 rounded-xl border-2 border-[#111111] bg-[#FF4D8D]/15 p-2.5 text-xs font-extrabold">
                          Permanent Lock: Tokens have NO withdrawal function, NO admin override, and NO unlock date.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Step 7: Confirmation Screen */}
                  {!showConfirm ? (
                    <button
                      type="button"
                      onClick={() => setShowConfirm(true)}
                      className="vault-btn rounded-2xl bg-[#FF4D8D] px-6 py-3 font-display text-sm font-extrabold uppercase text-white"
                    >
                      Review Lock Confirmation
                    </button>
                  ) : (
                    <div className="space-y-4 rounded-2xl border-[3px] border-[#111111] bg-[#FFD600]/30 p-5">
                      <h4 className="font-display text-lg font-extrabold uppercase">
                        Confirm Token Lock
                      </h4>
                      <div className="grid gap-2 text-xs font-bold sm:grid-cols-2">
                        <div>Token: {tokenMeta.name} (${tokenMeta.symbol})</div>
                        <div>Network: {selectedChain?.name}</div>
                        <div>Amount Locking: {computedLockAmount.formatted} {tokenMeta.symbol}</div>
                        <div>% of Total Supply: {computedLockAmount.pctOfSupply.toFixed(2)}%</div>
                        <div>Founder Wallet: {wallet?.address ? shortAddress(wallet.address) : 'Not connected'}</div>
                        <div>
                          Unlock:{' '}
                          {durationId === 'permanent'
                            ? 'PERMANENT (No Withdrawal Path)'
                            : new Date(unlockTimestamp * 1000).toLocaleString()}
                        </div>
                        <div className="sm:col-span-2 font-mono">
                          Locker Contract: {selectedChain?.lockerContractAddress || 'Not deployed on this network'}
                        </div>
                      </div>

                      {txError && (
                        <div className="rounded-xl border-2 border-[#111111] bg-[#FF4D8D]/20 p-3 text-xs font-extrabold">
                          {txError}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleExecuteLock}
                          disabled={Boolean(txStage) || !selectedChain?.lockingEnabled}
                          className="vault-btn rounded-xl bg-[#111111] px-5 py-2.5 text-xs font-extrabold uppercase text-white disabled:opacity-50"
                        >
                          {txStage === 'checking'
                            ? 'Checking Wallet & Allowance...'
                            : txStage === 'approving'
                              ? '1/3 Approving Token...'
                              : txStage === 'locking'
                                ? '2/3 Confirming Lock Tx...'
                                : txStage === 'verifying'
                                  ? '3/3 Verifying On-Chain...'
                                  : 'Approve & Lock Tokens'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowConfirm(false)}
                          className="vault-btn rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold uppercase"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </CollectibleCard>
      )}

      {/* SUBTAB 2: FOUNDER DASHBOARD */}
      {subTab === 'dashboard' && (
        <div className="space-y-4">
          {!wallet ? (
            <CollectibleCard className="p-8 text-center">
              <p className="font-display text-lg font-extrabold">Connect your wallet to view your locks</p>
            </CollectibleCard>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {['all', 'active', 'expired', 'permanent'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setDashboardFilter(f)}
                    className={`vault-btn rounded-xl px-3.5 py-1.5 text-xs font-extrabold uppercase ${
                      dashboardFilter === f ? 'bg-[#FF4D8D] text-white' : 'bg-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
                <select
                  value={dashboardChain}
                  onChange={(e) => setDashboardChain(e.target.value)}
                  className="rounded-xl border-[2.5px] border-[#111111] bg-white px-3 py-1.5 text-xs font-extrabold"
                >
                  <option value="all">All Chains</option>
                  {chains.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              {dashboardLocks.length === 0 ? (
                <CollectibleCard className="p-8 text-center">
                  <p className="font-display text-base font-extrabold">No locks found for {shortAddress(wallet.address)}</p>
                </CollectibleCard>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {dashboardLocks.map((l) => (
                    <LockRecordCard key={l.id} lock={l} onRunSecurityScan={onRunSecurityScan} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* SUBTAB 3: PUBLIC LOCK EXPLORER */}
      {subTab === 'explorer' && (
        <div className="space-y-4">
          <CollectibleCard className="p-5">
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={explorerQuery}
                onChange={(e) => setExplorerQuery(e.target.value)}
                placeholder="Search verified locks by token name, symbol, contract, or founder wallet..."
                className="flex-1 rounded-xl border-[3px] border-[#111111] bg-[#FFFDF7] px-4 py-2.5 text-xs font-bold"
              />
              <select
                value={explorerChain}
                onChange={(e) => setExplorerChain(e.target.value)}
                className="rounded-xl border-[3px] border-[#111111] bg-white px-3 py-2.5 text-xs font-extrabold"
              >
                <option value="all">All Blockchains</option>
                {chains.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </CollectibleCard>

          {explorerLocks.length === 0 ? (
            <CollectibleCard className="p-8 text-center">
              <p className="font-display text-lg font-extrabold">No verified on-chain locks indexed yet</p>
              <p className="mt-1 text-xs font-semibold text-slate-600">
                Locks appear here only after their blockchain transaction is confirmed and independently verified.
              </p>
            </CollectibleCard>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {explorerLocks.map((l) => (
                <LockRecordCard key={l.id} lock={l} onRunSecurityScan={onRunSecurityScan} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LockRecordCard({ lock, onRunSecurityScan }) {
  return (
    <CollectibleCard>
      <div className="flex items-center justify-between border-b-[3px] border-[#111111] bg-[#2563EB] px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <TokenArtwork symbol={lock.tokenSymbol} seed={lock.tokenAddress} className="h-9 w-9 rounded-xl border-2 border-[#111111]" />
          <div>
            <div className="font-display text-sm font-extrabold">
              {lock.tokenName} (${lock.tokenSymbol})
            </div>
            <div className="text-[10px] font-bold uppercase">{lock.chainName}</div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border-2 border-[#111111] bg-[#10B981] px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
          <ShieldCheck className="h-3 w-3" /> Verified
        </span>
      </div>
      <div className="space-y-2 bg-white p-4 text-xs font-bold">
        <div className="flex justify-between">
          <span className="text-slate-500">Locked Amount</span>
          <span className="font-mono font-extrabold">
            {lock.amountFormatted} {lock.tokenSymbol} ({lock.percentOfTotalSupply}%)
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Status</span>
          <span className="inline-flex items-center gap-1 font-extrabold">
            {lock.isPermanent ? (
              <>
                <InfinityIcon className="h-3.5 w-3.5 text-[#FF4D8D]" /> Permanent Lock
              </>
            ) : (
              <>
                <Clock className="h-3.5 w-3.5 text-[#2563EB]" /> Unlocks {new Date(lock.unlockDateIso).toLocaleDateString()}
              </>
            )}
          </span>
        </div>
        <div className="flex justify-between font-mono text-[11px]">
          <span className="text-slate-500">Owner</span>
          <span>{shortAddress(lock.ownerWallet)}</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-dashed border-slate-200 pt-2">
          <a
            href={lock.explorerTxUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
          >
            View Tx <ExternalLink className="h-3 w-3" />
          </a>
          {onRunSecurityScan && (
            <button
              type="button"
              onClick={() => onRunSecurityScan(lock.chainId === 'sepolia' ? 'ethereum' : lock.chainId, lock.tokenAddress)}
              className="rounded-lg border-2 border-[#111111] bg-[#FFD600] px-2.5 py-1 text-[10px] font-extrabold uppercase"
            >
              Run Rug Check
            </button>
          )}
        </div>
      </div>
    </CollectibleCard>
  );
}
