/**
 * Builds a frame as a browser sends it: the last frame of its message, with the payload masked.
 * Handles payloads up to 65535 bytes.
 */
export function clientFrame(payload: Buffer, opcode = 0x1): Buffer {
  const firstByte = 0x80 | opcode;
  // The first bit of the second byte marks the payload as masked.
  const maskBit = 0x80;

  let header: Buffer;
  if (payload.length <= 125) {
    header = Buffer.from([firstByte, maskBit | payload.length]);
  } else {
    header = Buffer.alloc(4);
    header.writeUInt8(firstByte, 0);
    header.writeUInt8(maskBit | 126, 1);
    header.writeUInt16BE(payload.length, 2);
  }

  const mask = Buffer.from([0x12, 0x34, 0x56, 0x78]);
  const maskedPayload = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i++) {
    maskedPayload.writeUInt8(payload.readUInt8(i) ^ mask.readUInt8(i % 4), i);
  }

  return Buffer.concat([header, mask, maskedPayload]);
}
