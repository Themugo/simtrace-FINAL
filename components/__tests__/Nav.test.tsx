import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Nav from '../Nav';

const mockPush = vi.fn();
const mockPathname = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPathname(),
}));

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: any) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

const mockLogout = vi.fn();

vi.mock('../../lib/auth', () => ({
  useAuth: () => ({
    user: null,
    logout: mockLogout,
    loading: false,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  // The home page renders its own header; Nav is shown on inner routes.
  mockPathname.mockReturnValue('/pricing');
  globalThis.fetch = vi.fn().mockResolvedValue({ json: () => ({ count: 0 }) });
  Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
  const storage: Record<string, string> = {};
  globalThis.localStorage = {
    getItem: vi.fn((key: string) => storage[key] ?? null),
    setItem: vi.fn((key: string, val: string) => { storage[key] = val }),
    removeItem: vi.fn((key: string) => { delete storage[key] }),
    clear: vi.fn(() => { Object.keys(storage).forEach(k => delete storage[k]) }),
    length: 0,
    key: vi.fn(),
  };
});

describe('Nav', () => {
  // Updated to the approved six-workspace navigation (brand lock-up and grouped menus);
  // the previous assertions targeted a retired header ("SIM"/"TRACE", flat IMEI/Pricing links).
  it('renders the SIMTRACE brand lock-up linking home', () => {
    render(<Nav />);
    const home = screen.getAllByRole('link').find((a) => a.getAttribute('href') === '/')!;
    expect(home).toBeDefined();
    expect(home.textContent).toMatch(/SIMTRACE/);
    expect(home.textContent).toMatch(/CONNECT · PROTECT · RECOVER/);
  });

  it('shows login and get-started links when no user', () => {
    render(<Nav />);
    expect(screen.getByText('Log in').closest('a')?.getAttribute('href')).toBe('/login');
    expect(screen.getByText('Get Started').closest('a')?.getAttribute('href')).toBe('/register');
  });

  it('shows the grouped public navigation', () => {
    render(<Nav />);
    for (const label of ['Security', 'Devices', 'Recovery', 'Business']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });
});
