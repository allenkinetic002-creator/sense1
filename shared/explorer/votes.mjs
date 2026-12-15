/**
 * Daily Rocket Voting Engine for Top 10 - Top 100 Trending Tokens.
 * Enforces 1 rocket vote per wallet per token per UTC day (max 10 votes/wallet/day).
 */

export const MAX_DAILY_VOTES_PER_WALLET = 10;

export function getUtcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

export function createInitialVoteState() {
  return {
    day: getUtcDayKey(),
    counts: {}, // { [tokenId]: number }
    walletVotes: {}, // { [walletLower]: { [tokenId]: true } }
    tokens: {}, // { [tokenId]: { id, name, symbol, chainId, address, image, priceUsd, priceChange24h } }
  };
}

export function normalizeVoteState(rawState) {
  const today = getUtcDayKey();
  if (!rawState || rawState.day !== today) {
    return createInitialVoteState();
  }
  return {
    day: today,
    counts: { ...(rawState.counts || {}) },
    walletVotes: { ...(rawState.walletVotes || {}) },
    tokens: { ...(rawState.tokens || {}) },
  };
}

export function castRocketVote(rawState, { walletAddress, token }) {
  const wallet = String(walletAddress || '').trim().toLowerCase();
  if (!wallet) {
    throw new Error('Connect your EVM or Solana wallet to cast a rocket vote.');
  }
  if (!token?.id) {
    throw new Error('Invalid token for rocket vote.');
  }

  const state = normalizeVoteState(rawState);
  const existingForWallet = state.walletVotes[wallet] || {};
  if (existingForWallet[token.id]) {
    throw new Error(`You already boosted ${token.symbol || 'this token'} today. Come back tomorrow!`);
  }
  const usedToday = Object.keys(existingForWallet).length;
  if (usedToday >= MAX_DAILY_VOTES_PER_WALLET) {
    throw new Error(`Daily limit reached (${MAX_DAILY_VOTES_PER_WALLET} rocket votes per day).`);
  }

  state.walletVotes[wallet] = { ...existingForWallet, [token.id]: true };
  state.counts[token.id] = Number(state.counts[token.id] || 0) + 1;
  state.tokens[token.id] = {
    id: token.id,
    name: token.name || token.symbol || 'Token',
    symbol: token.symbol || 'TOKEN',
    chainId: token.chainId || 'ethereum',
    address: token.address || '',
    image: token.image || '',
    priceUsd: token.priceUsd ?? null,
    priceChange24h: token.priceChange24h ?? null,
  };

  return state;
}

export function buildRankedTrendingList(rawState, overviewTokens = [], { limit = 10, walletAddress = '' } = {}) {
  const state = normalizeVoteState(rawState);
  const wallet = String(walletAddress || '').trim().toLowerCase();
  const walletVotedMap = wallet ? state.walletVotes[wallet] || {} : {};

  const mergedMap = new Map();
  for (const t of overviewTokens) {
    if (!t?.id) continue;
    if (!mergedMap.has(t.id)) {
      mergedMap.set(t.id, { ...t });
    }
  }
  for (const [id, tok] of Object.entries(state.tokens)) {
    if (!mergedMap.has(id)) {
      mergedMap.set(id, { ...tok });
    }
  }

  const ranked = Array.from(mergedMap.values()).map((t, idx) => ({
    ...t,
    baseRank: idx + 1,
    rocketVotes: Number(state.counts[t.id] || 0),
    hasVotedToday: Boolean(walletVotedMap[t.id]),
  }));

  ranked.sort((a, b) => {
    if (b.rocketVotes !== a.rocketVotes) return b.rocketVotes - a.rocketVotes;
    return a.baseRank - b.baseRank;
  });

  const safeLimit = Math.min(100, Math.max(10, Number(limit || 10)));
  return {
    day: state.day,
    totalAvailable: ranked.length,
    limit: safeLimit,
    votesUsedToday: Object.keys(walletVotedMap).length,
    maxDailyVotes: MAX_DAILY_VOTES_PER_WALLET,
    items: ranked.slice(0, safeLimit),
  };
}
