import { describe, it, expect } from 'vitest';
import { generateKeyPair, signToken, exportPublicKey, encodeBase64, decodeBase64 } from './crypto';

describe('ADB Crypto', () => {
  describe('generateKeyPair', () => {
    it('should generate a valid RSA key pair', async () => {
      const keyPair = await generateKeyPair();
      expect(keyPair.privateKey).toBeDefined();
      expect(keyPair.publicKey).toBeDefined();
      expect(keyPair.privateKey.type).toBe('private');
      expect(keyPair.publicKey.type).toBe('public');
    });

    it('should generate different key pairs on subsequent calls', async () => {
      const keyPair1 = await generateKeyPair();
      const keyPair2 = await generateKeyPair();
      
      const export1 = await crypto.subtle.exportKey('spki', keyPair1.publicKey);
      const export2 = await crypto.subtle.exportKey('spki', keyPair2.publicKey);
      
      const array1 = new Uint8Array(export1);
      const array2 = new Uint8Array(export2);
      
      expect(array1).not.toEqual(array2);
    });
  });

  describe('signToken', () => {
    it('should sign a token with private key', async () => {
      const keyPair = await generateKeyPair();
      const token = new Uint8Array(20).fill(42);
      
      const signature = await signToken(keyPair.privateKey, token);
      
      expect(signature).toBeDefined();
      expect(signature.length).toBeGreaterThan(0);
    });

    it('should generate consistent signature for same token', async () => {
      const keyPair = await generateKeyPair();
      const token = new Uint8Array(20).fill(42);
      
      const signature1 = await signToken(keyPair.privateKey, token);
      const signature2 = await signToken(keyPair.privateKey, token);
      
      expect(signature1).toEqual(signature2);
    });

    it('should generate different signatures for different tokens', async () => {
      const keyPair = await generateKeyPair();
      const token1 = new Uint8Array(20).fill(1);
      const token2 = new Uint8Array(20).fill(2);
      
      const signature1 = await signToken(keyPair.privateKey, token1);
      const signature2 = await signToken(keyPair.privateKey, token2);
      
      expect(signature1).not.toEqual(signature2);
    });

    it('should create verifiable signature', async () => {
      const keyPair = await generateKeyPair();
      const token = new Uint8Array(20).fill(42);
      
      const signature = await signToken(keyPair.privateKey, token);
      
      const isValid = await crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        keyPair.publicKey,
        signature,
        token
      );
      
      expect(isValid).toBe(true);
    });
  });

  describe('exportPublicKey', () => {
    it('should export public key as string', async () => {
      const keyPair = await generateKeyPair();
      const exported = await exportPublicKey(keyPair.publicKey);
      
      expect(typeof exported).toBe('string');
      expect(exported.length).toBeGreaterThan(0);
    });

    it('should include host identifier', async () => {
      const keyPair = await generateKeyPair();
      const exported = await exportPublicKey(keyPair.publicKey);
      
      expect(exported).toContain('adb-web@browser');
    });

    it('should export different keys differently', async () => {
      const keyPair1 = await generateKeyPair();
      const keyPair2 = await generateKeyPair();
      
      const export1 = await exportPublicKey(keyPair1.publicKey);
      const export2 = await exportPublicKey(keyPair2.publicKey);
      
      expect(export1).not.toBe(export2);
    });
  });

  describe('base64 encoding/decoding', () => {
    it('should encode data to base64', () => {
      const data = new Uint8Array([1, 2, 3, 4, 5]);
      const encoded = encodeBase64(data);
      expect(typeof encoded).toBe('string');
      expect(encoded.length).toBeGreaterThan(0);
    });

    it('should decode base64 to data', () => {
      const original = new Uint8Array([1, 2, 3, 4, 5]);
      const encoded = encodeBase64(original);
      const decoded = decodeBase64(encoded);
      expect(decoded).toEqual(original);
    });

    it('should handle empty data', () => {
      const data = new Uint8Array(0);
      const encoded = encodeBase64(data);
      const decoded = decodeBase64(encoded);
      expect(decoded).toEqual(data);
    });

    it('should handle large data', () => {
      const data = new Uint8Array(1000).map((_, i) => i % 256);
      const encoded = encodeBase64(data);
      const decoded = decodeBase64(encoded);
      expect(decoded).toEqual(data);
    });

    it('should handle all byte values', () => {
      const data = new Uint8Array(256).map((_, i) => i);
      const encoded = encodeBase64(data);
      const decoded = decodeBase64(encoded);
      expect(decoded).toEqual(data);
    });
  });
});
