import React from 'react';

export function ChainLogo({ chainId, className = 'h-5 w-5 shrink-0' }) {
  const id = String(chainId || '').toLowerCase();

  if (id === 'ethereum' || id === 'sepolia') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill={id === 'sepolia' ? '#8B5CF6' : '#627EEA'} stroke="#111111" strokeWidth="2" />
        <path d="M16 5.5L9.5 16.2 16 20l6.5-3.8L16 5.5z" fill="#FFFFFF" fillOpacity="0.95" />
        <path d="M16 21.4L9.5 17.6 16 26.5l6.5-8.9-6.5 3.8z" fill="#FFFFFF" fillOpacity="0.75" />
      </svg>
    );
  }

  if (id === 'bsc') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill="#F3BA2F" stroke="#111111" strokeWidth="2" />
        <path
          d="M16 7.5l3.2 3.2-5.7 5.7-3.2-3.2L16 7.5zm6.5 6.5l2 2-8.5 8.5-8.5-8.5 2-2 6.5 6.5 6.5-6.5zM9.5 16l2-2 2 2-2 2-2-2zm11 0l2-2 2 2-2 2-2-2z"
          fill="#111111"
        />
      </svg>
    );
  }

  if (id === 'base' || id === 'base-sepolia') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill={id === 'base-sepolia' ? '#38BDF8' : '#0052FF'} stroke="#111111" strokeWidth="2" />
        <path d="M16 24.5a8.5 8.5 0 1 1 0-17c4.2 0 7.7 3 8.4 7H15v3h9.4c-.7 4-4.2 7-8.4 7z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (id === 'arbitrum') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill="#213147" stroke="#111111" strokeWidth="2" />
        <path d="M16 7l-6.5 11.2 2.4 4.2L16 15.2l4.1 7.2 2.4-4.2L16 7z" fill="#12AAFF" />
        <path d="M12.6 23.5L16 17.6l3.4 5.9h-6.8z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (id === 'polygon') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill="#8247E5" stroke="#111111" strokeWidth="2" />
        <path
          d="M20.5 12.2l-3.6-2.1a1.5 1.5 0 0 0-1.5 0l-3.6 2.1a1.5 1.5 0 0 0-.8 1.3v4.2c0 .5.3 1 .8 1.3l3.6 2.1c.5.3 1 .3 1.5 0l3.6-2.1c.5-.3.8-.8.8-1.3v-4.2c0-.5-.3-1-.8-1.3z"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.4"
        />
      </svg>
    );
  }

  if (id === 'avalanche') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill="#E84142" stroke="#111111" strokeWidth="2" />
        <path d="M16 7.5l-7.2 13h4.2l3-5.5 3 5.5h4.2L16 7.5zm-1.4 13.5l-1.5 2.5h5.8l-1.5-2.5h-2.8z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (id === 'optimism') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill="#FF0420" stroke="#111111" strokeWidth="2" />
        <circle cx="12" cy="16" r="3.6" fill="none" stroke="#FFFFFF" strokeWidth="2.4" />
        <path d="M18.2 19.6V12.4h2.5c1.8 0 2.9.9 2.9 2.4s-1.1 2.4-2.9 2.4h-.8v2.4h-1.7z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (id === 'solana' || id === 'solana-devnet') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill="#111111" stroke="#111111" strokeWidth="2" />
        <path d="M9.5 11.2h11l2-2.2h-11l-2 2.2z" fill="#00FFA3" />
        <path d="M9.5 17h11l2-2.2h-11l-2 2.2z" fill="#03E1FF" />
        <path d="M9.5 22.8h11l2-2.2h-11l-2 2.2z" fill="#DC1FFF" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="#2563EB" stroke="#111111" strokeWidth="2" />
      <circle cx="16" cy="16" r="5" fill="#FFFFFF" />
    </svg>
  );
}
