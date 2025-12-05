# WebUSB ADB Transport Layer

This project implements a WebUSB-based transport layer for Android Debug Bridge (ADB) communication, enabling web applications to communicate with Android devices directly through the browser.

## Features

- **UsbTransport Service**: Manages WebUSB device permissions, interface/endpoint configuration, and bulk data transfers
- **AdbSession Integration**: Handles ADB protocol packet assembly, connection handshakes, and message routing
- **React Hooks & Context**: Provides easy-to-use React components and hooks for UI integration
- **Auto-Reconnect**: Automatically attempts to reconnect when devices disconnect unexpectedly
- **Type-Safe**: Full TypeScript support with comprehensive type definitions
- **Error Handling**: Graceful error handling and event-based error reporting

## Architecture

### Core Components

1. **UsbTransport** (`src/transport/UsbTransport.ts`)
   - Requests device permission with proper vendor/product filters
   - Opens/closes USB interfaces and endpoints
   - Performs bulk transfers for TX/RX operations
   - Surfaces connection/error events via event emitter
   - Implements automatic reconnection logic

2. **AdbSession** (`src/adb/AdbSession.ts`)
   - Manages ADB protocol handshake (CNXN, AUTH packets)
   - Assembles and parses ADB packets
   - Routes packets through UsbTransport
   - Provides high-level ADB operations (shell, write, close)

3. **React Context & Hooks**
   - `UsbProvider`: Context provider for USB state management
   - `useWebUsb`: Hook for accessing USB device state and operations
   - `useUsbContext`: Low-level context hook

4. **WebUsbDebugger Component**
   - Debug UI for testing device connections
   - Displays device list, connection state, errors, and ADB messages
   - Interactive device selection and connection management

## Usage

### Basic Setup

```tsx
import { UsbProvider, useWebUsb } from 'webusb-adb-transport';

function App() {
  return (
    <UsbProvider>
      <DeviceManager />
    </UsbProvider>
  );
}

function DeviceManager() {
  const {
    state,
    devices,
    currentDevice,
    error,
    isSupported,
    requestDevice,
    disconnect
  } = useWebUsb();

  if (!isSupported) {
    return <div>WebUSB is not supported</div>;
  }

  return (
    <div>
      <h1>Connection State: {state}</h1>
      {currentDevice && <p>Connected: {currentDevice.productName}</p>}
      {error && <p>Error: {error.message}</p>}
      
      <button onClick={() => requestDevice()}>
        Request Device
      </button>
      <button onClick={() => disconnect()}>
        Disconnect
      </button>
    </div>
  );
}
```

### Direct API Usage

```typescript
import { UsbTransport, AdbSession } from 'webusb-adb-transport';

const transport = new UsbTransport({
  autoReconnect: true,
  maxReconnectAttempts: 3,
  reconnectDelayMs: 1500
});

const session = new AdbSession(transport);

// Listen to events
session.on('connected', () => {
  console.log('ADB session connected');
});

session.on('message', (message) => {
  console.log('Received ADB message:', message);
});

transport.on('error', (error) => {
  console.error('Transport error:', error);
});

// Request device
await transport.requestDevice();

// Send ADB commands
await session.openShell('ls -la');
```

### Using the Debugger Component

```tsx
import { UsbProvider } from 'webusb-adb-transport';
import { WebUsbDebugger } from 'webusb-adb-transport';

function App() {
  return (
    <UsbProvider maxMessages={200}>
      <WebUsbDebugger />
    </UsbProvider>
  );
}
```

## API Reference

### UsbTransport

**Constructor Options:**
- `usb?: USB` - Custom USB implementation (defaults to `navigator.usb`)
- `filters?: USBDeviceFilter[]` - Custom device filters
- `autoReconnect?: boolean` - Enable automatic reconnection (default: `true`)
- `maxReconnectAttempts?: number` - Maximum reconnection attempts (default: `3`)
- `reconnectDelayMs?: number` - Delay between reconnection attempts (default: `1500`)
- `readTransferSize?: number` - USB read buffer size (default: `512`)

