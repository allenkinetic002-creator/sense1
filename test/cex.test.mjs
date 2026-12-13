import assert from 'node:assert/strict';
import {
  createInitialExchangeState,
  placeOrder,
  cancelOrder,
  getOrderBook,
} from '../shared/cex/matchingEngine.mjs';
import {
  depositFunds,
  withdrawFunds,
  getUserBalances,
  reconcileLedger,
} from '../shared/cex/ledger.mjs';
import { fetchExternalTicker } from '../shared/cex/ccxtAdapter.mjs';

async function runTests() {
  console.log('1. Testing Double-Entry Ledger & Isolation...');
  const state = createInitialExchangeState();
  depositFunds(state.ledger, { userId: 'alice', asset: 'USDT', amount: 50000 });
  depositFunds(state.ledger, { userId: 'bob', asset: 'BTC', amount: 1 });
  assert.equal(getUserBalances(state.ledger, 'alice').USDT.available, 50000);
  assert.equal(getUserBalances(state.ledger, 'bob').BTC.available, 1);
  assert.equal(reconcileLedger(state.ledger).balanced, true);
  console.log('   Double-entry deposit & reconciliation OK.');

  console.log('2. Testing Price-Time Priority (FIFO) Matching & Partial Fills...');
  // Bob posts a resting sell limit at 95050 (inside the [94850, 95150] spread)
  const bobSell = placeOrder(state, {
    userId: 'bob',
    pair: 'BTC/USDT',
    side: 'sell',
    type: 'limit',
    price: 95050,
    quantity: 0.4,
  });
  assert.equal(bobSell.order.status, 'open');

  // Alice places a buy limit at 95100 for 0.25 BTC -> must fill Bob's 95050 at 95050 (price improvement)
  const aliceBuy = placeOrder(state, {
    userId: 'alice',
    pair: 'BTC/USDT',
    side: 'buy',
    type: 'limit',
    price: 95100,
    quantity: 0.25,
  });
  assert.equal(aliceBuy.order.status, 'filled');
  assert.equal(aliceBuy.executedTrades.length, 1);
  assert.equal(aliceBuy.executedTrades[0].price, 95050);
  assert.equal(aliceBuy.executedTrades[0].quantity, 0.25);
  assert.equal(getUserBalances(state.ledger, 'alice').BTC.available, 0.25);
  assert.equal(reconcileLedger(state.ledger).balanced, true);
  console.log('   FIFO matching, partial fill & price improvement OK.');

  console.log('3. Testing Order Cancellation & Fund Unlocking...');
  const aliceOpen = placeOrder(state, {
    userId: 'alice',
    pair: 'ETH/USDT',
    side: 'buy',
    type: 'limit',
    price: 2000,
    quantity: 1,
  });
  assert.equal(aliceOpen.order.status, 'open');
  assert.ok(getUserBalances(state.ledger, 'alice').USDT.locked > 0);
  const cancelled = cancelOrder(state, { userId: 'alice', orderId: aliceOpen.order.id });
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(getUserBalances(state.ledger, 'alice').USDT.locked, 0);
  assert.equal(reconcileLedger(state.ledger).balanced, true);
  console.log('   Cancellation & unlock OK.');

  console.log('4. Testing Failure Recovery (Insufficient Funds, Halt, Unauthorized Cancel)...');
  assert.throws(
    () =>
      withdrawFunds(state.ledger, {
        userId: 'alice',
        asset: 'USDT',
        amount: 9999999,
      }),
    /Insufficient available/
  );
  state.config.globalHalted = true;
  assert.throws(
    () =>
      placeOrder(state, {
        userId: 'alice',
        pair: 'BTC/USDT',
        side: 'buy',
        type: 'market',
        quantity: 0.01,
      }),
    /halted/
  );
  state.config.globalHalted = false;
  assert.throws(
    () => cancelOrder(state, { userId: 'alice', orderId: bobSell.order.id }),
    /Unauthorized/
  );
  assert.equal(reconcileLedger(state.ledger).balanced, true);
  console.log('   Failure recovery & authorization guards OK.');

  console.log('5. Testing Concurrent Market Orders & Final Reconciliation...');
  const concurrent = await Promise.all([
    Promise.resolve().then(() =>
      placeOrder(state, {
        userId: 'alice',
        pair: 'BTC/USDT',
        side: 'buy',
        type: 'market',
        quantity: 0.05,
      })
    ),
    Promise.resolve().then(() =>
      placeOrder(state, {
        userId: 'bob',
        pair: 'BTC/USDT',
        side: 'sell',
        type: 'limit',
        price: 94800,
        quantity: 0.1,
      })
    ),
  ]);
  assert.equal(concurrent.length, 2);
  const book = getOrderBook(state, 'BTC/USDT');
  assert.ok(book.bids.length > 0 && book.asks.length > 0);
  const rec = reconcileLedger(state.ledger);
  assert.equal(rec.balanced, true);
  console.log('   Concurrent orders & zero-sum ledger reconciliation OK:', rec.totalsByAsset);

  console.log('6. Testing CCXT External Market Data Adapter (BTC/USDT)...');
  const ticker = await fetchExternalTicker('BTC/USDT');
  console.log('   CCXT/REST Ticker:', ticker.provider, 'last:', ticker.last);
  assert.ok(ticker.pair === 'BTC/USDT');

  console.log('All CEX tests passed!');
}

runTests().catch((err) => {
  console.error('CEX test failed:', err);
  process.exit(1);
});
