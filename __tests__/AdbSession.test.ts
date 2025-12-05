import { AdbSession } from '../src/adb/AdbSession';
import { UsbTransport } from '../src/transport/UsbTransport';
import { UsbConnectionState } from '../src/types';
import { createPacket, encodePacket, AdbPacketAssembler, ADB_HEADER_SIZE } from '../src/adb/AdbPacketCodec';
import { AdbCommand } from '../src/types';

class MockTransport extends UsbTransport {
  public sentPackets: Uint8Array[] = [];

  constructor() {
    super({ autoReconnect: false });
  }

  simulateState(state: UsbConnectionState): void {
    (this as unknown as { state: UsbConnectionState }).state = state;
    this.emit('stateChange', state);
  }

  async send(data: Uint8Array | ArrayBuffer): Promise<void> {
    const payload = data instanceof Uint8Array ? data : new Uint8Array(data);
    this.sentPackets.push(payload);
  }

  emitData(buffer: ArrayBuffer): void {
    this.emit('data', new Uint8Array(buffer));
  }

  async disconnect(): Promise<void> {
    this.simulateState(UsbConnectionState.DISCONNECTED);
  }

  destroy(): void {
    this.removeAllListeners();
  }
}

describe('AdbSession', () => {
  let transport: MockTransport;
  let session: AdbSession;

  beforeEach(() => {
    transport = new MockTransport();
    session = new AdbSession(transport, { maxPayloadSize: 4096, banner: 'host::test' });
  });

  afterEach(() => {
    session.destroy();
    transport.destroy();
  });

  it('sends CNXN packet when transport connects', async () => {
    transport.simulateState(UsbConnectionState.CONNECTED);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(transport.sentPackets.length).toBeGreaterThan(0);
    const first = transport.sentPackets[0];
    const command = new DataView(first.buffer, first.byteOffset, ADB_HEADER_SIZE).getUint32(0, true);
    expect(command).toBe(AdbCommand.CNXN);
  });

  it('emits received messages on incoming packets', async () => {
    const messages: string[] = [];
    session.on('message', (message) => messages.push(message.type));

    transport.simulateState(UsbConnectionState.CONNECTED);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const payload = new TextEncoder().encode('hello');
    const packet = createPacket(AdbCommand.WRTE, 1, 2, payload);
    transport.emitData(encodePacket(packet));

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(messages).toContain('received');
  });

  it('sends OKAY response after WRTE', async () => {
    transport.simulateState(UsbConnectionState.CONNECTED);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const payload = new TextEncoder().encode('shell output');
    const packet = createPacket(AdbCommand.WRTE, 123, 456, payload);
    transport.emitData(encodePacket(packet));

    await new Promise((resolve) => setTimeout(resolve, 0));

    const lastPacket = transport.sentPackets[transport.sentPackets.length - 1];
    const command = new DataView(lastPacket.buffer, lastPacket.byteOffset, ADB_HEADER_SIZE).getUint32(0, true);
    expect(command).toBe(AdbCommand.OKAY);
  });
});
