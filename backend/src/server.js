const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const Database = require('better-sqlite3');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const dbPath = path.join(__dirname, '..', 'pds_local.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

// Generate or persist Ed25519 keypair for tamper-proof 24h QR passes
db.exec(`
  CREATE TABLE IF NOT EXISTS signing_keys (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    public_key_pem TEXT NOT NULL,
    private_key_pem TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shop_sessions_v2 (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    shop_name TEXT NOT NULL,
    village_name TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    dist_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    slot_minutes INTEGER NOT NULL DEFAULT 5,
    status TEXT NOT NULL DEFAULT 'OPEN',
    announcement_en TEXT NOT NULL,
    announcement_kn TEXT NOT NULL,
    current_serving_token INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bookings_v2 (
    booking_id TEXT PRIMARY KEY,
    billing_month TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    card_type TEXT NOT NULL,
    head_name TEXT NOT NULL,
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

let keyRow = db.prepare('SELECT public_key_pem, private_key_pem FROM signing_keys WHERE id = 1').get();
if (!keyRow) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  db.prepare('INSERT INTO signing_keys (id, public_key_pem, private_key_pem) VALUES (1, ?, ?)').run(publicKey, privateKey);
  keyRow = { public_key_pem: publicKey, private_key_pem: privateKey };
}

// Seed an open shop session on first boot so live testing works immediately
const existingSession = db.prepare('SELECT id FROM shop_sessions_v2 WHERE id = 1').get();
if (!existingSession) {
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`
    INSERT INTO shop_sessions_v2 (
      id, shop_name, village_name, billing_month, dist_date, start_time, end_time,
      slot_minutes, status, announcement_en, announcement_kn, current_serving_token, updated_at
    ) VALUES (1, ?, ?, ?, ?, '09:00', '17:00', 5, 'OPEN', ?, ?, 0, ?)
  `).run(
    'FPS #01 - Bangarapet Rural',
    'Bangarapet, Kolar Dist.',
    '2026-12',
    today,
    'Monthly ration stock has arrived! Book your 5-minute auto-slot now to skip the queue.',
    'ಈ ತಿಂಗಳ ಪಡಿತರ ಸರಕು ಬಂದಿದೆ! ಸರತಿ ಸಾಲಿನಲ್ಲಿ ನಿಲ್ಲುವುದನ್ನು ತಪ್ಪಿಸಲು ಈಗಲೇ ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.',
    new Date().toISOString()
  );
}

const DEALER_PIN = process.env.DEALER_PIN || '1234';

function calculateQuota(cardType, memberCount) {
  const count = Math.max(1, Number(memberCount) || 1);
  if (cardType === 'AAY') {
    return { riceKg: 35, ragiKg: 0 };
  }
  if (cardType === 'APL') {
    return { riceKg: count > 1 ? 10 : 5, ragiKg: 0 };
  }
  // BPL standard allocation split across Rice & Ragi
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
  res.json({ publicKey: keyRow.public_key_pem });
});

app.get('/api/queue/status', (req, res) => {
  const month = req.query.month || '2026-12';
  const session = db.prepare('SELECT * FROM shop_sessions_v2 WHERE id = 1').get();
  const stats = db.prepare(`
    SELECT
      COUNT(*) AS totalBooked,
      SUM(CASE WHEN status = 'DISPENSED' THEN 1 ELSE 0 END) AS totalDispensed
    FROM bookings_v2 WHERE billing_month = ?
  `).get(month);

  const recentBookings = db.prepare(`
    SELECT ration_card_no, card_type, head_name, token_number, slot_start, slot_end, status, collected_by, dispensed_at
    FROM bookings_v2
    WHERE billing_month = ?
    ORDER BY token_number ASC
    LIMIT 50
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
  const session = db.prepare('SELECT * FROM shop_sessions_v2 WHERE id = 1').get();
  const booking = db.prepare('SELECT * FROM bookings_v2 WHERE billing_month = ? AND ration_card_no = ?').get(month, rc);
  res.json({ session, booking: booking || null });
});

