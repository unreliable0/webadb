import { ADB_COMMANDS, ADB_AUTH_TYPES, ADB_VERSION, ADB_SYSTEM_IDENTITY } from './constants';
import { type AdbMessage, createMessage, decodeMessage, validateMessage, encodeMessage } from './protocol';
import { type AdbKeyPair, generateKeyPair, signToken, exportPublicKey } from './crypto';

export const AdbSessionState = {
  DISCONNECTED: 'DISCONNECTED',
  CONNECTING: 'CONNECTING',
  AUTHENTICATING: 'AUTHENTICATING',
  CONNECTED: 'CONNECTED',
  ERROR: 'ERROR',
} as const;

export type AdbSessionState = typeof AdbSessionState[keyof typeof AdbSessionState];

export interface AdbChannel {
  localId: number;
  remoteId: number;
  service: string;
  state: 'OPENING' | 'OPEN' | 'CLOSING' | 'CLOSED';
  onData?: (data: Uint8Array) => void;
  onClose?: () => void;
}

export class AdbSession {
  private state: AdbSessionState = AdbSessionState.DISCONNECTED;
  private keyPair: AdbKeyPair | null = null;
  private channels: Map<number, AdbChannel> = new Map();
  private nextLocalId = 1;
  private maxPayload = 4096;
  private version = ADB_VERSION;
  private banner = ADB_SYSTEM_IDENTITY;

  constructor() {}

  getState(): AdbSessionState {
    return this.state;
  }

  setState(state: AdbSessionState): void {
    this.state = state;
  }

  async initialize(): Promise<void> {
    this.keyPair = await generateKeyPair();
    this.state = AdbSessionState.DISCONNECTED;
  }

  createConnectMessage(): Uint8Array {
    const systemIdentity = new TextEncoder().encode(this.banner);
    const message = createMessage(
      ADB_COMMANDS.CNXN,
      this.version,
      this.maxPayload,
      systemIdentity
    );
    return encodeMessage(message);
  }

  async handleMessage(buffer: Uint8Array): Promise<Uint8Array | null> {
    const message = decodeMessage(buffer);

    if (!validateMessage(message)) {
      throw new Error('Invalid message checksum or magic');
    }

    switch (message.command) {
      case ADB_COMMANDS.CNXN:
        return this.handleConnect(message);
      case ADB_COMMANDS.AUTH:
        return this.handleAuth(message);
      case ADB_COMMANDS.OKAY:
        return this.handleOkay(message);
      case ADB_COMMANDS.WRTE:
        return this.handleWrite(message);
      case ADB_COMMANDS.CLSE:
        return this.handleClose(message);
      default:
        console.warn('Unknown ADB command:', message.command.toString(16));
        return null;
    }
  }

  private handleConnect(message: AdbMessage): Uint8Array | null {
    this.version = message.arg0;
    this.maxPayload = message.arg1;
    this.state = AdbSessionState.CONNECTED;
    return null;
  }

  private async handleAuth(message: AdbMessage): Promise<Uint8Array | null> {
    if (!this.keyPair) {
      throw new Error('KeyPair not initialized');
    }

    this.state = AdbSessionState.AUTHENTICATING;

    if (message.arg0 === ADB_AUTH_TYPES.TOKEN) {
      if (!message.data) {
        throw new Error('AUTH TOKEN message missing data');
      }

      const signature = await signToken(this.keyPair.privateKey, message.data);
      const authMessage = createMessage(
        ADB_COMMANDS.AUTH,
        ADB_AUTH_TYPES.SIGNATURE,
        0,
        signature
      );
      return encodeMessage(authMessage);
    } else if (message.arg0 === ADB_AUTH_TYPES.SIGNATURE) {
      const publicKeyString = await exportPublicKey(this.keyPair.publicKey);
      const publicKeyData = new TextEncoder().encode(publicKeyString);
      const authMessage = createMessage(
        ADB_COMMANDS.AUTH,
        ADB_AUTH_TYPES.RSAPUBLICKEY,
        0,
        publicKeyData
      );
      return encodeMessage(authMessage);
    }

    return null;
  }

  private handleOkay(message: AdbMessage): Uint8Array | null {
    const channel = this.channels.get(message.arg1);
    if (channel) {
      channel.remoteId = message.arg0;
      channel.state = 'OPEN';
    }
    return null;
  }

  private handleWrite(message: AdbMessage): Uint8Array | null {
    const channel = this.channels.get(message.arg1);
    if (channel && channel.onData && message.data) {
      channel.onData(message.data);
    }

    const okayMessage = createMessage(
      ADB_COMMANDS.OKAY,
      message.arg1,
      message.arg0,
      undefined
    );
    return encodeMessage(okayMessage);
  }

  private handleClose(message: AdbMessage): Uint8Array | null {
    const channel = this.channels.get(message.arg1);
    if (channel) {
      channel.state = 'CLOSED';
      if (channel.onClose) {
        channel.onClose();
      }
      this.channels.delete(message.arg1);
    }

    const closeMessage = createMessage(
      ADB_COMMANDS.CLSE,
      message.arg1,
      message.arg0,
      undefined
    );
    return encodeMessage(closeMessage);
  }

  openChannel(service: string, onData?: (data: Uint8Array) => void, onClose?: () => void): AdbChannel {
    const localId = this.nextLocalId++;
    const channel: AdbChannel = {
      localId,
      remoteId: 0,
      service,
      state: 'OPENING',
      onData,
      onClose,
    };
    this.channels.set(localId, channel);
    return channel;
  }

  createOpenMessage(channel: AdbChannel): Uint8Array {
    const serviceData = new TextEncoder().encode(`${channel.service}:\0`);
    const message = createMessage(
      ADB_COMMANDS.OPEN,
      channel.localId,
      0,
      serviceData
    );
    return encodeMessage(message);
  }

  createWriteMessage(channel: AdbChannel, data: Uint8Array): Uint8Array {
    const message = createMessage(
      ADB_COMMANDS.WRTE,
      channel.localId,
      channel.remoteId,
      data
    );
    return encodeMessage(message);
  }

  createCloseMessage(channel: AdbChannel): Uint8Array {
    channel.state = 'CLOSING';
    const message = createMessage(
      ADB_COMMANDS.CLSE,
      channel.localId,
      channel.remoteId,
      undefined
    );
    return encodeMessage(message);
  }

  closeChannel(localId: number): void {
    const channel = this.channels.get(localId);
    if (channel) {
      channel.state = 'CLOSED';
      if (channel.onClose) {
        channel.onClose();
      }
      this.channels.delete(localId);
    }
  }

  getChannel(localId: number): AdbChannel | undefined {
    return this.channels.get(localId);
  }

  getAllChannels(): AdbChannel[] {
    return Array.from(this.channels.values());
  }

  disconnect(): void {
    for (const channel of this.channels.values()) {
      if (channel.onClose) {
        channel.onClose();
      }
    }
    this.channels.clear();
    this.state = AdbSessionState.DISCONNECTED;
  }
}
