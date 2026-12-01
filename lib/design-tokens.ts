/**
 * SIMTRACE™ Enterprise Design Tokens
 * Harmonized design tokens drawing inspiration from Stripe (precision), Apple (minimal elegance & blur),
 * Notion (typography & structural clarity), and Linear (keyboard density & dark cyber aesthetic).
 */

export type SimTraceModule =
  | 'device-dna'
  | 'operations'
  | 'police'
  | 'guardian'
  | 'imei'
  | 'financial'
  | 'analytics'
  | 'compliance'
  | 'recovery'
  | 'developer';

export interface ModuleTheme {
  id: SimTraceModule;
  name: string;
  primaryHex: string;
  primaryDimHex: string;
  bgGlow: string;
  badgeBg: string;
  badgeText: string;
  borderAccent: string;
}

export const MODULE_THEMES: Record<SimTraceModule, ModuleTheme> = {
  'device-dna': {
    id: 'device-dna',
    name: 'Device DNA & Hardware Registry',
    primaryHex: '#0866E8', // Electric blue
    primaryDimHex: '#087BFF',
    bgGlow: 'rgba(8, 102, 232, 0.16)',
    badgeBg: 'rgba(25, 200, 245, 0.12)',
    badgeText: '#19C8F5',
    borderAccent: 'rgba(25, 200, 245, 0.38)',
  },
  operations: {
    id: 'operations',
    name: 'GEOINT & Field Operations',
    primaryHex: '#0866E8',
    primaryDimHex: '#087BFF',
    bgGlow: 'rgba(8, 102, 232, 0.16)',
    badgeBg: 'rgba(25, 200, 245, 0.12)',
    badgeText: '#19C8F5',
    borderAccent: 'rgba(25, 200, 245, 0.38)',
  },
  police: {
    id: 'police',
    name: 'Law Enforcement & Police Portal',
    primaryHex: '#0866E8',
    primaryDimHex: '#087BFF',
    bgGlow: 'rgba(8, 102, 232, 0.16)',
    badgeBg: 'rgba(25, 200, 245, 0.12)',
    badgeText: '#19C8F5',
    borderAccent: 'rgba(25, 200, 245, 0.38)',
  },
  guardian: {
    id: 'guardian',
    name: 'Guardian AI Intelligence',
    primaryHex: '#0866E8',
    primaryDimHex: '#087BFF',
    bgGlow: 'rgba(8, 102, 232, 0.16)',
    badgeBg: 'rgba(25, 200, 245, 0.12)',
    badgeText: '#19C8F5',
    borderAccent: 'rgba(25, 200, 245, 0.38)',
  },
  imei: {
    id: 'imei',
    name: 'IMEI Registry & Telecom Interconnect',
    primaryHex: '#0866E8',
    primaryDimHex: '#087BFF',
    bgGlow: 'rgba(8, 102, 232, 0.16)',
    badgeBg: 'rgba(25, 200, 245, 0.12)',
    badgeText: '#19C8F5',
    borderAccent: 'rgba(25, 200, 245, 0.38)',
  },
  financial: {
    id: 'financial',
    name: 'M-Pesa SCP & Financial Clearance',
    primaryHex: '#0866E8',
    primaryDimHex: '#087BFF',
    bgGlow: 'rgba(8, 102, 232, 0.16)',
    badgeBg: 'rgba(25, 200, 245, 0.12)',
    badgeText: '#19C8F5',
    borderAccent: 'rgba(25, 200, 245, 0.38)',
  },
  analytics: {
    id: 'analytics',
    name: 'Executive Analytics & BI',
    primaryHex: '#0866E8',
    primaryDimHex: '#087BFF',
    bgGlow: 'rgba(8, 102, 232, 0.16)',
    badgeBg: 'rgba(25, 200, 245, 0.12)',
    badgeText: '#19C8F5',
    borderAccent: 'rgba(25, 200, 245, 0.38)',
  },
  compliance: {
    id: 'compliance',
    name: 'Trust Center & Regulatory Compliance',
    primaryHex: '#0866E8',
    primaryDimHex: '#087BFF',
    bgGlow: 'rgba(8, 102, 232, 0.16)',
    badgeBg: 'rgba(25, 200, 245, 0.12)',
    badgeText: '#19C8F5',
    borderAccent: 'rgba(25, 200, 245, 0.38)',
  },
  recovery: {
    id: 'recovery',
    name: 'Stolen Device Recovery Network',
    primaryHex: '#0866E8',
    primaryDimHex: '#087BFF',
    bgGlow: 'rgba(8, 102, 232, 0.16)',
    badgeBg: 'rgba(25, 200, 245, 0.12)',
    badgeText: '#19C8F5',
    borderAccent: 'rgba(25, 200, 245, 0.38)',
  },
  developer: {
    id: 'developer',
    name: 'Developer APIs & Blockchain Ledger',
    primaryHex: '#0866E8',
    primaryDimHex: '#087BFF',
    bgGlow: 'rgba(8, 102, 232, 0.16)',
    badgeBg: 'rgba(25, 200, 245, 0.12)',
    badgeText: '#19C8F5',
    borderAccent: 'rgba(25, 200, 245, 0.38)',
  },
};

export const DESIGN_TOKENS = {
  colors: {
    bg: '#071A35',
    bgElevated: '#0B2344',
    surface: '#102B50',
    card: '#12345F',
    border: '#1D416D',
    borderSubtle: '#28517E',
    borderFocus: '#19C8F5',
    textPrimary: '#F4F9FF',
    textSecondary: '#B5C9E0',
    textMuted: '#8EA8C5',
    textDim: '#6683A4',
  },
  typography: {
    fontSans: "'Inter', system-ui, -apple-system, sans-serif",
    fontMono: "'JetBrains Mono', 'Fira Code', monospace",
    scale: {
      xs: '0.75rem',  // 12px
      sm: '0.85rem',  // 13.6px
      base: '0.95rem',// 15.2px
      md: '1.05rem',  // 16.8px
      lg: '1.25rem',  // 20px
      xl: '1.5rem',   // 24px
      '2xl': '1.85rem',// 29.6px
      '3xl': '2.25rem',// 36px
    },
  },
  radius: {
    sm: '6px',
    md: '10px',
    lg: '14px',
    xl: '20px',
    full: '9999px',
  },
  shadows: {
    sm: '0 1px 3px rgba(0,0,0,0.4)',
    md: '0 4px 16px rgba(0,0,0,0.5)',
    lg: '0 8px 40px rgba(0,0,0,0.6)',
    glass: '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
  },
  blur: {
    sm: 'blur(4px)',
    md: 'blur(12px)',
    lg: 'blur(24px)',
  },
  motion: {
    fast: '0.15s cubic-bezier(0.16, 1, 0.3, 1)',
    normal: '0.25s cubic-bezier(0.16, 1, 0.3, 1)',
    slow: '0.4s cubic-bezier(0.16, 1, 0.3, 1)',
  },
};
