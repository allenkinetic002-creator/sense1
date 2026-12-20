import React from 'react';
import {
  ShieldAlert,
  Compass,
  History,
  Search,
  Lock,
  ShieldCheck,
  ArrowLeftRight,
} from 'lucide-react';
import { cn } from '../lib/utils';
import sense1Logo from '../assets/sense1-logo.png';

const TABS = [
  { id: 'dashboard', label: 'Scanner', Icon: ShieldAlert },
  { id: 'explorer', label: 'Crypto Explorer', Icon: Search },
  { id: 'exchange', label: 'Exchange', Icon: ArrowLeftRight },
  { id: 'locker', label: 'Multi-Chain Locker', Icon: Lock },
  { id: 'antirug', label: 'Anti-Rug', Icon: ShieldCheck },
  { id: 'collection', label: 'Collection', Icon: Compass },
  { id: 'history', label: 'History', Icon: History },
];

export function NavigationHeader({
  activeTab,
  onTabChange,
  historyCount,
  uiTheme = 'collectible',
  onToggleTheme,
}) {
  const isGoogle = uiTheme === 'google';
  return (
    <div className="mb-8 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] border-[3px] border-[#111111] bg-[#FFD600] px-5 py-4 shadow-[6px_6px_0px_#111111]">
        <div className="flex items-center gap-3">
          <img
            src={sense1Logo}
            alt="Sense1 Logo"
            className="h-16 w-16 shrink-0 object-contain"
          />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#111111]">
                SENSE1
              </h1>
              <span className="rounded-lg border-2 border-[#111111] bg-white px-2 py-0.5 text-[10px] font-extrabold uppercase">
                {isGoogle ? 'Material UI' : 'Codegeist'}
              </span>
            </div>
            <p className="text-xs font-bold text-[#111111]/80">
              Multi-Chain Crypto Security &amp; Jira Threat Intelligence
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              title="Morph UI between Collectible and Google Material style"
              className="vault-btn flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold uppercase tracking-wide text-[#111111]"
            >
              <span className="flex items-center gap-0.5">
                <span className="h-2 w-2 rounded-full bg-[#4285F4]" />
                <span className="h-2 w-2 rounded-full bg-[#EA4335]" />
                <span className="h-2 w-2 rounded-full bg-[#FBBC05]" />
                <span className="h-2 w-2 rounded-full bg-[#34A853]" />
              </span>
              Switch
            </button>
          )}
        </div>
      </header>

      {/* Fixed bottom icon navigation bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-3 left-1/2 z-50 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-2 overflow-x-auto rounded-[22px] border-[3px] border-[#111111] bg-[#FFD600]/95 px-3 py-2 shadow-[6px_6px_0px_#111111] backdrop-blur-md"
      >
        {TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              title={label}
              aria-label={label}
              className={cn(
                'relative flex min-w-[68px] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border-[2.5px] border-[#111111] px-3 py-2 text-[10px] font-extrabold uppercase tracking-wide shadow-[2px_2px_0px_#111111] transition-colors',
                active
                  ? 'bg-[#111111] text-white'
                  : 'bg-white text-[#111111] hover:bg-[#FFFDF7]'
              )}
            >
              <Icon className="h-5 w-5 stroke-[2.25]" />
              <span className="whitespace-nowrap leading-none">{label}</span>
              {id === 'history' && historyCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 rounded-full border-2 border-[#111111] bg-[#FF4D8D] px-1.5 py-0.5 text-[10px] leading-none text-white">
                  {historyCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
