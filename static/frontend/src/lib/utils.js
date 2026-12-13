import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function shortAddress(addr) {
  if (!addr || addr.length < 12) return addr || '';
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function formatUsd(num) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return 'N/A';
  const n = Number(num);
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  if (n < 0.01 && n > 0) return `$${n.toPrecision(3)}`;
  return `$${n.toFixed(2)}`;
}
