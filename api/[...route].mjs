import fs from 'node:fs/promises';
import path from 'node:path';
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

const TMP_DIR = '/tmp';

async function readJsonState(name, fallback) {
  try {
    const raw = await fs.readFile(path.join(TMP_DIR, `sense1-${name}.json`), 'utf8');
    return JSON.parse(raw);
  } catch {
    return typeof fallback === 'function' ? fallback() : fallback;
  }
}

async function writeJsonState(name, value) {
  try {
    await fs.writeFile(path.join(TMP_DIR, `sense1-${name}.json`), JSON.stringify(value), 'utf8');
  } catch {
    // ignore read-only fs errors
  }
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function getJiraAuth() {
  const baseUrl = (process.env.JIRA_BASE_URL || '').replace(/\/+$/, '');
  const email = process.env.JIRA_EMAIL || '';
  const token = process.env.JIRA_API_TOKEN || '';
  if (!baseUrl || !email || !token) return null;
  return {
    baseUrl,
    auth: 'Basic ' + Buffer.from(`${email}:${token}`).toString('base64'),
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const urlObj = new URL(req.url || '/', 'http://localhost');
  const route = urlObj.pathname;

  try {
    // --- Scanner ---
    if (route === '/api/chains' && req.method === 'GET') {
      return sendJson(res, 200, Object.values(CHAINS));
    }
    if (route === '/api/scan' && req.method === 'POST') {
      const { chainId, address, forceRefresh } = await parseBody(req);
      const report = await runSecurityScan({ chainId, address, forceRefresh: Boolean(forceRefresh) });
      const history = await readJsonState('history', []);
      const updated = [
        report,
        ...history.filter((x) => !(x.chain?.id === report.chain.id && x.address === report.address)),
      ].slice(0, 30);
      await writeJsonState('history', updated);
      return sendJson(res, 200, report);
    }
    if (route === '/api/history' && req.method === 'GET') {
      return sendJson(res, 200, await readJsonState('history', []));
    }
    if (route === '/api/history' && req.method === 'DELETE') {
      await writeJsonState('history', []);
      return sendJson(res, 200, { ok: true });
    }

    // --- Jira ---
    if (route === '/api/jira/projects' && req.method === 'GET') {
      const jira = getJiraAuth();
      if (!jira) return sendJson(res, 200, []);
      const r = await fetch(`${jira.baseUrl}/rest/api/3/project/search?maxResults=25`, {
        headers: { Authorization: jira.auth, Accept: 'application/json' },
      });
      if (!r.ok) return sendJson(res, r.status, { error: 'Jira project lookup failed' });
      const data = await r.json();
      return sendJson(
        res,
        200,
        (data.values || []).map((p) => ({ id: p.id, key: p.key, name: p.name }))
      );
    }
    if (route === '/api/jira/issue' && req.method === 'POST') {
      const jira = getJiraAuth();
      if (!jira) return sendJson(res, 400, { error: 'Jira credentials not configured.' });
      const { projectKey, report } = await parseBody(req);
      const summary = `[Sense1] ${report?.token?.symbol || 'Token'} (${report?.chain?.shortName}) — ${report?.assessment?.label}`;
      const r = await fetch(`${jira.baseUrl}/rest/api/3/issue`, {
        method: 'POST',
        headers: {
          Authorization: jira.auth,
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
                  content: [{ type: 'text', text: `Contract: ${report?.address} | Risk: ${report?.assessment?.riskScore ?? 'N/A'}/100` }],
                },
              ],
            },
          },
        }),
      });
      if (!r.ok) return sendJson(res, r.status, { error: await r.text() });
      const created = await r.json();
      return sendJson(res, 200, {
        key: created.key,
        id: created.id,
        url: `${jira.baseUrl}/browse/${created.key}`,
      });
    }

    // --- Crypto Explorer ---
    if (route === '/api/explorer/overview' && req.method === 'GET') {
      return sendJson(res, 200, await getMarketOverview({ chainId: urlObj.searchParams.get('chainId') || 'all' }));
    }
    if (route === '/api/explorer/search' && req.method === 'GET') {
      return sendJson(
        res,
        200,
        await universalSearch({
          query: urlObj.searchParams.get('q') || '',
          chainId: urlObj.searchParams.get('chainId') || 'all',
        })
      );
    }
    if (route === '/api/explorer/detail' && req.method === 'POST') {
      return sendJson(res, 200, await getTokenDetail(await parseBody(req)));
    }
    if (route === '/api/explorer/leaderboard' && req.method === 'POST') {
      const { chainId = 'all', limit = 10, walletAddress = '' } = await parseBody(req);
      const ov = await getMarketOverview({ chainId });
      const combined = [
        ...(ov.trending || []),
        ...(ov.topMarketCap || []),
        ...(ov.gainers || []),
        ...(ov.trendingPools || []),
        ...(ov.newPools || []),
      ];
      const st = await readJsonState('explorer', { watchlist: [], searchHistory: [], rocketVotes: null });
      return sendJson(res, 200, buildRankedTrendingList(st.rocketVotes, combined, { limit, walletAddress }));
    }
    if (route === '/api/explorer/vote' && req.method === 'POST') {
      const { walletAddress, token, chainId = 'all', limit = 10 } = await parseBody(req);
      const st = await readJsonState('explorer', { watchlist: [], searchHistory: [], rocketVotes: null });
      st.rocketVotes = castRocketVote(st.rocketVotes, { walletAddress, token });
      await writeJsonState('explorer', st);
      const ov = await getMarketOverview({ chainId });
      const combined = [
        ...(ov.trending || []),
        ...(ov.topMarketCap || []),
        ...(ov.gainers || []),
        ...(ov.trendingPools || []),
        ...(ov.newPools || []),
      ];
      return sendJson(res, 200, buildRankedTrendingList(st.rocketVotes, combined, { limit, walletAddress }));
    }
    if (route === '/api/explorer/chart' && req.method === 'POST') {
      return sendJson(res, 200, await getHistoricalChart(await parseBody(req)));
    }
    if (route === '/api/explorer/watchlist' && req.method === 'GET') {
      const st = await readJsonState('explorer', { watchlist: [], searchHistory: [] });
      return sendJson(res, 200, st.watchlist || []);
    }
    if (route === '/api/explorer/watchlist/toggle' && req.method === 'POST') {
      const { item } = await parseBody(req);
      const st = await readJsonState('explorer', { watchlist: [], searchHistory: [] });
      const cur = st.watchlist || [];
      st.watchlist = cur.some((x) => x.id === item?.id)
        ? cur.filter((x) => x.id !== item?.id)
        : [item, ...cur].slice(0, 40);
      await writeJsonState('explorer', st);
      return sendJson(res, 200, st.watchlist);
    }
    if (route === '/api/explorer/search-history' && req.method === 'GET') {
      const st = await readJsonState('explorer', { watchlist: [], searchHistory: [] });
      return sendJson(res, 200, st.searchHistory || []);
    }
    if (route === '/api/explorer/search-history' && req.method === 'POST') {
      const { item } = await parseBody(req);
      const st = await readJsonState('explorer', { watchlist: [], searchHistory: [] });
      if (item?.id) {
        st.searchHistory = [item, ...(st.searchHistory || []).filter((x) => x.id !== item.id)].slice(0, 15);
        await writeJsonState('explorer', st);
      }
      return sendJson(res, 200, st.searchHistory || []);
    }

    // --- Locker & Anti-Rug ---
    if (route === '/api/locker/chains' && req.method === 'GET') {
      const savedContracts = await readJsonState('locker-contracts', {});
      const list = getLockerChains().map((c) => {
        const addr = savedContracts[c.id] || c.lockerContractAddress;
        return { ...c, lockerContractAddress: addr, lockingEnabled: Boolean(addr) };
      });
      return sendJson(res, 200, list);
    }
    if (route === '/api/locker/register-contract' && req.method === 'POST') {
      const { chainId, contractAddress } = await parseBody(req);
      const chain = findLockerChain(chainId);
      if (!chain || chain.family !== 'evm') {
        return sendJson(res, 400, { error: `Unsupported EVM chain: ${chainId}` });
      }
      if (!/^0x[a-fA-F0-9]{40}$/.test(contractAddress || '')) {
        return sendJson(res, 400, { error: 'Invalid contract address format.' });
      }
      const { result: code } = await rpcCallWithFallback(chain.rpcUrls, 'eth_getCode', [
        contractAddress,
        'latest',
      ]);
      if (!code || code === '0x' || code === '0x0') {
        return sendJson(res, 400, {
          error: `No smart contract bytecode found at ${contractAddress} on ${chain.name}.`,
        });
      }
      const savedContracts = await readJsonState('locker-contracts', {});
      savedContracts[chainId] = contractAddress;
      await writeJsonState('locker-contracts', savedContracts);
      return sendJson(res, 200, {
        ok: true,
        chain: { ...chain, lockerContractAddress: contractAddress, lockingEnabled: true },
      });
    }
    if (route === '/api/locker/token-meta' && req.method === 'POST') {
      const { chainId, tokenAddress, walletAddress } = await parseBody(req);
      const chain = findLockerChain(chainId);
      if (!chain) return sendJson(res, 400, { error: `Unsupported chain: ${chainId}` });
      return sendJson(res, 200, await readOnChainTokenMetadata({ chain, tokenAddress, walletAddress }));
    }
    if (route === '/api/locker/verify' && req.method === 'POST') {
      const body = await parseBody(req);
      const savedContracts = await readJsonState('locker-contracts', {});
      const record = await verifyAndCreateLockRecord({
        ...body,
        lockerContractAddress: body.lockerContractAddress || savedContracts[body.chainId] || null,
      });
      const all = await readJsonState('locks', []);
      await writeJsonState('locks', [record, ...all.filter((x) => x.id !== record.id)]);
      return sendJson(res, 200, record);
    }
    if (route === '/api/locker/locks' && req.method === 'POST') {
      return sendJson(res, 200, queryLocks(await readJsonState('locks', []), await parseBody(req)));
    }
    if (route === '/api/locker/token-summary' && req.method === 'POST') {
      const { tokenAddress, chainId } = await parseBody(req);
      return sendJson(res, 200, summarizeTokenLocks(await readJsonState('locks', []), tokenAddress, chainId));
    }
    if (route === '/api/antirug' && req.method === 'POST') {
      const { chainId, address } = await parseBody(req);
      const allLocks = await readJsonState('locks', []);
      const history = await readJsonState('history', []);
      let scanReport =
        history.find((h) => h.chain?.id === chainId && h.address?.toLowerCase() === (address || '').toLowerCase()) ||
        null;
      if (!scanReport && chainId && address) {
        try {
          scanReport = await runSecurityScan({ chainId, address });
        } catch {
          scanReport = null;
        }
      }
      const lockSummary = summarizeTokenLocks(allLocks, address, chainId);
      return sendJson(res, 200, {
        assessment: computeAntiRugAssessment({ scanReport, lockSummary }),
        lockSummary,
        scanReport,
        alerts: buildLockAlerts(lockSummary.records, scanReport),
      });
    }

    // --- Launchpad ---
    if (route === '/api/launchpad/chains' && req.method === 'GET') {
      return sendJson(res, 200, getLaunchpadChains());
    }
    if (route === '/api/launchpad/launches' && req.method === 'POST') {
      return sendJson(res, 200, queryLaunches(await readJsonState('launches', []), await parseBody(req)));
    }
    if (route === '/api/launchpad/detail' && req.method === 'POST') {
      const { id } = await parseBody(req);
      const found = (await readJsonState('launches', [])).find((x) => x.id === id);
      return found ? sendJson(res, 200, found) : sendJson(res, 404, { error: 'Launch not found.' });
    }
    if (route === '/api/launchpad/create' && req.method === 'POST') {
      const payload = await parseBody(req);
      await verifyLaunchDeployment(payload);
      const record = createLaunchRecord({ ...payload, verifiedOnChain: true });
      const all = await readJsonState('launches', []);
      await writeJsonState('launches', [record, ...all.filter((x) => x.id !== record.id)]);
      return sendJson(res, 200, record);
    }
    if (route === '/api/launchpad/creator' && req.method === 'POST') {
      const { walletAddress } = await parseBody(req);
      return sendJson(res, 200, buildCreatorProfile(await readJsonState('launches', []), walletAddress));
    }
    if (route === '/api/launchpad/quote' && req.method === 'POST') {
      const { launchId, side, amount } = await parseBody(req);
      const launch = (await readJsonState('launches', [])).find((x) => x.id === launchId);
      if (!launch) return sendJson(res, 404, { error: 'Launch not found.' });
      return sendJson(res, 200, side === 'sell' ? computeSellQuote(launch, amount) : computeBuyQuote(launch, amount));
    }
    if (route === '/api/launchpad/trade' && req.method === 'POST') {
      const payload = await parseBody(req);
      const all = await readJsonState('launches', []);
      const idx = all.findIndex((x) => x.id === payload.launchId);
      if (idx === -1) return sendJson(res, 404, { error: 'Launch not found.' });
      all[idx] = applyCurveTrade(all[idx], payload);
      await writeJsonState('launches', all);
      return sendJson(res, 200, all[idx]);
    }

    // --- CEX ---
    if (route === '/api/cex/state' && req.method === 'POST') {
      const { userId = 'demo-trader', pair = 'BTC/USDT' } = await parseBody(req);
      const st = await readJsonState('cex', createInitialExchangeState);
      return sendJson(res, 200, getCexSnapshot(st, { userId, pair }));
    }
    if (route === '/api/cex/order' && req.method === 'POST') {
      const body = await parseBody(req);
      const userId = body.userId || 'demo-trader';
      const pair = body.pair || 'BTC/USDT';
      const st = await readJsonState('cex', createInitialExchangeState);
      const out = placeCexOrderInEngine(st, { ...body, userId, pair });
      await writeJsonState('cex', st);
      return sendJson(res, 200, { ...out, snapshot: getCexSnapshot(st, { userId, pair }) });
    }
    if (route === '/api/cex/cancel' && req.method === 'POST') {
      const { userId = 'demo-trader', orderId, pair = 'BTC/USDT' } = await parseBody(req);
      const st = await readJsonState('cex', createInitialExchangeState);
      const order = cancelCexOrderInEngine(st, { userId, orderId });
      await writeJsonState('cex', st);
      return sendJson(res, 200, { order, snapshot: getCexSnapshot(st, { userId, pair: order.pair || pair }) });
    }
    if (route === '/api/cex/deposit' && req.method === 'POST') {
      const { userId = 'demo-trader', asset, amount, pair = 'BTC/USDT' } = await parseBody(req);
      const st = await readJsonState('cex', createInitialExchangeState);
      const transfer = cexDepositFunds(st.ledger, { userId, asset, amount });
      await writeJsonState('cex', st);
      return sendJson(res, 200, { transfer, snapshot: getCexSnapshot(st, { userId, pair }) });
    }
    if (route === '/api/cex/withdraw' && req.method === 'POST') {
      const { userId = 'demo-trader', asset, amount, destination, pair = 'BTC/USDT' } = await parseBody(req);
      const st = await readJsonState('cex', createInitialExchangeState);
      const transfer = cexWithdrawFunds(st.ledger, { userId, asset, amount, destination });
      await writeJsonState('cex', st);
      return sendJson(res, 200, { transfer, snapshot: getCexSnapshot(st, { userId, pair }) });
    }
    if (route === '/api/cex/admin' && req.method === 'POST') {
      const { userId = 'demo-trader', pair = 'BTC/USDT', globalHalted, makerFeeBps, takerFeeBps, haltPair } =
        await parseBody(req);
      const st = await readJsonState('cex', createInitialExchangeState);
      if (typeof globalHalted === 'boolean') st.config.globalHalted = globalHalted;
      if (Number.isFinite(Number(makerFeeBps))) st.config.makerFeeBps = Math.max(0, Number(makerFeeBps));
      if (Number.isFinite(Number(takerFeeBps))) st.config.takerFeeBps = Math.max(0, Number(takerFeeBps));
      if (typeof haltPair === 'boolean') {
        const p = st.config.pairs.find((x) => x.pair === pair);
        if (p) p.halted = haltPair;
      }
      await writeJsonState('cex', st);
      return sendJson(res, 200, getCexSnapshot(st, { userId, pair }));
    }
    if (route === '/api/cex/reconcile' && req.method === 'POST') {
      const st = await readJsonState('cex', createInitialExchangeState);
      return sendJson(res, 200, reconcileCexLedgerState(st.ledger));
    }
    if (route === '/api/cex/external-ticker' && req.method === 'POST') {
      const { pair = 'BTC/USDT' } = await parseBody(req);
      return sendJson(res, 200, await fetchExternalTicker(pair));
    }

    // --- DEX ---
    if (route === '/api/dex/chains' && req.method === 'GET') {
      return sendJson(res, 200, DEX_CHAINS);
    }
    if (route === '/api/dex/quote' && req.method === 'POST') {
      return sendJson(res, 200, await getDexQuote(await parseBody(req)));
    }
    if (route === '/api/dex/build' && req.method === 'POST') {
      return sendJson(res, 200, await buildDexSwapTx(await parseBody(req)));
    }
    if (route === '/api/dex/pools' && req.method === 'POST') {
      const { chainId = 'ethereum' } = await parseBody(req);
      return sendJson(res, 200, await getDexPools(chainId));
    }
    if (route === '/api/dex/record' && req.method === 'POST') {
      const body = await parseBody(req);
      const { verified } = await verifyDexSwapTx({ chainId: body.chainId, txHash: body.txHash });
      const record = {
        ...body,
        verifiedOnChain: verified,
        status: verified ? 'confirmed' : 'submitted',
        timestamp: new Date().toISOString(),
      };
      const existing = await readJsonState('dex-history', []);
      await writeJsonState('dex-history', [record, ...existing].slice(0, 50));
      return sendJson(res, 200, record);
    }
    if (route === '/api/dex/history' && req.method === 'GET') {
      return sendJson(res, 200, await readJsonState('dex-history', []));
    }

    return sendJson(res, 404, { error: 'API route not found' });
  } catch (err) {
    return sendJson(res, 400, { error: err.message || 'Serverless request error' });
  }
}
