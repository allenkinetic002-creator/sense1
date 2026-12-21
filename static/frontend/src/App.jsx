import React, { useEffect, useMemo, useState } from 'react';
import { Trash2, Layers, ShieldCheck, AlertOctagon, Zap } from 'lucide-react';
import { apiBridge } from './lib/bridge';
import { NavigationHeader } from './components/NavigationHeader';
import { CollectibleCard } from './components/CollectibleCard';
import { BlockchainSelector } from './components/BlockchainSelector';
import { SearchBar } from './components/SearchBar';
import { ScanButton } from './components/ScanButton';
import { ScanProgress } from './components/ScanProgress';
import { TokenCard } from './components/TokenCard';
import { TokenDetailsPanel } from './components/TokenDetailsPanel';
import { CryptoExplorer } from './components/CryptoExplorer';
import { MultiChainLocker } from './components/MultiChainLocker';
import { AntiRugPanel } from './components/AntiRugPanel';
import { CexExchange } from './components/CexExchange';
import { DexSwap } from './components/DexSwap';
import { UnifiedExchange } from './components/UnifiedExchange';
import { SettingsPanel } from './components/SettingsPanel';

const SAMPLE_TOKENS = [
  {
    label: 'USDC (ETH)',
    chainId: 'ethereum',
    address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  },
  {
    label: 'BONK (SOL)',
    chainId: 'solana',
    address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  },
  {
    label: 'WETH (Base)',
    chainId: 'base',
    address: '0x4200000000000000000000000000000000000006',
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [chains, setChains] = useState([]);
  const [selectedChainId, setSelectedChainId] = useState('ethereum');
  const [address, setAddress] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState(null);
  const [activeReport, setActiveReport] = useState(null);
  const [selectedTokenReport, setSelectedTokenReport] = useState(null);
  const [history, setHistory] = useState([]);
  const [collectionFilter, setCollectionFilter] = useState('all');
  const [lockerPrefill, setLockerPrefill] = useState({
    chainId: '',
    address: '',
    subTab: 'create',
    explorerQuery: '',
  });
  const [antiRugPrefill, setAntiRugPrefill] = useState({ chainId: '', address: '' });
  const [uiTheme, setUiTheme] = useState(() => {
    try {
      return window.localStorage.getItem('tokenvault-ui-theme') || 'collectible';
    } catch {
      return 'collectible';
    }
  });
  const [navLayout, setNavLayout] = useState(() => {
    try {
      const saved = window.localStorage.getItem('sense1-nav-layout');
      return ['header', 'below', 'bottom'].includes(saved) ? saved : 'bottom';
    } catch {
      return 'bottom';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = uiTheme;
    try {
      window.localStorage.setItem('tokenvault-ui-theme', uiTheme);
    } catch {
      // ignore storage errors
    }
  }, [uiTheme]);

  useEffect(() => {
    try {
      window.localStorage.setItem('sense1-nav-layout', navLayout);
    } catch {
      // ignore storage errors
    }
  }, [navLayout]);

  useEffect(() => {
    apiBridge.getChains().then(setChains).catch(console.error);
    apiBridge.getHistory().then(setHistory).catch(console.error);
  }, []);

  const selectedChain = useMemo(
    () => chains.find((c) => c.id === selectedChainId) || chains[0],
    [chains, selectedChainId]
  );

  async function handleScan(chainOverride, addrOverride, forceRefresh = false) {
    const targetChain = chainOverride || selectedChainId;
    const targetAddress = (addrOverride ?? address).trim();
    if (!targetAddress) {
      setScanError('Please enter a token contract or Solana mint address.');
      return;
    }

    setScanError(null);
    setIsScanning(true);
    setActiveReport(null);

    try {
      const report = await apiBridge.scanToken({
        chainId: targetChain,
        address: targetAddress,
        forceRefresh,
      });
      setActiveReport(report);
      setSelectedTokenReport(report);
      const updated = await apiBridge.getHistory();
      setHistory(updated);
    } catch (err) {
      setScanError(err.message || 'Scan failed');
    } finally {
      setIsScanning(false);
    }
  }

  async function handleClearHistory() {
    await apiBridge.clearHistory();
    setHistory([]);
  }

  const stats = useMemo(() => {
    const total = history.length;
    const risky = history.filter((h) =>
      ['HIGH_RISK', 'CRITICAL_RISK'].includes(h.assessment?.verdict)
    ).length;
    const safe = history.filter((h) => h.assessment?.verdict === 'LOW_RISK').length;
    return { total, risky, safe };
  }, [history]);

  const filteredCollection = useMemo(() => {
    if (collectionFilter === 'all') return history;
    if (collectionFilter === 'risky') {
      return history.filter((h) =>
        ['MODERATE_RISK', 'HIGH_RISK', 'CRITICAL_RISK'].includes(h.assessment?.verdict)
      );
    }
    return history.filter((h) => h.chain?.id === collectionFilter);
  }, [history, collectionFilter]);

  return (
    <div
      className={`mx-auto min-h-screen max-w-6xl px-4 pt-6 md:px-8 ${
        navLayout === 'bottom' ? 'pb-28' : 'pb-6'
      }`}
    >
      <NavigationHeader
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setSelectedTokenReport(null);
        }}
        historyCount={history.length}
        uiTheme={uiTheme}
        onToggleTheme={() =>
          setUiTheme((prev) => (prev === 'google' ? 'collectible' : 'google'))
        }
        navLayout={navLayout}
        onCycleNavLayout={() =>
          setNavLayout((prev) => {
            const order = ['header', 'below', 'bottom'];
            const idx = order.indexOf(prev);
            return order[(idx + 1) % order.length];
          })
        }
      />

      {selectedTokenReport ? (
        <TokenDetailsPanel
          report={selectedTokenReport}
          onBack={() => setSelectedTokenReport(null)}
          onRescan={(c, a) => handleScan(c, a, true)}
          rescanning={isScanning}
          onViewLockDetails={(chainId, addr) => {
            setLockerPrefill({
              chainId,
              address: addr,
              subTab: 'explorer',
              explorerQuery: addr,
            });
            setSelectedTokenReport(null);
            setActiveTab('locker');
          }}
          onLockTokens={(chainId, addr) => {
            setLockerPrefill({
              chainId,
              address: addr,
              subTab: 'create',
              explorerQuery: '',
            });
            setSelectedTokenReport(null);
            setActiveTab('locker');
          }}
        />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <div className="space-y-8">
              {/* Hero Scanner Card */}
              <CollectibleCard>
                <div className="border-b-[3px] border-[#111111] bg-[#FF4D8D] px-6 py-5 text-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-2xl font-extrabold md:text-3xl">
                      Inspect Any Token Before You Ship
                    </h2>
                    <span className="rounded-xl border-2 border-[#111111] bg-[#FFD600] px-3 py-1 text-xs font-extrabold uppercase text-[#111111] shadow-[2px_2px_0px_#111111]">
                      EVM + Solana
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-white/90">
                    Real-time multi-chain security, honeypot &amp; liquidity analysis with 1-click Jira issue triage.
                  </p>
                </div>

                <div className="space-y-4 bg-white p-6">
                  <div>
                    <label className="mb-2 block text-xs font-extrabold uppercase tracking-wider text-slate-600">
                      1. Select Blockchain
                    </label>
                    <BlockchainSelector
                      chains={chains}
                      selectedChainId={selectedChainId}
                      onSelect={setSelectedChainId}
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-extrabold uppercase tracking-wider text-slate-600">
                      2. Enter Token Contract / Mint Address
                    </label>
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <SearchBar
                        value={address}
                        onChange={setAddress}
                        onSubmit={() => handleScan()}
                        placeholder={
                          selectedChain?.family === 'solana'
                            ? 'Enter Solana mint address (Base58)...'
                            : 'Enter 0x... EVM contract address...'
                        }
                      />
                      <ScanButton loading={isScanning} onClick={() => handleScan()} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-xs font-extrabold uppercase text-slate-500">
                      Quick Try:
                    </span>
                    {SAMPLE_TOKENS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => {
                          setSelectedChainId(s.chainId);
                          setAddress(s.address);
                        }}
                        className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 py-1 text-xs font-extrabold hover:bg-[#FFD600]"
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </CollectibleCard>

              {/* Live Scan Experience */}
              <ScanProgress
                isScanning={isScanning}
                chain={selectedChain}
                providerStatuses={activeReport?.providerStatuses}
                error={scanError}
              />

              {/* Featured Security Stats */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-[20px] border-[3px] border-[#111111] bg-[#2563EB] p-5 text-white shadow-[5px_5px_0px_#111111]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase">Total Scans</span>
                    <Layers className="h-5 w-5" />
                  </div>
                  <div className="mt-2 font-display text-4xl font-extrabold">{stats.total}</div>
                  <p className="mt-1 text-xs font-bold text-white/85">Persisted across sessions</p>
                </div>

                <div className="rounded-[20px] border-[3px] border-[#111111] bg-[#FFD600] p-5 text-[#111111] shadow-[5px_5px_0px_#111111]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase">Low Risk Verified</span>
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div className="mt-2 font-display text-4xl font-extrabold">{stats.safe}</div>
                  <p className="mt-1 text-xs font-bold text-[#111111]/80">Passed completed checks</p>
                </div>

                <div className="rounded-[20px] border-[3px] border-[#111111] bg-[#FF7A00] p-5 text-[#111111] shadow-[5px_5px_0px_#111111]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase">High / Critical</span>
                    <AlertOctagon className="h-5 w-5" />
                  </div>
                  <div className="mt-2 font-display text-4xl font-extrabold">{stats.risky}</div>
                  <p className="mt-1 text-xs font-bold text-[#111111]/80">Ready for Jira escalation</p>
                </div>
              </div>

              {/* Recently Scanned Collectible Cards */}
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 font-display text-xl font-extrabold uppercase">
                    <Zap className="h-5 w-5 text-[#FF4D8D]" /> Recently Scanned
                  </h3>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('collection')}
                      className="text-xs font-extrabold uppercase underline"
                    >
                      View All Collection ({history.length})
                    </button>
                  )}
                </div>

                {history.length === 0 ? (
                  <CollectibleCard className="p-8 text-center">
                    <p className="font-display text-lg font-extrabold">No tokens scanned yet</p>
                    <p className="mt-1 text-sm font-medium text-slate-600">
                      Pick a quick-try token above or paste any EVM / Solana contract address to mint your first security card.
                    </p>
                  </CollectibleCard>
                ) : (
                  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {history.slice(0, 6).map((report) => (
                      <TokenCard
                        key={report.id}
                        report={report}
                        onSelect={setSelectedTokenReport}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'explorer' && (
            <CryptoExplorer
              scanHistory={history}
              onRunSecurityScan={(chainId, addr) => {
                setSelectedChainId(chainId);
                setAddress(addr);
                setActiveTab('dashboard');
                handleScan(chainId, addr, false);
              }}
              onOpenSecurityReport={(report) => setSelectedTokenReport(report)}
            />
          )}

          {activeTab === 'exchange' && (
            <UnifiedExchange
              onRunSecurityScan={(chainId, addr) => {
                setSelectedChainId(chainId);
                setAddress(addr);
                setActiveTab('dashboard');
                handleScan(chainId, addr, false);
              }}
              onOpenLocker={(chainId, addr) => {
                setLockerPrefill({
                  chainId: chainId || 'sepolia',
                  address: addr || '',
                  subTab: 'create',
                  explorerQuery: '',
                });
                setActiveTab('locker');
              }}
            />
          )}

          {activeTab === 'cex' && <CexExchange />}

          {activeTab === 'locker' && (
            <MultiChainLocker
              prefillChainId={lockerPrefill.chainId}
              prefillAddress={lockerPrefill.address}
              initialSubTab={lockerPrefill.subTab}
              initialExplorerQuery={lockerPrefill.explorerQuery}
              onRunSecurityScan={(chainId, addr) => {
                setSelectedChainId(chainId);
                setAddress(addr);
                setActiveTab('dashboard');
                handleScan(chainId, addr, false);
              }}
            />
          )}

          {activeTab === 'antirug' && (
            <AntiRugPanel
              chains={chains}
              initialChainId={antiRugPrefill.chainId}
              initialAddress={antiRugPrefill.address}
              onOpenLocker={(chainId, addr) => {
                setLockerPrefill({
                  chainId: chainId || 'ethereum',
                  address: addr || '',
                  subTab: 'create',
                  explorerQuery: '',
                });
                setActiveTab('locker');
              }}
            />
          )}

          {activeTab === 'collection' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-extrabold uppercase">
                  Token Collection ({filteredCollection.length})
                </h2>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'ethereum', label: 'ETH' },
                    { id: 'base', label: 'Base' },
                    { id: 'bsc', label: 'BSC' },
                    { id: 'solana', label: 'Solana' },
                    { id: 'risky', label: 'Flagged' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCollectionFilter(f.id)}
                      className={`vault-btn rounded-xl px-3.5 py-1.5 text-xs font-extrabold uppercase ${collectionFilter === f.id ? 'bg-[#FF4D8D] text-white' : 'bg-white'
                        }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredCollection.length === 0 ? (
                <CollectibleCard className="p-8 text-center">
                  <p className="font-display text-lg font-extrabold">No matching tokens in collection</p>
                </CollectibleCard>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredCollection.map((report) => (
                    <TokenCard
                      key={report.id}
                      report={report}
                      onSelect={setSelectedTokenReport}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'settings' && (
            <SettingsPanel
              uiTheme={uiTheme}
              onToggleTheme={() =>
                setUiTheme((prev) => (prev === 'google' ? 'collectible' : 'google'))
              }
              navLayout={navLayout}
              onSetNavLayout={setNavLayout}
            />
          )}

          {activeTab === 'history' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-extrabold uppercase">
                  Scan History ({history.length})
                </h2>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    className="vault-btn inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-extrabold uppercase"
                  >
                    <Trash2 className="h-4 w-4" /> Clear History
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <CollectibleCard className="p-8 text-center">
                  <p className="font-display text-lg font-extrabold">History is empty</p>
                </CollectibleCard>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {history.map((report) => (
                    <TokenCard
                      key={report.id}
                      report={report}
                      onSelect={setSelectedTokenReport}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
