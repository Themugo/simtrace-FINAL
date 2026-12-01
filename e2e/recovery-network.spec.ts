import { test, expect, type Page, type Route } from '@playwright/test';

/**
 * Owner recovery journey in the browser:
 * protection consent → loss report → participant sighting → owner notification → recovery map →
 * revocation.
 *
 * The backend is replaced by a stateful in-test API that follows the canonical response shapes
 * of /api/recovery-network, /api/recovery, /api/location and /api/alerts. Server-side behaviour
 * (signatures, matching, privacy filtering) is covered by backend/__tests__/recovery-network.
 * This spec verifies what the browser sends and what the owner is shown.
 */
const DEVICE_ID = '650000000000000000000001';
const CASE_ID = '660000000000000000000001';
const INSTALLATION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SCANNER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CONSENT_VERSION = 'recovery-network-2026-12';

type State = { protection: 'none' | 'active' | 'withdrawn'; caseActive: boolean; scanner: 'active' | 'withdrawn'; sent: Array<{ method: string; path: string; body: unknown }> };

async function mockApi(page: Page, state: State) {
  await page.route(/basemaps\.cartocdn\.com|tile\.openstreetmap/, (route) => route.abort());
  await page.route(/\/api\//, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    const body = req.postData() ? JSON.parse(req.postData()!) : undefined;
    if (method !== 'GET') state.sent.push({ method, path, body });
    const json = (status: number, payload: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(payload) });

    if (path === '/api/auth/me') return json(200, { id: 'owner-1', name: 'Amina Wanjiru', email: 'amina@example.test', emailVerified: true, role: 'user' });
    if (path === '/api/recovery-network/consent') return json(200, { consentVersion: CONSENT_VERSION, protection: ['Your device advertises a rotating token with no identifiers.'], scanning: ['Your phone uploads tokens and its approximate position.'], beacon: { algorithm: 'SIMTRACE-BEACON-V1', serviceUuid: '5a1c7e3a-9b2d-4f6e-8c41-73d0e2b6a915', rotationPeriodSeconds: 900 } });
    if (path === '/api/enrollment/installations') return json(200, [{ installationId: INSTALLATION_ID, deviceId: DEVICE_ID, status: 'active', platform: 'android' }]);
    if (path === '/api/recovery-network/scanners/mine') return json(200, { scanners: state.scanner === 'active' ? [{ scannerId: SCANNER_ID, platform: 'android', status: 'active', consent: { version: CONSENT_VERSION, givenAt: '2026-11-01T00:00:00Z', backgroundScanning: true, withdrawnAt: null }, capability: { backgroundScan: 'supported' } }] : [] });
    if (path === '/api/recovery-network/devices') return json(200, { devices: [{
      device: { id: DEVICE_ID, make: 'Samsung', model: 'Galaxy A54', status: state.caseActive ? 'stolen' : 'active', ownershipVerified: true },
      protection: state.protection === 'none' ? null : { status: state.protection, installationBound: true, consentVersion: CONSENT_VERSION, consentGivenAt: '2026-12-01T08:00:00Z', consentWithdrawnAt: state.protection === 'withdrawn' ? '2026-12-01T10:00:00Z' : null, ownerVerification: 'imei_match', notificationPreference: 'all_sightings' },
      beacon: state.protection === 'active' ? { keyVersion: 1, issuedAt: '2026-12-01T08:00:00Z', expiresAt: '2027-05-30T08:00:00Z', rotationPeriodSeconds: 900 } : null,
      activeCase: state.caseActive ? { id: CASE_ID, caseReference: 'STR-2026-6600AB', status: 'REPORTED_STOLEN', networkSearchEnabled: state.protection === 'active', legalHold: { active: false } } : null,
    }] });
    if (path === `/api/recovery-network/devices/${DEVICE_ID}/protection` && method === 'PUT') { state.protection = 'active'; return json(200, { protection: { status: 'active' } }); }
    if (path === `/api/recovery-network/devices/${DEVICE_ID}/protection/withdraw`) { state.protection = 'withdrawn'; return json(200, { protection: { status: 'withdrawn' } }); }
    if (path === `/api/recovery-network/scanners/${SCANNER_ID}/withdraw`) { state.scanner = 'withdrawn'; return json(200, { scanner: { scannerId: SCANNER_ID, status: 'withdrawn' } }); }
    if (path === `/api/recovery-network/cases/${CASE_ID}/sightings`) return json(200, {
      case: { id: CASE_ID, caseReference: 'STR-2026-6600AB', status: 'REPORTED_STOLEN', active: true, networkSearchEnabled: true },
      sightings: [{ id: 'sighting-1', source: 'crowd_ble', sourceLabel: 'Detected by a participating SIMTRACE phone (Bluetooth)', state: 'corroborated', confidence: 0.84, firstObservedAt: new Date(Date.now() - 40 * 60000).toISOString(), lastObservedAt: new Date(Date.now() - 10 * 60000).toISOString(), detections: 4, corroborated: true, locationBasis: 'observer_position_near_beacon', approximateArea: { latitude: -1.2833, longitude: 36.8167, uncertaintyM: 160, label: 'Approximate area near a participating phone — not a confirmed device location' }, legalHold: false }],
      notice: 'Sightings show where participating phones were when they detected your device\'s beacon. They are approximate and are not proof of the device\'s location.',
    });
    if (path.startsWith(`/api/location/devices/${DEVICE_ID}/last-known`)) return json(404, { success: false, errorCode: 'RESOURCE_NOT_FOUND', message: 'Last-known location not available' });
    if (path === '/api/devices') return json(200, [{ id: DEVICE_ID, make: 'Samsung', model: 'Galaxy A54', isOwner: true, ownershipVerificationStatus: 'verified', status: state.caseActive ? 'stolen' : 'active' }]);
    if (path === '/api/recovery/reports/mine') return json(200, state.caseActive ? [{ id: CASE_ID, caseReference: 'STR-2026-6600AB', status: 'REPORTED_STOLEN', classification: 'suspected_theft', deviceId: DEVICE_ID, createdAt: new Date().toISOString() }] : []);
    if (path === '/api/recovery/reports' && method === 'POST') { state.caseActive = true; return json(201, { id: CASE_ID, caseReference: 'STR-2026-6600AB', status: 'REPORTED_STOLEN' }); }
    if (path === '/api/alerts') return json(200, { alerts: state.caseActive ? [{ _id: 'n-1', type: 'recovery.sighting', message: 'Your device was detected by several participating phones. Open your recovery centre to see the approximate area.', read: false, ts: new Date().toISOString() }] : [], total: state.caseActive ? 1 : 0, pages: 1 });
    return json(200, {});
  });
  await page.addInitScript(() => localStorage.setItem('simtrace_token', 'e2e-session-token'));
}

