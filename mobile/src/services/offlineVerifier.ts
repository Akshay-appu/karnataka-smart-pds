import nacl from 'tweetnacl';
import naclUtil from 'tweetnacl-util';

export interface QRPayload {
  rc: string;
  shop: string;
  mem: string;
  mo: string;
  q: { rice: number; ragi_jowar: number; wheat: number };
  exp: number;
}

export function verifyOfflineQR(qrString: string, publicKeyB64: string): { valid: boolean; payload?: QRPayload; reason?: string } {
  try {
    const { p, s } = JSON.parse(qrString);
    if (!p || !s) return { valid: false, reason: 'Invalid QR structure' };
    if (p.exp < Math.floor(Date.now() / 1000)) return { valid: false, reason: 'QR Pass expired' };

    const msgBytes = naclUtil.decodeUTF8(JSON.stringify(p));
    const sigBytes = naclUtil.decodeBase64(s);
    const pubKeyBytes = naclUtil.decodeBase64(publicKeyB64);

    const ok = nacl.sign.detached.verify(msgBytes, sigBytes, pubKeyBytes);
    return ok ? { valid: true, payload: p } : { valid: false, reason: 'Forged or invalid signature' };
  } catch {
    return { valid: false, reason: 'Unreadable QR code' };
  }
}
