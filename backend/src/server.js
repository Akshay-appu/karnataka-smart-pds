const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const Database = require('better-sqlite3');

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const dbPath = path.join(__dirname, '..', 'pds_local.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS signing_keys (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    public_key_pem TEXT NOT NULL,
    public_key_raw_b64 TEXT NOT NULL,
    private_key_pem TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS owner_credentials (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    owner_name TEXT NOT NULL,
    fps_code TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    biometric_enrolled INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shop_sessions_v3 (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    shop_name TEXT NOT NULL,
    village_name TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    dist_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    slot_minutes INTEGER NOT NULL DEFAULT 5,
    shift_verified_by TEXT,
    shift_verified_at TEXT,
    status TEXT NOT NULL DEFAULT 'LOCKED',
    announcement_en TEXT NOT NULL,
    announcement_kn TEXT NOT NULL,
    current_serving_token INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bookings_v3 (
    booking_id TEXT PRIMARY KEY,
    billing_month TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    card_type TEXT NOT NULL,
    head_name TEXT NOT NULL,
    head_photo TEXT,
    collector_photo TEXT,
    member_count INTEGER NOT NULL DEFAULT 1,
    rice_kg REAL NOT NULL,
    ragi_kg REAL NOT NULL,
    token_number INTEGER NOT NULL,
    slot_start TEXT NOT NULL,
    slot_end TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'BOOKED',
    collected_by TEXT,
    dispensed_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(billing_month, ration_card_no),
    UNIQUE(billing_month, token_number)
  );
`);

// Safe schema migration for existing SQLite databases
try { db.exec('ALTER TABLE bookings_v3 ADD COLUMN head_photo TEXT'); } catch {}
try { db.exec('ALTER TABLE bookings_v3 ADD COLUMN collector_photo TEXT'); } catch {}

function hashPin(pin) {
  return crypto.createHash('sha256').update(`KARNATAKA_PDS_SALT:${String(pin).trim()}`).digest('hex');
}

function sanitizePhoto(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  if (!dataUrl.startsWith('data:image/')) return null;
  // Cap photo payload at ~200 KB to keep API and offline caches fast
  if (dataUrl.length > 260000) return null;
  return dataUrl;
}

let keyRow = db.prepare('SELECT public_key_pem, public_key_raw_b64, private_key_pem FROM signing_keys WHERE id = 1').get();
if (!keyRow) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  const pubObj = crypto.createPublicKey(publicKey);
  const rawDer = pubObj.export({ type: 'spki', format: 'der' });
  const rawB64 = rawDer.subarray(-32).toString('base64');

  db.prepare('INSERT INTO signing_keys (id, public_key_pem, public_key_raw_b64, private_key_pem) VALUES (1, ?, ?, ?)').run(
    publicKey,
    rawB64,
    privateKey
  );
  keyRow = { public_key_pem: publicKey, public_key_raw_b64: rawB64, private_key_pem: privateKey };
}

const existingOwner = db.prepare('SELECT id FROM owner_credentials WHERE id = 1').get();
if (!existingOwner) {
  db.prepare(`
    INSERT INTO owner_credentials (id, owner_name, fps_code, pin_hash, biometric_enrolled, updated_at)
    VALUES (1, 'FPS Licensed Dealer', 'FPS-563114-01', ?, 1, ?)
  `).run(hashPin(process.env.DEALER_PIN || '1234'), new Date().toISOString());
}

const existingSession = db.prepare('SELECT id FROM shop_sessions_v3 WHERE id = 1').get();
if (!existingSession) {
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`
    INSERT INTO shop_sessions_v3 (
      id, shop_name, village_name, billing_month, dist_date, start_time, end_time,
      slot_minutes, status, announcement_en, announcement_kn, current_serving_token, updated_at
    ) VALUES (1, ?, ?, ?, ?, '09:00', '17:00', 5, 'OPEN', ?, ?, 0, ?)
  `).run(
    'FPS #01 - Bangarapet Rural',
    'Bangarapet, Kolar Dist.',
    '2026-12',
    today,
    'Monthly ration stock has arrived. Book your 5-minute slot to skip the queue.',
    'ಈ ತಿಂಗಳ ಪಡಿತರ ಸರಕು ಬಂದಿದೆ. ಸರತಿ ಸಾಲಿನಲ್ಲಿ ನಿಲ್ಲುವುದನ್ನು ತಪ್ಪಿಸಲು ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.',
    new Date().toISOString()
  );
}

function verifyOwnerAuth(pin, biometricVerified) {
  const owner = db.prepare('SELECT * FROM owner_credentials WHERE id = 1').get();
  if (!owner) return false;
  if (hashPin(pin) !== owner.pin_hash) return false;
  if (!biometricVerified) return false;
  return owner;
}

function calculateQuota(cardType, memberCount) {
  const count = Math.max(1, Number(memberCount) || 1);
  if (cardType === 'AAY') return { riceKg: 35, ragiKg: 0 };
  if (cardType === 'APL') return { riceKg: count > 1 ? 10 : 5, ragiKg: 0 };
  return { riceKg: count * 4, ragiKg: count * 1 };
}

function addMinutesToTime(hhmm, minsToAdd) {
  const [h, m] = hhmm.split(':').map(Number);
  const total = h * 60 + m + minsToAdd;
  const outH = Math.floor(total / 60) % 24;
  const outM = total % 60;
  return `${String(outH).padStart(2, '0')}:${String(outM).padStart(2, '0')}`;
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/public-key', (_req, res) => {
  res.json({
    publicKeyPem: keyRow.public_key_pem,
    publicKeyRawBase64: keyRow.public_key_raw_b64
  });
});

app.post('/api/owner/setup', (req, res) => {
  const { currentPin, newPin, ownerName, fpsCode, shopName } = req.body;
  const owner = db.prepare('SELECT * FROM owner_credentials WHERE id = 1').get();
  if (hashPin(currentPin || '1234') !== owner.pin_hash) {
    return res.status(401).json({ error: 'Current PIN is incorrect.' });
  }
  const now = new Date().toISOString();
  const updatedOwnerName = ownerName && String(ownerName).trim() ? String(ownerName).trim() : owner.owner_name;
  const updatedFpsCode = fpsCode && String(fpsCode).trim() ? String(fpsCode).trim() : owner.fps_code;
  const updatedPinHash = newPin && String(newPin).trim().length >= 4 ? hashPin(newPin) : owner.pin_hash;
  db.prepare(`
    UPDATE owner_credentials
    SET owner_name = ?, fps_code = ?, pin_hash = ?, biometric_enrolled = 1, updated_at = ?
    WHERE id = 1
  `).run(updatedOwnerName, updatedFpsCode, updatedPinHash, now);

  if (shopName && String(shopName).trim()) {
    db.prepare(`
      UPDATE shop_sessions_v3
      SET shop_name = ?, updated_at = ?
      WHERE id = 1
    `).run(String(shopName).trim(), now);
  }

  const session = db.prepare('SELECT * FROM shop_sessions_v3 WHERE id = 1').get();
  res.json({
    message: 'Owner security credentials updated.',
    owner: { name: updatedOwnerName, fpsCode: updatedFpsCode },
    session
  });
});

app.post('/api/owner/authenticate-shift', (req, res) => {
  const { pin, biometricVerified, ownerName } = req.body;
  const owner = verifyOwnerAuth(pin, biometricVerified);
  if (!owner) {
    return res.status(401).json({ error: 'Both valid Security PIN and Biometric verification are required.' });
  }

  const now = new Date().toISOString();
  const verifier = ownerName || owner.owner_name;
  db.prepare(`
    UPDATE shop_sessions_v3
    SET shift_verified_by = ?, shift_verified_at = ?, updated_at = ?
    WHERE id = 1
  `).run(verifier, now, now);

  const session = db.prepare('SELECT * FROM shop_sessions_v3 WHERE id = 1').get();
  res.json({ authenticated: true, owner: { name: verifier, fpsCode: owner.fps_code }, session });
});

app.get('/api/queue/status', (req, res) => {
  const month = req.query.month || '2026-12';
  const session = db.prepare('SELECT * FROM shop_sessions_v3 WHERE id = 1').get();
  const stats = db.prepare(`
    SELECT
      COUNT(*) AS totalBooked,
      SUM(CASE WHEN status = 'DISPENSED' THEN 1 ELSE 0 END) AS totalDispensed
    FROM bookings_v3 WHERE billing_month = ?
  `).get(month);

  const recentBookings = db.prepare(`
    SELECT ration_card_no, card_type, head_name, head_photo, collector_photo, member_count, rice_kg, ragi_kg,
           token_number, slot_start, slot_end, status, collected_by, dispensed_at
    FROM bookings_v3
    WHERE billing_month = ?
    ORDER BY token_number ASC
  `).all(month);

  res.json({
    session,
    totalBooked: stats.totalBooked || 0,
    totalDispensed: stats.totalDispensed || 0,
    recentBookings
  });
});

app.get('/api/queue/my-booking/:rationCardNo', (req, res) => {
  const rc = req.params.rationCardNo.trim().toUpperCase();
  const month = req.query.month || '2026-12';
  const session = db.prepare('SELECT * FROM shop_sessions_v3 WHERE id = 1').get();
  const booking = db.prepare('SELECT * FROM bookings_v3 WHERE billing_month = ? AND ration_card_no = ?').get(month, rc);
  res.json({ session, booking: booking || null });
});

app.post('/api/dealer/open-queue', (req, res) => {
  const { pin, biometricVerified, distDate, startTime, endTime, billingMonth } = req.body;
  const owner = verifyOwnerAuth(pin, biometricVerified);
  if (!owner) {
    return res.status(401).json({ error: 'Owner PIN + Biometric verification required to open distribution.' });
  }

  const month = billingMonth || '2026-12';
  const dDate = distDate || new Date().toISOString().slice(0, 10);
  const sTime = startTime || '09:00';
  const eTime = endTime || '17:00';
  const msgEn = `Stock arrived! Distribution on ${dDate} (${sTime} - ${eTime}). Book your 5-min slot now.`;
  const msgKn = `ಪಡಿತರ ಸರಕು ಬಂದಿದೆ! ದಿನಾಂಕ ${dDate} (${sTime} - ${eTime}) ರಂದು ವಿತರಣೆ. ಈಗಲೇ ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.`;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE shop_sessions_v3
    SET billing_month = ?, dist_date = ?, start_time = ?, end_time = ?, status = 'OPEN',
        shift_verified_by = ?, shift_verified_at = ?,
        announcement_en = ?, announcement_kn = ?, updated_at = ?
    WHERE id = 1
  `).run(month, dDate, sTime, eTime, owner.owner_name, now, msgEn, msgKn, now);

  const session = db.prepare('SELECT * FROM shop_sessions_v3 WHERE id = 1').get();
  const whatsappMessage = `Karnataka Smart PDS Alert\n${msgKn}\n\n${msgEn}\n\nBook your 5-min ration slot: https://ration.bhoomishakti.in`;

  res.json({ session, whatsappMessage });
});

