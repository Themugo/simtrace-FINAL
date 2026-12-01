'use client';

import { MapContainer, TileLayer, Circle, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

/**
 * Recovery map for owners. It draws uncertainty circles only, never pin markers, because a
 * sighting is an approximate area near a participating phone, not a confirmed device position.
 * The target device's own last-known location (when consented and supported) is drawn
 * separately, with its reported accuracy.
 */
export type MapArea = {
  id: string;
  latitude: number;
  longitude: number;
  radiusM: number;
  kind: 'sighting' | 'sighting_corroborated' | 'device_reported';
  label: string;
};

const STYLE: Record<MapArea['kind'], { color: string; fillOpacity: number; dashArray?: string }> = {
  sighting: { color: '#D97706', fillOpacity: 0.12, dashArray: '6 6' },
  sighting_corroborated: { color: '#0866E8', fillOpacity: 0.16 },
  device_reported: { color: '#0E9F6E', fillOpacity: 0.18 },
};

export default function RecoveryMap({ areas }: { areas: MapArea[] }) {
  if (!areas.length) return null;
  const centre: [number, number] = [areas[0].latitude, areas[0].longitude];
  return (
    <MapContainer center={centre} zoom={14} scrollWheelZoom={false} style={{ height: 320, width: '100%', borderRadius: 14 }} aria-label="Recovery map of approximate areas">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
      />
      {areas.map((area) => (
        <Circle key={area.id} center={[area.latitude, area.longitude]} radius={Math.max(area.radiusM, 50)} pathOptions={STYLE[area.kind]}>
          <Tooltip>{area.label}</Tooltip>
        </Circle>
      ))}
    </MapContainer>
  );
}
