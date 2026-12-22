import 'dotenv/config';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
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
  getOrderBook as getCexOrderBook,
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_BUILD_DIR = path.join(ROOT_DIR, 'static', 'frontend', 'build');
const HISTORY_FILE = path.join(ROOT_DIR, 'server', 'scan-history.json');
const EXPLORER_STATE_FILE = path.join(ROOT_DIR, 'server', 'explorer-state.json');
const LOCKS_FILE = path.join(ROOT_DIR, 'server', 'locks-state.json');
const LAUNCHES_FILE = path.join(ROOT_DIR, 'server', 'launches-state.json');
const CEX_FILE = path.join(ROOT_DIR, 'server', 'cex-state.json');
const DEX_HISTORY_FILE = path.join(ROOT_DIR, 'server', 'dex-history.json');
const PORT = Number(process.env.PORT || 4100);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

function getJiraAuthHeader() {
  const email = process.env.JIRA_EMAIL;
  const token = process.env.JIRA_API_TOKEN;
  if (!email || !token) return null;
  return 'Basic ' + Buffer.from(`${email}:${token}`).toString('base64');
}

async function readHistory() {
  try {
    const raw = await fs.readFile(HISTORY_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function writeHistory(items) {
  await fs.writeFile(HISTORY_FILE, JSON.stringify(items, null, 2), 'utf8');
}

async function readExplorerState() {
  try {
    const raw = await fs.readFile(EXPLORER_STATE_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { watchlist: [], searchHistory: [] };
  }
}

async function writeExplorerState(state) {
  await fs.writeFile(EXPLORER_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

async function readLocks() {
  try {
    const raw = await fs.readFile(LOCKS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function writeLocks(items) {
  await fs.writeFile(LOCKS_FILE, JSON.stringify(items, null, 2), 'utf8');
}

async function readLaunches() {
  try {
    const raw = await fs.readFile(LAUNCHES_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function writeLaunches(items) {
  await fs.writeFile(LAUNCHES_FILE, JSON.stringify(items, null, 2), 'utf8');
}

let cexMutex = Promise.resolve();
function withCexLock(fn) {
  const next = cexMutex.then(fn, fn);
  cexMutex = next.catch(() => {});
  return next;
}

async function readCexState() {
  try {
    const raw = await fs.readFile(CEX_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    const init = createInitialExchangeState();
    await fs.writeFile(CEX_FILE, JSON.stringify(init, null, 2), 'utf8');
    return init;
  }
}

async function writeCexState(state) {
  await fs.writeFile(CEX_FILE, JSON.stringify(state, null, 2), 'utf8');
}

const cexClients = new Set();
function broadcastCexUpdate(state, pair) {
  const payload = JSON.stringify({
    type: 'cex:update',
    pair,
    orderBook: getCexOrderBook(state, pair),
    trades: state.trades.filter((t) => t.pair === pair).slice(0, 40),
    candles: state.candles[pair] || [],
    timestamp: new Date().toISOString(),
  });
  for (const ws of cexClients) {
    if (ws.readyState === 1) {
      ws.send(payload);
    }
  }
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  try {
    if (req.url === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, jiraConfigured: Boolean(getJiraAuthHeader()) });
    }

    if (req.url === '/api/chains' && req.method === 'GET') {
      return sendJson(res, 200, Object.values(CHAINS));
    }

    if (req.url === '/api/scan' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const report = await runSecurityScan({
        chainId: body.chainId,
        address: body.address,
        forceRefresh: Boolean(body.forceRefresh),
      });

      const history = await readHistory();
      const filtered = history.filter(
        (item) => !(item.chain?.id === report.chain.id && item.address === report.address)
      );
      await writeHistory([report, ...filtered].slice(0, 30));

      return sendJson(res, 200, report);
    }

    if (req.url === '/api/history' && req.method === 'GET') {
      const history = await readHistory();
      return sendJson(res, 200, history);
    }

    if (req.url === '/api/history/clear' && req.method === 'POST') {
      await writeHistory([]);
      return sendJson(res, 200, { ok: true });
    }

    if (req.url === '/api/jira/projects' && req.method === 'GET') {
      const auth = getJiraAuthHeader();
      const baseUrl = process.env.JIRA_BASE_URL;
      if (!auth || !baseUrl) {
        return sendJson(res, 400, { error: 'Jira credentials not configured in .env' });
      }
      const r = await fetch(`${baseUrl}/rest/api/3/project/search?maxResults=25`, {
        headers: { Authorization: auth, Accept: 'application/json' },
      });
      if (!r.ok) {
        return sendJson(res, r.status, { error: `Jira error ${r.status}` });
      }
      const data = await r.json();
      return sendJson(
        res,
        200,
        (data.values || []).map((p) => ({ id: p.id, key: p.key, name: p.name }))
      );
    }

    if (req.url === '/api/jira/issue' && req.method === 'POST') {
      const auth = getJiraAuthHeader();
      const baseUrl = process.env.JIRA_BASE_URL;
      if (!auth || !baseUrl) {
        return sendJson(res, 400, { error: 'Jira credentials not configured in .env' });
      }
      const { projectKey, report } = await readJsonBody(req);
      if (!projectKey || !report) {
        return sendJson(res, 400, { error: 'Missing projectKey or report.' });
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

      const r = await fetch(`${baseUrl}/rest/api/3/issue`, {
        method: 'POST',
        headers: {
          Authorization: auth,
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
              content: [{ type: 'paragraph', content: [{ type: 'text', text: bodyText }] }],
            },
          },
        }),
      });

      if (!r.ok) {
        const text = await r.text();
        return sendJson(res, r.status, { error: `Jira create failed (${r.status}): ${text}` });
      }
      const created = await r.json();
      return sendJson(res, 200, {
        key: created.key,
        id: created.id,
        url: `${baseUrl}/browse/${created.key}`,
      });
    }

    // --- Crypto Explorer Endpoints ---
    if (req.url.startsWith('/api/explorer/overview') && req.method === 'GET') {
      const urlObj = new URL(req.url, `http://localhost:${PORT}`);
      const chainId = urlObj.searchParams.get('chainId') || 'all';
      return sendJson(res, 200, await getMarketOverview({ chainId }));
    }

    if (req.url.startsWith('/api/explorer/search') && req.method === 'GET') {
      const urlObj = new URL(req.url, `http://localhost:${PORT}`);
      const query = urlObj.searchParams.get('q') || '';
      const chainId = urlObj.searchParams.get('chainId') || 'all';
      return sendJson(res, 200, await universalSearch({ query, chainId }));
    }

    if (req.url === '/api/explorer/detail' && req.method === 'POST') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await getTokenDetail(body));
    }

    if (req.url === '/api/explorer/leaderboard' && req.method === 'POST') {
      const { chainId = 'all', limit = 10, walletAddress = '' } = await readJsonBody(req);
      const ov = await getMarketOverview({ chainId });
      const combined = [
        ...(ov.trending || []),
        ...(ov.topMarketCap || []),
        ...(ov.gainers || []),
        ...(ov.trendingPools || []),
        ...(ov.newPools || []),
      ];
      const st = await readExplorerState();
      return sendJson(res, 200, buildRankedTrendingList(st.rocketVotes, combined, { limit, walletAddress }));
    }

    if (req.url === '/api/explorer/vote' && req.method === 'POST') {
      const { walletAddress, token, chainId = 'all', limit = 10 } = await readJsonBody(req);
      const st = await readExplorerState();
      st.rocketVotes = castRocketVote(st.rocketVotes, { walletAddress, token });
      await writeExplorerState(st);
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

    if (req.url === '/api/explorer/chart' && req.method === 'POST') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await getHistoricalChart(body));
    }

    if (req.url === '/api/explorer/watchlist' && req.method === 'GET') {
      const st = await readExplorerState();
      return sendJson(res, 200, st.watchlist || []);
    }

    if (req.url === '/api/explorer/watchlist/toggle' && req.method === 'POST') {
      const { item } = await readJsonBody(req);
      if (!item?.id) return sendJson(res, 400, { error: 'Missing watchlist item' });
      const st = await readExplorerState();
      const current = st.watchlist || [];
      const exists = current.some((x) => x.id === item.id);
      st.watchlist = exists ? current.filter((x) => x.id !== item.id) : [item, ...current].slice(0, 40);
      await writeExplorerState(st);
      return sendJson(res, 200, st.watchlist);
    }

    if (req.url === '/api/explorer/search-history' && req.method === 'GET') {
      const st = await readExplorerState();
      return sendJson(res, 200, st.searchHistory || []);
    }

    if (req.url === '/api/explorer/search-history' && req.method === 'POST') {
      const { item } = await readJsonBody(req);
      const st = await readExplorerState();
      if (item?.id) {
        st.searchHistory = [item, ...(st.searchHistory || []).filter((x) => x.id !== item.id)].slice(0, 15);
        await writeExplorerState(st);
      }
      return sendJson(res, 200, st.searchHistory || []);
    }

    // --- Multi-Chain Token Locker & Anti-Rug Endpoints ---
    if (req.url === '/api/locker/chains' && req.method === 'GET') {
      return sendJson(res, 200, getLockerChains());
    }

    if (req.url === '/api/locker/register-contract' && req.method === 'POST') {
      const { chainId, contractAddress } = await readJsonBody(req);
      const chain = findLockerChain(chainId);
      if (!chain || chain.family !== 'evm') {
        return sendJson(res, 400, { error: `Unsupported EVM chain: ${chainId}` });
      }
      if (!/^0x[a-fA-F0-9]{40}$/.test(contractAddress || '')) {
        return sendJson(res, 400, { error: 'Invalid contract address format.' });
      }
      // Independently verify on-chain that a contract actually exists at this address
      const { result: code } = await rpcCallWithFallback(chain.rpcUrls, 'eth_getCode', [
        contractAddress,
        'latest',
      ]);
      if (!code || code === '0x' || code === '0x0') {
        return sendJson(res, 400, {
          error: `No smart contract bytecode found at ${contractAddress} on ${chain.name}.`,
        });
      }
      const envPath = path.join(ROOT_DIR, '.env');
      let rawEnv = '';
      try {
        rawEnv = await fs.readFile(envPath, 'utf8');
      } catch {
        rawEnv = '';
      }
      const lines = rawEnv.split(/\r?\n/);
      let replaced = false;
      const nextLines = lines.map((l) => {
        if (l.startsWith(`${chain.contractEnvKey}=`)) {
          replaced = true;
          return `${chain.contractEnvKey}=${contractAddress}`;
        }
        return l;
      });
      if (!replaced) {
        if (nextLines.length && nextLines[nextLines.length - 1] !== '') nextLines.push('');
        nextLines.push(`${chain.contractEnvKey}=${contractAddress}`);
      }
      await fs.writeFile(envPath, nextLines.join('\n'), 'utf8');
      process.env[chain.contractEnvKey] = contractAddress;
      return sendJson(res, 200, { ok: true, chain: findLockerChain(chainId) });
    }

    if (req.url === '/api/locker/token-meta' && req.method === 'POST') {
      const { chainId, tokenAddress, walletAddress } = await readJsonBody(req);
      const chain = findLockerChain(chainId);
      if (!chain) return sendJson(res, 400, { error: `Unsupported chain: ${chainId}` });
      return sendJson(res, 200, await readOnChainTokenMetadata({ chain, tokenAddress, walletAddress }));
    }

    if (req.url === '/api/locker/verify' && req.method === 'POST') {
      const { chainId, txHash, tokenAddress, lockerContractAddress } = await readJsonBody(req);
      const record = await verifyAndCreateLockRecord({
        chainId,
        txHash,
        tokenAddress,
        lockerContractAddress,
      });
      const existing = await readLocks();
      await writeLocks([record, ...existing.filter((x) => x.id !== record.id)]);
      return sendJson(res, 200, record);
    }

    if (req.url === '/api/locker/locks' && req.method === 'POST') {
      const filters = await readJsonBody(req);
      const all = await readLocks();
      return sendJson(res, 200, queryLocks(all, filters));
    }

    if (req.url === '/api/locker/token-summary' && req.method === 'POST') {
      const { tokenAddress, chainId } = await readJsonBody(req);
      const all = await readLocks();
      return sendJson(res, 200, summarizeTokenLocks(all, tokenAddress, chainId));
    }

    if (req.url === '/api/antirug' && req.method === 'POST') {
      const { chainId, address } = await readJsonBody(req);
      const allLocks = await readLocks();
      const history = await readHistory();
      let scanReport =
        history.find(
          (h) => h.chain?.id === chainId && h.address?.toLowerCase() === (address || '').toLowerCase()
        ) || null;
      if (!scanReport && chainId && address) {
        try {
          scanReport = await runSecurityScan({ chainId, address });
        } catch {
          scanReport = null;
        }
      }
      const lockSummary = summarizeTokenLocks(allLocks, address, chainId);
      const assessment = computeAntiRugAssessment({ scanReport, lockSummary });
      const alerts = buildLockAlerts(lockSummary.records, scanReport);
      return sendJson(res, 200, { assessment, lockSummary, scanReport, alerts });
    }

    // --- Multi-Chain Token Launchpad Endpoints ---
    if (req.url === '/api/launchpad/chains' && req.method === 'GET') {
      return sendJson(res, 200, getLaunchpadChains());
    }

    if (req.url === '/api/launchpad/launches' && req.method === 'POST') {
      const filters = await readJsonBody(req);
      const all = await readLaunches();
      return sendJson(res, 200, queryLaunches(all, filters));
    }

    if (req.url === '/api/launchpad/detail' && req.method === 'POST') {
      const { id } = await readJsonBody(req);
      const all = await readLaunches();
      const found = all.find((x) => x.id === id);
      if (!found) return sendJson(res, 404, { error: 'Launch not found.' });
      return sendJson(res, 200, found);
    }

    if (req.url === '/api/launchpad/create' && req.method === 'POST') {
      const payload = await readJsonBody(req);
      await verifyLaunchDeployment(payload);
      const record = createLaunchRecord({ ...payload, verifiedOnChain: true });
      const all = await readLaunches();
      await writeLaunches([record, ...all.filter((x) => x.id !== record.id)]);
      return sendJson(res, 200, record);
    }

    if (req.url === '/api/launchpad/creator' && req.method === 'POST') {
      const { walletAddress } = await readJsonBody(req);
      const all = await readLaunches();
      return sendJson(res, 200, buildCreatorProfile(all, walletAddress));
    }

    if (req.url === '/api/launchpad/quote' && req.method === 'POST') {
      const { launchId, side, amount } = await readJsonBody(req);
      const all = await readLaunches();
      const launch = all.find((x) => x.id === launchId);
      if (!launch) return sendJson(res, 404, { error: 'Launch not found.' });
      const quote = side === 'sell' ? computeSellQuote(launch, amount) : computeBuyQuote(launch, amount);
      return sendJson(res, 200, quote);
    }

    if (req.url === '/api/launchpad/trade' && req.method === 'POST') {
      const payload = await readJsonBody(req);
      const all = await readLaunches();
      const idx = all.findIndex((x) => x.id === payload.launchId);
      if (idx === -1) return sendJson(res, 404, { error: 'Launch not found.' });
      const updated = applyCurveTrade(all[idx], payload);
      all[idx] = updated;
      await writeLaunches(all);
      return sendJson(res, 200, updated);
    }

    // --- Centralized Exchange (CEX) Endpoints ---
    if (req.url === '/api/cex/state' && req.method === 'POST') {
      const { userId = 'demo-trader', pair = 'BTC/USDT' } = await readJsonBody(req);
      const st = await readCexState();
      return sendJson(res, 200, getCexSnapshot(st, { userId, pair }));
    }

    if (req.url === '/api/cex/order' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const userId = body.userId || 'demo-trader';
      const pair = body.pair || 'BTC/USDT';
      const result = await withCexLock(async () => {
        const st = await readCexState();
        const out = placeCexOrderInEngine(st, { ...body, userId, pair });
        await writeCexState(st);
        broadcastCexUpdate(st, pair);
        return { ...out, snapshot: getCexSnapshot(st, { userId, pair }) };
      });
      return sendJson(res, 200, result);
    }

    if (req.url === '/api/cex/cancel' && req.method === 'POST') {
      const { userId = 'demo-trader', orderId, pair = 'BTC/USDT' } = await readJsonBody(req);
      const result = await withCexLock(async () => {
        const st = await readCexState();
        const order = cancelCexOrderInEngine(st, { userId, orderId });
        await writeCexState(st);
        broadcastCexUpdate(st, order.pair || pair);
        return { order, snapshot: getCexSnapshot(st, { userId, pair: order.pair || pair }) };
      });
      return sendJson(res, 200, result);
    }

    if (req.url === '/api/cex/deposit' && req.method === 'POST') {
      const { userId = 'demo-trader', asset, amount, pair = 'BTC/USDT' } = await readJsonBody(req);
      const result = await withCexLock(async () => {
        const st = await readCexState();
        const transfer = cexDepositFunds(st.ledger, { userId, asset, amount });
        await writeCexState(st);
        return { transfer, snapshot: getCexSnapshot(st, { userId, pair }) };
      });
      return sendJson(res, 200, result);
    }

    if (req.url === '/api/cex/withdraw' && req.method === 'POST') {
      const { userId = 'demo-trader', asset, amount, destination, pair = 'BTC/USDT' } =
        await readJsonBody(req);
      const result = await withCexLock(async () => {
        const st = await readCexState();
        const transfer = cexWithdrawFunds(st.ledger, { userId, asset, amount, destination });
        await writeCexState(st);
        return { transfer, snapshot: getCexSnapshot(st, { userId, pair }) };
      });
      return sendJson(res, 200, result);
    }

    if (req.url === '/api/cex/admin' && req.method === 'POST') {
      const { userId = 'demo-trader', pair = 'BTC/USDT', globalHalted, makerFeeBps, takerFeeBps, haltPair } =
        await readJsonBody(req);
      const result = await withCexLock(async () => {
        const st = await readCexState();
        if (typeof globalHalted === 'boolean') st.config.globalHalted = globalHalted;
        if (Number.isFinite(Number(makerFeeBps))) st.config.makerFeeBps = Math.max(0, Number(makerFeeBps));
        if (Number.isFinite(Number(takerFeeBps))) st.config.takerFeeBps = Math.max(0, Number(takerFeeBps));
        if (typeof haltPair === 'boolean') {
          const p = st.config.pairs.find((x) => x.pair === pair);
          if (p) p.halted = haltPair;
        }
        await writeCexState(st);
        return getCexSnapshot(st, { userId, pair });
      });
      return sendJson(res, 200, result);
    }

    if (req.url === '/api/cex/reconcile' && req.method === 'POST') {
      const st = await readCexState();
      return sendJson(res, 200, reconcileCexLedgerState(st.ledger));
    }

    if (req.url === '/api/cex/external-ticker' && req.method === 'POST') {
      const { pair = 'BTC/USDT' } = await readJsonBody(req);
      return sendJson(res, 200, await fetchExternalTicker(pair));
    }

    // --- Multi-Chain DEX Swap Endpoints ---
    if (req.url === '/api/dex/chains' && req.method === 'GET') {
      return sendJson(res, 200, DEX_CHAINS);
    }

    if (req.url === '/api/dex/quote' && req.method === 'POST') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await getDexQuote(body));
    }

    if (req.url === '/api/dex/build' && req.method === 'POST') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await buildDexSwapTx(body));
    }

    if (req.url === '/api/dex/pools' && req.method === 'POST') {
      const { chainId = 'ethereum' } = await readJsonBody(req);
      return sendJson(res, 200, await getDexPools(chainId));
    }

    if (req.url === '/api/dex/record' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const { verified } = await verifyDexSwapTx({
        chainId: body.chainId,
        txHash: body.txHash,
      });
      const record = {
        ...body,
        verifiedOnChain: verified,
        status: verified ? 'confirmed' : 'submitted',
        timestamp: new Date().toISOString(),
      };
      let existing = [];
      try {
        existing = JSON.parse(await fs.readFile(DEX_HISTORY_FILE, 'utf8'));
      } catch {
        existing = [];
      }
      const updated = [record, ...existing].slice(0, 50);
      await fs.writeFile(DEX_HISTORY_FILE, JSON.stringify(updated, null, 2), 'utf8');
      return sendJson(res, 200, record);
    }

    if (req.url === '/api/dex/history' && req.method === 'GET') {
      try {
        return sendJson(res, 200, JSON.parse(await fs.readFile(DEX_HISTORY_FILE, 'utf8')));
      } catch {
        return sendJson(res, 200, []);
      }
    }

    // Serve built Custom UI static files for non-API routes
    if (req.method === 'GET' && !req.url.startsWith('/api/')) {
      const reqPath = req.url.split('?')[0];
      const safeRel = path.normalize(reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, ''));
      let filePath = path.join(FRONTEND_BUILD_DIR, safeRel);
      try {
        const stat = await fs.stat(filePath);
        if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
      } catch {
        filePath = path.join(FRONTEND_BUILD_DIR, 'index.html');
      }
      const ext = path.extname(filePath);
      const data = await fs.readFile(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(data);
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 400, { error: err.message || 'Request error' });
  }
});

const wss = new WebSocketServer({ server, path: '/ws/cex' });
wss.on('connection', async (ws) => {
  cexClients.add(ws);
  try {
    const st = await readCexState();
    ws.send(
      JSON.stringify({
        type: 'cex:update',
        pair: 'BTC/USDT',
        orderBook: getCexOrderBook(st, 'BTC/USDT'),
        trades: st.trades.filter((t) => t.pair === 'BTC/USDT').slice(0, 40),
        candles: st.candles['BTC/USDT'] || [],
        timestamp: new Date().toISOString(),
      })
    );
  } catch {
    // ignore initial send error
  }
  ws.on('close', () => cexClients.delete(ws));
});

server.listen(PORT, () => {
  console.log(`TokenVault local API server listening on http://localhost:${PORT}`);
});
