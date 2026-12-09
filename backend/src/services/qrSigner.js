const nacl = require('tweetnacl');
const naclUtil = require('tweetnacl-util');

const keyPair = nacl.sign.keyPair();
const PUBLIC_KEY_B64 = naclUtil.encodeBase64(keyPair.publicKey);
const SECRET_KEY = keyPair.secretKey;

function generateOfflineQRToken({ rationCardNo, shopId, memberId, billingMonth, quota }) {
  const payload = {
    rc: rationCardNo,
    shop: shopId,
    mem: memberId,
    mo: billingMonth,
    q: quota,
    exp: Math.floor(Date.now() / 1000) + 24 * 60 * 60
  };

  const messageBytes = naclUtil.decodeUTF8(JSON.stringify(payload));
  const signatureBytes = nacl.sign.detached(messageBytes, SECRET_KEY);

  return {
    qrString: JSON.stringify({
      p: payload,
      s: naclUtil.encodeBase64(signatureBytes)
    }),
    expiresAt: new Date(payload.exp * 1000).toISOString()
  };
}

function verifyOfflineQRToken(qrString, publicKeyB64 = PUBLIC_KEY_B64) {
  try {
    const { p, s } = JSON.parse(qrString);
    if (p.exp < Math.floor(Date.now() / 1000)) {
      return { valid: false, reason: 'QR Token expired' };
    }

    const messageBytes = naclUtil.decodeUTF8(JSON.stringify(p));
    const signatureBytes = naclUtil.decodeBase64(s);
    const pubKeyBytes = naclUtil.decodeBase64(publicKeyB64);

    const isValid = nacl.sign.detached.verify(messageBytes, signatureBytes, pubKeyBytes);
    return isValid ? { valid: true, payload: p } : { valid: false, reason: 'Invalid signature' };
  } catch (err) {
    return { valid: false, reason: 'Malformed QR payload' };
  }
}

module.exports = { PUBLIC_KEY_B64, generateOfflineQRToken, verifyOfflineQRToken };
