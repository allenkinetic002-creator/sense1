import React from 'react';
import {
  Settings,
  Mail,
  Youtube,
  ExternalLink,
  FileText,
  ShieldAlert,
  LayoutGrid,
  Palette,
} from 'lucide-react';
import { CollectibleCard } from './CollectibleCard';

const CONTACT_ITEMS = [
  {
    id: 'twitter-smallalf',
    label: 'X / Twitter',
    handle: '@0smallalf',
    href: 'https://x.com/0smallalf',
    badge: 'X',
    colorClass: 'bg-[#111111] text-white',
  },
  {
    id: 'x-officialragusa',
    label: 'X / Twitter',
    handle: '@Officialragusa',
    href: 'https://x.com/Officialragusa',
    badge: 'X',
    colorClass: 'bg-[#2563EB] text-white',
  },
  {
    id: 'youtube-officialragusa',
    label: 'YouTube',
    handle: '@Officialragusa',
    href: 'https://www.youtube.com/@Officialragusa',
    badge: 'YT',
    colorClass: 'bg-[#EF4444] text-white',
    Icon: Youtube,
  },
  {
    id: 'gmail',
    label: 'Email / Support',
    handle: 'allenbrowndharak@gmail.com',
    href: 'mailto:allenbrowndharak@gmail.com',
    badge: 'MAIL',
    colorClass: 'bg-[#FF4D8D] text-white',
    Icon: Mail,
  },
];

const TERMS_SECTIONS = [
  {
    title: '1. Informational & Tooling Purpose Only',
    body: 'Sense1 provides multi-chain security scanning, market discovery, anti-rug analysis, token locking, launchpad tooling, and exchange utilities for informational and operational purposes only. Nothing in Sense1 constitutes financial, legal, or investment advice.',
  },
  {
    title: '2. Security Ratings Are Not Guarantees',
    body: 'Security grades (Very Bad → Excellent) and Anti-Rug scores reflect only checks that completed successfully from connected data sources. A high score, market cap, liquidity, or locked supply does not guarantee that a token is safe or rug-proof. Failed or unavailable checks are never treated as safe.',
  },
  {
    title: '3. Non-Custodial Wallet Usage',
    body: 'Sense1 never requests, transmits, or stores wallet seed phrases or private keys. All blockchain transactions (approvals, swaps, token deployments, and locks) are signed directly in your browser wallet. Permanent token locks are irreversible and have no withdrawal or admin override path.',
  },
  {
    title: '4. Exchange & Simulation Notice',
    body: 'The CEX Spot module operates on an internal isolated double-entry ledger for testing and workflow orchestration rather than real-money custodial bank/wallet settlement. Always verify contract addresses, network selections, and slippage tolerances before signing any on-chain transaction.',
  },
  {
    title: '5. User Responsibility & Atlassian Jira Integration',
    body: 'When creating Jira Security Alerts from Sense1, you are responsible for reviewing the target Jira project and permissions. By using Sense1, you acknowledge that cryptocurrency markets and smart contracts carry high risk and agree to perform independent due diligence.',
  },
];