const bookNextSlotTx = db.transaction((payload) => {
  const { rationCardNo, cardType, headName, headPhoto, memberCount, billingMonth } = payload;
  const rc = rationCardNo.trim().toUpperCase();
  const month = billingMonth || '2026-12';
  const safePhoto = sanitizePhoto(headPhoto);

  const session = db.prepare('SELECT * FROM shop_sessions_v3 WHERE id = 1').get();
  if (!session || session.status !== 'OPEN') {
    throw new Error('Slot booking is not open yet. Wait for the Fair Price Shop owner to verify shift & open queue.');
  }

  const existing = db.prepare('SELECT * FROM bookings_v3 WHERE billing_month = ? AND ration_card_no = ?').get(month, rc);
  if (existing) {
    if (safePhoto && !existing.head_photo) {
      db.prepare('UPDATE bookings_v3 SET head_photo = ? WHERE booking_id = ?').run(safePhoto, existing.booking_id);
      existing.head_photo = safePhoto;
    }
    return { alreadyBooked: true, booking: existing, session };
  }

  const maxRow = db.prepare('SELECT COALESCE(MAX(token_number), 0) AS maxTok FROM bookings_v3 WHERE billing_month = ?').get(month);
  const nextToken = maxRow.maxTok + 1;
  const offsetMins = (nextToken - 1) * session.slot_minutes;
  const slotStart = addMinutesToTime(session.start_time, offsetMins);
  const slotEnd = addMinutesToTime(session.start_time, offsetMins + session.slot_minutes);

  const quota = calculateQuota(cardType, memberCount);
  const bookingId = `bk-${month}-${nextToken}-${Date.now()}`;

  db.prepare(`
    INSERT INTO bookings_v3 (
      booking_id, billing_month, ration_card_no, card_type, head_name, head_photo, member_count,
      rice_kg, ragi_kg, token_number, slot_start, slot_end, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKED', ?)
  `).run(
    bookingId, month, rc, cardType || 'BPL', headName.trim(), safePhoto, Math.max(1, Number(memberCount) || 1),
    quota.riceKg, quota.ragiKg, nextToken, slotStart, slotEnd, new Date().toISOString()
  );

  const booking = db.prepare('SELECT * FROM bookings_v3 WHERE booking_id = ?').get(bookingId);
  return { alreadyBooked: false, booking, session };
});

