import type { Socket } from "node:net";
import { decodeWsFrame, encodeWsFrame, OPCODE_BINARY, OPCODE_CLOSE, OPCODE_TEXT, type DecodedWsFrame } from "./frames.ts";

const DEFAULT_MAX_INCOMING_BYTES = 64 * 1024;
const DEFAULT_MAX_BACKLOG_BYTES = 4 * 1024 * 1024;

export type MessageType = "text" | "binary";

export interface WebSocketConnectionOptions {
  /** Called with each unfragmented text or binary message. When it throws, the connection is destroyed and the error is thrown on. */
  onMessage: (data: Buffer, type: MessageType) => void;
  /** Called just before the connection is destroyed because too many bytes wait to reach the client. */
  onBacklogFull?: () => void;
  /** The most bytes held while waiting for the rest of a frame. Defaults to 64 KB. */
  maxIncomingBytes?: number;
  /** The most bytes that can wait to reach the client. Defaults to 4 MB. */
  maxBacklogBytes?: number;
}

/**
 * One WebSocket connection after the handshake. It sends frames to the client and reads the frames the client sends.
 * It answers close frames itself, and ignores pings and fragmented messages.
 */
export class WebSocketConnection {
  private readonly socket: Socket;
  private readonly onMessage: (data: Buffer, type: MessageType) => void;
  private readonly onBacklogFull: (() => void) | undefined;
  private readonly maxIncomingBytes: number;
  private readonly maxBacklogBytes: number;
  private incoming: Buffer = Buffer.alloc(0);

  constructor(socket: Socket, options: WebSocketConnectionOptions) {
    this.socket = socket;
    this.onMessage = options.onMessage;
    this.onBacklogFull = options.onBacklogFull;
    this.maxIncomingBytes = options.maxIncomingBytes ?? DEFAULT_MAX_INCOMING_BYTES;
    this.maxBacklogBytes = options.maxBacklogBytes ?? DEFAULT_MAX_BACKLOG_BYTES;
  }

  /**
   * Sends a frame. Destroys the connection instead when too many bytes are still waiting to reach the client.
   */
  send(frame: Buffer) {
    if (!this.socket.writable) return;

    // writableLength counts the bytes the socket hasn't sent yet. They build up when a client stops reading.
    if (this.socket.writableLength > this.maxBacklogBytes) {
      this.onBacklogFull?.();
      this.socket.destroy();
      return;
    }

    this.socket.write(frame);
  }

  /**
   * Reads bytes from the client. Passes each message to onMessage, and answers a close frame and ends the connection.
   * Destroys the connection when a frame isn't masked, or when too many bytes wait for the rest of a frame.
   */
  receive(chunk: Buffer) {
    this.incoming = Buffer.concat([this.incoming, chunk]);

    if (this.incoming.length > this.maxIncomingBytes) {
      this.socket.destroy();
      return;
    }

    let frame = decodeWsFrame(this.incoming);

    while (frame) {
      // The RFC requires every frame from a client to be masked.
      if (!frame.isMasked) {
        this.socket.destroy();
        return;
      }

      this.incoming = this.incoming.subarray(frame.frameLength);

      if (frame.opcode === OPCODE_CLOSE) {
        this.answerClose(frame.payload);
        return;
      }

      this.passMessage(frame);
      frame = decodeWsFrame(this.incoming);
    }
  }

  private passMessage(frame: DecodedWsFrame) {
    const type = messageType(frame);
    if (!type) return;

    try {
      this.onMessage(frame.payload, type);
    } catch (error) {
      this.socket.destroy();
      throw error;
    }
  }

  /**
   * Sends a close frame back with the client's status code, then ends the connection.
   */
  private answerClose(payload: Buffer) {
    // The status code is the first two bytes of a close payload. The rest is an optional reason.
    const statusCode = payload.subarray(0, 2);
    this.socket.end(encodeWsFrame(statusCode, OPCODE_CLOSE));
  }
}

/**
 * Returns the type of a whole text or binary message, or null for any other frame.
 */
function messageType(frame: DecodedWsFrame): MessageType | null {
  if (!frame.isFinal) return null;
  if (frame.opcode === OPCODE_TEXT) return "text";
  if (frame.opcode === OPCODE_BINARY) return "binary";
  return null;
}