export function SettingsPanel({ uiTheme, onToggleTheme, navLayout, onSetNavLayout }) {
  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <CollectibleCard>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-[3px] border-[#111111] bg-[#2563EB] px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border-[3px] border-[#111111] bg-[#FFD600] text-[#111111] shadow-[3px_3px_0px_#111111]">
              <Settings className="h-5 w-5 stroke-[2.5]" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-extrabold md:text-3xl">
                Settings, Contact &amp; Terms
              </h2>
              <p className="text-xs font-bold text-white/90">
                Official Sense1 contact channels, interface preferences, and Terms of Use.
              </p>
            </div>
          </div>
        </div>

        {/* Contact Info */}
        <div className="bg-white p-6">
          <h3 className="mb-4 font-display text-lg font-extrabold uppercase text-[#111111]">
            Contact &amp; Official Socials
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {CONTACT_ITEMS.map((item) => (
              <a
                key={item.id}
                href={item.href}
                target={item.href.startsWith('mailto:') ? undefined : '_blank'}
                rel={item.href.startsWith('mailto:') ? undefined : 'noreferrer'}
                className="vault-btn flex items-center justify-between gap-3 rounded-2xl bg-[#FFFDF7] p-4 text-left"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-[2.5px] border-[#111111] font-display text-xs font-extrabold ${item.colorClass}`}
                  >
                    {item.Icon ? <item.Icon className="h-5 w-5" /> : item.badge}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      {item.label}
                    </div>
                    <div className="truncate font-display text-sm font-extrabold text-[#111111]">
                      {item.handle}
                    </div>
                  </div>
                </div>
                <ExternalLink className="h-4 w-4 shrink-0 text-slate-500" />
              </a>
            ))}
          </div>
        </div>
      </CollectibleCard>

      {/* Preferences */}
      <CollectibleCard className="p-6">
        <h3 className="mb-4 font-display text-lg font-extrabold uppercase text-[#111111]">
          Interface Preferences
        </h3>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[2.5px] border-[#111111] bg-[#FFFDF7] p-4">
            <div className="flex items-center gap-2.5">
              <Palette className="h-5 w-5 text-[#FF4D8D]" />
              <div>
                <div className="text-xs font-extrabold uppercase text-[#111111]">UI Theme</div>
                <div className="text-[11px] font-bold text-slate-500">
                  {uiTheme === 'google' ? 'Google Material 3' : 'Collectible Card'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="vault-btn rounded-xl bg-white px-4 py-2 text-xs font-extrabold uppercase"
            >
              Switch Theme
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[2.5px] border-[#111111] bg-[#FFFDF7] p-4">
            <div className="flex items-center gap-2.5">
              <LayoutGrid className="h-5 w-5 text-[#2563EB]" />
              <div>
                <div className="text-xs font-extrabold uppercase text-[#111111]">
                  Semper Navigation
                </div>
                <div className="text-[11px] font-bold text-slate-500">
                  Choose navigation bar placement
                </div>
              </div>
            </div>
            <div className="flex gap-1.5">
              {['header', 'below', 'bottom'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onSetNavLayout(mode)}
                  className={`rounded-lg border-2 border-[#111111] px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    navLayout === mode ? 'bg-[#111111] text-white' : 'bg-white text-[#111111]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </div>
      </CollectibleCard>

      {/* Terms & Disclaimers */}
      <CollectibleCard>
        <div className="flex items-center gap-2 border-b-[3px] border-[#111111] bg-[#FFD600] px-6 py-4 text-[#111111]">
          <FileText className="h-5 w-5 stroke-[2.5]" />
          <h3 className="font-display text-lg font-extrabold uppercase">
            Terms of Use &amp; Risk Disclaimer
          </h3>
        </div>
        <div className="space-y-4 bg-white p-6">
          {TERMS_SECTIONS.map((sec) => (
            <div
              key={sec.title}
              className="rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-4"
            >
              <h4 className="font-display text-sm font-extrabold text-[#111111]">{sec.title}</h4>
              <p className="mt-1 text-xs font-medium leading-relaxed text-slate-700">{sec.body}</p>
            </div>
          ))}
          <div className="flex items-start gap-2 rounded-xl border-2 border-[#111111] bg-[#FF4D8D]/15 p-3.5 text-xs font-bold text-[#111111]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D8D]" />
            <span>
              For support, security reports, or inquiries, reach out via{' '}
              <a href="mailto:allenbrowndharak@gmail.com" className="underline">
                allenbrowndharak@gmail.com
              </a>
              ,{' '}
              <a href="https://x.com/0smallalf" target="_blank" rel="noreferrer" className="underline">
                @0smallalf
              </a>
              , or{' '}
              <a
                href="https://www.youtube.com/@Officialragusa"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                @Officialragusa
              </a>
              .
            </span>
          </div>
        </div>
      </CollectibleCard>
    </div>
  );
}
