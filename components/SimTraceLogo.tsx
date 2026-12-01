import { useId } from 'react';

interface SimTraceLogoProps {
  size?: number;
  showText?: boolean;
  textSize?: string;
  variant?: 'dark' | 'light';
}

export default function SimTraceLogo({ size = 40, showText = true, textSize = '1.15rem', variant = 'dark' }: SimTraceLogoProps) {
  const wordmark = variant === 'dark' ? '#ffffff' : '#10213d';
  const gradientId = `simtrace-shield-${useId().replace(/:/g, '')}`;
  const letterId = `simtrace-letter-${useId().replace(/:/g, '')}`;
  const glowId = `simtrace-glow-${useId().replace(/:/g, '')}`;
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem' }}>
      <svg width={size} height={size * 1.08} viewBox="0 0 100 108" role="img" aria-label="SIMTRACE shield S logo" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={gradientId} x1="12" y1="8" x2="88" y2="98" gradientUnits="userSpaceOnUse">
            <stop stopColor="#19c8f5"/><stop offset="0.52" stopColor="#087bff"/><stop offset="1" stopColor="#0646b9"/>
          </linearGradient>
          <linearGradient id={letterId} x1="27" y1="25" x2="74" y2="81" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8cecff"/><stop offset="0.48" stopColor="#20c9ff"/><stop offset="1" stopColor="#087bff"/>
          </linearGradient>
          <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        </defs>
        <path d="M50 4 91 19v31c0 25-15 42-41 54C24 92 9 75 9 50V19L50 4Z" fill={`url(#${gradientId})`} filter={`url(#${glowId})`}/>
        <path d="M50 12 83 24v26c0 20-12 34-33 44C29 84 17 70 17 50V24l33-12Z" fill="#061a36" stroke="#61dcff" strokeOpacity=".9" strokeWidth="1.5"/>
        <path d="M69 34H39c-7 0-12 5-12 12 0 6 4 10 11 12l18 5c3 1 4 2 4 4 0 2-2 4-5 4H30v10h27c10 0 17-6 17-15 0-7-4-11-12-13l-18-5c-2-.6-3-1.6-3-3 0-2 1-3 4-3h24V34Z" fill={`url(#${letterId})`}/>
        <path d="M50 12 83 24v26c0 20-12 34-33 44" stroke="#b4f4ff" strokeOpacity=".45" strokeWidth="1.2"/>
      </svg>
      {showText && <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.05 }}>
        <strong style={{ color: wordmark, fontSize: textSize, fontWeight: 900, letterSpacing: '-0.035em' }}>SIM<span>TRACE</span><sup style={{ fontSize: '0.42em', marginLeft: 2 }}>®</sup></strong>
        <small style={{ color: variant === 'dark' ? '#c1d9ed' : '#4b6178', fontSize: '0.48em', letterSpacing: '0.12em', marginTop: 4 }}>CONNECT · PROTECT · RECOVER</small>
      </span>}
    </div>
  );
}
