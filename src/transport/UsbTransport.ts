import { SimpleEventEmitter } from '../utils/SimpleEventEmitter';
import { UsbConnectionState, UsbTransportError } from '../types';

export interface UsbTransportLogEntry {
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  context?: Record<string, unknown>;
  timestamp: number;
}

export interface UsbTransportEvents {
  stateChange: UsbConnectionState;
  error: UsbTransportError;
  data: Uint8Array;
  disconnect: void;
  devices: USBDevice[];
  log: UsbTransportLogEntry;
}

export interface UsbTransportOptions {
  usb?: USB;
  filters?: USBDeviceFilter[];
  autoReconnect?: boolean;
  maxReconnectAttempts?: number;
  reconnectDelayMs?: number;
  readTransferSize?: number;
}

const ANDROID_VENDOR_IDS = [
  0x18d1, // Google
  0x04e8, // Samsung
  0x22b8, // Motorola
  0x0bb4, // HTC
  0x0fce, // Sony
  0x12d1, // Huawei
  0x2a70, // OnePlus
  0x2717, // Xiaomi
  0x1004, // LG
  0x19d2 // ZTE
];

const DEFAULT_FILTERS: USBDeviceFilter[] = ANDROID_VENDOR_IDS.map((vendorId) => ({
  vendorId,
  classCode: 0xff,
  subclassCode: 0x42,
  protocolCode: 0x01
}));

interface ActiveEndpoints {
  inEndpoint: USBEndpoint;
  outEndpoint: USBEndpoint;
}

const READ_ABORT_TOKEN = Symbol('READ_ABORT');

