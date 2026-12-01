import { io, Socket } from "socket.io-client";

export interface RealtimeEvent<T = any> {
  eventId: string; eventType: string; timestamp: string; source: string; payload: T;
  severity: "info" | "warning" | "error" | "critical";
}
type EventListener = (event: RealtimeEvent) => void;
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

class SocketClient {
  private listeners = new Map<string, Set<EventListener>>();
  private socket: Socket | null = null;
  private connected = false;
  private token: string | null = null;

  connect(token: string) {
    if (!token || (this.socket?.connected && this.token === token)) return;
    this.disconnect(); this.token = token;
    this.socket = io(API_BASE, { auth: { token }, transports: ["websocket", "polling"], reconnection: true, reconnectionAttempts: Infinity, reconnectionDelay: 1000, reconnectionDelayMax: 15000 });
    this.socket.on("connect", () => { this.connected = true; this.emitStatus(true); });
    this.socket.on("disconnect", () => { this.connected = false; this.emitStatus(false); });
    this.socket.on("connect_error", () => { this.connected = false; this.emitStatus(false); });
    this.socket.on("notification", (payload: any) => {
      const event: RealtimeEvent = { eventId: String(payload.id || `notification-${Date.now()}`), eventType: "notification.created", timestamp: payload.createdAt || new Date().toISOString(), source: "notification-worker", payload, severity: payload.priority === "critical" ? "critical" : payload.priority === "high" ? "error" : "info" };
      this.notify("notification", event);
    });
    this.socket.on("realtime_event", (event: RealtimeEvent) => this.notify(event.eventType, event));
  }

  disconnect() {
    if (this.socket) { this.socket.removeAllListeners(); this.socket.disconnect(); }
    this.socket = null; this.connected = false; this.token = null; this.emitStatus(false);
  }

  private emitStatus(connected: boolean) {
    this.notify("connection_status", { eventId: `conn_${Date.now()}`, eventType: "CONNECTION_STATUS", timestamp: new Date().toISOString(), source: "socket-client", payload: { connected }, severity: "info" });
  }

  subscribe(eventType: string, callback: EventListener): () => void {
    if (!this.listeners.has(eventType)) this.listeners.set(eventType, new Set());
    this.listeners.get(eventType)!.add(callback);
    return () => this.listeners.get(eventType)?.delete(callback);
  }

  private notify(eventType: string, event: RealtimeEvent) {
    this.listeners.get(eventType)?.forEach((cb) => cb(event));
    this.listeners.get("*")?.forEach((cb) => cb(event));
  }

  getStatus() { return this.connected; }
}
export const socketClient = new SocketClient();
