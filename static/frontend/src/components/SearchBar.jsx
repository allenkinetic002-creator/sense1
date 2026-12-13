import React from 'react';
import { Search, X } from 'lucide-react';

export function SearchBar({ value, onChange, placeholder, onSubmit }) {
  return (
    <div className="relative flex-1">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#111111]" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onSubmit) onSubmit();
        }}
        placeholder={placeholder || 'Paste token contract or Solana mint address...'}
        className="w-full rounded-2xl border-[3px] border-[#111111] bg-white py-3.5 pl-12 pr-10 font-mono text-sm font-semibold text-[#111111] shadow-[4px_4px_0px_#111111] placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-[#FFD600]"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear address"
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-[#111111]"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
