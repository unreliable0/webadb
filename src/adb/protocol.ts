import { ADB_HEADER_SIZE } from './constants';

export interface AdbMessage {
  command: number;
  arg0: number;
  arg1: number;
  dataLength: number;
  dataChecksum: number;
  magic: number;
  data?: Uint8Array;
}

export function calculateChecksum(data: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum = (sum + data[i]) & 0xffffffff;
  }
  return sum;
}

export function encodeMessage(message: AdbMessage): Uint8Array {
  const header = new ArrayBuffer(ADB_HEADER_SIZE);
  const view = new DataView(header);

  view.setUint32(0, message.command, true);
  view.setUint32(4, message.arg0, true);
  view.setUint32(8, message.arg1, true);
  view.setUint32(12, message.dataLength, true);
  view.setUint32(16, message.dataChecksum, true);
  view.setUint32(20, message.magic, true);

  if (message.data && message.data.length > 0) {
    const result = new Uint8Array(ADB_HEADER_SIZE + message.data.length);
    result.set(new Uint8Array(header), 0);
    result.set(message.data, ADB_HEADER_SIZE);
    return result;
  }

  return new Uint8Array(header);
}

export function decodeMessage(buffer: Uint8Array): AdbMessage {
  if (buffer.length < ADB_HEADER_SIZE) {
    throw new Error('Buffer too small for ADB message header');
  }

  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);

  const command = view.getUint32(0, true);
  const arg0 = view.getUint32(4, true);
  const arg1 = view.getUint32(8, true);
  const dataLength = view.getUint32(12, true);
  const dataChecksum = view.getUint32(16, true);
  const magic = view.getUint32(20, true);

  const message: AdbMessage = {
    command,
    arg0,
    arg1,
    dataLength,
    dataChecksum,
    magic,
  };

  if (dataLength > 0 && buffer.length >= ADB_HEADER_SIZE + dataLength) {
    message.data = buffer.slice(ADB_HEADER_SIZE, ADB_HEADER_SIZE + dataLength);
  }

  return message;
}

export function createMessage(
  command: number,
  arg0: number,
  arg1: number,
  data?: Uint8Array
): AdbMessage {
  const dataLength = data ? data.length : 0;
  const dataChecksum = data ? calculateChecksum(data) : 0;
  const magic = (command ^ 0xffffffff) >>> 0;

  return {
    command,
    arg0,
    arg1,
    dataLength,
    dataChecksum,
    magic,
    data,
  };
}

export function validateMessage(message: AdbMessage): boolean {
  const expectedMagic = (message.command ^ 0xffffffff) >>> 0;
  if (expectedMagic !== message.magic) {
    return false;
  }

  if (message.data && message.data.length !== message.dataLength) {
    return false;
  }

  if (message.data && message.dataLength > 0) {
    const expectedChecksum = calculateChecksum(message.data);
    if (expectedChecksum !== message.dataChecksum) {
      return false;
    }
  }

  return true;
}
