import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Activity,
  Wallet,
  ShieldAlert,
  RefreshCw,
  CheckCircle2,
  XCircle,
  BookOpen,
} from 'lucide-react';
import { apiBridge } from '../lib/bridge';
import { CollectibleCard } from './CollectibleCard';

function CandlestickMiniChart({ candles = [], pair }) {
  if (!candles || candles.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-[#FFFDF7] text-xs font-bold text-slate-500">
        No candle data for {pair} yet.
      </div>
    );
  }
  const highs = candles.map((c) => Number(c.high));
  const lows = candles.map((c) => Number(c.low));
  const max = Math.max(...highs);
  const min = Math.min(...lows);
  const span = max - min || max || 1;
  const w = 520;
  const h = 160;
  const step = w / Math.max(candles.length, 1);

  return (
    <div className="rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] p-3">
      <div className="mb-2 flex items-center justify-between text-[11px] font-extrabold uppercase text-slate-500">
        <span>{pair} Live Chart</span>
        <span className="font-mono text-[#111111]">
          Last: ${Number(candles[candles.length - 1]?.close || 0).toLocaleString()}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-40 w-full">
        {candles.map((c, i) => {
          const x = i * step + step * 0.5;
          const yHigh = h - 12 - ((c.high - min) / span) * (h - 24);
          const yLow = h - 12 - ((c.low - min) / span) * (h - 24);
          const yOpen = h - 12 - ((c.open - min) / span) * (h - 24);
          const yClose = h - 12 - ((c.close - min) / span) * (h - 24);
          const up = c.close >= c.open;
          const color = up ? '#10B981' : '#EF4444';
          const bodyTop = Math.min(yOpen, yClose);
          const bodyH = Math.max(3, Math.abs(yClose - yOpen));
          return (
            <g key={`${c.time}-${i}`}>
              <line x1={x} y1={yHigh} x2={x} y2={yLow} stroke={color} strokeWidth="2" />
              <rect
                x={x - Math.min(10, step * 0.32)}
                y={bodyTop}
                width={Math.min(20, step * 0.64)}
                height={bodyH}
                fill={color}
                stroke="#111111"
                strokeWidth="1.2"
                rx="2"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function CexExchange() {
  const [subTab, setSubTab] = useState('trade'); // 'trade' | 'balances' | 'admin'
  const [userId] = useState('demo-trader');
  const [pair, setPair] = useState('BTC/USDT');
  const [snapshot, setSnapshot] = useState(null);
  const [extTicker, setExtTicker] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);

  // Order ticket state
  const [side, setSide] = useState('buy');
  const [orderType, setOrderType] = useState('limit');
  const [price, setPrice] = useState('95000');
  const [quantity, setQuantity] = useState('0.02');
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderMsg, setOrderMsg] = useState(null);
  const [orderErr, setOrderErr] = useState(null);

  // Deposit / Withdraw state
  const [transferAsset, setTransferAsset] = useState('USDT');
  const [transferAmount, setTransferAmount] = useState('10000');
  const [transferDest, setTransferDest] = useState('');
  const [transferMsg, setTransferMsg] = useState(null);
  const [transferErr, setTransferErr] = useState(null);

  // Admin state
  const [makerBps, setMakerBps] = useState('10');
  const [takerBps, setTakerBps] = useState('20');
  const [reconcileRes, setReconcileRes] = useState(null);

  const pairRef = useRef(pair);
  pairRef.current = pair;

  async function loadSnapshot(targetPair = pair) {
    const res = await apiBridge.getCexState({ userId, pair: targetPair });
    setSnapshot(res);
    setMakerBps(String(res.config?.makerFeeBps ?? 10));
    setTakerBps(String(res.config?.takerFeeBps ?? 20));
    setReconcileRes(res.reconciliation || null);
  }

  useEffect(() => {
    loadSnapshot(pair).catch(console.error);
    apiBridge.getCexExternalTicker(pair).then(setExtTicker).catch(() => setExtTicker(null));
  }, [pair]);

  useEffect(() => {
    if (typeof window === 'undefined' || window.location.hostname !== 'localhost') return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/cex`);
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'cex:update' && msg.pair === pairRef.current) {
          setSnapshot((prev) =>
            prev
              ? {
                  ...prev,
                  orderBook: msg.orderBook,
                  trades: msg.trades,
                  candles: msg.candles,
                }
              : prev
          );
        }
      } catch {
        // ignore parse errors
      }
    };
    return () => ws.close();
  }, []);

  const currentPairCfg = useMemo(
    () => snapshot?.config?.pairs?.find((p) => p.pair === pair),
    [snapshot, pair]
  );

  async function handlePlaceOrder(e) {
    e.preventDefault();
    setOrderBusy(true);
    setOrderErr(null);
    setOrderMsg(null);
    try {
      const res = await apiBridge.placeCexOrder({
        userId,
        pair,
        side,
        type: orderType,
        price: orderType === 'limit' ? Number(price) : undefined,
        quantity: Number(quantity),
      });
      setSnapshot(res.snapshot);
      setReconcileRes(res.snapshot?.reconciliation || null);
      setOrderMsg(
        `Order ${res.order.status.toUpperCase()} (${res.executedTrades?.length || 0} fills).`
      );
    } catch (err) {
      setOrderErr(err.message || 'Order failed.');
    } finally {
      setOrderBusy(false);
    }
  }

  async function handleCancelOrder(orderId) {
    try {
      const res = await apiBridge.cancelCexOrder({ userId, orderId, pair });
      setSnapshot(res.snapshot);
    } catch (err) {
      setOrderErr(err.message);
    }
  }

  async function handleDeposit() {
    setTransferErr(null);
    setTransferMsg(null);
    try {
      const res = await apiBridge.cexDeposit({
        userId,
        asset: transferAsset,
        amount: Number(transferAmount),
        pair,
      });
      setSnapshot(res.snapshot);
      setReconcileRes(res.snapshot?.reconciliation || null);
      setTransferMsg(`Deposited ${transferAmount} ${transferAsset} to exchange ledger.`);
    } catch (err) {
      setTransferErr(err.message);
    }
  }

  async function handleWithdraw() {
    setTransferErr(null);
    setTransferMsg(null);
    try {
      const res = await apiBridge.cexWithdraw({
        userId,
        asset: transferAsset,
        amount: Number(transferAmount),
        destination: transferDest,
        pair,
      });
      setSnapshot(res.snapshot);
      setReconcileRes(res.snapshot?.reconciliation || null);
      setTransferMsg(`Withdrew ${transferAmount} ${transferAsset} from exchange ledger.`);
    } catch (err) {
      setTransferErr(err.message);
    }
  }

  async function handleUpdateAdmin(patch) {
    const res = await apiBridge.updateCexAdminConfig({
      userId,
      pair,
      ...patch,
    });
    setSnapshot(res);
  }

  async function handleReconcile() {
    const res = await apiBridge.reconcileCexLedger();
    setReconcileRes(res);
  }

  const pairs = snapshot?.config?.pairs || [];
  const bids = snapshot?.orderBook?.bids || [];
  const asks = snapshot?.orderBook?.asks || [];
  const balances = snapshot?.balances || {};

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <CollectibleCard>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b-[3px] border-[#111111] bg-[#111111] px-6 py-5 text-white">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-2xl font-extrabold md:text-3xl">
                Sense1 CEX Spot Exchange
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                  wsConnected ? 'bg-[#10B981] text-white' : 'bg-slate-600 text-white'
                }`}
              >
                <Activity className="h-3 w-3" />
                {wsConnected ? 'WS Live' : 'HTTP Sync'}
              </span>
            </div>
            <p className="mt-1 text-xs font-bold text-white/80">
              Price-Time Priority matching engine with isolated double-entry ledger &amp; CCXT market feed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pairs.map((p) => (
              <button
                key={p.pair}
                type="button"
                onClick={() => {
                  setPair(p.pair);
                  const midMap = {
                    'BTC/USDT': '95000',
                    'ETH/USDT': '3400',
                    'SOL/USDT': '195',
                    'BNB/USDT': '680',
                  };
                  setPrice(midMap[p.pair] || '100');
                }}
                className={`vault-btn rounded-xl px-3 py-2 text-xs font-extrabold ${
                  pair === p.pair ? 'bg-[#FFD600] text-[#111111]' : 'bg-white text-[#111111]'
                }`}
              >
                {p.pair}
                {p.halted && <span className="ml-1 text-[#EF4444]">(HALT)</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'trade', label: 'Spot Trading', Icon: ArrowLeftRight },
              { id: 'balances', label: 'Balances & Ledger', Icon: Wallet },
              { id: 'admin', label: 'Admin & Risk', Icon: ShieldAlert },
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

          {extTicker?.last && (
            <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 py-1.5 text-xs font-extrabold">
              CCXT External ({extTicker.provider}):{' '}
              <span className="font-mono text-[#2563EB]">${extTicker.last.toLocaleString()}</span>{' '}
              <span className={extTicker.changePct24h >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                ({extTicker.changePct24h >= 0 ? '+' : ''}
                {extTicker.changePct24h?.toFixed(2)}%)
              </span>
            </div>
          )}
        </div>
      </CollectibleCard>

      {/* SUBTAB 1: SPOT TRADING */}
      {subTab === 'trade' && (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr_1fr]">
          {/* Chart + Recent Trades */}
          <div className="space-y-6">
            <CandlestickMiniChart candles={snapshot?.candles} pair={pair} />

            <CollectibleCard className="p-4">
              <h3 className="mb-3 font-display text-sm font-extrabold uppercase">
                Recent Market Trades ({snapshot?.trades?.length || 0})
              </h3>
              <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs font-bold">
                {(snapshot?.trades || []).slice(0, 15).map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-[#FFFDF7] px-2.5 py-1.5"
                  >
                    <span className={t.side === 'buy' ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                      ${Number(t.price).toLocaleString()}
                    </span>
                    <span className="font-mono">{t.quantity}</span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(t.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
                {(!snapshot?.trades || snapshot.trades.length === 0) && (
                  <p className="text-xs text-slate-500">No trades executed on {pair} yet.</p>
                )}
              </div>
            </CollectibleCard>
          </div>

          {/* Live L2 Order Book */}
          <CollectibleCard className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-sm font-extrabold uppercase">L2 Order Book</h3>
              <span className="font-mono text-[11px] font-bold text-slate-500">
                Spread: {snapshot?.orderBook?.spread ?? 'N/A'}
              </span>
            </div>

            <div className="space-y-1 text-xs font-bold">
              <div className="grid grid-cols-3 text-[10px] font-extrabold uppercase text-slate-400">
                <span>Price</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Total</span>
              </div>
              {/* Asks */}
              {[...asks].reverse().map((a) => (
                <button
                  key={`ask-${a.price}`}
                  type="button"
                  onClick={() => setPrice(String(a.price))}
                  className="grid w-full grid-cols-3 rounded bg-[#EF4444]/10 px-2 py-1 text-left font-mono text-[#EF4444] hover:bg-[#EF4444]/20"
                >
                  <span>{a.price.toLocaleString()}</span>
                  <span className="text-right">{a.quantity}</span>
                  <span className="text-right">{a.total.toLocaleString()}</span>
                </button>
              ))}
              <div className="my-2 border-y-2 border-dashed border-slate-300 py-1 text-center font-mono text-xs font-extrabold">
                Best Bid: {snapshot?.orderBook?.bestBid ?? '-'} / Best Ask:{' '}
                {snapshot?.orderBook?.bestAsk ?? '-'}
              </div>
              {/* Bids */}
              {bids.map((b) => (
                <button
                  key={`bid-${b.price}`}
                  type="button"
                  onClick={() => setPrice(String(b.price))}
                  className="grid w-full grid-cols-3 rounded bg-[#10B981]/10 px-2 py-1 text-left font-mono text-[#10B981] hover:bg-[#10B981]/20"
                >
                  <span>{b.price.toLocaleString()}</span>
                  <span className="text-right">{b.quantity}</span>
                  <span className="text-right">{b.total.toLocaleString()}</span>
                </button>
              ))}
            </div>
          </CollectibleCard>

          {/* Order Ticket + Open Orders */}
          <div className="space-y-6">
            <CollectibleCard className="p-5">
              <form onSubmit={handlePlaceOrder} className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSide('buy')}
                    className={`vault-btn rounded-xl py-2 text-xs font-extrabold uppercase ${
                      side === 'buy' ? 'bg-[#10B981] text-white' : 'bg-white'
                    }`}
                  >
                    Buy
                  </button>
                  <button
                    type="button"
                    onClick={() => setSide('sell')}
                    className={`vault-btn rounded-xl py-2 text-xs font-extrabold uppercase ${
                      side === 'sell' ? 'bg-[#EF4444] text-white' : 'bg-white'
                    }`}
                  >
                    Sell
                  </button>
                </div>

                <div className="flex gap-2">
                  {['limit', 'market'].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setOrderType(t)}
                      className={`flex-1 rounded-lg border-2 border-[#111111] py-1.5 text-xs font-extrabold uppercase ${
                        orderType === t ? 'bg-[#FFD600]' : 'bg-white'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {orderType === 'limit' && (
                  <div>
                    <label className="mb-1 block text-[11px] font-extrabold uppercase text-slate-600">
                      Limit Price ({currentPairCfg?.quote || 'USDT'})
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      className="w-full rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] px-3 py-2 font-mono text-sm font-extrabold"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[11px] font-extrabold uppercase text-slate-600">
                    Quantity ({currentPairCfg?.base || 'BTC'})
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-xl border-[2.5px] border-[#111111] bg-[#FFFDF7] px-3 py-2 font-mono text-sm font-extrabold"
                  />
                </div>

                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-2.5 text-[11px] font-bold">
                  <div>
                    Available {currentPairCfg?.quote || 'USDT'}:{' '}
                    <span className="font-mono">
                      {balances[currentPairCfg?.quote || 'USDT']?.available ?? 0}
                    </span>
                  </div>
                  <div>
                    Available {currentPairCfg?.base || 'BTC'}:{' '}
                    <span className="font-mono">
                      {balances[currentPairCfg?.base || 'BTC']?.available ?? 0}
                    </span>
                  </div>
                  <div className="text-slate-500">
                    Fees: Maker {snapshot?.config?.makerFeeBps ?? 10} bps / Taker{' '}
                    {snapshot?.config?.takerFeeBps ?? 20} bps
                  </div>
                </div>

                {orderErr && <p className="text-xs font-extrabold text-rose-700">{orderErr}</p>}
                {orderMsg && <p className="text-xs font-extrabold text-emerald-700">{orderMsg}</p>}

                <button
                  type="submit"
                  disabled={orderBusy}
                  className={`vault-btn w-full rounded-xl py-3 font-display text-sm font-extrabold uppercase text-white ${
                    side === 'buy' ? 'bg-[#10B981]' : 'bg-[#EF4444]'
                  }`}
                >
                  {orderBusy
                    ? 'Matching...'
                    : `${side.toUpperCase()} ${orderType.toUpperCase()} ${currentPairCfg?.base || ''}`}
                </button>
              </form>
            </CollectibleCard>

            <CollectibleCard className="p-4">
              <h3 className="mb-2 font-display text-sm font-extrabold uppercase">
                Your Orders ({snapshot?.userOrders?.length || 0})
              </h3>
              <div className="max-h-48 space-y-2 overflow-y-auto text-xs font-bold">
                {(snapshot?.userOrders || []).map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 py-2"
                  >
                    <div>
                      <span className={o.side === 'buy' ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                        {o.side.toUpperCase()}
                      </span>{' '}
                      {o.pair} • {o.filledQuantity}/{o.quantity} ({o.status})
                    </div>
                    {['open', 'partial'].includes(o.status) && (
                      <button
                        type="button"
                        onClick={() => handleCancelOrder(o.id)}
                        className="rounded-lg border-2 border-[#111111] bg-white px-2 py-0.5 text-[10px] font-extrabold uppercase hover:bg-[#FFD600]"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                ))}
                {(!snapshot?.userOrders || snapshot.userOrders.length === 0) && (
                  <p className="text-xs text-slate-500">No orders placed yet. Deposit USDT or BTC first.</p>
                )}
              </div>
            </CollectibleCard>
          </div>
        </div>
      )}

      {/* SUBTAB 2: BALANCES & DOUBLE-ENTRY LEDGER */}
      {subTab === 'balances' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <CollectibleCard className="p-6">
            <h3 className="font-display text-xl font-extrabold uppercase">
              Exchange Account Balances
            </h3>
            <p className="mt-1 text-xs font-bold text-slate-500">
              Isolated CEX double-entry balances (separate from your on-chain Web3 wallet).
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {['USDT', 'BTC', 'ETH', 'SOL', 'BNB'].map((asset) => {
                const b = balances[asset] || { available: 0, locked: 0, total: 0 };
                return (
                  <div
                    key={asset}
                    className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3"
                  >
                    <div className="font-display text-base font-extrabold">{asset}</div>
                    <div className="mt-1 font-mono text-xs font-bold">
                      Available: {b.available}
                    </div>
                    <div className="font-mono text-xs text-slate-500">
                      In Orders: {b.locked} • Total: {b.total}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 space-y-3 rounded-2xl border-[2.5px] border-[#111111] bg-[#FFFDF7] p-4">
              <h4 className="font-display text-sm font-extrabold uppercase">
                Deposit / Withdraw Funds
              </h4>
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  value={transferAsset}
                  onChange={(e) => setTransferAsset(e.target.value)}
                  className="rounded-xl border-2 border-[#111111] bg-white px-3 py-2 text-xs font-extrabold"
                >
                  {['USDT', 'BTC', 'ETH', 'SOL', 'BNB'].map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="Amount"
                  className="rounded-xl border-2 border-[#111111] bg-white px-3 py-2 font-mono text-xs font-extrabold"
                />
              </div>
              <input
                type="text"
                value={transferDest}
                onChange={(e) => setTransferDest(e.target.value)}
                placeholder="Withdrawal destination address (optional for deposit)"
                className="w-full rounded-xl border-2 border-[#111111] bg-white px-3 py-2 font-mono text-xs font-bold"
              />
              {transferErr && <p className="text-xs font-extrabold text-rose-700">{transferErr}</p>}
              {transferMsg && <p className="text-xs font-extrabold text-emerald-700">{transferMsg}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleDeposit}
                  className="vault-btn flex-1 rounded-xl bg-[#10B981] py-2.5 text-xs font-extrabold uppercase text-white"
                >
                  Deposit {transferAsset}
                </button>
                <button
                  type="button"
                  onClick={handleWithdraw}
                  className="vault-btn flex-1 rounded-xl bg-[#FF7A00] py-2.5 text-xs font-extrabold uppercase text-white"
                >
                  Withdraw {transferAsset}
                </button>
              </div>
            </div>
          </CollectibleCard>

          <CollectibleCard className="p-6">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display text-xl font-extrabold uppercase">
                <BookOpen className="h-5 w-5" /> Double-Entry Journal
              </h3>
              <span className="font-mono text-xs font-extrabold text-slate-500">
                {snapshot?.journalEntries?.length || 0} entries
              </span>
            </div>
            <div className="max-h-[430px] space-y-2 overflow-y-auto text-xs font-bold">
              {(snapshot?.journalEntries || []).map((j) => (
                <div
                  key={j.id}
                  className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-2.5"
                >
                  <div className="flex justify-between">
                    <span className="uppercase text-[#2563EB]">{j.kind}</span>
                    <span className="font-mono">
                      {j.amount} {j.asset}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-600">
                    DR: {j.debitAccount} → CR: {j.creditAccount}
                  </div>
                </div>
              ))}
            </div>
          </CollectibleCard>
        </div>
      )}

      {/* SUBTAB 3: ADMIN TRADING CONTROLS & RECONCILIATION */}
      {subTab === 'admin' && (
        <div className="grid gap-6 md:grid-cols-2">
          <CollectibleCard className="p-6">
            <h3 className="font-display text-xl font-extrabold uppercase">
              Admin Risk &amp; Fee Controls
            </h3>
            <div className="mt-4 space-y-4">
              <div className="flex items-center justify-between rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                <span className="text-xs font-extrabold uppercase">Global Circuit Breaker</span>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateAdmin({ globalHalted: !snapshot?.config?.globalHalted })
                  }
                  className={`vault-btn rounded-xl px-4 py-1.5 text-xs font-extrabold uppercase text-white ${
                    snapshot?.config?.globalHalted ? 'bg-[#EF4444]' : 'bg-[#10B981]'
                  }`}
                >
                  {snapshot?.config?.globalHalted ? 'HALTED (Resume)' : 'ACTIVE (Halt All)'}
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3">
                <span className="text-xs font-extrabold uppercase">
                  {pair} Market Status
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateAdmin({ haltPair: !currentPairCfg?.halted })}
                  className={`vault-btn rounded-xl px-4 py-1.5 text-xs font-extrabold uppercase text-white ${
                    currentPairCfg?.halted ? 'bg-[#EF4444]' : 'bg-[#2563EB]'
                  }`}
                >
                  {currentPairCfg?.halted ? 'PAIR HALTED (Resume)' : 'TRADING (Halt Pair)'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                    Maker Fee (bps)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={makerBps}
                    onChange={(e) => setMakerBps(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 py-2 font-mono text-xs font-extrabold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-extrabold uppercase text-slate-600">
                    Taker Fee (bps)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={takerBps}
                    onChange={(e) => setTakerBps(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 py-2 font-mono text-xs font-extrabold"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleUpdateAdmin({
                    makerFeeBps: Number(makerBps),
                    takerFeeBps: Number(takerBps),
                  })
                }
                className="vault-btn w-full rounded-xl bg-[#FFD600] py-2.5 text-xs font-extrabold uppercase"
              >
                Update Fee Schedule
              </button>
            </div>
          </CollectibleCard>

          <CollectibleCard className="p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-extrabold uppercase">
                Ledger Reconciliation
              </h3>
              <button
                type="button"
                onClick={handleReconcile}
                className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold uppercase"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Reconcile Now
              </button>
            </div>

            {reconcileRes && (
              <div className="mt-4 space-y-3">
                <div
                  className={`flex items-center gap-2 rounded-xl border-2 border-[#111111] p-3 text-sm font-extrabold ${
                    reconcileRes.balanced
                      ? 'bg-[#10B981] text-white'
                      : 'bg-[#EF4444] text-white'
                  }`}
                >
                  {reconcileRes.balanced ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <XCircle className="h-5 w-5" />
                  )}
                  {reconcileRes.balanced
                    ? 'Double-Entry Invariant Passed (Zero-Sum Verified)'
                    : reconcileRes.reason}
                </div>
                <div className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-3 text-xs font-bold">
                  <div>Accounts Checked: {reconcileRes.checkedAccounts}</div>
                  <div>Journal Entries: {reconcileRes.totalEntries}</div>
                  <div className="mt-2 font-mono text-[11px]">
                    Net Asset Sums: {JSON.stringify(reconcileRes.totalsByAsset)}
                  </div>
                </div>
              </div>
            )}
          </CollectibleCard>
        </div>
      )}
    </div>
  );
}
