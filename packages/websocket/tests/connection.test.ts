import { describe, it, expect } from "vitest";
import type { Socket } from "node:net";
import { WebSocketConnection, type MessageType } from "../src/connection.ts";
import { clientFrame } from "./helpers.ts";

/**
 * A stand-in for a socket with a given number of bytes waiting to be sent.
 * A real socket on loopback needs several MB of unread data before the backlog shows, so it makes a slow test.
 */
function fakeSocket(writableLength = 0) {
  return {
    writable: true,
    writableLength,
    written: [] as Buffer[],
    destroyed: false,
    write(frame: Buffer) {
      this.written.push(frame);
    },
    destroy() {
      this.destroyed = true;
    },
  };
}

function ignoreMessage() {}

describe("WebSocketConnection.send", () => {
  it("writes the frame to a client that keeps up", () => {
    const socket = fakeSocket(0);
    new WebSocketConnection(socket as unknown as Socket, { onMessage: ignoreMessage }).send(Buffer.from("frame"));

    expect(socket.written).toHaveLength(1);
    expect(socket.destroyed).toBe(false);
  });

  it("drops a client with too much data waiting", () => {
    const socket = fakeSocket(5 * 1024 * 1024);
    let backlogFull = false;
    const connection = new WebSocketConnection(socket as unknown as Socket, {
      onMessage: ignoreMessage,
      onBacklogFull: () => {
        backlogFull = true;
      },
    });

    connection.send(Buffer.from("frame"));

    expect(socket.written).toHaveLength(0);
    expect(socket.destroyed).toBe(true);
    expect(backlogFull).toBe(true);
  });
});

describe("WebSocketConnection.receive", () => {
  it("passes a text message to onMessage", () => {
    const received: { data: string; type: MessageType }[] = [];
    const connection = new WebSocketConnection(fakeSocket() as unknown as Socket, {
      onMessage: (data, type) => received.push({ data: data.toString(), type }),
    });

    connection.receive(clientFrame(Buffer.from("hello")));

    expect(received).toEqual([{ data: "hello", type: "text" }]);
  });

  it("destroys the connection and throws on when onMessage throws", () => {
    const socket = fakeSocket();
    const connection = new WebSocketConnection(socket as unknown as Socket, {
      onMessage: () => {
        throw new Error("handler failed");
      },
    });

    expect(() => connection.receive(clientFrame(Buffer.from("hello")))).toThrow("handler failed");
    expect(socket.destroyed).toBe(true);
  });
});
