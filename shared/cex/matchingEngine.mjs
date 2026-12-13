/**
 * Price-Time Priority (FIFO) CEX Order Matching Engine.
 * Integrates atomically with the Double-Entry Accounting Ledger.
 */

import {
  createInitialLedgerState,
  depositFunds,
  lockUserFunds,
  unlockUserFunds,
  postDoubleEntry,
  getUserBalances,
  reconcileLedger,
} from './ledger.mjs';

const EPSILON = 1e-8;

function round8(n) {
  return Math.round(Number(n) * 1e8) / 1e8;
}

export const DEFAULT_PAIRS = [
  { pair: 'BTC/USDT', base: 'BTC', quote: 'USDT', minQty: 0.0001, maxQty: 100, halted: false },
  { pair: 'ETH/USDT', base: 'ETH', quote: 'USDT', minQty: 0.001, maxQty: 1000, halted: false },
  { pair: 'SOL/USDT', base: 'SOL', quote: 'USDT', minQty: 0.01, maxQty: 50000, halted: false },
  { pair: 'BNB/USDT', base: 'BNB', quote: 'USDT', minQty: 0.01, maxQty: 10000, halted: false },
];

export function createInitialExchangeState() {
  const state = {
    seq: 0,
    ledger: createInitialLedgerState(),
    config: {
      globalHalted: false,
      makerFeeBps: 10, // 0.10%
      takerFeeBps: 20, // 0.20%
      selfTradePrevention: true,
      pairs: DEFAULT_PAIRS.map((p) => ({ ...p })),
    },
    orders: [], // Open + historical orders
    trades: [], // Executed trades
    candles: {}, // { [pair]: [{ time, open, high, low, close, volume }] }
  };

  // Seed a liquidity-provider account (lp-bot) with initial resting depth so the book is immediately tradable
  depositFunds(state.ledger, { userId: 'lp-bot', asset: 'USDT', amount: 1000000, txRef: 'genesis-lp' });
  depositFunds(state.ledger, { userId: 'lp-bot', asset: 'BTC', amount: 25, txRef: 'genesis-lp' });
  depositFunds(state.ledger, { userId: 'lp-bot', asset: 'ETH', amount: 300, txRef: 'genesis-lp' });
  depositFunds(state.ledger, { userId: 'lp-bot', asset: 'SOL', amount: 5000, txRef: 'genesis-lp' });
  depositFunds(state.ledger, { userId: 'lp-bot', asset: 'BNB', amount: 1000, txRef: 'genesis-lp' });

  const seedBooks = [
    { pair: 'BTC/USDT', mid: 95000, qty: 0.15, step: 150 },
    { pair: 'ETH/USDT', mid: 3400, qty: 1.5, step: 15 },
    { pair: 'SOL/USDT', mid: 195, qty: 12, step: 1.5 },
    { pair: 'BNB/USDT', mid: 680, qty: 4, step: 4 },
  ];

  for (const s of seedBooks) {
    for (let i = 1; i <= 4; i += 1) {
      placeOrder(state, {
        userId: 'lp-bot',
        pair: s.pair,
        side: 'buy',
        type: 'limit',
        price: round8(s.mid - i * s.step),
        quantity: s.qty,
      });
      placeOrder(state, {
        userId: 'lp-bot',
        pair: s.pair,
        side: 'sell',
        type: 'limit',
        price: round8(s.mid + i * s.step),
        quantity: s.qty,
      });
    }
    state.candles[s.pair] = [
      { time: Date.now() - 3600_000 * 3, open: s.mid * 0.99, high: s.mid * 1.005, low: s.mid * 0.985, close: s.mid * 0.996, volume: s.qty * 3 },
      { time: Date.now() - 3600_000 * 2, open: s.mid * 0.996, high: s.mid * 1.01, low: s.mid * 0.992, close: s.mid * 1.002, volume: s.qty * 4 },
      { time: Date.now() - 3600_000, open: s.mid * 1.002, high: s.mid * 1.008, low: s.mid * 0.995, close: s.mid, volume: s.qty * 2 },
    ];
  }

  return state;
}

function getPairConfig(state, pair) {
  const clean = String(pair || '').toUpperCase();
  const cfg = state.config.pairs.find((p) => p.pair === clean);
  if (!cfg) throw new Error(`Unsupported trading pair: ${pair}`);
  return cfg;
}