// Dealer opens queue and sends stock arrival notification
app.post('/api/dealer/open-queue', (req, res) => {
  const { pin, distDate, startTime, endTime, billingMonth, announcementEn, announcementKn } = req.body;
  if (String(pin) !== String(DEALER_PIN)) {
    return res.status(401).json({ error: 'Invalid Dealer PIN (Default demo PIN: 1234)' });
  }

  const month = billingMonth || '2026-12';
  const dDate = distDate || new Date().toISOString().slice(0, 10);
  const sTime = startTime || '09:00';
  const eTime = endTime || '17:00';
  const msgEn = announcementEn || `Ration stock arrived! Distribution on ${dDate} (${sTime} - ${eTime}). Book your 5-min slot now.`;
  const msgKn = announcementKn || `ಪಡಿತರ ಸರಕು ಬಂದಿದೆ! ದಿನಾಂಕ ${dDate} (${sTime} - ${eTime}) ರಂದು ವಿತರಣೆ. ಈಗಲೇ ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.`;

  db.prepare(`
    UPDATE shop_sessions_v2
    SET billing_month = ?, dist_date = ?, start_time = ?, end_time = ?, status = 'OPEN',
        announcement_en = ?, announcement_kn = ?, updated_at = ?
    WHERE id = 1
  `).run(month, dDate, sTime, eTime, msgEn, msgKn, new Date().toISOString());

  const session = db.prepare('SELECT * FROM shop_sessions_v2 WHERE id = 1').get();
  const whatsappMessage = `📢 *Karnataka Smart PDS Alert*\n${msgKn}\n\n${msgEn}\n\n👉 Book your 5-min ration slot here: https://ration.bhoomishakti.in`;

  res.json({ session, whatsappMessage });
});

// Atomic sequential 5-minute auto-queue booking
const bookNextSlotTx = db.transaction((payload) => {
  const { rationCardNo, cardType, headName, memberCount, billingMonth } = payload;
  const rc = rationCardNo.trim().toUpperCase();
  const month = billingMonth || '2026-12';

  const session = db.prepare('SELECT * FROM shop_sessions_v2 WHERE id = 1').get();
  if (!session || session.status !== 'OPEN') {
    throw new Error('Slot booking is currently closed by the Fair Price Shop owner.');
  }

  const existing = db.prepare('SELECT * FROM bookings_v2 WHERE billing_month = ? AND ration_card_no = ?').get(month, rc);
  if (existing) {
    return { alreadyBooked: true, booking: existing, session };
  }

  const maxRow = db.prepare('SELECT COALESCE(MAX(token_number), 0) AS maxTok FROM bookings_v2 WHERE billing_month = ?').get(month);
  const nextToken = maxRow.maxTok + 1;
  const offsetMins = (nextToken - 1) * session.slot_minutes;
  const slotStart = addMinutesToTime(session.start_time, offsetMins);
  const slotEnd = addMinutesToTime(session.start_time, offsetMins + session.slot_minutes);

  const quota = calculateQuota(cardType, memberCount);
  const bookingId = `bk-${month}-${nextToken}-${Date.now()}`;

  db.prepare(`
    INSERT INTO bookings_v2 (
      booking_id, billing_month, ration_card_no, card_type, head_name, member_count,
      rice_kg, ragi_kg, token_number, slot_start, slot_end, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKED', ?)
  `).run(
    bookingId, month, rc, cardType || 'BPL', headName.trim(), Math.max(1, Number(memberCount) || 1),
    quota.riceKg, quota.ragiKg, nextToken, slotStart, slotEnd, new Date().toISOString()
  );

  const booking = db.prepare('SELECT * FROM bookings_v2 WHERE booking_id = ?').get(bookingId);
  return { alreadyBooked: false, booking, session };
});

