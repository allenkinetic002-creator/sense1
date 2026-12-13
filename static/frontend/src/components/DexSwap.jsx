import React, { useEffect, useMemo, useState } from 'react';
import {
  Repeat,
  Wallet,
  ShieldAlert,
  Droplets,
  History,
  ExternalLink,
  ArrowDownUp,
  CheckCircle2,
  AlertTriangle,
  Plus,
} from 'lucide-react';
import { apiBridge } from '../lib/bridge';
import {
  connectEvmWallet,
  connectSolanaWallet,
  ensureEvmChain,
  checkErc20Allowance,
  sendErc20Approve,
  sendEvmSwapTx,
  signAndSendSolanaBase64Tx,
  parseUnitsToBigInt,
} from '../lib/wallet';
import { CollectibleCard } from './CollectibleCard';
import { ChainLogo } from './ChainLogo';
import { shortAddress, formatUsd } from '../lib/utils';

export function DexSwap({ onRunSecurityScan }) {
  const [subTab, setSubTab] = useState('swap'); // 'swap' | 'pools' | 'history'
  const [chains, setChains] = useState([]);
  const [chainId, setChainId] = useState('ethereum');
  const [wallet, setWallet] = useState(null);
  const [walletError, setWalletError] = useState(null);

  // Swap state
  const [sellToken, setSellToken] = useState(null);
  const [buyToken, setBuyToken] = useState(null);
  const [sellAmount, setSellAmount] = useState('0.1');
  const [slippageBps, setSlippageBps] = useState('50');
  const [customAddress, setCustomAddress] = useState('');
  const [customTokens, setCustomTokens] = useState([]);

  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState(null);

  const [swapStage, setSwapStage] = useState(null); // null | 'approving' | 'swapping' | 'verifying' | 'done'
  const [swapResult, setSwapResult] = useState(null);
  const [swapError, setSwapError] = useState(null);

  // Pools & History
  const [pools, setPools] = useState([]);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    apiBridge
      .getDexChains()
      .then((list) => {
        setChains(list);
        if (list[0]) {
          setSellToken(list[0].tokens[0]);
          setBuyToken(list[0].tokens[1]);
        }
      })
      .catch(console.error);
    apiBridge.getDexHistory().then(setHistory).catch(console.error);
  }, []);

  const selectedChain = useMemo(
    () => chains.find((c) => c.id === chainId) || chains[0],
    [chains, chainId]
  );

  const availableTokens = useMemo(() => {
    const base = selectedChain?.tokens || [];
    const custom = customTokens.filter((t) => t.chainId === chainId);
    return [...base, ...custom];
  }, [selectedChain, customTokens, chainId]);

  useEffect(() => {
    if (!selectedChain) return;
    setSellToken(selectedChain.tokens[0] || null);
    setBuyToken(selectedChain.tokens[1] || selectedChain.tokens[0] || null);
    setQuote(null);
    setQuoteError(null);
    apiBridge.getDexPools(selectedChain.id).then(setPools).catch(() => setPools([]));
  }, [chainId, chains.length]);

  async function handleConnectWallet(family) {
    setWalletError(null);
    try {
      const conn = family === 'solana' ? await connectSolanaWallet() : await connectEvmWallet();
      setWallet(conn);
    } catch (err) {
      setWalletError(err.message);
    }
  }

  async function handleImportToken() {
    const addr = customAddress.trim();
    if (!addr || !selectedChain) return;
    try {
      const meta = await apiBridge.readTokenMetadata({
        chainId: selectedChain.id,
        tokenAddress: addr,
      });
      const tok = {
        chainId: selectedChain.id,
        symbol: meta.symbol || 'CUSTOM',
        name: meta.name || 'Imported Token',
        address: meta.address || addr,
        decimals: Number(meta.decimals ?? 18),
      };
      setCustomTokens((prev) => [tok, ...prev.filter((x) => x.address !== tok.address)]);
      setBuyToken(tok);
      setCustomAddress('');
    } catch (err) {
      setQuoteError(err.message || 'Failed to import token address.');
    }
  }

  async function handleFetchQuote() {
    if (!selectedChain || !sellToken || !buyToken) return;
    setQuoteLoading(true);
    setQuoteError(null);
    setQuote(null);
    try {
      const q = await apiBridge.getDexQuote({
        chainId: selectedChain.id,
        sellToken: sellToken.address,
        buyToken: buyToken.address,
        sellDecimals: sellToken.decimals,
        buyDecimals: buyToken.decimals,
        sellAmount,
        slippageBps: Number(slippageBps || 50),
        takerAddress: wallet?.address,
      });
      setQuote(q);
    } catch (err) {
      setQuoteError(err.message || 'Quote failed.');
    } finally {
      setQuoteLoading(false);
    }
  }

  async function handleExecuteSwap() {
    if (!quote || !selectedChain) return;
    setSwapError(null);
    setSwapResult(null);
    try {
      let activeWallet = wallet;
      if (!activeWallet || activeWallet.family !== selectedChain.family) {
        activeWallet =
          selectedChain.family === 'solana'
            ? await connectSolanaWallet()
            : await connectEvmWallet();
        setWallet(activeWallet);
      }

      if (selectedChain.family === 'evm' && selectedChain.chainIdHex) {
        await ensureEvmChain(selectedChain.chainIdHex);
      }

      const built = await apiBridge.buildDexSwapTx({
        chainId: selectedChain.id,
        userAddress: activeWallet.address,
        quote,
        slippageBps: Number(slippageBps || 50),
      });

      let txHash = null;
      if (built.family === 'solana') {
        setSwapStage('swapping');
        txHash = await signAndSendSolanaBase64Tx({ base64Tx: built.swapTransaction });
      } else {
        if (!sellToken.isNative && built.allowanceTarget) {
          const needed = parseUnitsToBigInt(sellAmount, sellToken.decimals);
          const current = await checkErc20Allowance({
            owner: activeWallet.address,
            tokenAddress: sellToken.address,
            spender: built.allowanceTarget,
          });
          if (current < needed) {
            setSwapStage('approving');
            await sendErc20Approve({
              owner: activeWallet.address,
              tokenAddress: sellToken.address,
              spender: built.allowanceTarget,
              amountRaw: needed,
            });
          }
        }
        setSwapStage('swapping');
        txHash = await sendEvmSwapTx({ owner: activeWallet.address, tx: built.tx });
      }

      setSwapStage('verifying');
      const saved = await apiBridge.recordDexSwap({
        chainId: selectedChain.id,
        chainName: selectedChain.name,
        explorerTxUrl: `${selectedChain.explorerTxUrl}${txHash}`,
        walletAddress: activeWallet.address,
        sellSymbol: sellToken.symbol,
        buySymbol: buyToken.symbol,
        sellAmount,
        buyAmount: quote.buyAmountFormatted,
        provider: quote.provider,
        txHash,
      });
      setSwapResult(saved);
      setSwapStage('done');
      const updatedHist = await apiBridge.getDexHistory();
      setHistory(updatedHist);
    } catch (err) {
      setSwapError(err.message || 'Swap transaction failed.');
      setSwapStage(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <CollectibleCard>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b-[3px] border-[#111111] bg-[#10B981] px-6 py-5 text-white">
          <div>
            <h2 className="font-display text-2xl font-extrabold md:text-3xl">
              Multi-Chain DEX Swap &amp; Liquidity
            </h2>
            <p className="text-sm font-bold text-white/90">
              Non-custodial EVM (0x v2 / ParaSwap) &amp; Solana (Jupiter v1) routing with live pool analytics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {wallet ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-xl border-[2.5px] border-[#111111] bg-white px-3.5 py-2 font-mono text-xs font-extrabold text-[#111111]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                  {shortAddress(wallet.address)} ({wallet.family.toUpperCase()})
                </span>
                <button
                  type="button"
                  onClick={() => setWallet(null)}
                  className="vault-btn rounded-xl bg-white px-3 py-2 text-xs font-extrabold uppercase text-[#111111]"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleConnectWallet('evm')}
                  className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold uppercase text-[#111111]"
                >
                  <Wallet className="h-4 w-4" /> Connect EVM
                </button>
                <button
                  type="button"
                  onClick={() => handleConnectWallet('solana')}
                  className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FFD600] px-3.5 py-2 text-xs font-extrabold uppercase text-[#111111]"
                >
                  <Wallet className="h-4 w-4" /> Connect Phantom
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 bg-white p-4">
          {[
            { id: 'swap', label: 'Swap Tokens', Icon: Repeat },
            { id: 'pools', label: 'Liquidity Pools', Icon: Droplets },
            { id: 'history', label: `Swap History (${history.length})`, Icon: History },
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

      {/* SUBTAB 1: SWAP */}
      {subTab === 'swap' && (
        <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
          <CollectibleCard className="p-6">
            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-xs font-extrabold uppercase text-slate-600">
                  1. Network
                </label>
                <div className="flex flex-wrap gap-2">
                  {chains.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setChainId(c.id)}
                      className={`vault-btn flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold ${
                        chainId === c.id ? 'bg-[#FFD600]' : 'bg-white'
                      }`}
                    >
                      <ChainLogo chainId={c.id} className="h-5 w-5" />
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                    From Token
                  </label>
                  <select
                    value={sellToken?.address || ''}
                    onChange={(e) =>
                      setSellToken(availableTokens.find((t) => t.address === e.target.value) || null)
                    }
                    className="w-full rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] px-3 py-2.5 text-xs font-extrabold"
                  >
                    {availableTokens.map((t) => (
                      <option key={`sell-${t.address}`} value={t.address}>
                        {t.symbol} — {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                    Amount to Swap
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={sellAmount}
                    onChange={(e) => setSellAmount(e.target.value)}
                    className="w-full rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] px-3 py-2.5 font-mono text-sm font-extrabold"
                  />
                </div>
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    const tmp = sellToken;
                    setSellToken(buyToken);
                    setBuyToken(tmp);
                    setQuote(null);
                  }}
                  className="vault-btn rounded-full bg-white p-2"
                  title="Flip tokens"
                >
                  <ArrowDownUp className="h-4 w-4" />
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                    To Token
                  </label>
                  <select
                    value={buyToken?.address || ''}
                    onChange={(e) =>
                      setBuyToken(availableTokens.find((t) => t.address === e.target.value) || null)
                    }
                    className="w-full rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] px-3 py-2.5 text-xs font-extrabold"
                  >
                    {availableTokens.map((t) => (
                      <option key={`buy-${t.address}`} value={t.address}>
                        {t.symbol} — {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                    Slippage Tolerance
                  </label>
                  <select
                    value={slippageBps}
                    onChange={(e) => setSlippageBps(e.target.value)}
                    className="w-full rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] px-3 py-2.5 text-xs font-extrabold"
                  >
                    <option value="25">0.25%</option>
                    <option value="50">0.50%</option>
                    <option value="100">1.00%</option>
                    <option value="250">2.50%</option>
                  </select>
                </div>
              </div>

              {/* Custom Token Import */}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customAddress}
                  onChange={(e) => setCustomAddress(e.target.value)}
                  placeholder="Import custom token contract / mint address..."
                  className="flex-1 rounded-xl border-2 border-[#111111] bg-white px-3 py-2 font-mono text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={handleImportToken}
                  className="vault-btn inline-flex items-center gap-1 rounded-xl bg-white px-3 py-2 text-xs font-extrabold uppercase"
                >
                  <Plus className="h-3.5 w-3.5" /> Import
                </button>
              </div>

              {quoteError && <p className="text-xs font-extrabold text-rose-700">{quoteError}</p>}

              <button
                type="button"
                onClick={handleFetchQuote}
                disabled={quoteLoading}
                className="vault-btn w-full rounded-xl bg-[#2563EB] py-3 font-display text-sm font-extrabold uppercase text-white"
              >
                {quoteLoading ? 'Finding Best Route...' : 'Get Live Swap Quote'}
              </button>
            </div>
          </CollectibleCard>

          {/* Quote & Execution Panel */}
          <CollectibleCard className="p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-xl font-extrabold uppercase">Quote &amp; Route</h3>
              {buyToken && !buyToken.isNative && (
                <button
                  type="button"
                  onClick={() => onRunSecurityScan?.(selectedChain?.id, buyToken.address)}
                  className="vault-btn inline-flex items-center gap-1 rounded-xl bg-[#FF4D8D] px-3 py-1.5 text-[11px] font-extrabold uppercase text-white"
                >
                  <ShieldAlert className="h-3.5 w-3.5" /> Scan {buyToken.symbol}
                </button>
              )}
            </div>

            {!quote ? (
              <p className="rounded-xl border-2 border-dashed border-slate-300 bg-[#FFFDF7] p-6 text-center text-xs font-bold text-slate-500">
                Select tokens and click &ldquo;Get Live Swap Quote&rdquo; to inspect route, price impact, and gas estimates.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl border-[2.5px] border-[#111111] bg-[#FFFDF7] p-4">
                  <div className="text-[11px] font-extrabold uppercase text-slate-500">
                    Estimated Output ({quote.provider})
                  </div>
                  <div className="mt-1 font-display text-3xl font-extrabold text-[#111111]">
                    {quote.buyAmountFormatted} {buyToken?.symbol}
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border-2 border-[#111111] bg-white p-3 text-xs font-bold">
                  <div className="flex justify-between">
                    <span>Route:</span>
                    <span className="font-mono text-[#2563EB]">{quote.routeSummary}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Price Impact:</span>
                    <span className={quote.priceImpactPct > 3 ? 'text-[#EF4444]' : 'text-[#10B981]'}>
                      {quote.priceImpactPct}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Estimated Gas:</span>
                    <span className="font-mono">
                      {quote.estimatedGas} {quote.gasUsd ? `($${quote.gasUsd})` : ''}
                    </span>
                  </div>
                </div>

                {quote.priceImpactPct > 3 && (
                  <div className="flex items-center gap-2 rounded-xl border-2 border-[#111111] bg-[#FFD600] p-3 text-xs font-extrabold">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    High price impact ({quote.priceImpactPct}%). Verify liquidity before swapping.
                  </div>
                )}

                {swapError && <p className="text-xs font-extrabold text-rose-700">{swapError}</p>}

                {swapResult && swapStage === 'done' && (
                  <div className="rounded-xl border-2 border-[#111111] bg-[#10B981] p-3 text-xs font-extrabold text-white">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4" />
                      Swap {swapResult.verifiedOnChain ? 'Confirmed On-Chain!' : 'Submitted'}
                    </div>
                    <a
                      href={swapResult.explorerTxUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 underline"
                    >
                      View Transaction <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleExecuteSwap}
                  disabled={Boolean(swapStage && swapStage !== 'done')}
                  className="vault-btn w-full rounded-xl bg-[#10B981] py-3.5 font-display text-sm font-extrabold uppercase text-white disabled:opacity-60"
                >
                  {swapStage === 'approving'
                    ? '1/3 Approving Token Spend...'
                    : swapStage === 'swapping'
                      ? '2/3 Confirm Swap in Wallet...'
                      : swapStage === 'verifying'
                        ? '3/3 Verifying On-Chain...'
                        : `Swap ${sellToken?.symbol} → ${buyToken?.symbol}`}
                </button>
              </div>
            )}
          </CollectibleCard>
        </div>
      )}

      {/* SUBTAB 2: LIQUIDITY POOLS */}
      {subTab === 'pools' && (
        <div className="space-y-4">
          <div className="rounded-2xl border-[2.5px] border-[#111111] bg-[#FFD600]/40 p-4 text-xs font-bold text-[#111111]">
            <strong>Pool Analytics vs. LP Position Management:</strong> Live pool TVL, 24h volume, and price analytics below are fetched from GeckoTerminal. Direct Add/Remove LP position minting requires connecting Uniswap V3 NonfungiblePositionManager or Raydium CLMM contracts.
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pools.map((p) => (
              <CollectibleCard key={p.id} className="p-4">
                <div className="flex items-center justify-between">
                  <span className="rounded-lg border-2 border-[#111111] bg-[#FFD600] px-2 py-0.5 text-[10px] font-extrabold uppercase">
                    {p.dex}
                  </span>
                  <span
                    className={`text-xs font-extrabold ${
                      p.priceChange24h >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }`}
                  >
                    {p.priceChange24h >= 0 ? '+' : ''}
                    {p.priceChange24h.toFixed(2)}%
                  </span>
                </div>
                <h4 className="mt-2 font-display text-lg font-extrabold">{p.name}</h4>
                <p className="truncate font-mono text-[11px] text-slate-500">{p.address}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs font-bold">
                  <div>
                    <div className="text-[10px] uppercase text-slate-400">TVL</div>
                    <div>{formatUsd(p.tvlUsd)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-400">24h Vol</div>
                    <div>{formatUsd(p.volume24hUsd)}</div>
                  </div>
                </div>
              </CollectibleCard>
            ))}
          </div>
        </div>
      )}

      {/* SUBTAB 3: SWAP HISTORY */}
      {subTab === 'history' && (
        <CollectibleCard className="p-6">
          <h3 className="mb-4 font-display text-xl font-extrabold uppercase">
            Verified Swap History ({history.length})
          </h3>
          {history.length === 0 ? (
            <p className="text-xs font-bold text-slate-500">No on-chain swaps recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {history.map((h, i) => (
                <div
                  key={`${h.txHash}-${i}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3 text-xs font-bold"
                >
                  <div>
                    {h.sellAmount} {h.sellSymbol} → {h.buyAmount} {h.buySymbol} ({h.chainName})
                  </div>
                  <a
                    href={h.explorerTxUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono underline"
                  >
                    {shortAddress(h.txHash)} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ))}
            </div>
          )}
        </CollectibleCard>
      )}
    </div>
  );
}
