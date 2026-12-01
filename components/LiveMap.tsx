"use client";
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Dynamic imports for leaflet to avoid SSR issues
const MapContainer = dynamic(() => import('react-leaflet').then(mod => mod.MapContainer), { ssr: false });
const TileLayer = dynamic(() => import('react-leaflet').then(mod => mod.TileLayer), { ssr: false });
const Marker = dynamic(() => import('react-leaflet').then(mod => mod.Marker), { ssr: false });
const Popup = dynamic(() => import('react-leaflet').then(mod => mod.Popup), { ssr: false });
const Circle = dynamic(() => import('react-leaflet').then(mod => mod.Circle), { ssr: false });

// Fix default marker icons (Leaflet + webpack issue)
// @ts-ignore - Leaflet type definition issue
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl:       "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl:     "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const makeIcon = (color: string) => new L.Icon({
  iconUrl:    `https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-${color}.png`,
  shadowUrl:  "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize:   [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], shadowSize: [41, 41],
});

const ICONS = {
  stolen:      makeIcon("red"),
  blacklisted: makeIcon("orange"),
  recovered:   makeIcon("blue"),
  active:      makeIcon("green"),
};

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

interface Position {
  lat: number;
  lng: number;
  ts: string;
  status: string;
  make?: string;
  model?: string;
}

interface Alert {
  type: string;
  imei: string;
  ts: string;
}

interface LiveMapProps {
  token?: string;
  deviceImeis?: string[];
  showAll?: boolean;
  style?: React.CSSProperties;
}