**Methods:**
- `requestDevice(filters?: USBDeviceFilter[]): Promise<USBDevice>` - Request device permission
- `connectToDevice(device: USBDevice): Promise<void>` - Connect to a specific device
- `send(data: Uint8Array | ArrayBuffer): Promise<void>` - Send data to device
- `disconnect(): Promise<void>` - Disconnect from device
- `refreshDevices(): Promise<USBDevice[]>` - Refresh authorized device list
- `getState(): UsbConnectionState` - Get current connection state
- `getCurrentDevice(): USBDevice | null` - Get currently connected device
- `destroy(): void` - Clean up resources

**Events:**
- `stateChange: UsbConnectionState` - Connection state changed
- `error: UsbTransportError` - Error occurred
- `data: Uint8Array` - Data received from device
- `disconnect: void` - Device disconnected
- `devices: USBDevice[]` - Device list updated
- `log: UsbTransportLogEntry` - Log entry

### AdbSession

**Constructor Options:**
- `transport: UsbTransport` - USB transport instance
- `options?: AdbSessionOptions`:
  - `maxPayloadSize?: number` - Maximum payload size (default: `256 * 1024`)
  - `banner?: string` - ADB connection banner

**Methods:**
- `sendPacket(packet: AdbPacket): Promise<void>` - Send ADB packet
- `openShell(command?: string): Promise<number>` - Open shell session
- `write(localId: number, remoteId: number, data: string | Uint8Array): Promise<void>` - Write data
- `close(localId: number, remoteId: number): Promise<void>` - Close stream
- `disconnect(): Promise<void>` - Disconnect session
- `isConnected(): boolean` - Check if session is connected
- `destroy(): void` - Clean up resources

**Events:**
- `connected: void` - Session connected
- `disconnected: void` - Session disconnected
- `message: AdbMessage` - ADB message sent or received
- `error: string` - Error occurred

### useWebUsb Hook

**Returns:**
- `state: UsbConnectionState` - Current connection state
- `devices: USBDevice[]` - List of authorized devices
- `currentDevice: USBDevice | null` - Currently connected device
- `error: UsbTransportError | null` - Current error
- `messages: AdbMessage[]` - Recent ADB messages
- `isSupported: boolean` - Whether WebUSB is supported
- `isConnected: boolean` - Whether device is connected
- `isConnecting: boolean` - Whether connection is in progress
- `isDisconnected: boolean` - Whether device is disconnected
- `requestDevice: (filters?: USBDeviceFilter[]) => Promise<void>` - Request device
- `disconnect: () => Promise<void>` - Disconnect device
- `refreshDevices: () => Promise<void>` - Refresh device list
- `clearError: () => void` - Clear current error
- `clearMessages: () => void` - Clear message history

## Supported Devices

The transport layer includes default filters for common Android device vendors:
- Google (0x18d1)
- Samsung (0x04e8)
- Motorola (0x22b8)
- HTC (0x0bb4)
- Sony (0x0fce)
- Huawei (0x12d1)
- OnePlus (0x2a70)
- Xiaomi (0x2717)
- LG (0x1004)
- ZTE (0x19d2)

All devices must expose an ADB interface with:
- Class: 0xff (Vendor-specific)
- Subclass: 0x42
- Protocol: 0x01

## Testing

Run the test suite:

```bash
npm test
```

Tests cover:
- USB device connection and disconnection
- Data transfer operations
- ADB packet assembly and parsing
- Error handling and recovery
- Reconnection logic
- React hooks and context

## Browser Compatibility

WebUSB is supported in:
- Chrome/Edge 61+
- Opera 48+

WebUSB requires HTTPS (or localhost for development).

## Security Considerations

- Users must explicitly grant permission for each USB device
- Permissions persist across sessions (until revoked)
- The browser enforces same-origin policy for USB access
- Devices can be "forgotten" through the browser's device management

## License

MIT
