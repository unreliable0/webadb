import React from 'react';
import { useWebUsb } from '../hooks/useWebUsb';

export function WebUsbDebugger(): JSX.Element {
  const {
    state,
    devices,
    currentDevice,
    error,
    messages,
    isSupported,
    requestDevice,
    disconnect,
    clearError,
    clearMessages
  } = useWebUsb();

  const handleRequest = async (): Promise<void> => {
    await requestDevice();
  };

  const handleDisconnect = async (): Promise<void> => {
    await disconnect();
  };

  if (!isSupported) {
    return <div>WebUSB is not supported in this browser.</div>;
  }

  return (
    <div style={{ fontFamily: 'monospace', padding: 16 }}>
      <h2>WebUSB ADB Debugger</h2>
      <p>State: {state}</p>
      {currentDevice && (
        <div>
          <p>Connected Device: {currentDevice.productName ?? 'Unknown'}</p>
          <p>
            VID: {currentDevice.vendorId.toString(16)} / PID: {currentDevice.productId.toString(16)}
          </p>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={handleRequest}>Request Device</button>
        <button onClick={handleDisconnect} disabled={!currentDevice}>
          Disconnect
        </button>
        <button onClick={clearError}>Clear Errors</button>
        <button onClick={clearMessages}>Clear Messages</button>
      </div>

      <section>
        <h3>Authorized Devices ({devices.length})</h3>
        <ul>
          {devices.map((device) => (
            <li key={`${device.vendorId}-${device.productId}-${device.serialNumber ?? 'unknown'}`}>
              {device.productName ?? 'Unknown'} (VID: {device.vendorId.toString(16)}, PID:{' '}
              {device.productId.toString(16)})
            </li>
          ))}
        </ul>
      </section>

      {error && (
        <section>
          <h3>Error</h3>
          <pre>{JSON.stringify(error, null, 2)}</pre>
        </section>
      )}

      <section>
        <h3>ADB Messages</h3>
        <pre style={{ maxHeight: 200, overflow: 'auto', background: '#111', color: '#0f0', padding: 8 }}>
          {messages.map((message) => `${new Date(message.timestamp).toISOString()} :: ${message.type} :: ${message.packet.command.toString(16)}\n`).join('') || 'No messages yet.'}
        </pre>
      </section>
    </div>
  );
}
