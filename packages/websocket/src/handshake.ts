import type { Socket } from "node:net";
import { createHash } from "node:crypto";

const MAGIC_STRING = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/** The parts of an HTTP request that the handshake reads. Header names are in lower case. */
export interface HandshakeRequest {
  method: string;
  headers: Record<string, string>;
}

/**
 * Checks whether a request asks to upgrade its connection to a WebSocket. Header names are in lower case.
 */
export function isWebSocketUpgrade(headers: Record<string, string>): boolean {
  const upgrade = headers["upgrade"]?.toLowerCase();
  const connection = headers["connection"]?.toLowerCase();

  return upgrade === "websocket" && connection?.includes("upgrade") === true;
}

/**
 * Answers a WebSocket handshake (RFC 6455). Sends a 101 and returns true when the request is valid.
 * Otherwise writes nothing and returns false, so the caller can send its own error response.
 */
export function acceptHandshake(socket: Socket, request: HandshakeRequest): boolean {
  const key = request.headers["sec-websocket-key"];
  const version = request.headers["sec-websocket-version"];

  if (request.method !== "GET" || !key || version !== "13") return false;

  const acceptKey = createHash("sha1")
    .update(key + MAGIC_STRING)
    .digest("base64");

  const response = ["HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade", `Sec-WebSocket-Accept: ${acceptKey}`, "", ""].join("\r\n");

  socket.write(response);
  return true;
}