function recordCandleTick(state, pair, price, volume) {
  if (!state.candles[pair]) state.candles[pair] = [];
  const list = state.candles[pair];
  const bucket = Math.floor(Date.now() / 60000) * 60000;
  const last = list[list.length - 1];
  if (last && last.time === bucket) {
    last.high = Math.max(last.high, price);
    last.low = Math.min(last.low, price);
    last.close = price;
    last.volume = round8(last.volume + volume);
  } else {
    list.push({
      time: bucket,
      open: last ? last.close : price,
      high: price,
      low: price,
      close: price,
      volume,
    });
    if (list.length > 100) list.shift();
  }
}

export function placeOrder(state, { userId, pair, side, type = 'limit', price, quantity }) {
  if (!userId) throw new Error('User ID is required.');
  if (state.config.globalHalted) throw new Error('Exchange trading is currently halted by admin.');

  const pairCfg = getPairConfig(state, pair);
  if (pairCfg.halted) throw new Error(`Trading for ${pairCfg.pair} is currently halted by admin.`);

  const cleanSide = String(side || '').toLowerCase();
  const cleanType = String(type || 'limit').toLowerCase();
  if (!['buy', 'sell'].includes(cleanSide)) throw new Error('Invalid order side.');
  if (!['limit', 'market'].includes(cleanType)) throw new Error('Invalid order type.');

  const qty = round8(quantity);
  if (!Number.isFinite(qty) || qty < pairCfg.minQty || qty > pairCfg.maxQty) {
    throw new Error(`Order quantity must be between ${pairCfg.minQty} and ${pairCfg.maxQty} ${pairCfg.base}.`);
  }

  let limitPrice = cleanType === 'limit' ? round8(price) : null;
  if (cleanType === 'limit' && (!Number.isFinite(limitPrice) || limitPrice <= 0)) {
    throw new Error('Limit price must be positive.');
  }

  const takerFeeRate = (state.config.takerFeeBps || 20) / 10000;
  const makerFeeRate = (state.config.makerFeeBps || 10) / 10000;

  state.seq += 1;
  const order = {
    id: `ord-${state.seq}-${Date.now()}`,
    seq: state.seq,
    userId,
    pair: pairCfg.pair,
    base: pairCfg.base,
    quote: pairCfg.quote,
    side: cleanSide,
    type: cleanType,
    price: limitPrice,
    quantity: qty,
    filledQuantity: 0,
    remainingQuantity: qty,
    status: 'open', // open | partial | filled | cancelled
    lockedAsset: cleanSide === 'buy' ? pairCfg.quote : pairCfg.base,
    lockedAmount: 0,
    createdAt: new Date().toISOString(),
  };

  // Pre-match fund reservation
  if (cleanSide === 'sell') {
    lockUserFunds(state.ledger, {
      userId,
      asset: pairCfg.base,
      amount: qty,
      orderId: order.id,
    });
    order.lockedAmount = qty;
  } else {
    // For buy limit: reserve price * qty * (1 + takerFeeRate)
    // For buy market: reserve available quote up to worst-case book cost
    const userQuoteAvail = getUserBalances(state.ledger, userId)[pairCfg.quote]?.available || 0;
    let reserveAmt = 0;
    if (cleanType === 'limit') {
      reserveAmt = round8(limitPrice * qty * (1 + takerFeeRate));
    } else {
      const asks = state.orders
        .filter((o) => o.pair === pairCfg.pair && o.side === 'sell' && ['open', 'partial'].includes(o.status))
        .sort((a, b) => a.price - b.price || a.seq - b.seq);
      if (asks.length === 0) throw new Error(`No sell liquidity available for market buy on ${pairCfg.pair}.`);
      let needed = 0;
      let rem = qty;
      for (const ask of asks) {
        const take = Math.min(rem, ask.remainingQuantity);
        needed += take * ask.price;
        rem -= take;
        if (rem <= EPSILON) break;
      }
      reserveAmt = round8(needed * (1 + takerFeeRate));
    }
    if (userQuoteAvail + EPSILON < reserveAmt) {
      throw new Error(`Insufficient ${pairCfg.quote} balance (need ${reserveAmt}, have ${userQuoteAvail}).`);
    }
    lockUserFunds(state.ledger, {
      userId,
      asset: pairCfg.quote,
      amount: reserveAmt,
      orderId: order.id,
    });
    order.lockedAmount = reserveAmt;
  }

  // Match against opposite resting orders (Price-Time Priority)
  const oppositeSide = cleanSide === 'buy' ? 'sell' : 'buy';
  const book = state.orders
    .filter(
      (o) =>
        o.pair === pairCfg.pair &&
        o.side === oppositeSide &&
        ['open', 'partial'].includes(o.status)
    )
    .sort((a, b) => {
      if (oppositeSide === 'sell') return a.price - b.price || a.seq - b.seq;
      return b.price - a.price || a.seq - b.seq;
    });

  const executedTrades = [];

  for (const maker of book) {
    if (order.remainingQuantity <= EPSILON) break;
    if (state.config.selfTradePrevention && maker.userId === order.userId) continue;

    if (cleanType === 'limit') {
      if (cleanSide === 'buy' && maker.price > limitPrice) break;
      if (cleanSide === 'sell' && maker.price < limitPrice) break;
    }

    const fillQty = round8(Math.min(order.remainingQuantity, maker.remainingQuantity));
    if (fillQty <= EPSILON) continue;

    const matchPrice = maker.price;
    const notional = round8(fillQty * matchPrice);
    const takerFee = round8(notional * takerFeeRate);
    const makerFee = round8(notional * makerFeeRate);

    const buyerId = cleanSide === 'buy' ? order.userId : maker.userId;
    const sellerId = cleanSide === 'sell' ? order.userId : maker.userId;
    const buyerFee = cleanSide === 'buy' ? takerFee : makerFee;
    const sellerFee = cleanSide === 'sell' ? takerFee : makerFee;

    // Settle Base asset: seller:locked -> buyer:available
    postDoubleEntry(state.ledger, {
      debitAccount: `user:${sellerId}:locked`,
      creditAccount: `user:${buyerId}:available`,
      asset: pairCfg.base,
      amount: fillQty,
      kind: 'trade_base',
      refId: order.id,
    });

    // Settle Quote asset: buyer:locked -> seller:available (minus sellerFee) + exchange:fees
    const buyerTotalQuote = round8(notional + buyerFee);
    const sellerNetQuote = round8(notional - sellerFee);

    if (sellerNetQuote > 0) {
      postDoubleEntry(state.ledger, {
        debitAccount: `user:${buyerId}:locked`,
        creditAccount: `user:${sellerId}:available`,
        asset: pairCfg.quote,
        amount: sellerNetQuote,
        kind: 'trade_quote',
        refId: order.id,
      });
    }
    const totalFees = round8(buyerFee + sellerFee);
    if (totalFees > 0) {
      postDoubleEntry(state.ledger, {
        debitAccount: `user:${buyerId}:locked`,
        creditAccount: 'exchange:fees',
        asset: pairCfg.quote,
        amount: totalFees,
        kind: 'trade_fee',
        refId: order.id,
      });
    }

    // Update order & maker locked amounts
    if (cleanSide === 'buy') {
      order.lockedAmount = round8(Math.max(0, order.lockedAmount - buyerTotalQuote));
    } else {
      order.lockedAmount = round8(Math.max(0, order.lockedAmount - fillQty));
    }

    if (maker.side === 'buy') {
      maker.lockedAmount = round8(Math.max(0, maker.lockedAmount - buyerTotalQuote));
    } else {
      maker.lockedAmount = round8(Math.max(0, maker.lockedAmount - fillQty));
    }

    order.filledQuantity = round8(order.filledQuantity + fillQty);
    order.remainingQuantity = round8(order.remainingQuantity - fillQty);
    maker.filledQuantity = round8(maker.filledQuantity + fillQty);
    maker.remainingQuantity = round8(maker.remainingQuantity - fillQty);
    maker.status = maker.remainingQuantity <= EPSILON ? 'filled' : 'partial';

    if (maker.status === 'filled' && maker.lockedAmount > 0) {
      unlockUserFunds(state.ledger, {
        userId: maker.userId,
        asset: maker.lockedAsset,
        amount: maker.lockedAmount,
        orderId: maker.id,
      });
      maker.lockedAmount = 0;
    }

    const trade = {
      id: `trd-${state.seq}-${executedTrades.length + 1}`,
      pair: pairCfg.pair,
      price: matchPrice,
      quantity: fillQty,
      notional,
      side: cleanSide,
      buyerId,
      sellerId,
      makerOrderId: maker.id,
      takerOrderId: order.id,
      feeQuote: totalFees,
      timestamp: new Date().toISOString(),
    };
    state.trades.unshift(trade);
    executedTrades.push(trade);
    recordCandleTick(state, pairCfg.pair, matchPrice, fillQty);
  }

  if (state.trades.length > 300) state.trades.length = 300;

  if (order.remainingQuantity <= EPSILON) {
    order.status = 'filled';
    order.remainingQuantity = 0;
    if (order.lockedAmount > 0) {
      unlockUserFunds(state.ledger, {
        userId: order.userId,
        asset: order.lockedAsset,
        amount: order.lockedAmount,
        orderId: order.id,
      });
      order.lockedAmount = 0;
    }
  } else if (cleanType === 'market') {
    // Unfilled remainder of market order is cancelled and funds unlocked
    order.status = order.filledQuantity > 0 ? 'partial' : 'cancelled';
    if (order.lockedAmount > 0) {
      unlockUserFunds(state.ledger, {
        userId: order.userId,
        asset: order.lockedAsset,
        amount: order.lockedAmount,
        orderId: order.id,
      });
      order.lockedAmount = 0;
    }
  } else {
    order.status = order.filledQuantity > 0 ? 'partial' : 'open';
  }

  state.orders.unshift(order);
  if (state.orders.length > 500) state.orders.length = 500;

  return { order, executedTrades };
}

