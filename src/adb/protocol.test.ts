import { describe, it, expect } from 'vitest';
import {
  calculateChecksum,
  encodeMessage,
  decodeMessage,
  createMessage,
  validateMessage,
} from './protocol';
import { ADB_COMMANDS } from './constants';

describe('ADB Protocol', () => {
  describe('calculateChecksum', () => {
    it('should calculate checksum correctly for empty data', () => {
      const data = new Uint8Array(0);
      expect(calculateChecksum(data)).toBe(0);
    });

    it('should calculate checksum correctly for simple data', () => {
      const data = new Uint8Array([1, 2, 3, 4, 5]);
      expect(calculateChecksum(data)).toBe(15);
    });

    it('should calculate checksum correctly for larger data', () => {
      const data = new Uint8Array(100).fill(1);
      expect(calculateChecksum(data)).toBe(100);
    });

    it('should handle overflow correctly', () => {
      const data = new Uint8Array(256).fill(0xff);
      const expected = (256 * 0xff) & 0xffffffff;
      expect(calculateChecksum(data)).toBe(expected);
    });
  });

  describe('createMessage', () => {
    it('should create message without data', () => {
      const message = createMessage(ADB_COMMANDS.CNXN, 0x01000000, 4096);
      expect(message.command).toBe(ADB_COMMANDS.CNXN);
      expect(message.arg0).toBe(0x01000000);
      expect(message.arg1).toBe(4096);
      expect(message.dataLength).toBe(0);
      expect(message.dataChecksum).toBe(0);
      expect(message.magic).toBe((ADB_COMMANDS.CNXN ^ 0xffffffff) >>> 0);
      expect(message.data).toBeUndefined();
    });

    it('should create message with data', () => {
      const data = new Uint8Array([1, 2, 3, 4]);
      const message = createMessage(ADB_COMMANDS.WRTE, 1, 2, data);
      expect(message.command).toBe(ADB_COMMANDS.WRTE);
      expect(message.arg0).toBe(1);
      expect(message.arg1).toBe(2);
      expect(message.dataLength).toBe(4);
      expect(message.dataChecksum).toBe(10);
      expect(message.magic).toBe((ADB_COMMANDS.WRTE ^ 0xffffffff) >>> 0);
      expect(message.data).toEqual(data);
    });
  });

  describe('encodeMessage and decodeMessage', () => {
    it('should encode and decode message without data', () => {
      const original = createMessage(ADB_COMMANDS.OKAY, 10, 20);
      const encoded = encodeMessage(original);
      const decoded = decodeMessage(encoded);

      expect(decoded.command).toBe(original.command);
      expect(decoded.arg0).toBe(original.arg0);
      expect(decoded.arg1).toBe(original.arg1);
      expect(decoded.dataLength).toBe(original.dataLength);
      expect(decoded.dataChecksum).toBe(original.dataChecksum);
      expect(decoded.magic).toBe(original.magic);
    });

    it('should encode and decode message with data', () => {
      const data = new Uint8Array([10, 20, 30, 40, 50]);
      const original = createMessage(ADB_COMMANDS.WRTE, 5, 10, data);
      const encoded = encodeMessage(original);
      const decoded = decodeMessage(encoded);

      expect(decoded.command).toBe(original.command);
      expect(decoded.arg0).toBe(original.arg0);
      expect(decoded.arg1).toBe(original.arg1);
      expect(decoded.dataLength).toBe(original.dataLength);
      expect(decoded.dataChecksum).toBe(original.dataChecksum);
      expect(decoded.magic).toBe(original.magic);
      expect(decoded.data).toEqual(data);
    });

    it('should encode correct header size', () => {
      const message = createMessage(ADB_COMMANDS.CNXN, 0, 0);
      const encoded = encodeMessage(message);
      expect(encoded.length).toBe(24); // ADB_HEADER_SIZE
    });

    it('should encode correct total size with data', () => {
      const data = new Uint8Array(100);
      const message = createMessage(ADB_COMMANDS.WRTE, 0, 0, data);
      const encoded = encodeMessage(message);
      expect(encoded.length).toBe(24 + 100); // ADB_HEADER_SIZE + data length
    });

    it('should throw error for buffer too small', () => {
      const smallBuffer = new Uint8Array(10);
      expect(() => decodeMessage(smallBuffer)).toThrow('Buffer too small for ADB message header');
    });
  });

  describe('validateMessage', () => {
    it('should validate correct message without data', () => {
      const message = createMessage(ADB_COMMANDS.CNXN, 1, 2);
      expect(validateMessage(message)).toBe(true);
    });

    it('should validate correct message with data', () => {
      const data = new Uint8Array([1, 2, 3, 4, 5]);
      const message = createMessage(ADB_COMMANDS.WRTE, 1, 2, data);
      expect(validateMessage(message)).toBe(true);
    });

    it('should reject message with incorrect magic', () => {
      const message = createMessage(ADB_COMMANDS.CNXN, 1, 2);
      message.magic = 0x12345678;
      expect(validateMessage(message)).toBe(false);
    });

    it('should reject message with incorrect data length', () => {
      const data = new Uint8Array([1, 2, 3]);
      const message = createMessage(ADB_COMMANDS.WRTE, 1, 2, data);
      message.dataLength = 5; // Incorrect length
      expect(validateMessage(message)).toBe(false);
    });

    it('should reject message with incorrect checksum', () => {
      const data = new Uint8Array([1, 2, 3]);
      const message = createMessage(ADB_COMMANDS.WRTE, 1, 2, data);
      message.dataChecksum = 999; // Incorrect checksum
      expect(validateMessage(message)).toBe(false);
    });
  });

  describe('Round-trip encoding/decoding', () => {
    it('should preserve all message fields through encode/decode cycle', () => {
      const testCases = [
        createMessage(ADB_COMMANDS.CNXN, 0x01000000, 4096),
        createMessage(ADB_COMMANDS.AUTH, 1, 0, new Uint8Array([1, 2, 3])),
        createMessage(ADB_COMMANDS.OPEN, 1, 0, new TextEncoder().encode('shell:')),
        createMessage(ADB_COMMANDS.WRTE, 5, 10, new Uint8Array([10, 20, 30])),
        createMessage(ADB_COMMANDS.OKAY, 10, 5),
        createMessage(ADB_COMMANDS.CLSE, 10, 5),
      ];

      for (const original of testCases) {
        const encoded = encodeMessage(original);
        const decoded = decodeMessage(encoded);
        
        expect(validateMessage(decoded)).toBe(true);
        expect(decoded.command).toBe(original.command);
        expect(decoded.arg0).toBe(original.arg0);
        expect(decoded.arg1).toBe(original.arg1);
        expect(decoded.dataLength).toBe(original.dataLength);
        expect(decoded.dataChecksum).toBe(original.dataChecksum);
        expect(decoded.magic).toBe(original.magic);
        
        if (original.data && decoded.data) {
          expect(Array.from(decoded.data)).toEqual(Array.from(original.data));
        } else {
          expect(decoded.data).toEqual(original.data);
        }
      }
    });
  });
});
