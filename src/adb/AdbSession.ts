import { SimpleEventEmitter } from '../utils/SimpleEventEmitter';
import { UsbTransport } from '../transport/UsbTransport';
import { AdbCommand, AdbPacket, AdbSessionOptions, AdbMessage } from '../types';
import { UsbConnectionState, UsbTransportError } from '../types';
import {
  AdbPacketAssembler,
  createPacket,
  encodePacket,
  encodeUtf8,
  decodeUtf8,
  commandToString
} from './AdbPacketCodec';

export interface AdbSessionEvents {
  connected: void;
  disconnected: void;
  message: AdbMessage;
  error: string;
}

export class AdbSession extends SimpleEventEmitter<AdbSessionEvents> {
  private transport: UsbTransport;
  private assembler: AdbPacketAssembler;
  private options: Required<AdbSessionOptions>;
  private isInitialized = false;
  private teardownTransportListeners: (() => void) | null = null;

  constructor(transport: UsbTransport, options: AdbSessionOptions = {}) {
    super();
    this.transport = transport;
    this.assembler = new AdbPacketAssembler();
    this.options = {
      maxPayloadSize: options.maxPayloadSize || 256 * 1024,
      banner:
        options.banner ||
        'host::features=shell_v2,cmd,stat_v2,ls_v2,fixed_push_mkdir,apex,abb,fixed_push_symlink_timestamp,abb_exec,remount_shell,track_app,sendrecv_v2,sendrecv_v2_brotli,sendrecv_v2_lz4,sendrecv_v2_zstd,sendrecv_v2_dry_run_send'
    };

    this.setupTransportListeners();
  }

  private setupTransportListeners(): void {
    const offState = this.transport.on('stateChange', this.handleStateChange);
    const offData = this.transport.on('data', this.handleData);
    const offError = this.transport.on('error', this.handleTransportError);
    const offDisconnect = this.transport.on('disconnect', this.handleDisconnect);

    this.teardownTransportListeners = () => {
      offState();
      offData();
      offError();
      offDisconnect();
    };
  }

  private handleStateChange = (state: UsbConnectionState): void => {
    console.log(`[AdbSession] Transport state: ${state}`);
    if (state === UsbConnectionState.CONNECTED && !this.isInitialized) {
      this.initializeSession();
    } else if (state === UsbConnectionState.DISCONNECTED) {
      this.isInitialized = false;
      this.emit('disconnected');
    }
  };

  private handleData = (data: Uint8Array): void => {
    try {
      const packets = this.assembler.feed(data.buffer);
      for (const packet of packets) {
        this.handlePacket(packet);
      }
    } catch (error) {
      if (error instanceof Error) {
        console.error('[AdbSession] Failed to parse packet:', error.message);
        this.emit('error', error.message);
      }
    }
  };

  private handleTransportError = (error: UsbTransportError): void => {
    console.error('[AdbSession] Transport error:', error);
    this.emit('error', `Transport error: ${error.message}`);
  };

  private handleDisconnect = (): void => {
    console.log('[AdbSession] Transport disconnected');
    this.isInitialized = false;
    this.emit('disconnected');
  };

  private async initializeSession(): Promise<void> {
    try {
      console.log('[AdbSession] Initializing ADB session...');
      await this.sendConnect();
      this.isInitialized = true;
      this.emit('connected');
    } catch (error) {
      if (error instanceof Error) {
        console.error('[AdbSession] Failed to initialize:', error.message);
        this.emit('error', error.message);
      }
    }
  }

  private async sendConnect(): Promise<void> {
    const connectString = `${this.options.banner}\0`;
    const data = encodeUtf8(connectString);
    const packet = createPacket(
      AdbCommand.CNXN,
      0x01000000,
      this.options.maxPayloadSize,
      data
    );
    await this.sendPacket(packet);
    console.log('[AdbSession] Sent CNXN packet');
  }