app.post('/api/queue/book', (req, res) => {
  const { rationCardNo, cardType, headName, memberCount, billingMonth } = req.body;
  if (!rationCardNo || !headName) {
    return res.status(400).json({ error: 'Ration card number and head of family name are required.' });
  }
  try {
    const result = bookNextSlotTx({ rationCardNo, cardType, headName, memberCount, billingMonth });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Issue 24-hour Ed25519-signed QR pass after member selection & face liveness
app.post('/api/auth/issue-qr', (req, res) => {
  const { rationCardNo, memberName, idHash, billingMonth, livenessPassed } = req.body;
  if (!livenessPassed) {
    return res.status(400).json({ error: 'Live face verification is required before generating QR pass.' });
  }
  if (!rationCardNo || !memberName) {
    return res.status(400).json({ error: 'Ration card number and collecting member name are required.' });
  }

  const rc = rationCardNo.trim().toUpperCase();
  const month = billingMonth || '2026-12';
  const booking = db.prepare('SELECT * FROM bookings_v2 WHERE billing_month = ? AND ration_card_no = ?').get(month, rc);

  if (!booking) {
    return res.status(400).json({ error: 'Please book your 5-minute ration slot first before generating the QR pass.' });
  }
  if (booking.status === 'DISPENSED') {
    return res.status(409).json({ error: 'Ration has already been collected for this card this month.' });
  }

  const expiresAt = Date.now() + 24 * 60 * 60 * 1000; // Valid for 24 hours
  const payload = {
    v: 2,
    rc,
    ct: booking.card_type,
    mem: memberName.trim(),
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

// Dealer scans QR pass -> verifies Ed25519 signature, marks dispensed, triggers PhonePe-style confirmation
app.post('/api/dealer/scan-qr', (req, res) => {
  const { pin, qrString } = req.body;
  if (String(pin) !== String(DEALER_PIN)) {
    return res.status(401).json({ error: 'Invalid Dealer PIN.' });
  }
  if (!qrString) {
    return res.status(400).json({ error: 'Empty QR code data.' });
  }

  let parsed;
  try {
    parsed = JSON.parse(qrString);
  } catch {
    return res.status(400).json({ error: 'Invalid QR format. Not a Karnataka Smart PDS pass.' });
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
    return res.status(403).json({ error: 'TAMPER ALERT: Cryptographic signature verification failed!' });
  }

  if (Date.now() > Number(payload.exp)) {
    return res.status(410).json({ error: 'EXPIRED PASS: This 24-hour QR pass has expired. Please re-verify face.' });
  }

  const booking = db.prepare('SELECT * FROM bookings_v2 WHERE billing_month = ? AND ration_card_no = ?').get(payload.mo, payload.rc);
  if (!booking) {
    return res.status(404).json({ error: `No slot booking found for ${payload.rc}.` });
  }

  if (booking.status === 'DISPENSED') {
    return res.status(409).json({
      error: `DUPLICATE BLOCKED: Ration already delivered to ${booking.collected_by || payload.mem} at ${booking.dispensed_at}.`
    });
  }

  const dispensedAt = new Date().toISOString();
  db.prepare(`
    UPDATE bookings_v2
    SET status = 'DISPENSED', collected_by = ?, dispensed_at = ?
    WHERE booking_id = ?
  `).run(payload.mem, dispensedAt, booking.booking_id);

  db.prepare(`
    UPDATE shop_sessions_v2
    SET current_serving_token = CASE WHEN ? > current_serving_token THEN ? ELSE current_serving_token END,
        updated_at = ?
    WHERE id = 1
  `).run(booking.token_number, booking.token_number, dispensedAt);

  const session = db.prepare('SELECT * FROM shop_sessions_v2 WHERE id = 1').get();

  res.json({
    valid: true,
    receipt: {
      receiptId: `RCPT-${booking.token_number}-${Date.now().toString().slice(-5)}`,
      shopName: session.shop_name,
      rationCardNo: booking.ration_card_no,
      cardType: booking.card_type,
      headName: booking.head_name,
      collectedBy: payload.mem,
      tokenNumber: booking.token_number,
      slotTime: `${booking.slot_start} - ${booking.slot_end}`,
      riceKg: booking.rice_kg,
      ragiKg: booking.ragi_kg,
      dispensedAt
    }
  });
});

app.get('/api/dealer/ledger', (req, res) => {
  const month = req.query.month || '2026-12';
  const rows = db.prepare('SELECT * FROM bookings_v2 WHERE billing_month = ? ORDER BY token_number ASC').all(month);
  res.json({ bookings: rows });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Karnataka Smart PDS Online API running on port ${PORT}`);
});