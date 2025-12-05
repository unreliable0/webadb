import { UsbTransport } from '../src/transport/UsbTransport';
import { UsbConnectionState } from '../src/types';

class MockUSBEndpoint implements USBEndpoint {
  constructor(
    public endpointNumber: number,
    public direction: USBDirection,
    public type: USBEndpointType,
    public packetSize: number
  ) {}
}

class MockUSBAlternateInterface implements USBAlternateInterface {
  interfaceClass = 0xff;
  interfaceSubclass = 0x42;
  interfaceProtocol = 0x01;
  interfaceName = 'ADB Interface';
  endpoints: USBEndpoint[] = [
    new MockUSBEndpoint(1, 'in', 'bulk', 512),
    new MockUSBEndpoint(2, 'out', 'bulk', 512)
  ];

  constructor(public alternateSetting: number) {}
}

class MockUSBInterface implements USBInterface {
  alternates: USBAlternateInterface[] = [new MockUSBAlternateInterface(0)];
  claimed = false;
  
  constructor(public interfaceNumber: number) {}
}

class MockUSBConfiguration implements USBConfiguration {
  configurationValue = 1;
  configurationName = 'Default';
  interfaces: USBInterface[] = [new MockUSBInterface(0)];
}

class MockUSBDevice implements USBDevice {
  vendorId = 0x18d1;
  productId = 0x4ee2;
  deviceClass = 0;
  deviceSubclass = 0;
  deviceProtocol = 0;
  deviceVersionMajor = 2;
  deviceVersionMinor = 0;
  deviceVersionSubminor = 0;
  manufacturerName = 'Google';
  productName = 'Pixel Device';
  serialNumber = 'ABC123';
  configuration: USBConfiguration | null = new MockUSBConfiguration();
  configurations: USBConfiguration[] = [new MockUSBConfiguration()];
  opened = false;
  usbVersionMajor = 2;
  usbVersionMinor = 0;
  usbVersionSubminor = 0;

  async open(): Promise<void> {
    this.opened = true;
  }

  async close(): Promise<void> {
    this.opened = false;
  }

  async selectConfiguration(configurationValue: number): Promise<void> {
    this.configuration = this.configurations[0];
  }

  async claimInterface(interfaceNumber: number): Promise<void> {
    const iface = this.configuration?.interfaces.find(i => i.interfaceNumber === interfaceNumber);
    if (iface) {
      (iface as MockUSBInterface).claimed = true;
    }
  }

  async releaseInterface(interfaceNumber: number): Promise<void> {
    const iface = this.configuration?.interfaces.find(i => i.interfaceNumber === interfaceNumber);
    if (iface) {
      (iface as MockUSBInterface).claimed = false;
    }
  }

  async selectAlternateInterface(): Promise<void> {}

  async controlTransferIn(): Promise<USBInTransferResult> {
    return {
      data: new DataView(new ArrayBuffer(0)),
      status: 'ok'
    };
  }

  async controlTransferOut(): Promise<USBOutTransferResult> {
    return {
      bytesWritten: 0,
      status: 'ok'
    };
  }

  async clearHalt(): Promise<void> {}

  async transferIn(endpointNumber: number, length: number): Promise<USBInTransferResult> {
    return {
      data: new DataView(new Uint8Array(24).buffer),
      status: 'ok'
    };
  }

  async transferOut(endpointNumber: number, data: BufferSource): Promise<USBOutTransferResult> {
    const bytes = data instanceof ArrayBuffer ? data.byteLength : data.byteLength;
    return {
      bytesWritten: bytes,
      status: 'ok'
    };
  }

  async isochronousTransferIn(): Promise<USBIsochronousInTransferResult> {
    return {
      data: new DataView(new ArrayBuffer(0)),
      packets: []
    };
  }

  async isochronousTransferOut(): Promise<USBIsochronousOutTransferResult> {
    return {
      packets: []
    };
  }

  async reset(): Promise<void> {}

  forget(): Promise<void> {
    return Promise.resolve();
  }
}

class MockUSB implements USB {
  private devices: USBDevice[] = [];
  private listeners: Map<string, Set<EventListener>> = new Map();

  async getDevices(): Promise<USBDevice[]> {
    return [...this.devices];
  }

  async requestDevice(): Promise<USBDevice> {
    const device = new MockUSBDevice();
    this.devices.push(device);
    return device;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(listener as EventListener);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    const set = this.listeners.get(type);
    if (set) {
      set.delete(listener as EventListener);
    }
  }

  dispatchEvent(_event: Event): boolean {
    return true;
  }

  onconnect: ((ev: Event) => unknown) | null = null;
  ondisconnect: ((ev: Event) => unknown) | null = null;
}

describe('UsbTransport', () => {
  let transport: UsbTransport;
  let mockUsb: MockUSB;

  beforeEach(() => {
    mockUsb = new MockUSB();
    transport = new UsbTransport({ usb: mockUsb, autoReconnect: false });
  });

  afterEach(() => {
    transport.destroy();
  });

  it('should initialize with disconnected state', () => {
    expect(transport.getState()).toBe(UsbConnectionState.DISCONNECTED);
  });

  it('should request and connect to device', async () => {
    const stateChanges: UsbConnectionState[] = [];
    transport.on('stateChange', (state) => stateChanges.push(state));

    await transport.requestDevice();

    expect(stateChanges).toContain(UsbConnectionState.CONNECTING);
    expect(stateChanges).toContain(UsbConnectionState.CONNECTED);
    expect(transport.getState()).toBe(UsbConnectionState.CONNECTED);
  });

  it('should send data when connected', async () => {
    await transport.requestDevice();

    const data = new Uint8Array([1, 2, 3, 4]);
    await expect(transport.send(data)).resolves.not.toThrow();
  });

  it('should throw when sending data without connection', async () => {
    const data = new Uint8Array([1, 2, 3, 4]);
    await expect(transport.send(data)).rejects.toThrow();
  });

  it('should disconnect gracefully', async () => {
    await transport.requestDevice();
    await transport.disconnect();

    expect(transport.getState()).toBe(UsbConnectionState.DISCONNECTED);
  });

  it('should emit disconnect event', async () => {
    await transport.requestDevice();

    let disconnectCalled = false;
    transport.on('disconnect', () => {
      disconnectCalled = true;
    });

    await transport.disconnect();
    expect(disconnectCalled).toBe(true);
  });

  it('should track device list', async () => {
    const devices = await transport.refreshDevices();
    expect(Array.isArray(devices)).toBe(true);
  });
});
