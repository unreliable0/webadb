import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
  useMemo
} from 'react';
import { UsbTransport } from '../transport/UsbTransport';
import { AdbSession } from '../adb/AdbSession';
import { UsbConnectionState, UsbTransportError, AdbMessage } from '../types';

interface UsbContextState {
  transport: UsbTransport;
  session: AdbSession;
  state: UsbConnectionState;
  devices: USBDevice[];
  currentDevice: USBDevice | null;
  error: UsbTransportError | null;
  messages: AdbMessage[];
  isSupported: boolean;
  requestDevice: (filters?: USBDeviceFilter[]) => Promise<void>;
  disconnect: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  clearError: () => void;
  clearMessages: () => void;
}

const UsbContext = createContext<UsbContextState | null>(null);

export interface UsbProviderProps {
  children: ReactNode;
  maxMessages?: number;
}

export function UsbProvider({ children, maxMessages = 100 }: UsbProviderProps): JSX.Element {
  const transport = useMemo(() => new UsbTransport(), []);
  const session = useMemo(() => new AdbSession(transport), [transport]);

  const [state, setState] = useState<UsbConnectionState>(transport.getState());
  const [devices, setDevices] = useState<USBDevice[]>([]);
  const [currentDevice, setCurrentDevice] = useState<USBDevice | null>(null);
  const [error, setError] = useState<UsbTransportError | null>(null);
  const [messages, setMessages] = useState<AdbMessage[]>([]);
  const isSupported = UsbTransport.isSupported();

  useEffect(() => {
    const unsubState = transport.on('stateChange', (newState) => {
      setState(newState);
      setCurrentDevice(transport.getCurrentDevice());
    });

    const unsubError = transport.on('error', (err) => {
      setError(err);
    });

    const unsubDevices = transport.on('devices', (devs) => {
      setDevices(devs);
    });

    const unsubMessages = session.on('message', (message) => {
      setMessages((prev) => {
        const updated = [...prev, message];
        return updated.slice(-maxMessages);
      });
    });

    return () => {
      unsubState();
      unsubError();
      unsubDevices();
      unsubMessages();
    };
  }, [transport, session, maxMessages]);

  useEffect(() => {
    return () => {
      session.destroy();
      transport.destroy();
    };
  }, [session, transport]);

  const requestDevice = useCallback(
    async (filters?: USBDeviceFilter[]) => {
      try {
        setError(null);
        await transport.requestDevice(filters);
      } catch (err) {
        if (err instanceof Error) {
          const errorObj: UsbTransportError = {
            code: 'REQUEST_FAILED',
            message: err.message,
            timestamp: Date.now()
          };
          setError(errorObj);
        }
      }
    },
    [transport]
  );

  const disconnect = useCallback(async () => {
    try {
      setError(null);
      await session.disconnect();
    } catch (err) {
      if (err instanceof Error) {
        const errorObj: UsbTransportError = {
          code: 'DISCONNECT_FAILED',
          message: err.message,
          timestamp: Date.now()
        };
        setError(errorObj);
      }
    }
  }, [session]);

  const refreshDevices = useCallback(async () => {
    const devs = await transport.refreshDevices();
    setDevices(devs);
  }, [transport]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, []);

  const contextValue = useMemo<UsbContextState>(
    () => ({
      transport,
      session,
      state,
      devices,
      currentDevice,
      error,
      messages,
      isSupported,
      requestDevice,
      disconnect,
      refreshDevices,
      clearError,
      clearMessages
    }),
    [
      transport,
      session,
      state,
      devices,
      currentDevice,
      error,
      messages,
      isSupported,
      requestDevice,
      disconnect,
      refreshDevices,
      clearError,
      clearMessages
    ]
  );

  return <UsbContext.Provider value={contextValue}>{children}</UsbContext.Provider>;
}

export function useUsbContext(): UsbContextState {
  const context = useContext(UsbContext);
  if (!context) {
    throw new Error('useUsbContext must be used within a UsbProvider');
  }
  return context;
}
