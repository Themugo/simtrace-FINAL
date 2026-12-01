import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('next/link', () => ({ default: ({ children, href, ...props }: any) => <a href={href} {...props}>{children}</a> }));

import RecoveryNetworkPage from '../page';
import CommunityPage from '../../community/page';

describe('public recovery network page (legacy community/recovery-network retired)', () => {
  it('explains the network and its limits without statistics, identifiers, rewards or public sightings', () => {
    const { container } = render(<RecoveryNetworkPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('How the recovery network works');
    expect(screen.getByText(/Detection is never guaranteed/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /recovery centre/i })).toHaveAttribute('href', '/personal/recovery');
    expect(screen.getByRole('link', { name: /Report a lost or stolen device/i })).toHaveAttribute('href', '/recovery');
    expect(container.querySelector('input, form')).toBeNull(); // no raw-IMEI case creation
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/\b\d{1,3}(,\d{3})+\b|\b\d+\+/); // no fabricated counts like 14,821 or 891+
    expect(text).not.toMatch(/\b\d{15}\b/);
    expect(text).not.toMatch(/autonomous|drone|bounty \(|reward:/i);
  });

  it('serves the same honest page at /community', () => {
    render(<CommunityPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('How the recovery network works');
  });
});
