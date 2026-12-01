import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }), usePathname: () => '/personal/recovery' }));
vi.mock('next/link', () => ({ default: ({ children, href, ...props }: any) => <a href={href} {...props}>{children}</a> }));
vi.mock('../../../../components/PersonalAccountNav', () => ({ default: () => <nav aria-label="personal" /> }));
vi.mock('../../../../components/recovery/RecoveryMap', () => ({
  default: ({ areas }: { areas: Array<{ id: string; kind: string; label: string }> }) => <ul aria-label="map areas">{areas.map((a) => <li key={a.id} data-kind={a.kind}>{a.label}</li>)}</ul>,
}));
vi.mock('../../../../lib/auth', () => ({ useAuth: () => ({ user: { id: 'owner-1', name: 'Amina' }, loading: false }) }));

const get = vi.fn();
const put = vi.fn();
const post = vi.fn();
vi.mock('../../../../lib/api', () => ({ api: { get: (...a: any[]) => get(...a), put: (...a: any[]) => put(...a), post: (...a: any[]) => post(...a) } }));

import Page, { buildMapAreas, confidenceLabel, protectionLabel, relativeTime } from '../page';

const consent = { consentVersion: 'rn-2026-12', protection: ['Rotating token, no identifiers.'], scanning: ['Your phone uploads tokens and approximate location.'] };
const lostDevice = {
  device: { id: '650000000000000000000001', make: 'Samsung', model: 'A54', ownershipVerified: true },
  protection: { status: 'active', installationBound: true, consentVersion: 'rn-2026-12', consentGivenAt: '2026-11-20T10:00:00Z', consentWithdrawnAt: null, ownerVerification: 'imei_match', notificationPreference: 'all_sightings' },
  beacon: { keyVersion: 2, issuedAt: '2026-11-20T10:00:00Z', expiresAt: '2027-02-18T10:00:00Z', rotationPeriodSeconds: 900 },
  activeCase: { id: '660000000000000000000001', caseReference: 'STR-2026-ABC', status: 'reported_stolen', networkSearchEnabled: true, legalHold: { active: true } },
};
const unprotected = {
  device: { id: '650000000000000000000002', make: 'Apple', model: 'iPhone 13', ownershipVerified: true },
  protection: null, beacon: null, activeCase: null,
};
const sightings = {
  case: { id: lostDevice.activeCase.id, caseReference: 'STR-2026-ABC', status: 'reported_stolen', active: true, networkSearchEnabled: true },
  sightings: [{
    id: 's1', sourceLabel: 'Detected by a participating SIMTRACE phone (Bluetooth)', state: 'corroborated', confidence: 0.82,
    firstObservedAt: '2026-12-01T08:00:00Z', lastObservedAt: '2026-12-01T09:00:00Z', detections: 3, corroborated: true, locationBasis: 'observer_position_near_beacon',
    approximateArea: { latitude: -1.2864, longitude: 36.8172, uncertaintyM: 180, label: 'Approximate area near a participating phone — not a confirmed device location' }, legalHold: true,
  }],
  notice: 'Sightings are approximate and are not proof of the device location.',
};

