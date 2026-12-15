import { describe, it, expect } from "vitest";
import { buildResponse } from "../src/response.ts";

describe("buildResponse", () => {
  it("writes the status line, the HTTP headers, the caller's headers and the body", () => {
    const output = buildResponse({ status: 201, message: "Created", headers: { "X-Custom": "yes" }, body: "done" }).toString();

    expect(output).toMatch(/^HTTP\/1\.1 201 Created\r\n/);
    expect(output).toMatch(/\r\nDate: .+ GMT\r\n/);
    expect(output).toContain("\r\nContent-Length: 4\r\n");
    expect(output).toContain("\r\nConnection: close\r\n");
    expect(output).toContain("\r\nX-Custom: yes\r\n");
    expect(output).toMatch(/\r\n\r\ndone$/);
  });

  it("counts Content-Length in bytes, not characters", () => {
    const output = buildResponse({ status: 200, message: "OK", body: "héllo" }).toString();
    expect(output).toContain("\r\nContent-Length: 6\r\n");
  });

  it("sends an empty body when there is none", () => {
    const output = buildResponse({ status: 204, message: "No Content" }).toString();
    expect(output).toMatch(/\r\nContent-Length: 0\r\n.*\r\n\r\n$/s);
  });

  it("adds no headers of its own beyond the HTTP ones", () => {
    const output = buildResponse({ status: 200, message: "OK", body: "{}" }).toString();
    const headerNames = output
      .split("\r\n\r\n")[0]
      ?.split("\r\n")
      .slice(1)
      .map(line => line.split(":")[0]);

    expect(headerNames).toEqual(["Date", "Content-Length", "Connection"]);
  });
});
