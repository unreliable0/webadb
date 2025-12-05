export interface UsbDevice {
  productName?: string;
  manufacturerName?: string;
  serialNumber?: string;
}

export async function requestDevice(): Promise<UsbDevice | null> {
  if (!('usb' in navigator)) {
    throw new Error('WebUSB is not supported in this browser');
  }
  return null;
}

export function isWebUsbSupported(): boolean {
  return 'usb' in navigator;
}
