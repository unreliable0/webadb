import { AdbPacket } from '../types';

export const ADB_HEADER_SIZE = 24;
const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

export const ADB_DEFAULT_MAX_PAYLOAD = 256 * 1024;

export const ADB_MAGIC_OFFSET = 20;

export function asciiToCommand(value: string): number {
  if (value.length !== 4) {
    throw new Error('ADB commands must be 4 ASCII characters');
  }
  return (
    value.charCodeAt(0) |
    (value.charCodeAt(1) << 8) |
    (value.charCodeAt(2) << 16) |
    (value.charCodeAt(3) << 24)
  ) >>> 0;
}

export function commandToString(command: number): string {
  return String.fromCharCode(
    command & 0xff,
    (command >> 8) & 0xff,
    (command >> 16) & 0xff,
    (command >> 24) & 0xff
  );
}

export function calculatePayloadChecksum(data: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < data.length; i += 1) {
    sum = (sum + data[i]) >>> 0;
  }
  return sum >>> 0;
}

export function createPacket(
  command: number,
  arg0: number,
  arg1: number,
  payload: Uint8Array
): AdbPacket {
  const checksum = calculatePayloadChecksum(payload);
  const magic = command ^ 0xffffffff;
  return {
    command,
    arg0,
    arg1,
    data: payload,
    checksum,
    magic
  };
}

export function encodePacket(packet: AdbPacket): ArrayBuffer {
  const buffer = new ArrayBuffer(ADB_HEADER_SIZE + packet.data.length);
  const view = new DataView(buffer);

  view.setUint32(0, packet.command, true);
  view.setUint32(4, packet.arg0, true);
  view.setUint32(8, packet.arg1, true);
  view.setUint32(12, packet.data.length, true);
  view.setUint32(16, packet.checksum, true);
  view.setUint32(ADB_MAGIC_OFFSET, packet.magic, true);

  new Uint8Array(buffer, ADB_HEADER_SIZE).set(packet.data);

  return buffer;
}

export class AdbPacketAssembler {
  private pending = new Uint8Array(0);

  feed(chunk: ArrayBuffer): AdbPacket[] {
    const incoming = new Uint8Array(chunk);
    const merged = new Uint8Array(this.pending.length + incoming.length);
    merged.set(this.pending, 0);
    merged.set(incoming, this.pending.length);

    const packets: AdbPacket[] = [];
    let offset = 0;

    while (merged.length - offset >= ADB_HEADER_SIZE) {
      const header = new DataView(
        merged.buffer,
        merged.byteOffset + offset,
        ADB_HEADER_SIZE
      );
      const command = header.getUint32(0, true);
      const arg0 = header.getUint32(4, true);
      const arg1 = header.getUint32(8, true);
      const dataLength = header.getUint32(12, true);
      const checksum = header.getUint32(16, true);
      const magic = header.getUint32(ADB_MAGIC_OFFSET, true);

      if (merged.length - offset < ADB_HEADER_SIZE + dataLength) {
        break;
      }

      const payload = merged.slice(
        offset + ADB_HEADER_SIZE,
        offset + ADB_HEADER_SIZE + dataLength
      );

      if (magic !== (command ^ 0xffffffff)) {
        throw new Error('ADB packet magic mismatch');
      }

      if (calculatePayloadChecksum(payload) !== checksum) {
        throw new Error('ADB packet checksum mismatch');
      }

      packets.push({ command, arg0, arg1, data: payload, checksum, magic });
      offset += ADB_HEADER_SIZE + dataLength;
    }

    this.pending = merged.slice(offset);
    return packets;
  }

  flush(): Uint8Array {
    const leftover = this.pending;
    this.pending = new Uint8Array(0);
    return leftover;
  }
}

export function encodeUtf8(value: string): Uint8Array {
  return TEXT_ENCODER.encode(value);
}

export function decodeUtf8(data: Uint8Array): string {
  return TEXT_DECODER.decode(data);
}