export function cancelOrder(state, { userId, orderId }) {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) throw new Error('Order not found.');
  if (order.userId !== userId) throw new Error('Unauthorized: order belongs to another user.');
  if (!['open', 'partial'].includes(order.status)) {
    throw new Error(`Order cannot be cancelled (status: ${order.status}).`);
  }

  if (order.lockedAmount > 0) {
    unlockUserFunds(state.ledger, {
      userId: order.userId,
      asset: order.lockedAsset,
      amount: order.lockedAmount,
      orderId: order.id,
    });
    order.lockedAmount = 0;
  }
  order.status = 'cancelled';
  return order;
}

export function getOrderBook(state, pair, depth = 15) {
  const pairCfg = getPairConfig(state, pair);
  const openOrders = state.orders.filter(
    (o) => o.pair === pairCfg.pair && ['open', 'partial'].includes(o.status) && o.remainingQuantity > EPSILON
  );

  const agg = (side) => {
    const map = new Map();
    for (const o of openOrders) {
      if (o.side !== side) continue;
      map.set(o.price, round8((map.get(o.price) || 0) + o.remainingQuantity));
    }
    const levels = Array.from(map.entries()).map(([price, quantity]) => ({
      price,
      quantity,
      total: round8(price * quantity),
    }));
    levels.sort((a, b) => (side === 'buy' ? b.price - a.price : a.price - b.price));
    return levels.slice(0, depth);
  };

  const bids = agg('buy');
  const asks = agg('sell');
  const bestBid = bids[0]?.price || null;
  const bestAsk = asks[0]?.price || null;
  const spread = bestBid && bestAsk ? round8(bestAsk - bestBid) : null;

  return { pair: pairCfg.pair, bids, asks, bestBid, bestAsk, spread };
}

export function getCexSnapshot(state, { userId = 'demo-trader', pair = 'BTC/USDT' } = {}) {
  const orderBook = getOrderBook(state, pair);
  const pairTrades = state.trades.filter((t) => t.pair === pair).slice(0, 40);
  const userOrders = state.orders.filter((o) => o.userId === userId).slice(0, 50);
  const balances = getUserBalances(state.ledger, userId);
  const reconciliation = reconcileLedger(state.ledger);

  return {
    pair,
    config: state.config,
    orderBook,
    trades: pairTrades,
    candles: state.candles[pair] || [],
    userOrders,
    balances,
    transfers: state.ledger.transfers.filter((t) => t.userId === userId).slice(0, 30),
    journalEntries: state.ledger.entries.slice(0, 40),
    reconciliation,
  };
}
