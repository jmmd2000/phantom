import { describe, it, expect } from "vitest";
import { isHeaderComplete, isRequestComplete, parseHeaders, parseRequest, parseRequestLine, splitRequest } from "../src/request.ts";

describe("isHeaderComplete", () => {
  it("returns false for incomplete headers", () => {
    const buffer = Buffer.from("GET / HTTP/1.1\r\nHost: localhost");
    expect(isHeaderComplete(buffer)).toBe(false);
  });

  it("returns true for complete headers", () => {
    const buffer = Buffer.from("GET / HTTP/1.1\r\nHost: localhost\r\n\r\n");
    expect(isHeaderComplete(buffer)).toBe(true);
  });
});

describe("isRequestComplete", () => {
  it("returns false for incomplete chunked stream", () => {
    const raw = Buffer.from(
      "POST / HTTP/1.1\r\n" + "Transfer-Encoding: chunked\r\n" + "\r\n" + "5\r\nHello\r\n" // No ending 0\r\n\r\n
    );
    expect(isRequestComplete(raw)).toBe(false);
  });

  it("returns true for finished chunked stream", () => {
    const raw = Buffer.from("POST / HTTP/1.1\r\n" + "Transfer-Encoding: chunked\r\n" + "\r\n" + "5\r\nHello\r\n" + "0\r\n\r\n");
    expect(isRequestComplete(raw)).toBe(true);
  });
});

describe("splitRequest", () => {
  it("returns null when boundary is missing", () => {
    const buffer = Buffer.from("GET / HTTP/1.1");
    expect(splitRequest(buffer)).toBe(null);
  });

  it("splits headers and body correctly", () => {
    const buffer = Buffer.from("HEADERS\r\n\r\nBODY_CONTENT");
    const result = splitRequest(buffer);
    expect(result?.headers).toBe("HEADERS");
    expect(result?.body.toString()).toBe("BODY_CONTENT");
  });
});

describe("parseRequestLine", () => {
  it("returns structured data for a valid request line", () => {
    const line = "GET /api/test HTTP/1.1\r\nHost: localhost";
    const result = parseRequestLine(line);
    expect(result).toEqual({
      method: "GET",
      target: "/api/test",
      version: "HTTP/1.1",
    });
  });

  it("returns null for a malformed request line", () => {
    expect(parseRequestLine("NOT_VALID_HTTP")).toBe(null);
  });
});

describe("parseHeaders", () => {
  it("parses multiple headers into a record", () => {
    const raw = "GET / HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json";
    const result = parseHeaders(raw);
    expect(result).toEqual({
      host: "localhost",
      "content-type": "application/json",
    });
  });

  it("joins the values of a repeated header in order", () => {
    const raw = "GET / HTTP/1.1\r\nAccept: text/html\r\nAccept: application/json";
    expect(parseHeaders(raw)).toEqual({ accept: "text/html, application/json" });
  });
});

describe("parseRequest", () => {
  it("returns a full request for a valid stream", () => {
    const raw = Buffer.from("POST /api/users HTTP/1.1\r\n" + "Host: localhost\r\n" + "Content-Type: text/plain\r\n" + "\r\n" + "Hello World");

    const result = parseRequest(raw);

    expect(result).toMatchObject({
      method: "POST",
      path: "/api/users",
      version: "HTTP/1.1",
      headers: {
        host: "localhost",
        "content-type": "text/plain",
      },
    });

    expect(result?.body.toString()).toBe("Hello World");
  });

  it("handles complex headers and query parameters correctly", () => {
    const raw = Buffer.from("GET /api/search?q=phantom&v=1 HTTP/1.1\r\n" + "Host: localhost:3001\r\n" + "User-Agent:  Mozilla/5.0  \r\n" + "X-Custom-Data: value:with:colons\r\n" + "\r\n");

    const result = parseRequest(raw);

    expect(result).toMatchObject({
      method: "GET",
      target: "/api/search?q=phantom&v=1",
      path: "/api/search",
      headers: {
        host: "localhost:3001",
        "user-agent": "Mozilla/5.0",
        "x-custom-data": "value:with:colons",
      },
    });
    expect(result?.query.get("q")).toBe("phantom");
    expect(result?.query.get("v")).toBe("1");
  });

  it("gives a request with no query string an empty query", () => {
    const result = parseRequest(Buffer.from("GET /users HTTP/1.1\r\n\r\n"));

    expect(result?.path).toBe("/users");
    expect(result?.query.size).toBe(0);
  });

  it("slices the body to exactly match Content-Length", () => {
    const raw = Buffer.from("POST / HTTP/1.1\r\n" + "Content-Length: 5\r\n" + "\r\n" + "HELLO_EXTRA_DATA");

    const result = parseRequest(raw);
    expect(result?.body.toString()).toBe("HELLO");
    expect(result?.body.length).toBe(5);
  });

  it("reads the body with the last of several Content-Length headers", () => {
    const raw = Buffer.from("POST / HTTP/1.1\r\n" + "Content-Length: 2\r\n" + "Content-Length: 5\r\n" + "\r\n" + "HELLO");

    expect(isRequestComplete(raw.subarray(0, raw.length - 1))).toBe(false);
    expect(parseRequest(raw)?.body.toString()).toBe("HELLO");
  });

  it("correctly de-chunks a body", () => {
    const raw = Buffer.from("POST / HTTP/1.1\r\n" + "Transfer-Encoding: chunked\r\n" + "\r\n" + "5\r\nHello\r\n" + "6\r\n World\r\n" + "0\r\n\r\n");
    const result = parseRequest(raw);
    expect(result?.body.toString()).toBe("Hello World");
  });

  it("handles chunk extensions (semicolon)", () => {
    const raw = Buffer.from("POST / HTTP/1.1\r\n" + "Transfer-Encoding: chunked\r\n" + "\r\n" + "5;name=val\r\nHello\r\n" + "0\r\n\r\n");
    const result = parseRequest(raw);
    expect(result?.body.toString()).toBe("Hello");
  });
});