export class UsbTransport extends SimpleEventEmitter<UsbTransportEvents> {
  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.usb !== 'undefined';
  }

  private readonly usb: USB | null;
  private readonly filters: USBDeviceFilter[];
  private readonly autoReconnect: boolean;
  private readonly maxReconnectAttempts: number;
  private readonly reconnectDelayMs: number;
  private readonly readTransferSize: number;

  private device: USBDevice | null = null;
  private interfaceNumber: number | null = null;
  private endpoints: ActiveEndpoints | null = null;
  private state: UsbConnectionState = UsbConnectionState.DISCONNECTED;
  private devices: USBDevice[] = [];
  private reconnectAttempts = 0;
  private lastAuthorizedFingerprint: string | null = null;
  private readAbortResolver: (() => void) | null = null;
  private readLoopActive = false;

  constructor(options: UsbTransportOptions = {}) {
    super();
    this.usb = options.usb ?? (UsbTransport.isSupported() ? navigator.usb : null);
    this.filters = options.filters?.length ? options.filters : DEFAULT_FILTERS;
    this.autoReconnect = options.autoReconnect ?? true;
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? 3;
    this.reconnectDelayMs = options.reconnectDelayMs ?? 1500;
    this.readTransferSize = options.readTransferSize ?? 512;

    if (this.usb) {
      this.usb.addEventListener('connect', this.handleUsbConnect);
      this.usb.addEventListener('disconnect', this.handleUsbDisconnect);
      void this.refreshDevices();
    }
  }

  async refreshDevices(): Promise<USBDevice[]> {
    if (!this.usb) {
      return [];
    }
    this.devices = await this.usb.getDevices();
    this.emit('devices', [...this.devices]);
    return this.devices;
  }

  getState(): UsbConnectionState {
    return this.state;
  }

  getCurrentDevice(): USBDevice | null {
    return this.device;
  }

  getKnownDevices(): USBDevice[] {
    return [...this.devices];
  }

  async requestDevice(customFilters?: USBDeviceFilter[]): Promise<USBDevice> {
    const usb = this.ensureUsb();
    this.setState(UsbConnectionState.CONNECTING);

    const filters = customFilters?.length ? customFilters : this.filters;
    this.log('info', 'Requesting device', { filters: filters.length });

    const device = await usb.requestDevice({ filters });
    this.rememberDevice(device);
    await this.connectToDevice(device);
    await this.refreshDevices();
    return device;
  }

  async connectToDevice(device: USBDevice): Promise<void> {
    if (!device) {
      throw new Error('Cannot connect to empty device');
    }
    if (this.device && this.device !== device) {
      await this.disconnect();
    }
    this.device = device;
    this.rememberDevice(device);
    await this.openActiveDevice();
  }

  async reconnect(): Promise<void> {
    if (!this.lastAuthorizedFingerprint) {
      throw new Error('No authorized device available for reconnect');
    }
    const usb = this.ensureUsb();
    const devices = await usb.getDevices();
    const target = devices.find((device) => this.fingerprint(device) === this.lastAuthorizedFingerprint);
    if (!target) {
      throw new Error('Previously authorized device is not available');
    }
    await this.connectToDevice(target);
  }

  async send(data: Uint8Array | ArrayBuffer): Promise<void> {
    if (!this.device || !this.endpoints) {
      throw new Error('Cannot send data: no device connected');
    }
    const payload = data instanceof Uint8Array ? data : new Uint8Array(data);
    const result = await this.device.transferOut(this.endpoints.outEndpoint.endpointNumber, payload);
    if (result.status !== 'ok') {
      await this.device.clearHalt('out', this.endpoints.outEndpoint.endpointNumber);
      throw new Error(`Outbound transfer failed with status ${result.status}`);
    }
  }

  async disconnect(): Promise<void> {
    if (!this.device) {
      this.setState(UsbConnectionState.DISCONNECTED);
      return;
    }

    this.setState(UsbConnectionState.DISCONNECTING);
    this.stopReadLoop();

    try {
      if (this.interfaceNumber !== null) {
        await this.device.releaseInterface(this.interfaceNumber);
      }
    } catch (error) {
      this.log('warn', 'Failed to release interface', { error });
    }

    try {
      await this.device.close();
    } catch (error) {
      this.log('warn', 'Failed to close device', { error });
    }

    this.interfaceNumber = null;
    this.endpoints = null;
    this.device = null;
    this.setState(UsbConnectionState.DISCONNECTED);
    this.emit('disconnect');
  }

  destroy(): void {
    void this.disconnect();
    if (this.usb) {
      this.usb.removeEventListener('connect', this.handleUsbConnect);
      this.usb.removeEventListener('disconnect', this.handleUsbDisconnect);
    }
    this.removeAllListeners();
  }

  private async openActiveDevice(): Promise<void> {
    const device = this.device;
    if (!device) {
      throw new Error('Attempted to open missing device');
    }

    this.setState(UsbConnectionState.CONNECTING);

    if (!device.opened) {
      await device.open();
    }

    if (!device.configuration) {
      await device.selectConfiguration(1);
    }

    const adbInterface = this.findAdbInterface(device);
    await device.claimInterface(adbInterface.interfaceNumber);

    this.interfaceNumber = adbInterface.interfaceNumber;
    this.endpoints = this.extractBulkEndpoints(adbInterface.alternate);
    this.reconnectAttempts = 0;
    this.startReadLoop(device);
    this.setState(UsbConnectionState.CONNECTED);
  }

  private startReadLoop(device: USBDevice): void {
    this.stopReadLoop();
    this.readLoopActive = true;

    const abortPromise = new Promise<never>((_, reject) => {
      this.readAbortResolver = () => reject(READ_ABORT_TOKEN);
    });

    const pull = async (): Promise<void> => {
      if (!this.readLoopActive || !this.endpoints) {
        return;
      }
      try {
        const transferPromise = device.transferIn(
          this.endpoints.inEndpoint.endpointNumber,
          this.endpoints.inEndpoint.packetSize || this.readTransferSize
        );
        const result = await Promise.race([transferPromise, abortPromise]);
        if (result.status === 'ok' && result.data) {
          const view = result.data;
          const payload = new Uint8Array(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
          this.emit('data', payload);
        } else if (result.status === 'stall') {
          await device.clearHalt('in', this.endpoints.inEndpoint.endpointNumber);
        }
        if (this.readLoopActive) {
          await pull();
        }
      } catch (error) {
        if (error === READ_ABORT_TOKEN) {
          return;
        }
        this.log('error', 'Read loop error', { error });
        await this.handleUnexpectedDisconnect(error instanceof Error ? error : new Error('Unknown read error'));
      }
    };

    void pull();
  }

  private stopReadLoop(): void {
    if (!this.readLoopActive) {
      return;
    }
    this.readLoopActive = false;
    this.readAbortResolver?.();
    this.readAbortResolver = null;
  }

  private findAdbInterface(device: USBDevice): { interfaceNumber: number; alternate: USBAlternateInterface } {
    const configuration = device.configuration;
    if (!configuration) {
      throw new Error('Device does not expose any configuration');
    }
    for (const iface of configuration.interfaces) {
      for (const alternate of iface.alternates) {
        const isAdb =
          alternate.interfaceClass === 0xff &&
          alternate.interfaceSubclass === 0x42 &&
          alternate.interfaceProtocol === 0x01;
        if (isAdb) {
          return { interfaceNumber: iface.interfaceNumber, alternate };
        }
      }
    }
    throw new Error('Unable to locate an ADB interface on the device');
  }

  private extractBulkEndpoints(alternate: USBAlternateInterface): ActiveEndpoints {
    let inEndpoint: USBEndpoint | null = null;
    let outEndpoint: USBEndpoint | null = null;
    for (const endpoint of alternate.endpoints) {
      if (endpoint.type !== 'bulk') {
        continue;
      }
      if (endpoint.direction === 'in') {
        inEndpoint = endpoint;
      } else if (endpoint.direction === 'out') {
        outEndpoint = endpoint;
      }
    }
    if (!inEndpoint || !outEndpoint) {
      throw new Error('Failed to locate bulk in/out endpoints for ADB');
    }
    return { inEndpoint, outEndpoint };
  }

  private async handleUnexpectedDisconnect(error?: Error): Promise<void> {
    if (this.state === UsbConnectionState.DISCONNECTED) {
      return;
    }
    this.log('warn', 'Unexpected disconnect', { error });
    this.stopReadLoop();
    this.endpoints = null;
    this.interfaceNumber = null;
    this.setState(UsbConnectionState.DISCONNECTED);
    this.emit('disconnect');

    if (!this.autoReconnect || !this.lastAuthorizedFingerprint) {
      return;
    }

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.emitError('RECONNECT_FAILED', 'Maximum reconnect attempts exceeded');
      return;
    }

    this.reconnectAttempts += 1;
    await new Promise((resolve) => setTimeout(resolve, this.reconnectDelayMs));
    try {
      await this.reconnect();
    } catch (reconnectError) {
      await this.handleUnexpectedDisconnect(reconnectError instanceof Error ? reconnectError : error);
    }
  }

  private rememberDevice(device: USBDevice): void {
    this.lastAuthorizedFingerprint = this.fingerprint(device);
  }

  private fingerprint(device: USBDevice): string {
    return device.serialNumber ?? `${device.vendorId}:${device.productId}`;
  }

  private ensureUsb(): USB {
    if (!this.usb) {
      throw new Error('WebUSB is not available in this environment');
    }
    return this.usb;
  }

  private handleUsbConnect = (): void => {
    void this.refreshDevices();
  };

  private handleUsbDisconnect = (event: USBConnectionEvent): void => {
    void this.refreshDevices();
    if (this.device && event.device === this.device) {
      void this.handleUnexpectedDisconnect(new Error('Device disconnected'));
    }
  };

  private setState(next: UsbConnectionState): void {
    if (this.state === next) {
      return;
    }
    this.state = next;
    this.emit('stateChange', next);
  }

  private emitError(code: string, message: string): void {
    const error: UsbTransportError = {
      code,
      message,
      timestamp: Date.now()
    };
    this.emit('error', error);
  }

  private log(level: UsbTransportLogEntry['level'], message: string, context?: Record<string, unknown>): void {
    const entry: UsbTransportLogEntry = {
      level,
      message,
      context,
      timestamp: Date.now()
    };
    this.emit('log', entry);
    const fn = console[level] ?? console.log;
    fn(`[UsbTransport] ${message}`, context ?? '');
  }
}
