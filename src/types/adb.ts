export interface AdbPacket {
  command: number;
  arg0: number;
  arg1: number;
  data: Uint8Array;
  magic: number;
  checksum: number;
}

export enum AdbCommand {
  SYNC = 0x434e5953,
  CNXN = 0x4e584e43,
  AUTH = 0x48545541,
  OPEN = 0x4e45504f,
  OKAY = 0x59414b4f,
  CLSE = 0x45534c43,
  WRTE = 0x45545257
}

export interface AdbSessionOptions {
  maxPayloadSize?: number;
  banner?: string;
}

export interface AdbMessage {
  type: 'sent' | 'received';
  packet: AdbPacket;
  timestamp: number;
}
