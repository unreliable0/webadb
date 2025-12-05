export const ADB_COMMANDS = {
  SYNC: 0x434e5953,
  CNXN: 0x4e584e43,
  AUTH: 0x48545541,
  OPEN: 0x4e45504f,
  OKAY: 0x59414b4f,
  CLSE: 0x45534c43,
  WRTE: 0x45545257,
} as const;

export const ADB_AUTH_TYPES = {
  TOKEN: 1,
  SIGNATURE: 2,
  RSAPUBLICKEY: 3,
} as const;

export const ADB_VERSION = 0x01000000;
export const ADB_MAX_PAYLOAD = 256 * 1024;
export const ADB_HEADER_SIZE = 24;

export const ADB_SYSTEM_IDENTITY = 'host::';
