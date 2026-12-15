/** A parsed HTTP request. */
export interface HttpRequest {
  method: string;
  /** The request target as the client sent it, such as `/users?page=2`. */
  target: string;
  /** The target without its query string. */
  path: string;
  query: URLSearchParams;
  version: string;
  /** Header names are in lower case. The values of a repeated header are joined in order with a comma. */
  headers: Record<string, string>;
  body: Buffer;
}

/** One header line: the name in lower case, and the value without spaces around it. */
type HeaderLine = [name: string, value: string];

/**
 * Checks if the full HTTP headers have been received.
 */
export function isHeaderComplete(buffer: Buffer): boolean {
  return buffer.includes("\r\n\r\n");
}

/**
 * Splits a raw request buffer into its header string and body buffer.
 * Returns null if the boundary isn't found.
 */
export function splitRequest(buffer: Buffer) {
  const boundaryIndex = buffer.indexOf("\r\n\r\n");
  if (boundaryIndex === -1) return null;

  const headers = buffer.subarray(0, boundaryIndex).toString("utf-8");
  const body = buffer.subarray(boundaryIndex + 4);

  return { headers, body };
}

/**
 * Parses the first line of a HTTP request.
 */
export function parseRequestLine(headerString: string) {
  const first = headerString.split("\r\n")[0];
  if (!first) return null;

  const parts = first.split(" ");
  if (parts.length !== 3) return null;

  const [method, target, version] = parts;

  if (!method || !target || !version) {
    return null;
  }

  return {
    method: method.toUpperCase(),
    target,
    version,
  };
}

/**
 * Reads the header lines that follow the request line, in the order they were sent.
 */
export function parseHeaderLines(headerString: string): HeaderLine[] {
  const headerLines: HeaderLine[] = [];
  const lines = headerString.split("\r\n").slice(1);

  for (const line of lines) {
    const colonIndex = line.indexOf(":");
    if (colonIndex === -1) continue;

    const name = line.slice(0, colonIndex).trim().toLowerCase();
    const value = line.slice(colonIndex + 1).trim();

    if (name) {
      headerLines.push([name, value]);
    }
  }

  return headerLines;
}

/**
 * Parses HTTP headers into a record. The values of a repeated header are joined in order with a comma.
 */
export function parseHeaders(headerString: string): Record<string, string> {
  const headers: Record<string, string> = {};

  for (const [name, value] of parseHeaderLines(headerString)) {
    const earlier = headers[name];
    headers[name] = earlier === undefined ? value : `${earlier}, ${value}`;
  }

  return headers;
}

/**
 * Parses a raw TCP byte stream into a structured HTTP request object.
 */
export function parseRequest(buffer: Buffer): HttpRequest | null {
  const parts = splitRequest(buffer);
  if (!parts) return null;

  const requestLine = parseRequestLine(parts.headers);
  if (!requestLine) return null;

  const headerLines = parseHeaderLines(parts.headers);
  const transferEncoding = lastHeaderValue(headerLines, "transfer-encoding")?.toLowerCase();
  const contentLength = lastHeaderValue(headerLines, "content-length");

  let body = parts.body;

  if (transferEncoding === "chunked") {
    body = decodeChunkedBody(parts.body);
  } else if (contentLength) {
    const expectedLength = parseInt(contentLength, 10);
    body = parts.body.subarray(0, expectedLength);
  }

  const queryStart = requestLine.target.indexOf("?");
  const path = queryStart === -1 ? requestLine.target : requestLine.target.slice(0, queryStart);
  const queryString = queryStart === -1 ? "" : requestLine.target.slice(queryStart + 1);

  return {
    method: requestLine.method || "UNKNOWN",
    target: requestLine.target,
    path,
    query: new URLSearchParams(queryString),
    version: requestLine.version,
    headers: parseHeaders(parts.headers),
    body,
  };
}

/**
 * Determines if the entire HTTP request has been received.
 */
export function isRequestComplete(buffer: Buffer): boolean {
  if (!isHeaderComplete(buffer)) return false;

  const parts = splitRequest(buffer);
  if (!parts) return false;

  const headerLines = parseHeaderLines(parts.headers);
  const transferEncoding = lastHeaderValue(headerLines, "transfer-encoding")?.toLowerCase();
  const contentLength = lastHeaderValue(headerLines, "content-length");

  if (transferEncoding === "chunked") {
    // A chunked stream ends with "0\r\n\r\n".
    return parts.body.toString("utf-8").endsWith("0\r\n\r\n");
  }

  // A request with no Content-Length has no body.
  if (contentLength) {
    const expectedLength = parseInt(contentLength, 10);
    return parts.body.length >= expectedLength;
  }

  return true;
}

/**
 * Returns the value of the last line with the given header name, or undefined when there is none.
 */
function lastHeaderValue(headerLines: HeaderLine[], name: string): string | undefined {
  let found: string | undefined;
  for (const [lineName, value] of headerLines) {
    if (lineName === name) found = value;
  }
  return found;
}

function decodeChunkedBody(buffer: Buffer): Buffer {
  let offset = 0;
  const chunks: Buffer[] = [];

  while (offset < buffer.length) {
    const lineEnd = buffer.indexOf("\r\n", offset);
    if (lineEnd === -1) break;

    const sizeLine = buffer.subarray(offset, lineEnd).toString("utf-8");
    const sizeString = sizeLine.split(";")[0] || "";
    const size = parseInt(sizeString, 16);

    if (isNaN(size)) break;
    if (size === 0) break;

    // The data starts after the "\r\n" that ends the size line.
    const chunkStart = lineEnd + 2;
    const chunkEnd = chunkStart + size;

    chunks.push(buffer.subarray(chunkStart, chunkEnd));
    offset = chunkEnd + 2;
  }

  return Buffer.concat(chunks);
}
