import React, { useEffect, useMemo, useState } from 'react';
import {
  Rocket,
  PlusCircle,
  User,
  TrendingUp,
  Search,
  Wallet,
  ShieldAlert,
  Lock,
  ExternalLink,
  Upload,
  CheckCircle2,
  ArrowLeft,
  ArrowUpDown,
} from 'lucide-react';
import { apiBridge } from '../lib/bridge';
import {
  connectEvmWallet,
  connectSolanaWallet,
  ensureEvmChain,
  parseUnitsToBigInt,
  deployTokenWithEvmWallet,
  deployBondingCurveWithEvmWallet,
  sendCurveBuyTx,
  sendCurveSellTx,
} from '../lib/wallet';
import launchpadArtifacts from '../lib/launchpadArtifacts.json';
import { CollectibleCard } from './CollectibleCard';
import { ChainLogo } from './ChainLogo';
import { TokenArtwork } from './TokenArtwork';
import { shortAddress } from '../lib/utils';

function MiniPriceChart({ points = [], symbol = 'ETH' }) {
  if (!points || points.length < 2) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-[#FFFDF7] text-xs font-bold text-slate-500">
        Execute trades on the bonding curve to plot live price action ({symbol})
      </div>
    );
  }
  const prices = points.map((p) => Number(p.priceNative || 0));
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || max || 1;
  const w = 520;
  const h = 150;
  const coords = prices
    .map((p, i) => {
      const x = (i / (prices.length - 1)) * (w - 20) + 10;
      const y = h - 15 - ((p - min) / span) * (h - 30);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] p-3">
      <div className="mb-1 flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-500">
        <span>Bonding Curve Price ({symbol})</span>
        <span className="font-mono text-[#111111]">
          Latest: {prices[prices.length - 1].toExponential(3)} {symbol}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-36 w-full overflow-visible">
        <polyline
          fill="none"
          stroke="#2563EB"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={coords}
        />
      </svg>
    </div>
  );
}