function routeGets(overrides: Record<string, unknown> = {}) {
  get.mockImplementation(async (path: string) => {
    if (path in overrides) { const v = overrides[path]; if (v instanceof Error) throw v; return v; }
    if (path === '/api/recovery-network/devices') return { devices: [lostDevice, unprotected] };
    if (path === '/api/recovery-network/consent') return consent;
    if (path === '/api/enrollment/installations') return [{ installationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', deviceId: unprotected.device.id, status: 'active', platform: 'ios' }];
    if (path === '/api/recovery-network/scanners/mine') return { scanners: [{ scannerId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', platform: 'android', status: 'active', consent: { version: 'rn-2026-12', givenAt: '2026-11-01T00:00:00Z', backgroundScanning: true, withdrawnAt: null }, capability: { backgroundScan: 'restricted_by_platform' } }] };
    if (path.endsWith('/sightings')) return sightings;
    if (path.includes('/last-known')) { const e: any = new Error('Last-known location not available'); e.status = 404; throw e; }
    throw new Error(`unexpected ${path}`);
  });
}

beforeEach(() => { vi.clearAllMocks(); routeGets(); put.mockResolvedValue({}); post.mockResolvedValue({}); });

describe('recovery centre helpers', () => {
  it('labels confidence honestly and never as a confirmed location', () => {
    expect(confidenceLabel({ state: 'corroborated', confidence: 0.9 }).label).toMatch(/Corroborated/);
    expect(confidenceLabel({ state: 'candidate', confidence: 0.3 }).label).toMatch(/low confidence/);
    const areas = buildMapAreas(sightings.sightings as any, null);
    expect(areas).toHaveLength(1);
    expect(areas[0]).toMatchObject({ kind: 'sighting_corroborated', radiusM: 180 });
    expect(areas[0].label).toMatch(/not a confirmed device location/);
  });

  it('separates device-reported location from network sightings', () => {
    const areas = buildMapAreas([], { state: 'LAST_KNOWN', location: { latitude: 1, longitude: 2, accuracyM: 25, capturedAt: new Date().toISOString() } });
    expect(areas[0]).toMatchObject({ kind: 'device_reported', radiusM: 25 });
    expect(areas[0].label).toMatch(/Reported by your device/);
  });

  it('requires verified ownership before showing protection as available', () => {
    expect(protectionLabel({ device: { ...unprotected.device, ownershipVerified: false }, protection: null }).label).toBe('Ownership not verified');
    expect(protectionLabel(lostDevice as any).label).toMatch(/protection on/);
    expect(relativeTime(new Date(Date.now() - 5 * 60000).toISOString())).toBe('5 min ago');
  });
});

describe('owner recovery centre page', () => {
  it('shows the active case, legal hold, sighting timeline and map without participant identities', async () => {
    render(<Page />);
    expect(await screen.findByText('STR-2026-ABC')).toBeInTheDocument();
    expect(screen.getByText(/Preserved under legal hold/)).toBeInTheDocument();
    expect(await screen.findByText(/3 detections/)).toBeInTheDocument();
    expect(screen.getAllByText(/Corroborated by independent participants/).length).toBeGreaterThan(0);
    expect((await screen.findByLabelText('map areas')).querySelectorAll('li')).toHaveLength(1);
    expect(screen.getByText(/Device-reported location: unavailable/)).toBeInTheDocument();
    expect(screen.getByText(/never identified to you/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/scannerId|installationId|\b\d{15}\b/);
  });

  it('enables protection only after explicit consent, using the device\'s own installation', async () => {
    render(<Page />);
    fireEvent.click(await screen.findByRole('button', { name: /Apple iPhone 13/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Turn on protection/ }));
    const agree = await screen.findByRole('button', { name: /Agree and turn on/ });
    expect(agree).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(agree);
    await waitFor(() => expect(put).toHaveBeenCalledWith('/api/recovery-network/devices/650000000000000000000002/protection', {
      consent: true, consentVersion: 'rn-2026-12', installationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    }));
  });

  it('lets the owner withdraw protection and stop scanner participation', async () => {
    render(<Page />);
    fireEvent.click(await screen.findByRole('button', { name: /Withdraw protection/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/recovery-network/devices/650000000000000000000001/protection/withdraw', { reason: 'owner_withdrew_consent' }));
    expect(screen.getByText(/requested \(limited by the phone\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Stop participating/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/recovery-network/scanners/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/withdraw', {}));
  });

  it('reports an unavailable overview without claiming data changed', async () => {
    routeGets({ '/api/recovery-network/devices': new Error('down') });
    render(<Page />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable.*not been changed/);
  });
});
