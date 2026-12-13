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
    <header className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-[22px] border-[3px] border-[#111111] bg-[#FFD600] px-5 py-4 shadow-[6px_6px_0px_#111111]">
      <div className="flex items-center gap-3">
        <img
          src={sense1Logo}
          alt="Sense1 Logo"
          className="h-12 w-12 rounded-2xl border-[3px] border-[#111111] bg-white object-cover shadow-[3px_3px_0px_#111111]"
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
            Multi-Chain Crypto Security & Jira Threat Intelligence
          </p>
        </div>
      </div>

      <nav className="flex flex-wrap items-center gap-2">
        {TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={cn(
                'vault-btn flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold uppercase tracking-wide',
                active ? 'bg-[#111111] text-white' : 'bg-white text-[#111111]'
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
              {id === 'history' && historyCount > 0 && (
                <span className="rounded-full bg-[#FF4D8D] px-1.5 py-0.5 text-[10px] text-white">
                  {historyCount}
                </span>
              )}
            </button>
          );
        })}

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
      </nav>
    </header>
  );
}
