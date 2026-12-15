import type { Socket } from "node:net";
import { writeResponse, type HttpResponse } from "@phantom/http";

/** The headers Phantom adds to every response. */
const PHANTOM_HEADERS = {
  Server: "Phantom/0.0.0",
  "Access-Control-Allow-Origin": "*",
};

/**
 * Sends a 204 No Content CORS preflight response.
 */
export function sendCorsPreflightResponse(socket: Socket) {
  writeResponse(socket, {
    status: 204,
    message: "No Content",
    headers: {
      ...PHANTOM_HEADERS,
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
    },
  });
}

/**
 * Sends a response with Phantom's headers, then ends the connection.
 */
export function sendResponse(socket: Socket, status: number, message: string, body: unknown, headers: Record<string, string> = {}) {
  writeResponse(socket, phantomResponse(status, message, body, headers));
}

/**
 * Builds a response with Phantom's headers. A Buffer body is sent as it is, an object as JSON, and anything else as text.
 * Without a Content-Type header, the response says JSON, or binary data for a Buffer body.
 */
export function phantomResponse(status: number, message: string, body: unknown, headers: Record<string, string> = {}): HttpResponse {
  const isBuffer = Buffer.isBuffer(body);
  const bodyBuffer = isBuffer ? body : Buffer.from(typeof body === "object" ? JSON.stringify(body) : String(body));

  const responseHeaders: Record<string, string> = { ...PHANTOM_HEADERS, ...headers };
  if (!headers["Content-Type"] && !headers["content-type"]) {
    responseHeaders["Content-Type"] = isBuffer ? "application/octet-stream" : "application/json";
  }

  return { status, message, headers: responseHeaders, body: bodyBuffer };
}