app.post('/api/queue/book', (req, res) => {
  const { rationCardNo, cardType, headName, headPhoto, memberCount, billingMonth } = req.body;
  if (!rationCardNo || !headName) {
    return res.status(400).json({ error: 'Ration card number and head of family name are required.' });
  }
  try {
    const result = bookNextSlotTx({ rationCardNo, cardType, headName, headPhoto, memberCount, billingMonth });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Sync updated profile photo to an existing monthly booking
app.post('/api/queue/update-photo', (req, res) => {
  const { rationCardNo, billingMonth, headPhoto } = req.body;
  const safePhoto = sanitizePhoto(headPhoto);
  if (!rationCardNo || !safePhoto) {
    return res.status(400).json({ error: 'Valid ration card number and image data required.' });
  }
  const rc = String(rationCardNo).trim().toUpperCase();
  const month = billingMonth || '2026-12';
  db.prepare('UPDATE bookings_v3 SET head_photo = ? WHERE billing_month = ? AND ration_card_no = ?').run(safePhoto, month, rc);
  res.json({ updated: true });
});

app.post('/api/auth/issue-qr', (req, res) => {
  const { rationCardNo, memberName, idHash, collectorPhoto, billingMonth, livenessPassed } = req.body;
  if (!livenessPassed) {
    return res.status(400).json({ error: 'Live face verification is required before generating QR pass.' });
  }
  const rc = String(rationCardNo || '').trim().toUpperCase();
  const month = billingMonth || '2026-12';
  const booking = db.prepare('SELECT * FROM bookings_v3 WHERE billing_month = ? AND ration_card_no = ?').get(month, rc);

  if (!booking) {
    return res.status(400).json({ error: 'Book your 5-minute ration slot first before generating QR pass.' });
  }
  if (booking.status === 'DISPENSED') {
    return res.status(409).json({ error: 'Ration has already been collected for this card this month.' });
  }

  if (Object.prototype.hasOwnProperty.call(req.body, 'collectorPhoto')) {
    const safeCollectorPhoto = sanitizePhoto(collectorPhoto);
    db.prepare('UPDATE bookings_v3 SET collector_photo = ? WHERE booking_id = ?').run(safeCollectorPhoto, booking.booking_id);
  }

  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  const payload = {
    v: 3,
    rc,
    ct: booking.card_type,
    mem: String(memberName || booking.head_name).trim(),
    idh: String(idHash || '').slice(0, 12),
    mo: month,
    tok: booking.token_number,
    slot: `${booking.slot_start}-${booking.slot_end}`,
    q: { rice: booking.rice_kg, ragi: booking.ragi_kg },
    exp: expiresAt
  };

  const payloadStr = JSON.stringify(payload);
  const sig = crypto.sign(null, Buffer.from(payloadStr), keyRow.private_key_pem).toString('base64');

  res.json({
    qrString: JSON.stringify({ payload, sig }),
    expiresAt: new Date(expiresAt).toISOString(),
    booking
  });
});

app.post('/api/dealer/scan-qr', (req, res) => {
  const { pin, biometricVerified, qrString } = req.body;
  const owner = verifyOwnerAuth(pin, biometricVerified);
  if (!owner) {
    return res.status(401).json({ error: 'Owner PIN + Biometric shift unlock required to scan passes.' });
  }

  let parsed;
  try {
    parsed = JSON.parse(qrString);
  } catch {
    return res.status(400).json({ error: 'Invalid QR code format.' });
  }

  const { payload, sig } = parsed;
  if (!payload || !sig) {
    return res.status(400).json({ error: 'Malformed QR pass signature.' });
  }

  const isValidSig = crypto.verify(
    null,
    Buffer.from(JSON.stringify(payload)),
    keyRow.public_key_pem,
    Buffer.from(sig, 'base64')
  );

  if (!isValidSig) {
    return res.status(403).json({ error: 'Cryptographic signature verification failed.' });
  }

  if (Date.now() > Number(payload.exp)) {
    return res.status(410).json({ error: 'This 24-hour QR pass has expired. Please re-verify face.' });
  }

  const booking = db.prepare('SELECT * FROM bookings_v3 WHERE billing_month = ? AND ration_card_no = ?').get(payload.mo, payload.rc);
  if (!booking) {
    return res.status(404).json({ error: `No slot booking found for ${payload.rc}.` });
  }

  if (booking.status === 'DISPENSED') {
    return res.status(409).json({
      error: `Duplicate blocked: Ration already delivered to ${booking.collected_by || payload.mem}.`
    });
  }

  const dispensedAt = new Date().toISOString();
  db.prepare(`
    UPDATE bookings_v3
    SET status = 'DISPENSED', collected_by = ?, dispensed_at = ?
    WHERE booking_id = ?
  `).run(payload.mem, dispensedAt, booking.booking_id);

  db.prepare(`
    UPDATE shop_sessions_v3
    SET current_serving_token = CASE WHEN ? > current_serving_token THEN ? ELSE current_serving_token END,
        updated_at = ?
    WHERE id = 1
  `).run(booking.token_number, booking.token_number, dispensedAt);

  const session = db.prepare('SELECT * FROM shop_sessions_v3 WHERE id = 1').get();

  res.json({
    valid: true,
    receipt: {
      receiptId: `RCPT-${booking.token_number}-${Date.now().toString().slice(-5)}`,
      shopName: session.shop_name,
      rationCardNo: booking.ration_card_no,
      cardType: booking.card_type,
      headName: booking.head_name,
      collectedBy: payload.mem,
      photo: booking.collector_photo || booking.head_photo || null,
      tokenNumber: booking.token_number,
      slotTime: `${booking.slot_start} - ${booking.slot_end}`,
      riceKg: booking.rice_kg,
      ragiKg: booking.ragi_kg,
      dispensedAt
    }
  });
});

app.post('/api/dealer/sync-offline', (req, res) => {
  const { pin, biometricVerified, records } = req.body;
  const owner = verifyOwnerAuth(pin, biometricVerified);
  if (!owner) return res.status(401).json({ error: 'Owner authentication required.' });

  let synced = 0;
  for (const rec of records || []) {
    try {
      const parsed = JSON.parse(rec.qrString);
      const ok = crypto.verify(
        null,
        Buffer.from(JSON.stringify(parsed.payload)),
        keyRow.public_key_pem,
        Buffer.from(parsed.sig, 'base64')
      );
      if (!ok) continue;

      const info = db.prepare(`
        UPDATE bookings_v3
        SET status = 'DISPENSED', collected_by = ?, dispensed_at = ?
        WHERE billing_month = ? AND ration_card_no = ? AND status != 'DISPENSED'
      `).run(parsed.payload.mem, rec.dispensedAt || new Date().toISOString(), parsed.payload.mo, parsed.payload.rc);
      if (info.changes > 0) synced += 1;
    } catch {}
  }

  res.json({ synced });
});

app.get('/api/dealer/ledger', (req, res) => {
  const month = req.query.month || '2026-12';
  const rows = db.prepare(`
    SELECT booking_id, billing_month, ration_card_no, card_type, head_name, member_count,
           rice_kg, ragi_kg, token_number, slot_start, slot_end, status, collected_by, dispensed_at
    FROM bookings_v3 WHERE billing_month = ? ORDER BY token_number ASC
  `).all(month);
  res.json({ bookings: rows });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Karnataka Smart PDS Hybrid API running on port ${PORT}`);
});