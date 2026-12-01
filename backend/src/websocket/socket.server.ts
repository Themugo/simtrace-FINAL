import { Server as HttpServer } from "http";
import { Server as SocketIOServer, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { logger } from "../config/logger.js";
import { env } from "../config/environment.js";
import { SimTraceEvent } from "../events/types.js";
import { RedisService } from "../config/redis.js";

interface SocketIdentity {
  userId: string;
  role: string;
  organizationId?: string;
  deviceIds: string[];
  caseIds: string[];
}

let ioServer: SocketIOServer | null = null;
const activeSockets = new Map<string, { userId: string; orgId?: string; role: string; connectedAt: string }>();
const eventLogBuffer: SimTraceEvent[] = [];
const MAX_EVENT_LOG = 100;

function getSocketIdentity(socket: Socket): SocketIdentity | undefined {
  return (socket as any).data?.identity as SocketIdentity | undefined;
}

function isValidResourceId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(value);
}

function acknowledge(ack: unknown, result: { success: boolean; error?: string }): void {
  if (typeof ack === "function") {
    (ack as (value: { success: boolean; error?: string }) => void)(result);
  }
}

export function initializeWebSocketServer(httpServer: HttpServer): SocketIOServer {
  ioServer = new SocketIOServer(httpServer, {
    cors: {
      origin: env.ALLOWED_ORIGINS,
      credentials: true,
    },
    transports: ["websocket", "polling"],
  });

  // All sockets require a valid signed identity. No guest fallback is permitted.
  ioServer.use((socket: Socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, "");
    if (typeof token !== "string" || token.length === 0) {
      next(new Error("Authentication required"));
      return;
    }

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
      const userId = decoded.userId || decoded.id || decoded.sub;
      if (typeof userId !== "string" || userId.length === 0) {
        next(new Error("Invalid authenticated identity"));
        return;
      }

      const identity: SocketIdentity = {
        userId,
        role: typeof decoded.role === "string" ? decoded.role : "user",
        organizationId: typeof decoded.organizationId === "string"
          ? decoded.organizationId
          : typeof decoded.orgId === "string" ? decoded.orgId : undefined,
        deviceIds: Array.isArray(decoded.deviceIds) ? decoded.deviceIds.filter((id): id is string => typeof id === "string") : [],
        caseIds: Array.isArray(decoded.caseIds) ? decoded.caseIds.filter((id): id is string => typeof id === "string") : [],
      };
      (socket as any).data = { ...(socket as any).data, identity };
      next();
    } catch {
      next(new Error("Invalid or expired session token"));
    }
  });

  ioServer.on("connection", (socket: Socket) => {
    const identity = getSocketIdentity(socket);
    if (!identity) {
      socket.disconnect(true);
      return;
    }

    logger.info(`[WebSocket] Authenticated client connected: ${socket.id} (User: ${identity.userId})`);
    activeSockets.set(socket.id, {
      userId: identity.userId,
      orgId: identity.organizationId,
      role: identity.role,
      connectedAt: new Date().toISOString(),
    });

    void RedisService.set(`presence:${socket.id}`, JSON.stringify({ userId: identity.userId, status: "online" }), 3600);

    // Room membership is resource-scoped. Only signed claims can authorize a join;
    // absence of a scope fails closed rather than allowing arbitrary identifier joins.
    socket.on("join_device_room", (deviceId: unknown, ack?: unknown) => {
      const allowed = identity.role === "super_admin" || (isValidResourceId(deviceId) && identity.deviceIds.includes(deviceId));
      if (!allowed || !isValidResourceId(deviceId)) {
        acknowledge(ack, { success: false, error: "Not authorized for this device room" });
        return;
      }
      void socket.join(`device:${deviceId}`);
      acknowledge(ack, { success: true });
    });

    socket.on("join_organization_room", (orgId: unknown, ack?: unknown) => {
      const allowed = isValidResourceId(orgId) && (identity.role === "super_admin" || identity.organizationId === orgId);
      if (!allowed) {
        acknowledge(ack, { success: false, error: "Not authorized for this organization room" });
        return;
      }
      void socket.join(`org:${orgId}`);
      acknowledge(ack, { success: true });
    });

    socket.on("join_case_room", (caseId: unknown, ack?: unknown) => {
      const allowed = isValidResourceId(caseId) && (identity.role === "super_admin" || identity.caseIds.includes(caseId));
      if (!allowed) {
        acknowledge(ack, { success: false, error: "Not authorized for this case room" });
        return;
      }
      void socket.join(`case:${caseId}`);
      acknowledge(ack, { success: true });
    });

    socket.on("disconnect", () => {
      logger.info(`[WebSocket] Authenticated client disconnected: ${socket.id}`);
      activeSockets.delete(socket.id);
      void RedisService.del(`presence:${socket.id}`);
    });
  });

  return ioServer;
}

export function getSocketIO(): SocketIOServer | null {
  return ioServer;
}

export function broadcastEvent(event: SimTraceEvent): void {
  eventLogBuffer.unshift(event);
  if (eventLogBuffer.length > MAX_EVENT_LOG) eventLogBuffer.pop();

  // This event has no tenant/resource scope. Broadcast only to the global platform
  // super-admin role until event-level authorization is implemented.
  if (ioServer) {
    for (const [socketId, session] of activeSockets) {
      if (session.role === "super_admin") {
        ioServer.to(socketId).emit("realtime_event", event);
      }
    }
  }
}

export function broadcastToRoom(room: string, event: SimTraceEvent): void {
  eventLogBuffer.unshift(event);
  if (eventLogBuffer.length > MAX_EVENT_LOG) eventLogBuffer.pop();
  if (ioServer) ioServer.to(room).emit("realtime_event", event);
}

/** Deliver a minimal notification payload only to sockets authenticated as the recipient. */
export function emitUserNotification(userId: string, notification: { id: string; title: string; message: string; priority: string; createdAt: string }): void {
  if (!ioServer) return;
  for (const [socketId, session] of activeSockets) {
    if (session.userId === userId) ioServer.to(socketId).emit("notification", notification);
  }
}

export function getActiveConnectionStats() {
  return {
    totalConnections: activeSockets.size,
    activeSessions: Array.from(activeSockets.values()),
    recentEventsCount: eventLogBuffer.length,
  };
}

export function getRecentEvents(): SimTraceEvent[] {
  return [...eventLogBuffer];
}