export function Launchpad({ onRunSecurityScan, onOpenLocker }) {
  const [subTab, setSubTab] = useState('discover'); // 'discover' | 'create' | 'creator'
  const [chains, setChains] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [walletError, setWalletError] = useState(null);

  // Discovery
  const [launches, setLaunches] = useState([]);
  const [query, setQuery] = useState('');
  const [chainFilter, setChainFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedLaunch, setSelectedLaunch] = useState(null);

  // Token Factory State
  const [selectedChainId, setSelectedChainId] = useState('sepolia');
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [decimals, setDecimals] = useState('18');
  const [totalSupply, setTotalSupply] = useState('1000000');
  const [withBondingCurve, setWithBondingCurve] = useState(true);
  const [virtualNative, setVirtualNative] = useState('1.5');
  const [graduationTarget, setGraduationTarget] = useState('10');
  const [deployStage, setDeployStage] = useState(null);
  const [deployError, setDeployError] = useState(null);

  // Trading Terminal State
  const [tradeSide, setTradeSide] = useState('buy');
  const [tradeAmount, setTradeAmount] = useState('0.05');
  const [slippagePct, setSlippagePct] = useState('2');
  const [quote, setQuote] = useState(null);
  const [tradeBusy, setTradeBusy] = useState(false);
  const [tradeError, setTradeError] = useState(null);

  // Creator Profile State
  const [creatorProfile, setCreatorProfile] = useState(null);

  useEffect(() => {
    apiBridge.getLaunchpadChains().then(setChains).catch(console.error);
  }, []);

  async function refreshLaunches() {
    const list = await apiBridge.getLaunches({
      query,
      chainId: chainFilter,
      status: statusFilter,
    });
    setLaunches(list);
  }

  useEffect(() => {
    if (subTab === 'discover') {
      refreshLaunches().catch(console.error);
    }
  }, [subTab, query, chainFilter, statusFilter]);

  useEffect(() => {
    if (subTab === 'creator' && wallet?.address) {
      apiBridge.getCreatorProfile(wallet.address).then(setCreatorProfile).catch(console.error);
    }
  }, [subTab, wallet?.address]);

  useEffect(() => {
    if (!selectedLaunch?.curve?.enabled || !tradeAmount || Number(tradeAmount) <= 0) {
      setQuote(null);
      return;
    }
    apiBridge
      .getTradeQuote({
        launchId: selectedLaunch.id,
        side: tradeSide,
        amount: Number(tradeAmount),
      })
      .then(setQuote)
      .catch(() => setQuote(null));
  }, [selectedLaunch?.id, selectedLaunch?.stats?.tradeCount, tradeSide, tradeAmount]);

  const selectedChain = useMemo(
    () => chains.find((c) => c.id === selectedChainId) || chains[0],
    [chains, selectedChainId]
  );

  async function handleConnectWallet(family) {
    setWalletError(null);
    try {
      const conn = family === 'solana' ? await connectSolanaWallet() : await connectEvmWallet();
      setWallet(conn);
    } catch (err) {
      setWalletError(err.message);
    }
  }

  function handleLogoUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 250 * 1024) {
      setDeployError('Logo image must be under 250 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setLogoUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  }

  async function handleDeployToken(e) {
    e.preventDefault();
    setDeployError(null);
    if (!selectedChain) return;
    if (!name.trim() || !symbol.trim()) {
      setDeployError('Token name and symbol are required.');
      return;
    }
    if (selectedChain.family === 'solana') {
      setDeployError(
        'Solana SPL + Anchor Curve deployment requires deploying programs/token_launchpad/src/lib.rs to Devnet/Mainnet first.'
      );
      return;
    }
    try {
      let activeWallet = wallet;
      if (!activeWallet || activeWallet.family !== 'evm') {
        activeWallet = await connectEvmWallet();
        setWallet(activeWallet);
      }
      await ensureEvmChain(selectedChain.chainIdHex);

      setDeployStage('deploying-token');
      const dec = Number(decimals || 18);
      const supplyRaw = parseUnitsToBigInt(totalSupply, dec);
      const { tokenAddress, txHash } = await deployTokenWithEvmWallet({
        owner: activeWallet.address,
        bytecode: launchpadArtifacts.token.bytecode,
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        decimals: dec,
        totalSupplyRaw: supplyRaw,
        recipient: activeWallet.address,
        description: description.trim(),
        logoUri: logoUrl.startsWith('http') ? logoUrl : '',
      });

      let curveAddress = null;
      if (withBondingCurve) {
        setDeployStage('deploying-curve');
        const vNativeRaw = parseUnitsToBigInt(virtualNative || '1.5', 18);
        const gradRaw = parseUnitsToBigInt(graduationTarget || '10', 18);
        const curveRes = await deployBondingCurveWithEvmWallet({
          owner: activeWallet.address,
          curveBytecode: launchpadArtifacts.curve.bytecode,
          tokenAddress,
          virtualNativeRaw: vNativeRaw,
          totalSupplyRaw: supplyRaw,
          graduationTargetRaw: gradRaw,
        });
        curveAddress = curveRes.curveAddress;
      }

      setDeployStage('verifying');
      const created = await apiBridge.createLaunch({
        chainId: selectedChain.id,
        tokenAddress,
        curveAddress,
        txHash,
        creatorWallet: activeWallet.address,
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        description: description.trim(),
        logoUrl,
        decimals: dec,
        totalSupply: Number(totalSupply),
        withBondingCurve,
        virtualNativeReserve: Number(virtualNative || 1.5),
        graduationTarget: Number(graduationTarget || 10),
      });

      setDeployStage(null);
      setSelectedLaunch(created);
      setSubTab('discover');
    } catch (err) {
      setDeployError(err.message || 'Token deployment failed.');
      setDeployStage(null);
    }
  }

  async function handleExecuteTrade() {
    if (!selectedLaunch || !quote) return;
    setTradeError(null);
    setTradeBusy(true);
    try {
      let activeWallet = wallet;
      if (!activeWallet || activeWallet.family !== 'evm') {
        activeWallet = await connectEvmWallet();
        setWallet(activeWallet);
      }
      const chain = chains.find((c) => c.id === selectedLaunch.chainId);
      if (chain?.chainIdHex) {
        await ensureEvmChain(chain.chainIdHex);
      }

      const slipFactor = Math.max(0.5, 1 - Number(slippagePct || 2) / 100);
      let txHash = null;

      if (selectedLaunch.curveAddress && selectedLaunch.family === 'evm') {
        if (tradeSide === 'buy') {
          const nativeWei = parseUnitsToBigInt(tradeAmount, 18);
          const minTokens = parseUnitsToBigInt(
            (quote.tokensOut * slipFactor).toFixed(6),
            selectedLaunch.decimals || 18
          );
          txHash = await sendCurveBuyTx({
            owner: activeWallet.address,
            curveAddress: selectedLaunch.curveAddress,
            nativeWei,
            minTokensOut: minTokens > 0n ? minTokens : 1n,
          });
        } else {
          const tokensRaw = parseUnitsToBigInt(tradeAmount, selectedLaunch.decimals || 18);
          const minNative = parseUnitsToBigInt(
            (quote.nativeOut * slipFactor).toFixed(8),
            18
          );
          txHash = await sendCurveSellTx({
            owner: activeWallet.address,
            tokenAddress: selectedLaunch.tokenAddress,
            curveAddress: selectedLaunch.curveAddress,
            tokensInRaw: tokensRaw,
            minNativeOut: minNative > 0n ? minNative : 1n,
          });
        }
      }

      const updated = await apiBridge.recordTrade({
        launchId: selectedLaunch.id,
        trader: activeWallet.address,
        side: tradeSide,
        nativeAmount: tradeSide === 'buy' ? Number(tradeAmount) : quote.nativeOut,
        tokenAmount: tradeSide === 'sell' ? Number(tradeAmount) : quote.tokensOut,
        txHash,
      });
      setSelectedLaunch(updated);
    } catch (err) {
      setTradeError(err.message || 'Trade failed.');
    } finally {
      setTradeBusy(false);
    }
  }

  if (selectedLaunch) {
    const c = selectedLaunch.curve;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedLaunch(null)}
            className="vault-btn inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-extrabold uppercase"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Launchpad
          </button>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onRunSecurityScan?.(selectedLaunch.chainId, selectedLaunch.tokenAddress)}
              className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FF4D8D] px-4 py-2 text-xs font-extrabold uppercase text-white"
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Security Scan
            </button>
            <button
              type="button"
              onClick={() => onOpenLocker?.(selectedLaunch.chainId, selectedLaunch.tokenAddress)}
              className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FFD600] px-4 py-2 text-xs font-extrabold uppercase"
            >
              <Lock className="h-3.5 w-3.5" /> Lock Supply
            </button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          {/* Left: Token Overview + Chart + Trade History */}
          <div className="space-y-6">
            <CollectibleCard className="p-6">
              <div className="flex flex-wrap items-start gap-4">
                {selectedLaunch.logoUrl ? (
                  <img
                    src={selectedLaunch.logoUrl}
                    alt={selectedLaunch.symbol}
                    className="h-16 w-16 rounded-2xl border-[3px] border-[#111111] object-cover"
                  />
                ) : (
                  <TokenArtwork
                    symbol={selectedLaunch.symbol}
                    seed={selectedLaunch.tokenAddress}
                    className="h-16 w-16 rounded-2xl border-[3px] border-[#111111]"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ChainLogo chainId={selectedLaunch.chainId} className="h-5 w-5" />
                    <span className="rounded-lg border-2 border-[#111111] bg-[#FFD600] px-2 py-0.5 text-[10px] font-extrabold uppercase">
                      {selectedLaunch.chainName}
                    </span>
                    {selectedLaunch.verifiedOnChain && (
                      <span className="inline-flex items-center gap-1 rounded-lg border-2 border-[#111111] bg-[#10B981] px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                        <CheckCircle2 className="h-3 w-3" /> On-Chain Verified
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 font-display text-2xl font-extrabold">
                    {selectedLaunch.name}{' '}
                    <span className="text-slate-500">${selectedLaunch.symbol}</span>
                  </h2>
                  <p className="mt-1 break-all font-mono text-xs font-bold text-slate-600">
                    {selectedLaunch.tokenAddress}
                  </p>
                  {selectedLaunch.description && (
                    <p className="mt-2 text-sm font-medium text-slate-700">
                      {selectedLaunch.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">Supply</div>
                  <div className="font-display text-sm font-extrabold">
                    {Number(selectedLaunch.totalSupply).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">Liquidity</div>
                  <div className="font-display text-sm font-extrabold">
                    {selectedLaunch.stats?.liquidityNative ?? 0} {selectedLaunch.nativeSymbol}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">Volume</div>
                  <div className="font-display text-sm font-extrabold">
                    {selectedLaunch.stats?.volumeNative ?? 0} {selectedLaunch.nativeSymbol}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">Holders</div>
                  <div className="font-display text-sm font-extrabold">
                    {selectedLaunch.stats?.holdersCount ?? 1}
                  </div>
                </div>
              </div>

              {c?.enabled && (
                <div className="mt-4 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span>Bonding Curve Graduation Progress</span>
                    <span>
                      {c.realNativeReserve.toFixed(4)} / {c.graduationTarget} {selectedLaunch.nativeSymbol} ({c.progressPct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-3 w-full overflow-hidden rounded-full border-2 border-[#111111] bg-white">
                    <div
                      className="h-full bg-[#10B981] transition-all"
                      style={{ width: `${Math.max(3, c.progressPct)}%` }}
                    />
                  </div>
                </div>
              )}
            </CollectibleCard>

            <MiniPriceChart
              points={selectedLaunch.priceHistory}
              symbol={selectedLaunch.nativeSymbol}
            />

            <CollectibleCard className="p-5">
              <h3 className="mb-3 font-display text-base font-extrabold uppercase">
                Recent Curve Trades ({selectedLaunch.trades?.length || 0})
              </h3>
              {(!selectedLaunch.trades || selectedLaunch.trades.length === 0) ? (
                <p className="text-xs font-bold text-slate-500">No trades executed yet.</p>
              ) : (
                <div className="space-y-2">
                  {selectedLaunch.trades.slice(0, 12).map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 py-2 text-xs font-bold"
                    >
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-extrabold uppercase text-white ${
                          t.side === 'buy' ? 'bg-[#10B981]' : 'bg-[#EF4444]'
                        }`}
                      >
                        {t.side}
                      </span>
                      <span className="font-mono">{shortAddress(t.trader)}</span>
                      <span>
                        {t.tokenAmount.toLocaleString()} {selectedLaunch.symbol}
                      </span>
                      <span>
                        {t.nativeAmount} {selectedLaunch.nativeSymbol}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CollectibleCard>
          </div>

          {/* Right: Bonding Curve Trading Terminal */}
          <CollectibleCard className="h-fit p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display text-xl font-extrabold uppercase">
                <ArrowUpDown className="h-5 w-5" /> Curve Trade
              </h3>
              {selectedLaunch.explorerTokenUrl && (
                <a
                  href={selectedLaunch.explorerTokenUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-extrabold underline"
                >
                  Explorer <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            {!c?.enabled ? (
              <p className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-4 text-xs font-bold text-slate-600">
                This token was deployed without a bonding curve. Use a DEX or the Token Locker to manage supply.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTradeSide('buy')}
                    className={`vault-btn rounded-xl py-2.5 text-xs font-extrabold uppercase ${
                      tradeSide === 'buy' ? 'bg-[#10B981] text-white' : 'bg-white'
                    }`}
                  >
                    Buy {selectedLaunch.symbol}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTradeSide('sell')}
                    className={`vault-btn rounded-xl py-2.5 text-xs font-extrabold uppercase ${
                      tradeSide === 'sell' ? 'bg-[#EF4444] text-white' : 'bg-white'
                    }`}
                  >
                    Sell {selectedLaunch.symbol}
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                    Amount ({tradeSide === 'buy' ? selectedLaunch.nativeSymbol : selectedLaunch.symbol})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={tradeAmount}
                    onChange={(e) => setTradeAmount(e.target.value)}
                    className="w-full rounded-xl border-[3px] border-[#111111] bg-[#FFFDF7] px-4 py-3 font-mono text-sm font-extrabold"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                    Max Slippage (%)
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    max="25"
                    step="0.5"
                    value={slippagePct}
                    onChange={(e) => setSlippagePct(e.target.value)}
                    className="w-full rounded-xl border-[3px] border-[#111111] bg-[#FFFDF7] px-4 py-2 font-mono text-xs font-extrabold"
                  />
                </div>

                {quote && (
                  <div className="space-y-1.5 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3 text-xs font-bold">
                    <div className="flex justify-between">
                      <span>Estimated Output:</span>
                      <span className="font-mono font-extrabold">
                        {tradeSide === 'buy'
                          ? `${quote.tokensOut.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${selectedLaunch.symbol}`
                          : `${quote.nativeOut.toFixed(6)} ${selectedLaunch.nativeSymbol}`}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Protocol Fee (1%):</span>
                      <span className="font-mono">
                        {quote.fee.toFixed(6)} {selectedLaunch.nativeSymbol}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Price Impact:</span>
                      <span className="font-mono">{quote.priceImpactPct}%</span>
                    </div>
                  </div>
                )}

                {tradeError && (
                  <p className="text-xs font-extrabold text-rose-700">{tradeError}</p>
                )}

                <button
                  type="button"
                  disabled={tradeBusy || !quote}
                  onClick={handleExecuteTrade}
                  className="vault-btn w-full rounded-xl bg-[#2563EB] py-3.5 font-display text-sm font-extrabold uppercase text-white disabled:opacity-50"
                >
                  {tradeBusy
                    ? 'Confirming in Wallet...'
                    : `${tradeSide === 'buy' ? 'Buy' : 'Sell'} ${selectedLaunch.symbol}`}
                </button>
              </div>
            )}
          </CollectibleCard>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Launchpad Header */}
      <CollectibleCard>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b-[3px] border-[#111111] bg-[#2563EB] px-6 py-5 text-white">
          <div>
            <h2 className="font-display text-2xl font-extrabold md:text-3xl">
              Multi-Chain Token Launchpad
            </h2>
            <p className="text-sm font-bold text-white/85">
              Create tokens, launch fair bonding curves, trade live, and verify security in one place.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {wallet ? (
              <span className="inline-flex items-center gap-2 rounded-xl border-[2.5px] border-[#111111] bg-white px-3.5 py-2 font-mono text-xs font-extrabold text-[#111111]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                {shortAddress(wallet.address)} ({wallet.family.toUpperCase()})
              </span>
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
                  <Wallet className="h-4 w-4" /> Connect Solana
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 bg-white p-4">
          {[
            { id: 'discover', label: 'Launchpad Discovery', Icon: Rocket },
            { id: 'create', label: 'Token Factory', Icon: PlusCircle },
            { id: 'creator', label: 'Creator Profile', Icon: User },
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

      {/* SUBTAB 1: DISCOVER LAUNCHES */}
      {subTab === 'discover' && (
        <div className="space-y-4">
          <CollectibleCard className="p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search launches by name, symbol, address, or creator..."
                  className="w-full rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] py-2.5 pl-10 pr-4 text-xs font-bold"
                />
              </div>
              <select
                value={chainFilter}
                onChange={(e) => setChainFilter(e.target.value)}
                className="rounded-xl border-[2.5px] border-[#111111] bg-white px-3 py-2.5 text-xs font-extrabold"
              >
                <option value="all">All Networks</option>
                {chains.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border-[2.5px] border-[#111111] bg-white px-3 py-2.5 text-xs font-extrabold"
              >
                <option value="all">All Launches</option>
                <option value="curve">Bonding Curve Active</option>
                <option value="graduated">Graduated</option>
              </select>
            </div>
          </CollectibleCard>

          {launches.length === 0 ? (
            <CollectibleCard className="p-8 text-center">
              <Rocket className="mx-auto h-10 w-10 text-[#2563EB]" />
              <h3 className="mt-3 font-display text-xl font-extrabold">
                No Token Launches Yet
              </h3>
              <p className="mt-1 text-sm font-medium text-slate-600">
                Be the first to deploy a verified token + bonding curve in the Token Factory tab.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('create')}
                className="vault-btn mt-4 inline-flex items-center gap-2 rounded-xl bg-[#FFD600] px-5 py-2.5 text-xs font-extrabold uppercase"
              >
                <PlusCircle className="h-4 w-4" /> Launch a Token
              </button>
            </CollectibleCard>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {launches.map((item) => (
                <CollectibleCard
                  key={item.id}
                  interactive
                  onClick={() => setSelectedLaunch(item)}
                  className="p-5"
                >
                  <div className="flex items-start gap-3">
                    {item.logoUrl ? (
                      <img
                        src={item.logoUrl}
                        alt={item.symbol}
                        className="h-12 w-12 rounded-xl border-2 border-[#111111] object-cover"
                      />
                    ) : (
                      <TokenArtwork
                        symbol={item.symbol}
                        seed={item.tokenAddress}
                        className="h-12 w-12 rounded-xl border-2 border-[#111111]"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <ChainLogo chainId={item.chainId} className="h-4 w-4" />
                        <span className="text-[10px] font-extrabold uppercase text-slate-500">
                          {item.chainShortName}
                        </span>
                      </div>
                      <h4 className="truncate font-display text-lg font-extrabold">
                        {item.name} <span className="text-slate-500">${item.symbol}</span>
                      </h4>
                      <p className="truncate font-mono text-[11px] text-slate-500">
                        {shortAddress(item.tokenAddress)}
                      </p>
                    </div>
                  </div>
                  {item.curve?.enabled && (
                    <div className="mt-4">
                      <div className="flex justify-between text-[11px] font-extrabold">
                        <span>Curve Progress</span>
                        <span>{item.curve.progressPct}%</span>
                      </div>
                      <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full border-2 border-[#111111] bg-slate-100">
                        <div
                          className="h-full bg-[#10B981]"
                          style={{ width: `${Math.max(4, item.curve.progressPct)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </CollectibleCard>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: TOKEN FACTORY */}
      {subTab === 'create' && (
        <CollectibleCard className="p-6">
          <form onSubmit={handleDeployToken} className="space-y-5">
            <div>
              <label className="mb-2 block text-xs font-extrabold uppercase text-slate-600">
                1. Target Blockchain
              </label>
              <div className="flex flex-wrap gap-2">
                {chains.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedChainId(c.id)}
                    className={`vault-btn flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold ${
                      selectedChainId === c.id ? 'bg-[#FFD600]' : 'bg-white'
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
                  Token Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. TokenVault Shield"
                  className="w-full rounded-xl border-[3px] border-[#111111] bg-[#FFFDF7] px-4 py-2.5 text-sm font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                  Ticker Symbol
                </label>
                <input
                  type="text"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  placeholder="e.g. TVS"
                  className="w-full rounded-xl border-[3px] border-[#111111] bg-[#FFFDF7] px-4 py-2.5 text-sm font-bold uppercase"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your token utility, community, or launch..."
                className="w-full rounded-xl border-[3px] border-[#111111] bg-[#FFFDF7] px-4 py-2.5 text-sm font-medium"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                  Total Supply
                </label>
                <input
                  type="number"
                  min="1"
                  value={totalSupply}
                  onChange={(e) => setTotalSupply(e.target.value)}
                  className="w-full rounded-xl border-[3px] border-[#111111] bg-[#FFFDF7] px-4 py-2.5 font-mono text-sm font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                  Decimals
                </label>
                <input
                  type="number"
                  min="0"
                  max="18"
                  value={decimals}
                  onChange={(e) => setDecimals(e.target.value)}
                  className="w-full rounded-xl border-[3px] border-[#111111] bg-[#FFFDF7] px-4 py-2.5 font-mono text-sm font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                  Token Logo (Upload or URL)
                </label>
                <div className="flex items-center gap-2">
                  <label className="vault-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-xs font-extrabold uppercase">
                    <Upload className="h-3.5 w-3.5" /> Upload
                    <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                  </label>
                  <input
                    type="text"
                    value={logoUrl.startsWith('data:') ? 'Uploaded Image' : logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://..."
                    className="min-w-0 flex-1 rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] px-3 py-2 text-xs font-bold"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border-[3px] border-[#111111] bg-[#FFFDF7] p-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-extrabold">
                <input
                  type="checkbox"
                  checked={withBondingCurve}
                  onChange={(e) => setWithBondingCurve(e.target.checked)}
                  className="h-4 w-4"
                />
                <TrendingUp className="h-4 w-4 text-[#2563EB]" />
                Launch with Constant-Product Bonding Curve (x * y = k)
              </label>

              {withBondingCurve && (
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                      Initial Virtual Liquidity ({selectedChain?.nativeSymbol || 'ETH'})
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={virtualNative}
                      onChange={(e) => setVirtualNative(e.target.value)}
                      className="w-full rounded-xl border-2 border-[#111111] bg-white px-3 py-2 font-mono text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                      Graduation Target ({selectedChain?.nativeSymbol || 'ETH'})
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={graduationTarget}
                      onChange={(e) => setGraduationTarget(e.target.value)}
                      className="w-full rounded-xl border-2 border-[#111111] bg-white px-3 py-2 font-mono text-xs font-bold"
                    />
                  </div>
                </div>
              )}
            </div>

            {deployError && (
              <p className="text-xs font-extrabold text-rose-700">{deployError}</p>
            )}

            <button
              type="submit"
              disabled={Boolean(deployStage)}
              className="vault-btn w-full rounded-xl bg-[#FF4D8D] py-3.5 font-display text-sm font-extrabold uppercase text-white disabled:opacity-60"
            >
              {deployStage === 'deploying-token'
                ? '1/3 Deploying Token in Wallet...'
                : deployStage === 'deploying-curve'
                  ? '2/3 Deploying Bonding Curve & Funding Pool...'
                  : deployStage === 'verifying'
                    ? '3/3 Verifying On-Chain...'
                    : `Deploy Token on ${selectedChain?.name || 'Network'}`}
            </button>
          </form>
        </CollectibleCard>
      )}

      {/* SUBTAB 3: CREATOR PROFILE */}
      {subTab === 'creator' && (
        <CollectibleCard className="p-6">
          {!wallet?.address ? (
            <div className="text-center">
              <User className="mx-auto h-10 w-10 text-slate-400" />
              <h3 className="mt-2 font-display text-lg font-extrabold">
                Connect Your Wallet to View Creator Profile
              </h3>
              <p className="mt-1 text-xs font-bold text-slate-500">
                Manage your created tokens, bonding curves, and launch analytics.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-4">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Tokens Created
                  </div>
                  <div className="font-display text-2xl font-extrabold">
                    {creatorProfile?.totalCreated ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-4">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Active Curves
                  </div>
                  <div className="font-display text-2xl font-extrabold">
                    {creatorProfile?.activeCurves ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-4">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Graduated
                  </div>
                  <div className="font-display text-2xl font-extrabold">
                    {creatorProfile?.graduated ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-4">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Total Volume
                  </div>
                  <div className="font-display text-2xl font-extrabold">
                    {creatorProfile?.totalVolumeNative ?? 0}
                  </div>
                </div>
              </div>

              {(creatorProfile?.tokens || []).length === 0 ? (
                <p className="text-xs font-bold text-slate-500">
                  No tokens launched from {shortAddress(wallet.address)} yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {creatorProfile.tokens.map((tok) => (
                    <div
                      key={tok.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-4"
                    >
                      <div>
                        <div className="font-display text-base font-extrabold">
                          {tok.name} (${tok.symbol}) — {tok.chainShortName}
                        </div>
                        <div className="font-mono text-xs text-slate-500">{tok.tokenAddress}</div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedLaunch(tok)}
                          className="vault-btn rounded-xl bg-[#2563EB] px-3 py-1.5 text-xs font-extrabold uppercase text-white"
                        >
                          Open Launch
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenLocker?.(tok.chainId, tok.tokenAddress)}
                          className="vault-btn rounded-xl bg-[#FFD600] px-3 py-1.5 text-xs font-extrabold uppercase"
                        >
                          Lock Supply
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CollectibleCard>
      )}
    </div>
  );
}
