import type { Socket } from "node:net";

/** An HTTP response to send. */
export interface HttpResponse {
  status: number;
  /** The reason phrase after the status code, such as "Not Found". */
  message: string;
  headers?: Record<string, string>;
  body?: Buffer | string;
}

/**
 * Builds an HTTP/1.1 response. It sends the Date, Content-Length and Connection headers, then the caller's headers.
 */
export function buildResponse(response: HttpResponse): Buffer {
  const body = typeof response.body === "string" ? Buffer.from(response.body, "utf-8") : (response.body ?? Buffer.alloc(0));

  const lines = [
    `HTTP/1.1 ${response.status} ${response.message}`,
    `Date: ${new Date().toUTCString()}`,
    `Content-Length: ${body.length}`,
    // writeResponse ends the connection after every response.
    "Connection: close",
  ];

  for (const [name, value] of Object.entries(response.headers ?? {})) {
    lines.push(`${name}: ${value}`);
  }

  return Buffer.concat([Buffer.from(`${lines.join("\r\n")}\r\n\r\n`), body]);
}

/**
 * Writes a response to the socket, then ends the connection.
 */
export function writeResponse(socket: Socket, response: HttpResponse) {
  socket.write(buildResponse(response));
  socket.end();
}
