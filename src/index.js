import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { runSecurityScan } from '../shared/scanner/engine.mjs';
import { CHAINS } from '../shared/scanner/validators.mjs';
import {
  getMarketOverview,
  universalSearch,
  getTokenDetail,
  getHistoricalChart,
} from '../shared/explorer/engine.mjs';
import { castRocketVote, buildRankedTrendingList } from '../shared/explorer/votes.mjs';
import { getLockerChains, findLockerChain } from '../shared/locker/chains.mjs';
import { readOnChainTokenMetadata, rpcCallWithFallback } from '../shared/locker/rpc.mjs';
import {
  verifyAndCreateLockRecord,
  queryLocks,
  summarizeTokenLocks,
  buildLockAlerts,
} from '../shared/locker/service.mjs';
import { computeAntiRugAssessment } from '../shared/antirug/engine.mjs';
import {
  getLaunchpadChains,
  computeBuyQuote,
  computeSellQuote,
  verifyLaunchDeployment,
  createLaunchRecord,
  applyCurveTrade,
  queryLaunches,
  buildCreatorProfile,
} from '../shared/launchpad/service.mjs';
import {
  createInitialExchangeState,
  placeOrder as placeCexOrderInEngine,
  cancelOrder as cancelCexOrderInEngine,
  getCexSnapshot,
} from '../shared/cex/matchingEngine.mjs';
import {
  depositFunds as cexDepositFunds,
  withdrawFunds as cexWithdrawFunds,
  reconcileLedger as reconcileCexLedgerState,
} from '../shared/cex/ledger.mjs';
import { fetchExternalTicker } from '../shared/cex/ccxtAdapter.mjs';
import {
  DEX_CHAINS,
  getDexQuote,
  buildDexSwapTx,
  verifyDexSwapTx,
  getDexPools,
} from '../shared/dex/service.mjs';

const resolver = new Resolver();
const HISTORY_KEY = 'scan_history_v1';
const WATCHLIST_KEY = 'explorer_watchlist_v1';
const SEARCH_HISTORY_KEY = 'explorer_search_history_v1';
const ROCKET_VOTES_KEY = 'explorer_rocket_votes_v1';
const LOCKS_KEY = 'locker_records_v1';
const LOCKER_CONTRACTS_KEY = 'locker_contracts_v1';
const LAUNCHES_KEY = 'launchpad_launches_v1';
const CEX_KEY = 'cex_exchange_state_v1';
const DEX_HISTORY_KEY = 'dex_swap_history_v1';
const MAX_HISTORY = 30;

resolver.define('getChains', async () => {
  return Object.values(CHAINS);
});

resolver.define('scanToken', async ({ payload }) => {
  const { chainId, address, forceRefresh } = payload || {};
  const report = await runSecurityScan({
    chainId,
    address,
    fetchFn: api.fetch,
    forceRefresh: Boolean(forceRefresh),
  });

  const existing = (await kvs.get(HISTORY_KEY)) || [];
  const filtered = existing.filter(
    (item) => !(item.chain?.id === report.chain.id && item.address === report.address)
  );
  const updated = [report, ...filtered].slice(0, MAX_HISTORY);
  await kvs.set(HISTORY_KEY, updated);

  return report;
});

resolver.define('getHistory', async () => {
  return (await kvs.get(HISTORY_KEY)) || [];
});

resolver.define('clearHistory', async () => {
  await kvs.set(HISTORY_KEY, []);
  return { ok: true };
});

resolver.define('getJiraProjects', async () => {
  const res = await api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=25`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Jira project lookup failed (${res.status})`);
  }
  const data = await res.json();
  return (data.values || []).map((p) => ({ id: p.id, key: p.key, name: p.name }));
});

