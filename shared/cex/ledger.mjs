/**
 * Double-Entry Accounting Ledger for TokenVault CEX.
 * Strictly isolated from on-chain wallet balances.
 *
 * Account naming convention:
 * - "treasury:external"     -> External deposit/withdrawal source & sink
 * - "user:<id>:available"   -> User's spendable trading balance
 * - "user:<id>:locked"      -> User's balance reserved in open limit orders
 * - "exchange:fees"         -> Protocol maker/taker fee revenue account
 *
 * Conservation invariant: For every asset, the sum of all account balances == 0.
 */

const EPSILON = 1e-9;

function roundAmt(n) {
  return Math.round(Number(n) * 1e8) / 1e8;
}

export function createInitialLedgerState() {
  return {
    accounts: {}, // { [accountKey]: { [asset]: number } }
    entries: [], // Double-entry journal lines
    transfers: [], // Deposit / Withdrawal history
  };
}

function getRawBalance(ledger, account, asset) {
  return Number(ledger.accounts[account]?.[asset] || 0);
}

function addRawBalance(ledger, account, asset, delta) {
  if (!ledger.accounts[account]) ledger.accounts[account] = {};
  const next = roundAmt(getRawBalance(ledger, account, asset) + delta);
  ledger.accounts[account][asset] = next;
  return next;
}

export function postDoubleEntry(ledger, { debitAccount, creditAccount, asset, amount, kind, refId }) {
  const amt = roundAmt(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error(`Invalid ledger amount: ${amount}`);
  }
  if (!debitAccount || !creditAccount || debitAccount === creditAccount) {
    throw new Error('Invalid debit/credit accounts for double-entry posting.');
  }

  // Standard double-entry: debit decreases liability/source or increases asset;
  // here all user/fee accounts are liabilities/equity and treasury:external is the contra-asset,
  // so debitAccount -= amt and creditAccount += amt guarantees sum(all accounts) === 0.
  addRawBalance(ledger, debitAccount, asset, -amt);
  addRawBalance(ledger, creditAccount, asset, amt);

  const entry = {
    id: `je-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    kind,
    refId: refId || null,
    asset,
    amount: amt,
    debitAccount,
    creditAccount,
  };
  ledger.entries.unshift(entry);
  if (ledger.entries.length > 500) {
    ledger.entries.length = 500;
  }
  return entry;
}

export function getUserBalances(ledger, userId) {
  const availAcc = `user:${userId}:available`;
  const lockAcc = `user:${userId}:locked`;
  const assets = new Set([
    ...Object.keys(ledger.accounts[availAcc] || {}),
    ...Object.keys(ledger.accounts[lockAcc] || {}),
  ]);
  const result = {};
  for (const asset of assets) {
    const available = roundAmt(getRawBalance(ledger, availAcc, asset));
    const locked = roundAmt(getRawBalance(ledger, lockAcc, asset));
    result[asset] = {
      available,
      locked,
      total: roundAmt(available + locked),
    };
  }
  return result;
}

export function depositFunds(ledger, { userId, asset, amount, txRef = null }) {
  const amt = roundAmt(amount);
  if (!Number.isFinite(amt) || amt <= 0) throw new Error('Deposit amount must be positive.');
  const cleanAsset = String(asset || '').trim().toUpperCase();
  if (!cleanAsset) throw new Error('Asset is required.');

  const transfer = {
    id: `dep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'deposit',
    userId,
    asset: cleanAsset,
    amount: amt,
    status: 'completed',
    txRef,
    timestamp: new Date().toISOString(),
  };
  postDoubleEntry(ledger, {
    debitAccount: 'treasury:external',
    creditAccount: `user:${userId}:available`,
    asset: cleanAsset,
    amount: amt,
    kind: 'deposit',
    refId: transfer.id,
  });
  ledger.transfers.unshift(transfer);
  if (ledger.transfers.length > 200) ledger.transfers.length = 200;
  return transfer;
}

export function withdrawFunds(ledger, { userId, asset, amount, destination = '' }) {
  const amt = roundAmt(amount);
  if (!Number.isFinite(amt) || amt <= 0) throw new Error('Withdrawal amount must be positive.');
  const cleanAsset = String(asset || '').trim().toUpperCase();
  const avail = getRawBalance(ledger, `user:${userId}:available`, cleanAsset);
  if (avail + EPSILON < amt) {
    throw new Error(`Insufficient available ${cleanAsset} balance (${avail} < ${amt}).`);
  }

  const transfer = {
    id: `wdr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'withdrawal',
    userId,
    asset: cleanAsset,
    amount: amt,
    destination: destination || 'External Wallet',
    status: 'completed',
    timestamp: new Date().toISOString(),
  };
  postDoubleEntry(ledger, {
    debitAccount: `user:${userId}:available`,
    creditAccount: 'treasury:external',
    asset: cleanAsset,
    amount: amt,
    kind: 'withdrawal',
    refId: transfer.id,
  });
  ledger.transfers.unshift(transfer);
  if (ledger.transfers.length > 200) ledger.transfers.length = 200;
  return transfer;
}

export function lockUserFunds(ledger, { userId, asset, amount, orderId }) {
  const amt = roundAmt(amount);
  const avail = getRawBalance(ledger, `user:${userId}:available`, asset);
  if (avail + EPSILON < amt) {
    throw new Error(`Insufficient available ${asset} balance (${avail} < ${amt}).`);
  }
  return postDoubleEntry(ledger, {
    debitAccount: `user:${userId}:available`,
    creditAccount: `user:${userId}:locked`,
    asset,
    amount: amt,
    kind: 'order_lock',
    refId: orderId,
  });
}

export function unlockUserFunds(ledger, { userId, asset, amount, orderId }) {
  const amt = roundAmt(amount);
  if (amt <= 0) return null;
  const locked = getRawBalance(ledger, `user:${userId}:locked`, asset);
  const safeAmt = Math.min(amt, locked);
  if (safeAmt <= 0) return null;
  return postDoubleEntry(ledger, {
    debitAccount: `user:${userId}:locked`,
    creditAccount: `user:${userId}:available`,
    asset,
    amount: safeAmt,
    kind: 'order_unlock',
    refId: orderId,
  });
}

export function reconcileLedger(ledger) {
  const totalsByAsset = {};
  for (const [account, balances] of Object.entries(ledger.accounts)) {
    for (const [asset, val] of Object.entries(balances)) {
      totalsByAsset[asset] = roundAmt((totalsByAsset[asset] || 0) + Number(val || 0));
      if (!account.startsWith('treasury:') && Number(val) < -EPSILON) {
        return {
          balanced: false,
          reason: `Negative non-treasury balance in ${account} for ${asset}: ${val}`,
          totalsByAsset,
        };
      }
    }
  }
  for (const [asset, net] of Object.entries(totalsByAsset)) {
    if (Math.abs(net) > 1e-6) {
      return {
        balanced: false,
        reason: `Asset ${asset} out of balance (net=${net})`,
        totalsByAsset,
      };
    }
  }
  return {
    balanced: true,
    checkedAccounts: Object.keys(ledger.accounts).length,
    totalEntries: ledger.entries.length,
    totalsByAsset,
  };
}
