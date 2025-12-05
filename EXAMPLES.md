# WebUSB ADB Transport - Usage Examples

This document provides practical examples of using the WebUSB ADB transport layer.

## Table of Contents

- [Basic Setup](#basic-setup)
- [React Integration](#react-integration)
- [Direct API Usage](#direct-api-usage)
- [Advanced Scenarios](#advanced-scenarios)
- [Error Handling](#error-handling)
- [Testing](#testing)

## Basic Setup

### Installing and Importing

```typescript
import {
  UsbProvider,
  useWebUsb,
  UsbTransport,
  AdbSession
} from 'webusb-adb-transport';
```

### Quick Start with React

```tsx
import React from 'react';
import { UsbProvider, useWebUsb } from 'webusb-adb-transport';

function App() {
  return (
    <UsbProvider>
      <DeviceConnector />
    </UsbProvider>
  );
}

function DeviceConnector() {
  const { isSupported, requestDevice, state, error } = useWebUsb();

  if (!isSupported) {
    return <div>WebUSB is not supported in your browser</div>;
  }

  return (
    <div>
      <p>Status: {state}</p>
      <button onClick={() => requestDevice()}>Connect Device</button>
      {error && <p style={{ color: 'red' }}>{error.message}</p>}
    </div>
  );
}
```

## React Integration

### Using the Context Provider

The `UsbProvider` manages the USB transport and ADB session lifecycle:

```tsx
import { UsbProvider } from 'webusb-adb-transport';

function Root() {
  return (
    <UsbProvider maxMessages={100}>
      <App />
    </UsbProvider>
  );
}
```

### Using the useWebUsb Hook

The `useWebUsb` hook provides access to all USB and ADB state:

```tsx
import { useWebUsb } from 'webusb-adb-transport';

function DeviceStatus() {
  const {
    state,
    currentDevice,
    devices,
    isConnected,
    error,
    messages,
    requestDevice,
    disconnect,
    clearError
  } = useWebUsb();

  return (
    <div>
      <h2>Connection Status</h2>
      <p>State: {state}</p>
      <p>Connected: {isConnected ? 'Yes' : 'No'}</p>
      
      {currentDevice && (
        <div>
          <h3>Current Device</h3>
          <p>Name: {currentDevice.productName}</p>
          <p>Vendor ID: 0x{currentDevice.vendorId.toString(16)}</p>
          <p>Product ID: 0x{currentDevice.productId.toString(16)}</p>
          <p>Serial: {currentDevice.serialNumber}</p>
        </div>
      )}

      <h3>Authorized Devices ({devices.length})</h3>
      <ul>
        {devices.map((device, idx) => (
          <li key={idx}>{device.productName ?? 'Unknown Device'}</li>
        ))}
      </ul>

      <h3>Recent Messages</h3>
      <div style={{ maxHeight: 200, overflow: 'auto' }}>
        {messages.map((msg, idx) => (
          <div key={idx}>
            [{new Date(msg.timestamp).toISOString()}] {msg.type}
          </div>
        ))}
      </div>

      <div>
        <button onClick={() => requestDevice()}>Request Device</button>
        <button onClick={() => disconnect()} disabled={!isConnected}>
          Disconnect
        </button>
        {error && (
          <>
            <p style={{ color: 'red' }}>{error.message}</p>
            <button onClick={clearError}>Clear Error</button>
          </>
        )}
      </div>
    </div>
  );
}
```

### Building a Device Selector

```tsx
import { useWebUsb } from 'webusb-adb-transport';
import { useUsbContext } from 'webusb-adb-transport';

function DeviceSelector() {
  const { devices, currentDevice } = useWebUsb();
  const { session } = useUsbContext();

  const connectToDevice = async (device: USBDevice) => {
    const transport = session.getTransport();
    await transport.connectToDevice(device);
  };

  return (
    <div>
      <h3>Select Device</h3>
      {devices.map((device, idx) => (
        <button
          key={idx}
          onClick={() => connectToDevice(device)}
          disabled={currentDevice === device}
        >
          {device.productName ?? `Device ${idx + 1}`}
          {currentDevice === device && ' (Connected)'}
        </button>
      ))}
    </div>
  );
}
```

## Direct API Usage

### Creating a Transport Instance

```typescript
import { UsbTransport } from 'webusb-adb-transport';

const transport = new UsbTransport({
  autoReconnect: true,
  maxReconnectAttempts: 5,
  reconnectDelayMs: 2000,
  readTransferSize: 1024
});

// Check if WebUSB is supported
if (!UsbTransport.isSupported()) {
  console.error('WebUSB is not supported');
}
```

### Creating an ADB Session

```typescript
import { UsbTransport, AdbSession } from 'webusb-adb-transport';

const transport = new UsbTransport();
const session = new AdbSession(transport, {
  maxPayloadSize: 512 * 1024,
  banner: 'host::features=shell_v2,cmd'
});
```

### Listening to Events

```typescript
// Transport events
transport.on('stateChange', (state) => {
  console.log('Connection state:', state);
});

transport.on('error', (error) => {
  console.error('Transport error:', error.code, error.message);
});

transport.on('disconnect', () => {
  console.log('Device disconnected');
});

transport.on('data', (data) => {
  console.log('Received data:', data);
});

// Session events
session.on('connected', () => {
  console.log('ADB session established');
});

session.on('message', (message) => {
  console.log('ADB message:', message.type, message.packet);
});

session.on('error', (errorMsg) => {
  console.error('Session error:', errorMsg);
});
```

### Connecting to a Device

```typescript
// Request user to select a device
try {
  const device = await transport.requestDevice();
  console.log('Connected to:', device.productName);
} catch (error) {
  console.error('Failed to connect:', error);
}

// Connect to a previously authorized device
const devices = await transport.refreshDevices();
if (devices.length > 0) {
  await transport.connectToDevice(devices[0]);
}
```

### Sending Data

```typescript
const data = new Uint8Array([0x01, 0x02, 0x03, 0x04]);
await transport.send(data);
```

### Using ADB Commands

```typescript
// Open a shell
const localId = await session.openShell('ls -la /sdcard');

// Write data to a stream
await session.write(localId, remoteId, 'echo hello\n');

// Close a stream
await session.close(localId, remoteId);
```

## Advanced Scenarios

### Custom Device Filters

```typescript
// Connect only to Google Pixel devices
const filters: USBDeviceFilter[] = [
  {
    vendorId: 0x18d1, // Google
    productId: 0x4ee2  // Pixel
  }
];

await transport.requestDevice(filters);
```

### Manual Reconnection

```typescript
// Disable auto-reconnect
const transport = new UsbTransport({ autoReconnect: false });

// Manually handle reconnection
transport.on('disconnect', async () => {
  console.log('Device disconnected, attempting manual reconnection...');
  
  try {
    await transport.reconnect();
    console.log('Reconnected successfully');
  } catch (error) {
    console.error('Reconnection failed:', error);
  }
});
```

### Packet Logging

```typescript
import { commandToString } from 'webusb-adb-transport';

session.on('message', (message) => {
  const cmd = commandToString(message.packet.command);
  const timestamp = new Date(message.timestamp).toISOString();
  
  if (message.type === 'sent') {
    console.log(`${timestamp} -> ${cmd}`, message.packet);
  } else {
    console.log(`${timestamp} <- ${cmd}`, message.packet);
  }
});
```

### Building Custom Packets

```typescript
import { createPacket, encodePacket, AdbCommand } from 'webusb-adb-transport';

// Create a custom CNXN packet
const payload = new TextEncoder().encode('host::test\0');
const packet = createPacket(
  AdbCommand.CNXN,
  0x01000000,
  256 * 1024,
  payload
);

// Send it
await session.sendPacket(packet);
```

## Error Handling

### Graceful Error Recovery

```tsx
import { useWebUsb, UsbConnectionState } from 'webusb-adb-transport';
import { useEffect } from 'react';

function ResilientConnection() {
  const { state, error, requestDevice, clearError } = useWebUsb();

  useEffect(() => {
    if (error) {
      console.error('Error occurred:', error);
      
      // Auto-retry for certain error codes
      if (error.code === 'RECONNECT_FAILED') {
        setTimeout(() => {
          clearError();
          requestDevice();
        }, 5000);
      }
    }
  }, [error, clearError, requestDevice]);

  return (
    <div>
      {state === UsbConnectionState.ERROR && (
        <div style={{ color: 'red' }}>
          Connection error: {error?.message}
          <button onClick={() => { clearError(); requestDevice(); }}>
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
```

### Handling Specific Errors

```typescript
transport.on('error', (error) => {
  switch (error.code) {
    case 'NO_DEVICE_SELECTED':
      console.log('User cancelled device selection');
      break;
    case 'REQUEST_FAILED':
      console.error('Failed to request device:', error.message);
      break;
    case 'RECONNECT_FAILED':
      console.error('Could not reconnect to device');
      break;
    case 'SEND_FAILED':
      console.error('Failed to send data:', error.message);
      break;
    default:
      console.error('Unknown error:', error);
  }
});
```

## Testing

### Mocking WebUSB

```typescript
import { UsbTransport } from 'webusb-adb-transport';

// Create a mock USB implementation
const mockUsb: USB = {
  async getDevices() {
    return [];
  },
  async requestDevice() {
    return mockDevice;
  },
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() { return true; },
  onconnect: null,
  ondisconnect: null
};

const transport = new UsbTransport({ usb: mockUsb });
```

### Testing React Components

```tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { UsbProvider, useWebUsb } from 'webusb-adb-transport';

function TestComponent() {
  const { requestDevice } = useWebUsb();
  return <button onClick={() => requestDevice()}>Connect</button>;
}

test('requests device on button click', async () => {
  render(
    <UsbProvider>
      <TestComponent />
    </UsbProvider>
  );
  
  const button = screen.getByText('Connect');
  fireEvent.click(button);
  
  // Assert expected behavior
});
```

## Complete Example: Shell Command Executor

```tsx
import React, { useState } from 'react';
import { UsbProvider, useWebUsb, useUsbContext } from 'webusb-adb-transport';

function ShellCommandExecutor() {
  const { isConnected, requestDevice } = useWebUsb();
  const { session } = useUsbContext();
  const [command, setCommand] = useState('');
  const [output, setOutput] = useState<string[]>([]);

  const executeCommand = async () => {
    if (!isConnected) return;
    
    try {
      const localId = await session.openShell(command);
      setOutput(prev => [...prev, `Executed: ${command}`]);
      setCommand('');
    } catch (error) {
      setOutput(prev => [...prev, `Error: ${error}`]);
    }
  };

  if (!isConnected) {
    return (
      <div>
        <h2>Connect a device first</h2>
        <button onClick={() => requestDevice()}>Connect</button>
      </div>
    );
  }

  return (
    <div>
      <h2>Shell Command Executor</h2>
      <div>
        <input
          type="text"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder="Enter ADB command"
        />
        <button onClick={executeCommand}>Execute</button>
      </div>
      <div style={{ maxHeight: 300, overflow: 'auto', background: '#000', color: '#0f0', padding: 8 }}>
        {output.map((line, idx) => (
          <div key={idx}>{line}</div>
        ))}
      </div>
    </div>
  );
}

function App() {
  return (
    <UsbProvider>
      <ShellCommandExecutor />
    </UsbProvider>
  );
}
```

## Best Practices

1. **Always check WebUSB support** before attempting to use the transport
2. **Handle user cancellation** gracefully when requesting devices
3. **Use event listeners** for real-time state updates
4. **Clean up resources** by calling `destroy()` when done
5. **Implement retry logic** for transient connection errors
6. **Log ADB messages** for debugging protocol issues
7. **Test with multiple devices** to ensure compatibility
8. **Use HTTPS** in production (WebUSB requires secure context)
