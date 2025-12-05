import React from 'react';
import { createRoot } from 'react-dom/client';
import { UsbProvider } from './context/UsbContext';
import { WebUsbDebugger } from './components/WebUsbDebugger';

function App() {
  return (
    <UsbProvider maxMessages={100}>
      <div style={{ padding: 24 }}>
        <h1>WebUSB ADB Transport Example</h1>
        <p>
          This example demonstrates the WebUSB transport layer for ADB communication.
          Click &quot;Request Device&quot; to select an Android device connected via USB.
        </p>
        <WebUsbDebugger />
      </div>
    </UsbProvider>
  );
}

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<App />);
}
