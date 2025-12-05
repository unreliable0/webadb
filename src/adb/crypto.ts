export interface AdbKeyPair {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}

export async function generateKeyPair(): Promise<AdbKeyPair> {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
      hash: 'SHA-1',
    },
    true,
    ['sign', 'verify']
  );

  return {
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
  };
}

export async function signToken(privateKey: CryptoKey, token: Uint8Array): Promise<Uint8Array> {
  const buffer = new Uint8Array(token).buffer;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    buffer
  );

  return new Uint8Array(signature);
}

export async function exportPublicKey(publicKey: CryptoKey): Promise<string> {
  const exported = await crypto.subtle.exportKey('spki', publicKey);
  const exportedArray = new Uint8Array(exported);

  const base64 = btoa(String.fromCharCode(...exportedArray));
  
  const pemLines: string[] = [];
  for (let i = 0; i < base64.length; i += 64) {
    pemLines.push(base64.slice(i, i + 64));
  }
  
  const pemBody = pemLines.join('\n');
  
  return `${pemBody}\n ${getHostIdentifier()}\n`;
}

function getHostIdentifier(): string {
  return 'adb-web@browser';
}

export async function derToPem(der: Uint8Array): Promise<string> {
  const base64 = btoa(String.fromCharCode(...der));
  
  const pemLines: string[] = [];
  for (let i = 0; i < base64.length; i += 64) {
    pemLines.push(base64.slice(i, i + 64));
  }
  
  return pemLines.join('\n');
}

export function encodeBase64(data: Uint8Array): string {
  return btoa(String.fromCharCode(...data));
}

export function decodeBase64(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}
