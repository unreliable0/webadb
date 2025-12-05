import { useState } from 'react';
import { AdbSession, AdbSessionState } from '../../adb';

export function DeviceManager() {
  const [sessionState, setSessionState] = useState<AdbSessionState>(AdbSessionState.DISCONNECTED);
  const [session] = useState(() => new AdbSession());

  const handleConnect = async () => {
    try {
      await session.initialize();
      setSessionState(session.getState());
    } catch (error) {
      console.error('Failed to initialize session:', error);
      setSessionState(AdbSessionState.ERROR);
    }
  };

  const getStateColor = (state: AdbSessionState) => {
    switch (state) {
      case AdbSessionState.CONNECTED:
        return 'text-green-600';
      case AdbSessionState.CONNECTING:
      case AdbSessionState.AUTHENTICATING:
        return 'text-yellow-600';
      case AdbSessionState.ERROR:
        return 'text-red-600';
      default:
        return 'text-gray-600';
    }
  };

  return (
    <div className="px-4 py-6 sm:px-0">
      <div className="border-4 border-dashed border-gray-200 rounded-lg p-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-4">Device Manager</h1>
        
        <div className="mb-6">
          <div className="flex items-center space-x-4">
            <span className="text-sm font-medium text-gray-700">Session State:</span>
            <span className={`text-sm font-semibold ${getStateColor(sessionState)}`}>
              {sessionState}
            </span>
          </div>
        </div>

        <div className="space-y-4">
          <button
            onClick={handleConnect}
            disabled={sessionState !== AdbSessionState.DISCONNECTED}
            className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            Initialize Session
          </button>
        </div>

        <div className="mt-8">
          <h2 className="text-xl font-semibold text-gray-800 mb-4">Protocol Information</h2>
          <div className="bg-gray-50 rounded-lg p-4">
            <dl className="space-y-2">
              <div className="flex justify-between">
                <dt className="text-sm font-medium text-gray-600">Protocol Version:</dt>
                <dd className="text-sm text-gray-900">0x01000000</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-sm font-medium text-gray-600">Authentication:</dt>
                <dd className="text-sm text-gray-900">RSA-2048 with SHA-1</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-sm font-medium text-gray-600">Header Size:</dt>
                <dd className="text-sm text-gray-900">24 bytes</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