resolver.define('createJiraAlert', async ({ payload }) => {
  const { projectKey, report } = payload || {};
  if (!projectKey || !report) {
    throw new Error('Missing projectKey or scan report.');
  }

  const riskLines = (report.findings || [])
    .filter((f) => f.status === 'risk')
    .slice(0, 8)
    .map((f) => `[${f.severity.toUpperCase()}] ${f.title} (${f.provider}): ${f.description}`)
    .join('\n');

  const summary = `[TokenVault] ${report.token?.symbol || 'Token'} (${report.chain?.shortName}) — ${report.assessment?.label}`;
  const bodyText = [
    `Token: ${report.token?.name} (${report.token?.symbol})`,
    `Chain: ${report.chain?.name}`,
    `Contract: ${report.address}`,
    `Assessment: ${report.assessment?.label} (Risk Score: ${report.assessment?.riskScore ?? 'N/A'}/100)`,
    `Scanned At: ${report.scannedAt}`,
    '',
    'Key Findings:',
    riskLines || 'No risk findings flagged by completed providers.',
  ].join('\n');

  const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        summary,
        issuetype: { name: 'Task' },
        description: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: bodyText }],
            },
          ],
        },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Jira issue creation failed (${res.status}): ${errText}`);
  }

  const created = await res.json();
  return { key: created.key, id: created.id };
});

// --- Crypto Explorer Resolvers ---
resolver.define('explorerOverview', async ({ payload }) => {
  return getMarketOverview({ chainId: payload?.chainId || 'all', fetchFn: api.fetch });
});

resolver.define('explorerSearch', async ({ payload }) => {
  return universalSearch({
    query: payload?.query || '',
    chainId: payload?.chainId || 'all',
    fetchFn: api.fetch,
  });
});

resolver.define('explorerDetail', async ({ payload }) => {
  return getTokenDetail({ ...(payload || {}), fetchFn: api.fetch });
});

resolver.define('explorerChart', async ({ payload }) => {
  return getHistoricalChart({ ...(payload || {}), fetchFn: api.fetch });
});

resolver.define('getWatchlist', async () => {
  return (await kvs.get(WATCHLIST_KEY)) || [];
});

resolver.define('getTrendingLeaderboard', async ({ payload }) => {
  const { chainId = 'all', limit = 10, walletAddress = '' } = payload || {};
  const ov = await getMarketOverview({ chainId, fetchFn: api.fetch });
  const combined = [
    ...(ov.trending || []),
    ...(ov.topMarketCap || []),
    ...(ov.gainers || []),
    ...(ov.trendingPools || []),
    ...(ov.newPools || []),
  ];
  const voteState = await kvs.get(ROCKET_VOTES_KEY);
  return buildRankedTrendingList(voteState, combined, { limit, walletAddress });
});

resolver.define('voteTrendingToken', async ({ payload }) => {
  const { walletAddress, token, chainId = 'all', limit = 10 } = payload || {};
  const voteState = await kvs.get(ROCKET_VOTES_KEY);
  const nextState = castRocketVote(voteState, { walletAddress, token });
  await kvs.set(ROCKET_VOTES_KEY, nextState);
  const ov = await getMarketOverview({ chainId, fetchFn: api.fetch });
  const combined = [
    ...(ov.trending || []),
    ...(ov.topMarketCap || []),
    ...(ov.gainers || []),
    ...(ov.trendingPools || []),
    ...(ov.newPools || []),
  ];
  return buildRankedTrendingList(nextState, combined, { limit, walletAddress });
});

resolver.define('toggleWatchlist', async ({ payload }) => {
  const item = payload?.item;
  if (!item?.id) throw new Error('Missing watchlist item');
  const current = (await kvs.get(WATCHLIST_KEY)) || [];
  const exists = current.some((x) => x.id === item.id);
  const updated = exists ? current.filter((x) => x.id !== item.id) : [item, ...current].slice(0, 40);
  await kvs.set(WATCHLIST_KEY, updated);
  return updated;
});

resolver.define('getSearchHistory', async () => {
  return (await kvs.get(SEARCH_HISTORY_KEY)) || [];
});

resolver.define('addSearchHistory', async ({ payload }) => {
  const item = payload?.item;
  if (!item?.id) return (await kvs.get(SEARCH_HISTORY_KEY)) || [];
  const current = (await kvs.get(SEARCH_HISTORY_KEY)) || [];
  const updated = [item, ...current.filter((x) => x.id !== item.id)].slice(0, 15);
  await kvs.set(SEARCH_HISTORY_KEY, updated);
  return updated;
});

// --- Multi-Chain Token Locker & Anti-Rug Resolvers ---
resolver.define('getLockerChains', async () => {
  const savedContracts = (await kvs.get(LOCKER_CONTRACTS_KEY)) || {};
  return getLockerChains().map((c) => {
    const addr = savedContracts[c.id] || c.lockerContractAddress;
    return { ...c, lockerContractAddress: addr, lockingEnabled: Boolean(addr) };
  });
});

resolver.define('registerLockerContract', async ({ payload }) => {
  const { chainId, contractAddress } = payload || {};
  const chain = findLockerChain(chainId);
  if (!chain || chain.family !== 'evm') {
    throw new Error(`Unsupported EVM chain: ${chainId}`);
  }
  if (!/^0x[a-fA-F0-9]{40}$/.test(contractAddress || '')) {
    throw new Error('Invalid contract address format.');
  }
  const { result: code } = await rpcCallWithFallback(
    chain.rpcUrls,
    'eth_getCode',
    [contractAddress, 'latest'],
    api.fetch
  );
  if (!code || code === '0x' || code === '0x0') {
    throw new Error(`No smart contract bytecode found at ${contractAddress} on ${chain.name}.`);
  }
  const savedContracts = (await kvs.get(LOCKER_CONTRACTS_KEY)) || {};
  savedContracts[chainId] = contractAddress;
  await kvs.set(LOCKER_CONTRACTS_KEY, savedContracts);
  return { ok: true, chain: { ...chain, lockerContractAddress: contractAddress, lockingEnabled: true } };
});

resolver.define('readTokenMetadata', async ({ payload }) => {
  const { chainId, tokenAddress, walletAddress } = payload || {};
  const chain = findLockerChain(chainId);
  if (!chain) throw new Error(`Unsupported chain: ${chainId}`);
  return readOnChainTokenMetadata({ chain, tokenAddress, walletAddress, fetchFn: api.fetch });
});

resolver.define('verifyAndSaveLock', async ({ payload }) => {
  const { chainId, txHash, tokenAddress, lockerContractAddress } = payload || {};
  const savedContracts = (await kvs.get(LOCKER_CONTRACTS_KEY)) || {};
  const record = await verifyAndCreateLockRecord({
    chainId,
    txHash,
    tokenAddress,
    lockerContractAddress: lockerContractAddress || savedContracts[chainId] || null,
    fetchFn: api.fetch,
  });
  const existing = (await kvs.get(LOCKS_KEY)) || [];
  const updated = [record, ...existing.filter((x) => x.id !== record.id)];
  await kvs.set(LOCKS_KEY, updated);
  return record;
});

resolver.define('getLocks', async ({ payload }) => {
  const all = (await kvs.get(LOCKS_KEY)) || [];
  return queryLocks(all, payload || {});
});

resolver.define('getTokenLockSummary', async ({ payload }) => {
  const all = (await kvs.get(LOCKS_KEY)) || [];
  return summarizeTokenLocks(all, payload?.tokenAddress, payload?.chainId);
});

resolver.define('getAntiRugAssessment', async ({ payload }) => {
  const { chainId, address } = payload || {};
  const allLocks = (await kvs.get(LOCKS_KEY)) || [];
  const history = (await kvs.get(HISTORY_KEY)) || [];
  let scanReport =
    history.find(
      (h) => h.chain?.id === chainId && h.address?.toLowerCase() === (address || '').toLowerCase()
    ) || null;
  if (!scanReport && chainId && address) {
    try {
      scanReport = await runSecurityScan({ chainId, address, fetchFn: api.fetch });
    } catch {
      scanReport = null;
    }
  }
  const lockSummary = summarizeTokenLocks(allLocks, address, chainId);
  const assessment = computeAntiRugAssessment({ scanReport, lockSummary });
  const alerts = buildLockAlerts(lockSummary.records, scanReport);
  return { assessment, lockSummary, scanReport, alerts };
});

// --- Multi-Chain Token Launchpad Resolvers ---
resolver.define('getLaunchpadChains', async () => getLaunchpadChains());

resolver.define('getLaunches', async ({ payload }) => {
  const all = (await kvs.get(LAUNCHES_KEY)) || [];
  return queryLaunches(all, payload || {});
});

resolver.define('getLaunchDetail', async ({ payload }) => {
  const all = (await kvs.get(LAUNCHES_KEY)) || [];
  const found = all.find((x) => x.id === payload?.id);
  if (!found) throw new Error('Launch not found.');
  return found;
});

resolver.define('createLaunch', async ({ payload }) => {
  await verifyLaunchDeployment(payload || {});
  const record = createLaunchRecord({ ...(payload || {}), verifiedOnChain: true });
  const existing = (await kvs.get(LAUNCHES_KEY)) || [];
  const updated = [record, ...existing.filter((x) => x.id !== record.id)];
  await kvs.set(LAUNCHES_KEY, updated);
  return record;
});

resolver.define('getCreatorProfile', async ({ payload }) => {
  const all = (await kvs.get(LAUNCHES_KEY)) || [];
  return buildCreatorProfile(all, payload?.walletAddress);
});

resolver.define('getTradeQuote', async ({ payload }) => {
  const all = (await kvs.get(LAUNCHES_KEY)) || [];
  const launch = all.find((x) => x.id === payload?.launchId);
  if (!launch) throw new Error('Launch not found.');
  return payload?.side === 'sell'
    ? computeSellQuote(launch, payload?.amount)
    : computeBuyQuote(launch, payload?.amount);
});

resolver.define('recordTrade', async ({ payload }) => {
  const all = (await kvs.get(LAUNCHES_KEY)) || [];
  const idx = all.findIndex((x) => x.id === payload?.launchId);
  if (idx === -1) throw new Error('Launch not found.');
  const updatedLaunch = applyCurveTrade(all[idx], payload || {});
  all[idx] = updatedLaunch;
  await kvs.set(LAUNCHES_KEY, all);
  return updatedLaunch;
});

// --- Centralized Exchange (CEX) Resolvers ---
async function getOrInitCexState() {
  const existing = await kvs.get(CEX_KEY);
  if (existing) return existing;
  const init = createInitialExchangeState();
  await kvs.set(CEX_KEY, init);
  return init;
}

resolver.define('getCexState', async ({ payload, context }) => {
  const userId = payload?.userId || context?.accountId || 'forge-trader';
  const pair = payload?.pair || 'BTC/USDT';
  const st = await getOrInitCexState();
  return getCexSnapshot(st, { userId, pair });
});

resolver.define('placeCexOrder', async ({ payload, context }) => {
  const userId = payload?.userId || context?.accountId || 'forge-trader';
  const pair = payload?.pair || 'BTC/USDT';
  const st = await getOrInitCexState();
  const out = placeCexOrderInEngine(st, { ...payload, userId, pair });
  await kvs.set(CEX_KEY, st);
  return { ...out, snapshot: getCexSnapshot(st, { userId, pair }) };
});

resolver.define('cancelCexOrder', async ({ payload, context }) => {
  const userId = payload?.userId || context?.accountId || 'forge-trader';
  const st = await getOrInitCexState();
  const order = cancelCexOrderInEngine(st, { userId, orderId: payload?.orderId });
  await kvs.set(CEX_KEY, st);
  return { order, snapshot: getCexSnapshot(st, { userId, pair: order.pair }) };
});

resolver.define('cexDeposit', async ({ payload, context }) => {
  const userId = payload?.userId || context?.accountId || 'forge-trader';
  const pair = payload?.pair || 'BTC/USDT';
  const st = await getOrInitCexState();
  const transfer = cexDepositFunds(st.ledger, { userId, asset: payload?.asset, amount: payload?.amount });
  await kvs.set(CEX_KEY, st);
  return { transfer, snapshot: getCexSnapshot(st, { userId, pair }) };
});

resolver.define('cexWithdraw', async ({ payload, context }) => {
  const userId = payload?.userId || context?.accountId || 'forge-trader';
  const pair = payload?.pair || 'BTC/USDT';
  const st = await getOrInitCexState();
  const transfer = cexWithdrawFunds(st.ledger, {
    userId,
    asset: payload?.asset,
    amount: payload?.amount,
    destination: payload?.destination,
  });
  await kvs.set(CEX_KEY, st);
  return { transfer, snapshot: getCexSnapshot(st, { userId, pair }) };
});

resolver.define('updateCexAdminConfig', async ({ payload, context }) => {
  const userId = payload?.userId || context?.accountId || 'forge-trader';
  const pair = payload?.pair || 'BTC/USDT';
  const st = await getOrInitCexState();
  if (typeof payload?.globalHalted === 'boolean') st.config.globalHalted = payload.globalHalted;
  if (Number.isFinite(Number(payload?.makerFeeBps))) st.config.makerFeeBps = Math.max(0, Number(payload.makerFeeBps));
  if (Number.isFinite(Number(payload?.takerFeeBps))) st.config.takerFeeBps = Math.max(0, Number(payload.takerFeeBps));
  if (typeof payload?.haltPair === 'boolean') {
    const p = st.config.pairs.find((x) => x.pair === pair);
    if (p) p.halted = payload.haltPair;
  }
  await kvs.set(CEX_KEY, st);
  return getCexSnapshot(st, { userId, pair });
});

resolver.define('reconcileCexLedger', async () => {
  const st = await getOrInitCexState();
  return reconcileCexLedgerState(st.ledger);
});

resolver.define('getCexExternalTicker', async ({ payload }) => {
  return fetchExternalTicker(payload?.pair || 'BTC/USDT', api.fetch);
});

// --- Multi-Chain DEX Swap Resolvers ---
resolver.define('getDexChains', async () => DEX_CHAINS);

resolver.define('getDexQuote', async ({ payload }) => {
  return getDexQuote(payload || {}, api.fetch);
});

resolver.define('buildDexSwapTx', async ({ payload }) => {
  return buildDexSwapTx(payload || {}, api.fetch);
});

resolver.define('getDexPools', async ({ payload }) => {
  return getDexPools(payload?.chainId || 'ethereum', api.fetch);
});

resolver.define('recordDexSwap', async ({ payload }) => {
  const { verified } = await verifyDexSwapTx(
    { chainId: payload?.chainId, txHash: payload?.txHash },
    api.fetch
  );
  const record = {
    ...payload,
    verifiedOnChain: verified,
    status: verified ? 'confirmed' : 'submitted',
    timestamp: new Date().toISOString(),
  };
  const existing = (await kvs.get(DEX_HISTORY_KEY)) || [];
  const updated = [record, ...existing].slice(0, 50);
  await kvs.set(DEX_HISTORY_KEY, updated);
  return record;
});

resolver.define('getDexHistory', async () => {
  return (await kvs.get(DEX_HISTORY_KEY)) || [];
});

export const handler = resolver.getDefinitions();
