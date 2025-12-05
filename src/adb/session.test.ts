import { describe, it, expect, beforeEach } from 'vitest';
import { AdbSession, AdbSessionState } from './session';
import { ADB_COMMANDS, ADB_AUTH_TYPES, ADB_VERSION } from './constants';
import { decodeMessage, createMessage, encodeMessage } from './protocol';

describe('AdbSession', () => {
  let session: AdbSession;

  beforeEach(async () => {
    session = new AdbSession();
    await session.initialize();
  });

  describe('initialization', () => {
    it('should initialize with disconnected state', () => {
      expect(session.getState()).toBe(AdbSessionState.DISCONNECTED);
    });

    it('should generate key pair during initialization', async () => {
      const newSession = new AdbSession();
      await newSession.initialize();
      expect(newSession.getState()).toBe(AdbSessionState.DISCONNECTED);
    });
  });

  describe('connect message', () => {
    it('should create valid connect message', () => {
      const encoded = session.createConnectMessage();
      const message = decodeMessage(encoded);

      expect(message.command).toBe(ADB_COMMANDS.CNXN);
      expect(message.arg0).toBe(ADB_VERSION);
      expect(message.arg1).toBeGreaterThan(0); // maxPayload
      expect(message.data).toBeDefined();
      expect(message.data!.length).toBeGreaterThan(0);
    });

    it('should include system identity in connect message', () => {
      const encoded = session.createConnectMessage();
      const message = decodeMessage(encoded);
      const identity = new TextDecoder().decode(message.data);
      expect(identity).toBe('host::');
    });
  });

  describe('channel management', () => {
    it('should open a new channel', () => {
      const channel = session.openChannel('shell');
      expect(channel.localId).toBeGreaterThan(0);
      expect(channel.service).toBe('shell');
      expect(channel.state).toBe('OPENING');
    });

    it('should assign unique local IDs to channels', () => {
      const channel1 = session.openChannel('shell');
      const channel2 = session.openChannel('logcat');
      expect(channel1.localId).not.toBe(channel2.localId);
    });

    it('should retrieve channel by local ID', () => {
      const channel = session.openChannel('shell');
      const retrieved = session.getChannel(channel.localId);
      expect(retrieved).toBe(channel);
    });

    it('should get all channels', () => {
      session.openChannel('shell');
      session.openChannel('logcat');
      const channels = session.getAllChannels();
      expect(channels.length).toBe(2);
    });

    it('should close channel', () => {
      const channel = session.openChannel('shell');
      session.closeChannel(channel.localId);
      const retrieved = session.getChannel(channel.localId);
      expect(retrieved).toBeUndefined();
    });

    it('should call onClose callback when closing channel', () => {
      let closeCalled = false;
      const channel = session.openChannel('shell', undefined, () => {
        closeCalled = true;
      });
      session.closeChannel(channel.localId);
      expect(closeCalled).toBe(true);
    });
  });

  describe('channel messages', () => {
    it('should create valid open message', () => {
      const channel = session.openChannel('shell');
      const encoded = session.createOpenMessage(channel);
      const message = decodeMessage(encoded);

      expect(message.command).toBe(ADB_COMMANDS.OPEN);
      expect(message.arg0).toBe(channel.localId);
      expect(message.data).toBeDefined();
      const service = new TextDecoder().decode(message.data);
      expect(service).toContain('shell');
    });

    it('should create valid write message', () => {
      const channel = session.openChannel('shell');
      channel.remoteId = 10;
      const data = new Uint8Array([1, 2, 3, 4]);
      const encoded = session.createWriteMessage(channel, data);
      const message = decodeMessage(encoded);

      expect(message.command).toBe(ADB_COMMANDS.WRTE);
      expect(message.arg0).toBe(channel.localId);
      expect(message.arg1).toBe(channel.remoteId);
      expect(message.data).toEqual(data);
    });

    it('should create valid close message', () => {
      const channel = session.openChannel('shell');
      channel.remoteId = 10;
      const encoded = session.createCloseMessage(channel);
      const message = decodeMessage(encoded);

      expect(message.command).toBe(ADB_COMMANDS.CLSE);
      expect(message.arg0).toBe(channel.localId);
      expect(message.arg1).toBe(channel.remoteId);
      expect(channel.state).toBe('CLOSING');
    });
  });

  describe('message handling', () => {
    it('should handle CNXN message', async () => {
      const banner = new TextEncoder().encode('device::ro.product.name=test;');
      const message = createMessage(ADB_COMMANDS.CNXN, ADB_VERSION, 8192, banner);
      const encoded = encodeMessage(message);
      
      await session.handleMessage(encoded);
      expect(session.getState()).toBe(AdbSessionState.CONNECTED);
    });

    it('should handle OKAY message', async () => {
      const channel = session.openChannel('shell');
      const message = createMessage(ADB_COMMANDS.OKAY, 100, channel.localId);
      const encoded = encodeMessage(message);
      
      await session.handleMessage(encoded);
      expect(channel.state).toBe('OPEN');
      expect(channel.remoteId).toBe(100);
    });

    it('should handle WRTE message and send OKAY response', async () => {
      const channel = session.openChannel('shell');
      channel.remoteId = 100;
      channel.state = 'OPEN';
      
      let receivedData: Uint8Array | null = null;
      channel.onData = (data) => {
        receivedData = data;
      };

      const testData = new Uint8Array([1, 2, 3, 4, 5]);
      const message = createMessage(ADB_COMMANDS.WRTE, 100, channel.localId, testData);
      const encoded = encodeMessage(message);
      
      const response = await session.handleMessage(encoded);
      expect(receivedData).toEqual(testData);
      expect(response).not.toBeNull();
      
      if (response) {
        const responseMessage = decodeMessage(response);
        expect(responseMessage.command).toBe(ADB_COMMANDS.OKAY);
      }
    });

    it('should handle CLSE message', async () => {
      const channel = session.openChannel('shell');
      channel.remoteId = 100;
      channel.state = 'OPEN';
      
      let closeCalled = false;
      channel.onClose = () => {
        closeCalled = true;
      };

      const message = createMessage(ADB_COMMANDS.CLSE, 100, channel.localId);
      const encoded = encodeMessage(message);
      
      const response = await session.handleMessage(encoded);
      expect(closeCalled).toBe(true);
      expect(session.getChannel(channel.localId)).toBeUndefined();
      expect(response).not.toBeNull();
      
      if (response) {
        const responseMessage = decodeMessage(response);
        expect(responseMessage.command).toBe(ADB_COMMANDS.CLSE);
      }
    });

    it('should handle AUTH TOKEN message', async () => {
      const token = new Uint8Array(20).fill(1);
      const message = createMessage(ADB_COMMANDS.AUTH, ADB_AUTH_TYPES.TOKEN, 0, token);
      const encoded = encodeMessage(message);
      
      session.setState(AdbSessionState.CONNECTING);
      const response = await session.handleMessage(encoded);
      
      expect(session.getState()).toBe(AdbSessionState.AUTHENTICATING);
      expect(response).not.toBeNull();
      
      if (response) {
        const responseMessage = decodeMessage(response);
        expect(responseMessage.command).toBe(ADB_COMMANDS.AUTH);
        expect(responseMessage.arg0).toBe(ADB_AUTH_TYPES.SIGNATURE);
        expect(responseMessage.data).toBeDefined();
        expect(responseMessage.data!.length).toBeGreaterThan(0);
      }
    });

    it('should throw error on invalid message', async () => {
      const message = createMessage(ADB_COMMANDS.CNXN, 1, 2);
      message.magic = 0; // Invalid magic
      const encoded = encodeMessage(message);
      
      await expect(session.handleMessage(encoded)).rejects.toThrow('Invalid message checksum or magic');
    });
  });

  describe('disconnect', () => {
    it('should close all channels on disconnect', () => {
      const channel1 = session.openChannel('shell');
      const channel2 = session.openChannel('logcat');
      
      let closeCount = 0;
      channel1.onClose = () => closeCount++;
      channel2.onClose = () => closeCount++;
      
      session.disconnect();
      
      expect(closeCount).toBe(2);
      expect(session.getAllChannels().length).toBe(0);
      expect(session.getState()).toBe(AdbSessionState.DISCONNECTED);
    });
  });

  describe('state transitions', () => {
    it('should transition from DISCONNECTED to AUTHENTICATING on AUTH', async () => {
      expect(session.getState()).toBe(AdbSessionState.DISCONNECTED);
      
      const token = new Uint8Array(20).fill(1);
      const message = createMessage(ADB_COMMANDS.AUTH, ADB_AUTH_TYPES.TOKEN, 0, token);
      const encoded = encodeMessage(message);
      
      await session.handleMessage(encoded);
      expect(session.getState()).toBe(AdbSessionState.AUTHENTICATING);
    });

    it('should transition to CONNECTED on CNXN', async () => {
      const banner = new TextEncoder().encode('device::');
      const message = createMessage(ADB_COMMANDS.CNXN, ADB_VERSION, 4096, banner);
      const encoded = encodeMessage(message);
      
      await session.handleMessage(encoded);
      expect(session.getState()).toBe(AdbSessionState.CONNECTED);
    });

    it('should allow manual state setting', () => {
      session.setState(AdbSessionState.ERROR);
      expect(session.getState()).toBe(AdbSessionState.ERROR);
    });
  });
});