test.describe('recovery network — owner journey (browser)', () => {
  test('consent, loss report, sighting, notification, map and revocation', async ({ page }) => {
    const state: State = { protection: 'none', caseActive: false, scanner: 'active', sent: [] };
    await mockApi(page, state);

    // 1. Protection requires explicit consent bound to the device's own installation.
    await page.goto('/personal/recovery');
    await expect(page.getByRole('heading', { name: 'Protect and recover your devices' })).toBeVisible();
    await page.getByRole('button', { name: 'Turn on protection' }).click();
    const agree = page.getByRole('button', { name: 'Agree and turn on' });
    await expect(agree).toBeDisabled();
    await page.getByRole('checkbox').check();
    await agree.click();
    await expect(page.getByText('Recovery network protection is on for this device.')).toBeVisible();
    expect(state.sent).toContainEqual({ method: 'PUT', path: `/api/recovery-network/devices/${DEVICE_ID}/protection`, body: { consent: true, consentVersion: CONSENT_VERSION, installationId: INSTALLATION_ID } });

    // 2. Loss report through the canonical workflow.
    await page.goto('/recovery');
    await page.getByLabel('Report classification').selectOption('suspected_theft');
    await page.getByLabel('What happened?').fill('Taken from my bag on the matatu to town this morning.');
    await page.getByRole('checkbox', { name: /verified owner/ }).check();
    await page.getByRole('button', { name: 'Submit lost-device report' }).click();
    await expect(page.getByText(/Your lost-device report is active/)).toBeVisible();
    expect(state.sent.find((s) => s.path === '/api/recovery/reports')?.body).toMatchObject({ deviceId: DEVICE_ID, classification: 'suspected_theft', ownerConfirmation: true });

    // 3–5. A participant sighting reaches the owner: timeline, confidence, map; no participant identity.
    await page.goto('/personal/recovery');
    await expect(page.getByText('STR-2026-6600AB')).toBeVisible();
    await expect(page.getByText('Active — beacons from this device resolve to this case')).toBeVisible();
    await expect(page.getByText('4 detections', { exact: false })).toBeVisible();
    await expect(page.getByText('Corroborated by independent participants').first()).toBeVisible();
    await expect(page.locator('.leaflet-container path.leaflet-interactive')).toHaveCount(1);
    await expect(page.getByText(/never identified to you/)).toBeVisible();
    await expect(page.getByText(/Device-reported location: unavailable/)).toBeVisible();
    const pageText = await page.locator('main.rc-shell').innerText();
    expect(pageText).not.toMatch(/scanner|installation id|\b\d{15}\b/i);

    await page.goto('/alerts');
    await expect(page.getByText(/detected by several participating phones/)).toBeVisible();

    // 6. Revocation: stop participating as a scanner, then withdraw protection.
    await page.goto('/personal/recovery');
    await page.getByRole('button', { name: 'Stop participating' }).click();
    await expect(page.getByText('This phone no longer participates in recovery scanning.')).toBeVisible();
    await page.getByRole('button', { name: 'Withdraw protection' }).click();
    await expect(page.getByText(/Protection withdrawn/)).toBeVisible();
    expect(state.sent.map((s) => s.path)).toEqual(expect.arrayContaining([
      `/api/recovery-network/scanners/${SCANNER_ID}/withdraw`,
      `/api/recovery-network/devices/${DEVICE_ID}/protection/withdraw`,
    ]));
  });

  test('public recovery network page makes no statistical or identifier claims', async ({ page }) => {
    await page.goto('/recovery-network');
    await expect(page.getByRole('heading', { name: 'How the recovery network works' })).toBeVisible();
    const text = await page.locator('main.rn-shell').innerText();
    expect(text).not.toMatch(/\b\d{1,3}(,\d{3})+\b|\b\d+\+|\b\d{15}\b/);
    await page.goto('/community');
    await expect(page.getByRole('heading', { name: 'How the recovery network works' })).toBeVisible();
  });
});
