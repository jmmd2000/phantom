import { describe, it, expect } from "vitest";
import type { Socket } from "node:net";
import { phantomResponse, sendCorsPreflightResponse } from "../src/responder.ts";

describe("phantomResponse", () => {
  it("sends an object as JSON with Phantom's headers", () => {
    const response = phantomResponse(200, "OK", { hello: "world" });

    expect(response.body?.toString()).toBe('{"hello":"world"}');
    expect(response.headers).toMatchObject({
      Server: "Phantom/0.0.0",
      "Access-Control-Allow-Origin": "*",
      "Content-Type": "application/json",
    });
  });

  it("marks a Buffer body as binary data", () => {
    const response = phantomResponse(200, "OK", Buffer.from([1, 2, 3]));
    expect(response.headers?.["Content-Type"]).toBe("application/octet-stream");
  });

  it("keeps the caller's Content-Type in any case", () => {
    const response = phantomResponse(200, "OK", "<p>hi</p>", { "content-type": "text/html" });

    expect(response.headers?.["content-type"]).toBe("text/html");
    expect(response.headers?.["Content-Type"]).toBeUndefined();
  });
});

describe("sendCorsPreflightResponse", () => {
  it("sends a 204 with no Content-Type", () => {
    const written: Buffer[] = [];
    const socket = {
      write(data: Buffer) {
        written.push(data);
      },
      end() {},
    };

    sendCorsPreflightResponse(socket as unknown as Socket);
    const output = Buffer.concat(written).toString();

    expect(output).toMatch(/^HTTP\/1\.1 204 No Content\r\n/);
    expect(output).toContain("\r\nAccess-Control-Allow-Origin: *\r\n");
    expect(output).not.toMatch(/\r\nContent-Type:/i);
  });
});