  private handlePacket(packet: AdbPacket): void {
    const cmdString = commandToString(packet.command);
    console.log(`[AdbSession] Received packet: ${cmdString}`, {
      arg0: packet.arg0,
      arg1: packet.arg1,
      dataLength: packet.data.length
    });

    const message: AdbMessage = {
      type: 'received',
      packet,
      timestamp: Date.now()
    };
    this.emit('message', message);

    switch (packet.command) {
      case AdbCommand.CNXN:
        this.handleCnxnPacket(packet);
        break;
      case AdbCommand.AUTH:
        this.handleAuthPacket(packet);
        break;
      case AdbCommand.OKAY:
        console.log('[AdbSession] Received OKAY');
        break;
      case AdbCommand.CLSE:
        console.log('[AdbSession] Received CLSE');
        break;
      case AdbCommand.WRTE:
        this.handleWritePacket(packet);
        break;
      default:
        console.warn(`[AdbSession] Unknown command: 0x${packet.command.toString(16)}`);
    }
  }

  private handleCnxnPacket(packet: AdbPacket): void {
    const banner = decodeUtf8(packet.data).replace(/\0/g, '');
    console.log('[AdbSession] Device connected:', banner);
    console.log('[AdbSession] Max payload size:', packet.arg1);
  }

  private async handleAuthPacket(packet: AdbPacket): void {
    console.log('[AdbSession] Auth packet received, type:', packet.arg0);
    if (packet.arg0 === 1) {
      console.log('[AdbSession] Token auth requested (not implemented)');
      await this.sendConnect();
    }
  }

  private async handleWritePacket(packet: AdbPacket): void {
    const data = decodeUtf8(packet.data);
    console.log(`[AdbSession] Write packet (stream ${packet.arg0}):`, data);

    const okayPacket = createPacket(
      AdbCommand.OKAY,
      packet.arg0,
      packet.arg1,
      new Uint8Array(0)
    );
    await this.sendPacket(okayPacket);
  }

  async sendPacket(packet: AdbPacket): Promise<void> {
    const message: AdbMessage = {
      type: 'sent',
      packet,
      timestamp: Date.now()
    };
    this.emit('message', message);

    const encoded = encodePacket(packet);
    await this.transport.send(new Uint8Array(encoded));
  }

  async openShell(command?: string): Promise<number> {
    const destination = command ? `shell:${command}` : 'shell:';
    const data = encodeUtf8(`${destination}\0`);
    const localId = Math.floor(Math.random() * 0xffffffff);

    const packet = createPacket(
      AdbCommand.OPEN,
      localId,
      0,
      data
    );

    await this.sendPacket(packet);
    console.log(`[AdbSession] Opened shell with local ID: ${localId}`);
    return localId;
  }

  async write(localId: number, remoteId: number, data: string | Uint8Array): Promise<void> {
    const payload = typeof data === 'string' ? encodeUtf8(data) : data;
    const packet = createPacket(
      AdbCommand.WRTE,
      localId,
      remoteId,
      payload
    );
    await this.sendPacket(packet);
  }

  async close(localId: number, remoteId: number): Promise<void> {
    const packet = createPacket(
      AdbCommand.CLSE,
      localId,
      remoteId,
      new Uint8Array(0)
    );
    await this.sendPacket(packet);
    console.log(`[AdbSession] Closed stream: local=${localId}, remote=${remoteId}`);
  }

  async disconnect(): Promise<void> {
    console.log('[AdbSession] Disconnecting session...');
    this.isInitialized = false;
    await this.transport.disconnect();
  }

  getTransport(): UsbTransport {
    return this.transport;
  }

  isConnected(): boolean {
    return this.isInitialized && this.transport.getState() === UsbConnectionState.CONNECTED;
  }

  destroy(): void {
    this.teardownTransportListeners?.();
    this.teardownTransportListeners = null;
    this.removeAllListeners();
  }
}