export default function LiveMap({ token, deviceImeis = [], showAll = false, style: extraStyle = {} }: LiveMapProps) {
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const socketRef = useRef<Socket | null>(null);
  const authorizedDeviceIdsRef = useRef<string[]>([]);

  // ── Fetch initial snapshot from REST API ────────────────────────────────────
  useEffect(() => {
    async function fetchInitial() {
      try {
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch(`${BASE}/api/devices`, { headers });
        if (!res.ok) return;
        const devs = await res.json();
        const visibleDevices = devs.filter((d: any) => showAll || deviceImeis.includes(d.imei));
        authorizedDeviceIdsRef.current = visibleDevices.map((d: any) => String(d.id || d._id || "")).filter(Boolean);

        // For each device fetch latest ping
        const entries = await Promise.all(
          visibleDevices.map(async (d: any) => {
            try {
              const pr = await fetch(`${BASE}/api/imei/${d.imei}/history?limit=1`, { headers });
              const pings = await pr.json();
              const p = pings[0];
              if (!p) return null;
              return [d.imei, { lat: p.lat, lng: p.lng, ts: p.ts, status: d.status, make: d.make, model: d.model }] as [string, Position];
            } catch { return null; }
          })
        );

        const initial: Record<string, Position> = {};
        for (const e of entries) { if (e) initial[e[0]] = e[1]; }
        setPositions(initial);
      } catch (err) {
        console.warn("[LiveMap] Failed to fetch initial positions:", err instanceof Error ? err.message : String(err));
      }
    }
    fetchInitial();
  }, [token, showAll, deviceImeis.join(",")]);

  // ── Socket.io — real-time updates ──────────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    const socket = io(process.env.NEXT_PUBLIC_SOCKET_URL || BASE, { auth: { token } });

    // Effect re-runs (and reconnects) whenever deviceImeis/showAll change (see deps
    // below), so this handler always sees current values on each fresh connection —
    // it doesn't need to handle the "already connected" case separately.
    socket.on("connect", () => {
      // The server authorizes device-room joins against signed deviceIds claims.
      // A failed acknowledgement leaves the stream unsubscribed; there is no broad client-side admin bypass.
      authorizedDeviceIdsRef.current.forEach(deviceId => socket.emit("join_device_room", deviceId, () => undefined));
    });

    socket.on("realtime_event", (event: any) => {
      const data = event?.payload || {};
      if (event?.eventType === "DEVICE_LOCATION_UPDATED" && typeof data.imei === "string" && (showAll || deviceImeis.includes(data.imei))) {
        setPositions(prev => ({
          ...prev,
          [data.imei]: { ...prev[data.imei], lat: data.lat, lng: data.lng, ts: event.timestamp, status: data.status ?? "active" },
        }));
      }
      if (event?.eventType === "INTELLIGENCE_ALERT_CREATED") {
        const alert: Alert = { type: String(data.alertType || event.eventType), imei: String(data.imei || data.entityId || "unknown"), ts: event.timestamp };
        setAlerts(prev => [alert, ...prev].slice(0, 20));
      }
    });

    socketRef.current = socket;
    return () => {
      socket.disconnect();
    };
  }, [token, showAll, deviceImeis.join(",")]);

  const markerList: [string, Position][] = Object.entries(positions).filter((entry): entry is [string, Position] => Boolean(entry[1] && entry[1].lat && entry[1].lng));
  const stolenList: [string, Position][] = markerList.filter(([, p]) => p.status === "stolen" || p.status === "blacklisted");

  return (
    <div style={{ position: "relative" }}>
      <MapContainer
        center={[-1.286, 36.817]}
        zoom={12}
        style={{ height: 480, borderRadius: 12, border: "1px solid #1e2d45", ...extraStyle }}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://carto.com">CartoDB</a>'
        />

        {markerList.map(([imei, pos]) => (
          <Marker key={imei} position={[pos.lat, pos.lng]} icon={ICONS[pos.status as keyof typeof ICONS] || ICONS.active}>
            <Popup>
              <div style={{ minWidth: 160 }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{pos.make || ""} {pos.model || "Device"}</div>
                <div style={{ fontFamily: "monospace", fontSize: "0.8rem", marginBottom: 4 }}>IMEI: {imei}</div>
                <div style={{
                  display: "inline-block", padding: "2px 8px", borderRadius: 10, fontSize: "0.72rem", fontWeight: 700,
                  background: pos.status === "stolen" ? "rgba(251,113,133,0.15)" : pos.status === "recovered" ? "rgba(56,189,248,0.15)" : "rgba(52,211,153,0.15)",
                  color:      pos.status === "stolen" ? "var(--rose)" : pos.status === "recovered" ? "var(--sky-dim)" : "var(--emerald)",
                }}>
                  {pos.status?.toUpperCase()}
                </div>
                {pos.ts && <div style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: 4 }}>{new Date(pos.ts).toLocaleString()}</div>}
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Red pulse circle for stolen devices */}
        {stolenList.map(([imei, pos]) => (
          <Circle key={`circle-${imei}`} center={[pos.lat, pos.lng]} radius={600}
            pathOptions={{ color: "var(--rose)", fillColor: "var(--rose)", fillOpacity: 0.08, weight: 1.5, dashArray: "4 4" }} />
        ))}
      </MapContainer>

      {/* Alert ticker overlay */}
      {alerts.length > 0 && (
        <div style={{ position: "absolute", bottom: 12, left: 12, right: 12, zIndex: 1000, pointerEvents: "none" }}>
          <div style={{ background: "rgba(15,17,23,0.97)", border: "1px solid #ef4444", borderRadius: 8, padding: "6px 12px", fontSize: "0.78rem", color: "var(--rose)" }}>
            🚨 {alerts[0].type?.replace(/_/g, " ")} · IMEI {alerts[0].imei} · {new Date(alerts[0].ts).toLocaleTimeString()}
          </div>
        </div>
      )}

      {/* Legend */}
      <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.5rem", flexWrap: "wrap" }}>
        {([["🟢","Active"],["🔴","Stolen"],["🟠","Blacklisted"],["🔵","Recovered"]] as const).map(([dot,label]) => (
          <span key={label} style={{ fontSize: "0.72rem", color: "var(--dim)" }}>{dot} {label}</span>
        ))}
        <span style={{ fontSize: "0.72rem", color: "var(--muted)", marginLeft: "auto" }}>{markerList.length} device{markerList.length !== 1 ? "s" : ""} on map</span>
      </div>
    </div>
  );
}
