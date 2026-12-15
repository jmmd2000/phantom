import { describe, it, expect } from "vitest";
import type { Socket } from "node:net";
import { acceptHandshake, isWebSocketUpgrade } from "../src/handshake.ts";

/** The example key and answer from RFC 6455. */
const CLIENT_KEY = "dGhlIHNhbXBsZSBub25jZQ==";
const ACCEPT_KEY = "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=";

function fakeSocket() {
  return {
    written: [] as string[],
    write(data: string) {
      this.written.push(data);
    },
  };
}

function handshakeHeaders(overrides: Record<string, string> = {}) {
  return { "sec-websocket-key": CLIENT_KEY, "sec-websocket-version": "13", ...overrides };
}

describe("acceptHandshake", () => {
  it("sends a 101 with the accept key for a valid handshake", () => {
    const socket = fakeSocket();
    const accepted = acceptHandshake(socket as unknown as Socket, { method: "GET", headers: handshakeHeaders() });

    expect(accepted).toBe(true);
    expect(socket.written.join("")).toContain("HTTP/1.1 101 Switching Protocols\r\n");
    expect(socket.written.join("")).toContain(`Sec-WebSocket-Accept: ${ACCEPT_KEY}\r\n`);
  });

  it.each([
    { case: "a method other than GET", method: "POST", headers: handshakeHeaders() },
    { case: "no key", method: "GET", headers: { "sec-websocket-version": "13" } },
    { case: "another version", method: "GET", headers: handshakeHeaders({ "sec-websocket-version": "8" }) },
  ])("refuses $case and writes nothing", ({ method, headers }) => {
    const socket = fakeSocket();

    expect(acceptHandshake(socket as unknown as Socket, { method, headers })).toBe(false);
    expect(socket.written).toHaveLength(0);
  });
});

describe("isWebSocketUpgrade", () => {
  it("accepts an upgrade among other connection options", () => {
    expect(isWebSocketUpgrade({ upgrade: "websocket", connection: "keep-alive, Upgrade" })).toBe(true);
  });

  it("refuses an upgrade to another protocol", () => {
    expect(isWebSocketUpgrade({ upgrade: "h2c", connection: "Upgrade" })).toBe(false);
  });
});
