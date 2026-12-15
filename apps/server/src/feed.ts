import type { Socket } from "node:net";
import type { RequestLogEntry } from "@phantom/shared";
import { encodeWsFrame, WebSocketConnection } from "@phantom/websocket";
import { logger } from "./logger.ts";

const HISTORY_LIMIT = 100;
const MAX_HISTORY_BYTES = 1024 * 1024;
const MAX_SUBSCRIBERS = 10;
const HEARTBEAT_INTERVAL = 30000;

/**
 * Returns the newest entries whose JSON fits in maxBytes, oldest first.
 * Returns an empty list when the newest entry alone is bigger than maxBytes.
 */
export function trimHistory(history: RequestLogEntry[], maxBytes: number): RequestLogEntry[] {
  const kept: RequestLogEntry[] = [];
  let totalBytes = 0;

  for (const entry of [...history].reverse()) {
    totalBytes += Buffer.byteLength(JSON.stringify(entry));
    if (totalBytes > maxBytes) break;
    kept.unshift(entry);
  }

  return kept;
}

/**
 * The live feed to the dashboard: the WebSocket subscribers, the recent request history and a heartbeat.
 * Call stop() to clear the heartbeat timer.
 */
export class Feed {
  private readonly subscribers = new Set<WebSocketConnection>();
  private readonly history: RequestLogEntry[] = [];
  private readonly heartbeat: NodeJS.Timeout;

  constructor() {
    this.heartbeat = setInterval(() => {
      if (this.subscribers.size === 0) return;
      this.broadcast({ type: "PING", timestamp: Date.now() });
    }, HEARTBEAT_INTERVAL);
  }

  isFull() {
    return this.subscribers.size >= MAX_SUBSCRIBERS;
  }

  /**
   * Adds a subscriber on a socket that has finished the WebSocket handshake, and sends it the request history, cut down to a size limit.
   * The dashboard sends nothing but close frames, so the feed ignores its messages.
   */
  subscribe(socket: Socket): WebSocketConnection {
    const connection = new WebSocketConnection(socket, {
      onMessage: () => {},
      onBacklogFull: () => logger.warn("Dropped a dashboard that fell behind the live feed"),
    });
    this.subscribers.add(connection);

    const history = trimHistory(this.history, MAX_HISTORY_BYTES);
    if (history.length > 0) {
      connection.send(encodeWsFrame(JSON.stringify({ type: "HISTORY", data: history })));
    }

    return connection;
  }

  unsubscribe(connection: WebSocketConnection) {
    this.subscribers.delete(connection);
  }

  /**
   * Adds a request to the history and sends it to every subscriber.
   */
  record(entry: RequestLogEntry) {
    this.history.push(entry);
    if (this.history.length > HISTORY_LIMIT) this.history.shift();

    this.broadcast(entry);
  }

  clearHistory() {
    this.history.length = 0;
  }

  notifyRoutesChanged() {
    this.broadcast({ type: "CONFIG_UPDATED" });
  }

  stop() {
    clearInterval(this.heartbeat);
  }

  private broadcast(message: unknown) {
    const frame = encodeWsFrame(JSON.stringify(message));
    for (const connection of this.subscribers) {
      connection.send(frame);
    }
  }
}
