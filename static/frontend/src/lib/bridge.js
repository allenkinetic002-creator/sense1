const LOCAL_API =
  typeof window !== 'undefined' && window.location.port === '5173'
    ? 'http://localhost:4100'
    : '';

function isForgeEnvironment() {
  try {
    return typeof window !== 'undefined' && window.location.href.includes('atlassian');
  } catch {
    return false;
  }
}

async function forgeInvoke(name, payload) {
  const { invoke } = await import('@forge/bridge');
  return invoke(name, payload);
}

async function localFetch(path, options = {}) {
  const res = await fetch(`${LOCAL_API}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const apiBridge = {
  async getChains() {
    if (isForgeEnvironment()) return forgeInvoke('getChains');
    return localFetch('/api/chains');
  },
  async scanToken(payload) {
    if (isForgeEnvironment()) return forgeInvoke('scanToken', payload);
    return localFetch('/api/scan', { method: 'POST', body: JSON.stringify(payload) });
  },
  async getHistory() {
    if (isForgeEnvironment()) return forgeInvoke('getHistory');
    return localFetch('/api/history');
  },
  async clearHistory() {
    if (isForgeEnvironment()) return forgeInvoke('clearHistory');
    return localFetch('/api/history/clear', { method: 'POST' });
  },
  async getJiraProjects() {
    if (isForgeEnvironment()) return forgeInvoke('getJiraProjects');
    return localFetch('/api/jira/projects');
  },
  async createJiraAlert(payload) {
    if (isForgeEnvironment()) return forgeInvoke('createJiraAlert', payload);
    return localFetch('/api/jira/issue', { method: 'POST', body: JSON.stringify(payload) });
  },
  async explorerOverview(chainId = 'all') {
    if (isForgeEnvironment()) return forgeInvoke('explorerOverview', { chainId });
    return localFetch(`/api/explorer/overview?chainId=${encodeURIComponent(chainId)}`);
  },
  async explorerSearch(query, chainId = 'all') {
    if (isForgeEnvironment()) return forgeInvoke('explorerSearch', { query, chainId });
    return localFetch(
      `/api/explorer/search?q=${encodeURIComponent(query)}&chainId=${encodeURIComponent(chainId)}`
    );
  },
  async explorerDetail(payload) {
    if (isForgeEnvironment()) return forgeInvoke('explorerDetail', payload);
    return localFetch('/api/explorer/detail', { method: 'POST', body: JSON.stringify(payload) });
  },
  async explorerChart(payload) {
    if (isForgeEnvironment()) return forgeInvoke('explorerChart', payload);
    return localFetch('/api/explorer/chart', { method: 'POST', body: JSON.stringify(payload) });
  },
  async getWatchlist() {
    if (isForgeEnvironment()) return forgeInvoke('getWatchlist');
    return localFetch('/api/explorer/watchlist');
  },
  async toggleWatchlist(item) {
    if (isForgeEnvironment()) return forgeInvoke('toggleWatchlist', { item });
    return localFetch('/api/explorer/watchlist/toggle', {
      method: 'POST',
      body: JSON.stringify({ item }),
    });
  },
  async getSearchHistory() {
    if (isForgeEnvironment()) return forgeInvoke('getSearchHistory');
    return localFetch('/api/explorer/search-history');
  },
  async addSearchHistory(item) {
    if (isForgeEnvironment()) return forgeInvoke('addSearchHistory', { item });
    return localFetch('/api/explorer/search-history', {
      method: 'POST',
      body: JSON.stringify({ item }),
    });
  },
  async getLockerChains() {
    if (isForgeEnvironment()) return forgeInvoke('getLockerChains');
    return localFetch('/api/locker/chains');
  },
  async readTokenMetadata(payload) {
    if (isForgeEnvironment()) return forgeInvoke('readTokenMetadata', payload);
    return localFetch('/api/locker/token-meta', { method: 'POST', body: JSON.stringify(payload) });
  },
  async verifyAndSaveLock(payload) {
    if (isForgeEnvironment()) return forgeInvoke('verifyAndSaveLock', payload);
    return localFetch('/api/locker/verify', { method: 'POST', body: JSON.stringify(payload) });
  },
  async getLocks(filters = {}) {
    if (isForgeEnvironment()) return forgeInvoke('getLocks', filters);
    return localFetch('/api/locker/locks', { method: 'POST', body: JSON.stringify(filters) });
  },
  async getTokenLockSummary(payload) {
    if (isForgeEnvironment()) return forgeInvoke('getTokenLockSummary', payload);
    return localFetch('/api/locker/token-summary', { method: 'POST', body: JSON.stringify(payload) });
  },
  async getAntiRugAssessment(payload) {
    if (isForgeEnvironment()) return forgeInvoke('getAntiRugAssessment', payload);
    return localFetch('/api/antirug', { method: 'POST', body: JSON.stringify(payload) });
  },
  async registerLockerContract(payload) {
    if (isForgeEnvironment()) {
      throw new Error('In Forge Cloud, run: forge variables set <ENV_KEY> <ADDRESS>');
    }
    return localFetch('/api/locker/register-contract', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async getLaunchpadChains() {
    if (isForgeEnvironment()) return forgeInvoke('getLaunchpadChains');
    return localFetch('/api/launchpad/chains');
  },
  async getLaunches(filters = {}) {
    if (isForgeEnvironment()) return forgeInvoke('getLaunches', filters);
    return localFetch('/api/launchpad/launches', { method: 'POST', body: JSON.stringify(filters) });
  },
  async getLaunchDetail(id) {
    if (isForgeEnvironment()) return forgeInvoke('getLaunchDetail', { id });
    return localFetch('/api/launchpad/detail', { method: 'POST', body: JSON.stringify({ id }) });
  },
  async createLaunch(payload) {
    if (isForgeEnvironment()) return forgeInvoke('createLaunch', payload);
    return localFetch('/api/launchpad/create', { method: 'POST', body: JSON.stringify(payload) });
  },
  async getCreatorProfile(walletAddress) {
    if (isForgeEnvironment()) return forgeInvoke('getCreatorProfile', { walletAddress });
    return localFetch('/api/launchpad/creator', {
      method: 'POST',
      body: JSON.stringify({ walletAddress }),
    });
  },
  async getTradeQuote(payload) {
    if (isForgeEnvironment()) return forgeInvoke('getTradeQuote', payload);
    return localFetch('/api/launchpad/quote', { method: 'POST', body: JSON.stringify(payload) });
  },
  async recordTrade(payload) {
    if (isForgeEnvironment()) return forgeInvoke('recordTrade', payload);
    return localFetch('/api/launchpad/trade', { method: 'POST', body: JSON.stringify(payload) });
  },
  async getCexState(payload = {}) {
    if (isForgeEnvironment()) return forgeInvoke('getCexState', payload);
    return localFetch('/api/cex/state', { method: 'POST', body: JSON.stringify(payload) });
  },
  async placeCexOrder(payload) {
    if (isForgeEnvironment()) return forgeInvoke('placeCexOrder', payload);
    return localFetch('/api/cex/order', { method: 'POST', body: JSON.stringify(payload) });
  },
  async cancelCexOrder(payload) {
    if (isForgeEnvironment()) return forgeInvoke('cancelCexOrder', payload);
    return localFetch('/api/cex/cancel', { method: 'POST', body: JSON.stringify(payload) });
  },
  async cexDeposit(payload) {
    if (isForgeEnvironment()) return forgeInvoke('cexDeposit', payload);
    return localFetch('/api/cex/deposit', { method: 'POST', body: JSON.stringify(payload) });
  },
  async cexWithdraw(payload) {
    if (isForgeEnvironment()) return forgeInvoke('cexWithdraw', payload);
    return localFetch('/api/cex/withdraw', { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateCexAdminConfig(payload) {
    if (isForgeEnvironment()) return forgeInvoke('updateCexAdminConfig', payload);
    return localFetch('/api/cex/admin', { method: 'POST', body: JSON.stringify(payload) });
  },
  async reconcileCexLedger() {
    if (isForgeEnvironment()) return forgeInvoke('reconcileCexLedger');
    return localFetch('/api/cex/reconcile', { method: 'POST', body: JSON.stringify({}) });
  },
  async getCexExternalTicker(pair) {
    if (isForgeEnvironment()) return forgeInvoke('getCexExternalTicker', { pair });
    return localFetch('/api/cex/external-ticker', { method: 'POST', body: JSON.stringify({ pair }) });
  },
  async getDexChains() {
    if (isForgeEnvironment()) return forgeInvoke('getDexChains');
    return localFetch('/api/dex/chains');
  },
  async getDexQuote(payload) {
    if (isForgeEnvironment()) return forgeInvoke('getDexQuote', payload);
    return localFetch('/api/dex/quote', { method: 'POST', body: JSON.stringify(payload) });
  },
  async buildDexSwapTx(payload) {
    if (isForgeEnvironment()) return forgeInvoke('buildDexSwapTx', payload);
    return localFetch('/api/dex/build', { method: 'POST', body: JSON.stringify(payload) });
  },
  async getDexPools(chainId) {
    if (isForgeEnvironment()) return forgeInvoke('getDexPools', { chainId });
    return localFetch('/api/dex/pools', { method: 'POST', body: JSON.stringify({ chainId }) });
  },
  async recordDexSwap(payload) {
    if (isForgeEnvironment()) return forgeInvoke('recordDexSwap', payload);
    return localFetch('/api/dex/record', { method: 'POST', body: JSON.stringify(payload) });
  },
  async getDexHistory() {
    if (isForgeEnvironment()) return forgeInvoke('getDexHistory');
    return localFetch('/api/dex/history');
  },
  async getTrendingLeaderboard(payload = {}) {
    if (isForgeEnvironment()) return forgeInvoke('getTrendingLeaderboard', payload);
    return localFetch('/api/explorer/leaderboard', { method: 'POST', body: JSON.stringify(payload) });
  },
  async voteTrendingToken(payload) {
    if (isForgeEnvironment()) return forgeInvoke('voteTrendingToken', payload);
    return localFetch('/api/explorer/vote', { method: 'POST', body: JSON.stringify(payload) });
  },
};
