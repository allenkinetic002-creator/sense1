import React from 'react';
import { Shield, Loader2 } from 'lucide-react';

export function ScanButton({ loading, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading || disabled}
      className="vault-btn flex items-center justify-center gap-2 rounded-2xl bg-[#FF4D8D] px-6 py-3.5 font-display text-sm font-extrabold uppercase tracking-wide text-white disabled:cursor-not-allowed disabled:opacity-60"
    >
      {loading ? (
        <>
          <Loader2 className="h-5 w-5 animate-spin" />
          Scanning...
        </>
      ) : (
        <>
          <Shield className="h-5 w-5 stroke-[2.5]" />
          Run Scan
        </>
      )}
    </button>
  );
}
