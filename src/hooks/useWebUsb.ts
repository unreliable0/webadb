import { useUsbContext } from '../context/UsbContext';
import { UsbConnectionState, UsbTransportError, AdbMessage } from '../types';

export interface UseWebUsbReturn {
  state: UsbConnectionState;
  devices: USBDevice[];
  currentDevice: USBDevice | null;
  error: UsbTransportError | null;
  messages: AdbMessage[];
  isSupported: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  isDisconnected: boolean;
  requestDevice: (filters?: USBDeviceFilter[]) => Promise<void>;
  disconnect: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  clearError: () => void;
  clearMessages: () => void;
}

export function useWebUsb(): UseWebUsbReturn {
  const context = useUsbContext();

  return {
    state: context.state,
    devices: context.devices,
    currentDevice: context.currentDevice,
    error: context.error,
    messages: context.messages,
    isSupported: context.isSupported,
    isConnected: context.state === UsbConnectionState.CONNECTED,
    isConnecting: context.state === UsbConnectionState.CONNECTING,
    isDisconnected: context.state === UsbConnectionState.DISCONNECTED,
    requestDevice: context.requestDevice,
    disconnect: context.disconnect,
    refreshDevices: context.refreshDevices,
    clearError: context.clearError,
    clearMessages: context.clearMessages
  };
}
