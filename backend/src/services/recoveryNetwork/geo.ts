/** Small, dependency-free geo helpers for sighting clustering and plausibility checks. */

const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz";

export function geohash(latitude: number, longitude: number, precision = 7): string {
  const latRange = [-90, 90];
  const lngRange = [-180, 180];
  let hash = "";
  let bit = 0;
  let ch = 0;
  let even = true;
  while (hash.length < precision) {
    const range = even ? lngRange : latRange;
    const value = even ? longitude : latitude;
    const mid = (range[0] + range[1]) / 2;
    if (value >= mid) { ch |= 1 << (4 - bit); range[0] = mid; } else { range[1] = mid; }
    even = !even;
    if (bit < 4) bit += 1; else { hash += BASE32[ch]; bit = 0; ch = 0; }
  }
  return hash;
}

export function geohashCentre(hash: string): { latitude: number; longitude: number } {
  const latRange = [-90, 90];
  const lngRange = [-180, 180];
  let even = true;
  for (const char of hash) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error("Invalid geohash");
    for (let bit = 4; bit >= 0; bit -= 1) {
      const range = even ? lngRange : latRange;
      const mid = (range[0] + range[1]) / 2;
      if ((index >> bit) & 1) range[0] = mid; else range[1] = mid;
      even = !even;
    }
  }
  return { latitude: (latRange[0] + latRange[1]) / 2, longitude: (lngRange[0] + lngRange[1]) / 2 };
}

/** Great-circle distance in metres. */
export function distanceMetres(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Conservative BLE range estimate from RSSI. Phones vary widely; the estimate is only used to
 * widen (never narrow) the reported uncertainty of a sighting.
 */
export function bleRangeEstimateMetres(rssiDbm?: number): number {
  if (rssiDbm === undefined) return 100;
  if (rssiDbm >= -60) return 10;
  if (rssiDbm >= -75) return 30;
  if (rssiDbm >= -90) return 60;
  return 100;
}
