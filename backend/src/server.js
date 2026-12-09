const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const DEFAULT_SHOP_ID = 'FPS-563114-01';
const INSPECTOR_PIN = String(process.env.INSPECTOR_PIN || '9999').trim();

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'pds_local.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS signing_keys (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    public_key_pem TEXT NOT NULL,
    public_key_raw_b64 TEXT NOT NULL,
    private_key_pem TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shops_v4 (
    shop_id TEXT PRIMARY KEY,
    shop_name TEXT NOT NULL,
    village_name TEXT NOT NULL,
    taluk_name TEXT NOT NULL DEFAULT 'Bangarapet',
    owner_name TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    biometric_enrolled INTEGER NOT NULL DEFAULT 1,
    billing_month TEXT NOT NULL,
    dist_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    slot_minutes INTEGER NOT NULL DEFAULT 5,
    commodity_mode TEXT NOT NULL DEFAULT 'RICE_AND_RAGI',
    rice_stock_total_kg REAL NOT NULL DEFAULT 500,
    rice_stock_remaining_kg REAL NOT NULL DEFAULT 500,
    ragi_stock_total_kg REAL NOT NULL DEFAULT 150,
    ragi_stock_remaining_kg REAL NOT NULL DEFAULT 150,
    shift_verified_by TEXT,
    shift_verified_at TEXT,
    status TEXT NOT NULL DEFAULT 'OPEN',
    announcement_en TEXT NOT NULL,
    announcement_kn TEXT NOT NULL,
    current_serving_token INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bookings_v4 (
    booking_id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL DEFAULT 'FPS-563114-01',
    billing_month TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    card_type TEXT NOT NULL,
    head_name TEXT NOT NULL,
    head_photo TEXT,
    collector_photo TEXT,
    is_proxy INTEGER NOT NULL DEFAULT 0,
    proxy_name TEXT,
    proxy_photo TEXT,
    reschedule_count INTEGER NOT NULL DEFAULT 0,
    dealer_verified INTEGER NOT NULL DEFAULT 0,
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
    UNIQUE(shop_id, billing_month, ration_card_no),
    UNIQUE(shop_id, billing_month, token_number)
  );

  CREATE TABLE IF NOT EXISTS feedback_v4 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shop_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    rating_type TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(shop_id, billing_month, ration_card_no)
  );
`);

// Safe schema migration guards for incremental upgrades
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN dealer_verified INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN is_proxy INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN proxy_name TEXT'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN proxy_photo TEXT'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN reschedule_count INTEGER NOT NULL DEFAULT 0'); } catch {}

function hashPin(pin) {
  return crypto.createHash('sha256').update(`KARNATAKA_PDS_SALT:${String(pin).trim()}`).digest('hex');
}

function sanitizePhoto(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  if (!dataUrl.startsWith('data:image/')) return null;
  if (dataUrl.length > 260000) return null;
  return dataUrl;
}

function sanitizeShop(shopRow) {
  if (!shopRow) return null;
  const { pin_hash, ...safe } = shopRow;
  return safe;
}

function resolveShopId(req) {
  const raw = (req.body && req.body.shopId) || (req.query && req.query.shopId) || DEFAULT_SHOP_ID;
  const cleaned = String(raw || DEFAULT_SHOP_ID).trim().toUpperCase();
  return cleaned || DEFAULT_SHOP_ID;
}

// Persistent Ed25519 signing keypair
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

// Seed 3 realistic Karnataka Fair Price Shops on first boot
const shopCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM shops_v4').get();
if (!shopCountRow || shopCountRow.cnt === 0) {
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  const defaultPinHash = hashPin(process.env.DEALER_PIN || '1234');
  const defaultEn = 'Monthly ration stock has arrived (Both Rice and Ragi). Book your 5-minute slot to skip the queue.';
  const defaultKn = 'ಈ ತಿಂಗಳ ಪಡಿತರ ಸರಕು ಬಂದಿದೆ (ಅಕ್ಕಿ ಮತ್ತು ರಾಗಿ ಎರಡೂ ಲಭ್ಯ). ಸರತಿ ಸಾಲಿನಲ್ಲಿ ನಿಲ್ಲುವುದನ್ನು ತಪ್ಪಿಸಲು ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.';

  const seedShops = [
    {
      shop_id: 'FPS-563114-01',
      shop_name: 'FPS #01 - Bangarapet Rural',
      village_name: 'Bangarapet, Kolar Dist.',
      taluk_name: 'Bangarapet',
      owner_name: 'FPS Licensed Dealer #01',
      rice_total: 500,
      ragi_total: 150
    },
    {
      shop_id: 'FPS-563114-02',
      shop_name: 'FPS #02 - K.G.F Robertsonpet',
      village_name: 'K.G.F, Kolar Dist.',
      taluk_name: 'Bangarapet',
      owner_name: 'FPS Licensed Dealer #02',
      rice_total: 600,
      ragi_total: 180
    },
    {
      shop_id: 'FPS-563101-03',
      shop_name: 'FPS #03 - Kolar Town Central',
      village_name: 'Kolar, Kolar Dist.',
      taluk_name: 'Kolar',
      owner_name: 'FPS Licensed Dealer #03',
      rice_total: 750,
      ragi_total: 200
    }
  ];

  const insertShop = db.prepare(`
    INSERT INTO shops_v4 (
      shop_id, shop_name, village_name, taluk_name, owner_name, pin_hash, biometric_enrolled,
      billing_month, dist_date, start_time, end_time, slot_minutes, commodity_mode,
      rice_stock_total_kg, rice_stock_remaining_kg, ragi_stock_total_kg, ragi_stock_remaining_kg,
      status, announcement_en, announcement_kn, current_serving_token, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, '2026-12', ?, '09:00', '17:00', 5, 'RICE_AND_RAGI', ?, ?, ?, ?, 'OPEN', ?, ?, 0, ?)
  `);

  for (const s of seedShops) {
    insertShop.run(
      s.shop_id,
      s.shop_name,
      s.village_name,
      s.taluk_name,
      s.owner_name,
      defaultPinHash,
      today,
      s.rice_total,
      s.rice_total,
      s.ragi_total,
      s.ragi_total,
      defaultEn,
      defaultKn,
      now
    );
  }
}

function getShopRow(shopId) {
  return db.prepare('SELECT * FROM shops_v4 WHERE shop_id = ?').get(shopId);
}

function verifyOwnerAuth(shopId, pin, biometricVerified) {
  const shop = getShopRow(shopId);
  if (!shop) return false;
  if (hashPin(pin) !== shop.pin_hash) return false;
  if (!biometricVerified) return false;
  return shop;
}

function verifyInspectorPin(pin) {
  return String(pin || '').trim() === INSPECTOR_PIN;
}

function calculateQuota(cardType, memberCount, commodityMode = 'RICE_AND_RAGI') {
  const count = Math.max(1, Number(memberCount) || 1);
  const mode = commodityMode === 'RICE_ONLY' ? 'RICE_ONLY' : 'RICE_AND_RAGI';

  if (mode === 'RICE_ONLY') {
    if (cardType === 'AAY') return { riceKg: 35, ragiKg: 0 };
    if (cardType === 'APL') return { riceKg: count > 1 ? 10 : 5, ragiKg: 0 };
    return { riceKg: count * 5, ragiKg: 0 };
  }

  if (cardType === 'AAY') return { riceKg: 25, ragiKg: 10 };
  if (cardType === 'APL') return { riceKg: count > 1 ? 8 : 4, ragiKg: count > 1 ? 2 : 1 };
  return { riceKg: count * 4, ragiKg: count * 1 };
}

function getTransparencySummary(shopId, month) {
  const row = db.prepare(`
    SELECT
      COUNT(*) AS totalRatings,
      SUM(CASE WHEN rating_type = 'EXACT_WEIGHT' THEN 1 ELSE 0 END) AS exactWeightCount,
      SUM(CASE WHEN rating_type = 'LESS_WEIGHT' THEN 1 ELSE 0 END) AS lessWeightCount,
      SUM(CASE WHEN rating_type = 'EXTRA_MONEY' THEN 1 ELSE 0 END) AS extraMoneyCount
    FROM feedback_v4
    WHERE shop_id = ? AND billing_month = ?
  `).get(shopId, month);

  const totalRatings = row.totalRatings || 0;
  const exactWeightCount = row.exactWeightCount || 0;
  const lessWeightCount = row.lessWeightCount || 0;
  const extraMoneyCount = row.extraMoneyCount || 0;
  const scorePercent = totalRatings > 0 ? Math.round((exactWeightCount / totalRatings) * 100) : 100;

  return {
    totalRatings,
    exactWeightCount,
    lessWeightCount,
    extraMoneyCount,
    scorePercent
  };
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

// Track A: List all registered Fair Price Shops (public fields only, no pin_hash)
app.get('/api/shops', (_req, res) => {
  const rows = db.prepare(`
    SELECT shop_id, shop_name, village_name, taluk_name, owner_name, status, commodity_mode,
           shift_verified_by, shift_verified_at, current_serving_token,
           rice_stock_total_kg, rice_stock_remaining_kg, ragi_stock_total_kg, ragi_stock_remaining_kg
    FROM shops_v4
    ORDER BY shop_id ASC
  `).all();
  res.json({ shops: rows });
});

// Track A: Register a new Fair Price Shop
app.post('/api/shops/register', (req, res) => {
  const { shopId, shopName, villageName, talukName, ownerName, pin } = req.body;
  const cleanId = String(shopId || '').trim().toUpperCase();
  const cleanName = String(shopName || '').trim();
  const cleanVillage = String(villageName || '').trim();
  const cleanTaluk = String(talukName || 'Bangarapet').trim() || 'Bangarapet';
  const cleanOwner = String(ownerName || 'FPS Licensed Dealer').trim() || 'FPS Licensed Dealer';
  const cleanPin = String(pin || '').trim();

  if (!cleanId || cleanId.length < 4) {
    return res.status(400).json({ error: 'Valid FPS Code (at least 4 characters) is required.' });
  }
  if (!cleanName || !cleanVillage) {
    return res.status(400).json({ error: 'Shop Name and Village / Town Name are required.' });
  }
  if (cleanPin.length < 4) {
    return res.status(400).json({ error: 'Owner Security PIN must be at least 4 digits.' });
  }

  const existing = getShopRow(cleanId);
  if (existing) {
    return res.status(409).json({ error: `Fair Price Shop ${cleanId} is already registered.` });
  }

  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  const msgEn = 'Monthly ration stock has arrived (Both Rice and Ragi). Book your 5-minute slot to skip the queue.';
  const msgKn = 'ಈ ತಿಂಗಳ ಪಡಿತರ ಸರಕು ಬಂದಿದೆ (ಅಕ್ಕಿ ಮತ್ತು ರಾಗಿ ಎರಡೂ ಲಭ್ಯ). ಸರತಿ ಸಾಲಿನಲ್ಲಿ ನಿಲ್ಲುವುದನ್ನು ತಪ್ಪಿಸಲು ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.';

  db.prepare(`
    INSERT INTO shops_v4 (
      shop_id, shop_name, village_name, taluk_name, owner_name, pin_hash, biometric_enrolled,
      billing_month, dist_date, start_time, end_time, slot_minutes, commodity_mode,
      rice_stock_total_kg, rice_stock_remaining_kg, ragi_stock_total_kg, ragi_stock_remaining_kg,
      status, announcement_en, announcement_kn, current_serving_token, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, '2026-12', ?, '09:00', '17:00', 5, 'RICE_AND_RAGI', 500, 500, 150, 150, 'OPEN', ?, ?, 0, ?)
  `).run(cleanId, cleanName, cleanVillage, cleanTaluk, cleanOwner, hashPin(cleanPin), today, msgEn, msgKn, now);

  const created = sanitizeShop(getShopRow(cleanId));
  res.status(201).json({ message: `Fair Price Shop ${cleanId} registered successfully.`, shop: created });
});

// Track A: Taluk Food Inspector Portal Overview
app.post('/api/inspector/overview', (req, res) => {
  const { inspectorPin, billingMonth } = req.body;
  if (!verifyInspectorPin(inspectorPin)) {
    return res.status(401).json({ error: 'Invalid Taluk Food Inspector Access PIN.' });
  }

  const month = billingMonth || '2026-12';
  const todayStr = new Date().toISOString().slice(0, 10);
  const allShops = db.prepare('SELECT * FROM shops_v4 ORDER BY shop_id ASC').all();

  let shiftsVerifiedToday = 0;
  let totalBooked = 0;
  let totalDispensed = 0;
  let totalRiceDispensedKg = 0;
  let totalRagiDispensedKg = 0;
  let aggRatings = 0;
  let aggExact = 0;
  let totalAlerts = 0;

  const shopsOverview = allShops.map((shopRow) => {
    const shop = sanitizeShop(shopRow);
    const stats = db.prepare(`
      SELECT
        COUNT(*) AS bookedCount,
        SUM(CASE WHEN status = 'DISPENSED' THEN 1 ELSE 0 END) AS dispensedCount,
        COALESCE(SUM(CASE WHEN status = 'DISPENSED' THEN rice_kg ELSE 0 END), 0) AS riceDispensedKg,
        COALESCE(SUM(CASE WHEN status = 'DISPENSED' THEN ragi_kg ELSE 0 END), 0) AS ragiDispensedKg
      FROM bookings_v4
      WHERE shop_id = ? AND billing_month = ?
    `).get(shop.shop_id, month);

    const transparency = getTransparencySummary(shop.shop_id, month);

    const bookedCount = stats.bookedCount || 0;
    const dispensedCount = stats.dispensedCount || 0;
    const riceDispensedKg = Number(stats.riceDispensedKg || 0);
    const ragiDispensedKg = Number(stats.ragiDispensedKg || 0);

    if (shop.shift_verified_at && String(shop.shift_verified_at).startsWith(todayStr)) {
      shiftsVerifiedToday += 1;
    }

    totalBooked += bookedCount;
    totalDispensed += dispensedCount;
    totalRiceDispensedKg += riceDispensedKg;
    totalRagiDispensedKg += ragiDispensedKg;
    aggRatings += transparency.totalRatings;
    aggExact += transparency.exactWeightCount;

    const anomalies = [];
    if (transparency.lessWeightCount > 0) {
      anomalies.push(`Weight Shortage Reports (${transparency.lessWeightCount})`);
    }
    if (transparency.extraMoneyCount > 0) {
      anomalies.push(`Extra Money Reports (${transparency.extraMoneyCount})`);
    }
    const riceRatio = shop.rice_stock_total_kg > 0 ? shop.rice_stock_remaining_kg / shop.rice_stock_total_kg : 1;
    if (riceRatio < 0.15) {
      anomalies.push('Critical Low Rice Stock (<15%)');
    }
    if (shop.commodity_mode === 'RICE_AND_RAGI' && shop.ragi_stock_total_kg > 0) {
      const ragiRatio = shop.ragi_stock_remaining_kg / shop.ragi_stock_total_kg;
      if (ragiRatio < 0.15) {
        anomalies.push('Critical Low Ragi Stock (<15%)');
      }
    }
    if (anomalies.length > 0) totalAlerts += anomalies.length;

    return {
      ...shop,
      bookedCount,
      dispensedCount,
      riceDispensedKg,
      ragiDispensedKg,
      transparency,
      anomalies
    };
  });

  const overallTransparencyPercent = aggRatings > 0 ? Math.round((aggExact / aggRatings) * 100) : 100;

  res.json({
    billingMonth: month,
    kpis: {
      totalShops: allShops.length,
      shiftsVerifiedToday,
      totalBooked,
      totalDispensed,
      totalRiceDispensedKg,
      totalRagiDispensedKg,
      overallTransparencyPercent,
      totalAlerts
    },
    shops: shopsOverview
  });
});

// Track A: Multi-Shop Audit Ledger for Taluk Food Inspector CSV Export
app.post('/api/inspector/audit-ledger', (req, res) => {
  const { inspectorPin, billingMonth } = req.body;
  if (!verifyInspectorPin(inspectorPin)) {
    return res.status(401).json({ error: 'Invalid Taluk Food Inspector Access PIN.' });
  }
  const month = billingMonth || '2026-12';
  const rows = db.prepare(`
    SELECT b.booking_id, b.shop_id, s.shop_name, s.village_name, s.taluk_name,
           b.billing_month, b.ration_card_no, b.card_type, b.head_name, b.member_count,
           b.rice_kg, b.ragi_kg, b.token_number, b.slot_start, b.slot_end,
           b.status, b.dealer_verified, b.is_proxy, b.proxy_name, b.collected_by, b.dispensed_at
    FROM bookings_v4 b
    LEFT JOIN shops_v4 s ON s.shop_id = b.shop_id
    WHERE b.billing_month = ?
    ORDER BY b.shop_id ASC, b.token_number ASC
  `).all(month);

  res.json({ bookings: rows });
});

app.post('/api/owner/setup', (req, res) => {
  const { currentPin, newPin, ownerName, fpsCode, shopName } = req.body;
  const shopId = resolveShopId(req);
  const shop = getShopRow(shopId);
  if (!shop) {
    return res.status(404).json({ error: `Fair Price Shop ${shopId} not found.` });
  }
  if (hashPin(currentPin || '1234') !== shop.pin_hash) {
    return res.status(401).json({ error: 'Current PIN is incorrect.' });
  }

  const now = new Date().toISOString();
  const updatedOwnerName = ownerName && String(ownerName).trim() ? String(ownerName).trim() : shop.owner_name;
  const updatedShopName = shopName && String(shopName).trim() ? String(shopName).trim() : shop.shop_name;
  const updatedPinHash = newPin && String(newPin).trim().length >= 4 ? hashPin(newPin) : shop.pin_hash;

  db.prepare(`
    UPDATE shops_v4
    SET owner_name = ?, shop_name = ?, pin_hash = ?, biometric_enrolled = 1, updated_at = ?
    WHERE shop_id = ?
  `).run(updatedOwnerName, updatedShopName, updatedPinHash, now, shopId);

  const updatedSession = sanitizeShop(getShopRow(shopId));
  res.json({
    message: 'Owner security credentials updated.',
    owner: { name: updatedOwnerName, fpsCode: fpsCode ? String(fpsCode).trim().toUpperCase() : shopId },
    session: updatedSession
  });
});

app.post('/api/owner/authenticate-shift', (req, res) => {
  const { pin, biometricVerified, ownerName } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Both valid Security PIN and Biometric verification are required for this shop.' });
  }

  const now = new Date().toISOString();
  const verifier = ownerName && String(ownerName).trim() ? String(ownerName).trim() : shop.owner_name;
  db.prepare(`
    UPDATE shops_v4
    SET shift_verified_by = ?, shift_verified_at = ?, updated_at = ?
    WHERE shop_id = ?
  `).run(verifier, now, now, shopId);

  const session = sanitizeShop(getShopRow(shopId));
  res.json({ authenticated: true, owner: { name: verifier, fpsCode: shopId }, session });
});

app.get('/api/queue/status', (req, res) => {
  const shopId = resolveShopId(req);
  const month = req.query.month || '2026-12';
  const session = sanitizeShop(getShopRow(shopId));
  if (!session) {
    return res.status(404).json({ error: `Fair Price Shop ${shopId} not found.` });
  }

  const stats = db.prepare(`
    SELECT
      COUNT(*) AS totalBooked,
      SUM(CASE WHEN status = 'DISPENSED' THEN 1 ELSE 0 END) AS totalDispensed
    FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ?
  `).get(shopId, month);

  const recentBookings = db.prepare(`
    SELECT shop_id, ration_card_no, card_type, head_name, head_photo, collector_photo,
           is_proxy, proxy_name, proxy_photo, reschedule_count, dealer_verified,
           member_count, rice_kg, ragi_kg,
           token_number, slot_start, slot_end, status, collected_by, dispensed_at
    FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ?
    ORDER BY token_number ASC
  `).all(shopId, month);

  const transparencySummary = getTransparencySummary(shopId, month);

  res.json({
    session,
    totalBooked: stats.totalBooked || 0,
    totalDispensed: stats.totalDispensed || 0,
    recentBookings,
    transparencySummary
  });
});

app.get('/api/queue/my-booking/:rationCardNo', (req, res) => {
  const shopId = resolveShopId(req);
  const rc = req.params.rationCardNo.trim().toUpperCase();
  const month = req.query.month || '2026-12';
  const session = sanitizeShop(getShopRow(shopId));
  const booking = db.prepare('SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  const myFeedback = db.prepare('SELECT * FROM feedback_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  res.json({ session, booking: booking || null, myFeedback: myFeedback || null });
});

app.post('/api/dealer/open-queue', (req, res) => {
  const { pin, biometricVerified, distDate, startTime, endTime, billingMonth, commodityMode, riceStockKg, ragiStockKg } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Owner PIN + Biometric verification required to open distribution.' });
  }

  const month = billingMonth || '2026-12';
  const dDate = distDate || new Date().toISOString().slice(0, 10);
  const sTime = startTime || '09:00';
  const eTime = endTime || '17:00';
  const mode = commodityMode === 'RICE_ONLY' ? 'RICE_ONLY' : 'RICE_AND_RAGI';
  const riceTotal = Math.max(0, Number(riceStockKg) > 0 ? Number(riceStockKg) : 500);
  const ragiTotal = mode === 'RICE_ONLY' ? 0 : Math.max(0, Number(ragiStockKg) > 0 ? Number(ragiStockKg) : 150);

  const msgEn =
    mode === 'RICE_ONLY'
      ? `Stock arrived (Rice Only this month — ${riceTotal} kg Rice available). Distribution on ${dDate} (${sTime} - ${eTime}). Book your 5-min slot now.`
      : `Stock arrived (Both Rice and Ragi this month — ${riceTotal} kg Rice, ${ragiTotal} kg Ragi). Distribution on ${dDate} (${sTime} - ${eTime}). Book your 5-min slot now.`;
  const msgKn =
    mode === 'RICE_ONLY'
      ? `ಪಡಿತರ ಸರಕು ಬಂದಿದೆ (ಈ ತಿಂಗಳು ಅಕ್ಕಿ ಮಾತ್ರ — ${riceTotal} ಕೆಜಿ ಅಕ್ಕಿ ಲಭ್ಯವಿದೆ). ದಿನಾಂಕ ${dDate} (${sTime} - ${eTime}) ರಂದು ವಿತರಣೆ. ಈಗಲೇ ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.`
      : `ಪಡಿತರ ಸರಕು ಬಂದಿದೆ (ಈ ತಿಂಗಳು ಅಕ್ಕಿ ಮತ್ತು ರಾಗಿ ಎರಡೂ ಲಭ್ಯ — ${riceTotal} ಕೆಜಿ ಅಕ್ಕಿ, ${ragiTotal} ಕೆಜಿ ರಾಗಿ). ದಿನಾಂಕ ${dDate} (${sTime} - ${eTime}) ರಂದು ವಿತರಣೆ. ಈಗಲೇ ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.`;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE shops_v4
    SET billing_month = ?, dist_date = ?, start_time = ?, end_time = ?, status = 'OPEN',
        commodity_mode = ?, rice_stock_total_kg = ?, rice_stock_remaining_kg = ?,
        ragi_stock_total_kg = ?, ragi_stock_remaining_kg = ?,
        shift_verified_by = ?, shift_verified_at = ?,
        announcement_en = ?, announcement_kn = ?, updated_at = ?
    WHERE shop_id = ?
  `).run(month, dDate, sTime, eTime, mode, riceTotal, riceTotal, ragiTotal, ragiTotal, shop.owner_name, now, msgEn, msgKn, now, shopId);

  const pendingBookings = db.prepare(`
    SELECT booking_id, card_type, member_count FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ? AND status = 'BOOKED'
  `).all(shopId, month);
  const updatePendingStmt = db.prepare('UPDATE bookings_v4 SET rice_kg = ?, ragi_kg = ? WHERE booking_id = ?');
  for (const pb of pendingBookings) {
    const q = calculateQuota(pb.card_type, pb.member_count, mode);
    updatePendingStmt.run(q.riceKg, q.ragiKg, pb.booking_id);
  }

  const session = sanitizeShop(getShopRow(shopId));
  const whatsappMessage = `Karnataka Smart PDS Alert (${session.shop_name})\n${msgKn}\n\n${msgEn}\n\nBook your 5-min ration slot: https://ration.bhoomishakti.in`;

  res.json({ session, whatsappMessage });
});

const bookNextSlotTx = db.transaction((payload) => {
  const { shopId, rationCardNo, cardType, headName, headPhoto, memberCount, billingMonth } = payload;
  const rc = rationCardNo.trim().toUpperCase();
  const month = billingMonth || '2026-12';
  const safePhoto = sanitizePhoto(headPhoto);

  const session = getShopRow(shopId);
  if (!session || session.status !== 'OPEN') {
    throw new Error('Slot booking is not open yet for this Fair Price Shop. Wait for the dealer to verify shift & open queue.');
  }

  const existing = db.prepare('SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  if (existing) {
    if (safePhoto && !existing.head_photo) {
      db.prepare('UPDATE bookings_v4 SET head_photo = ? WHERE booking_id = ?').run(safePhoto, existing.booking_id);
      existing.head_photo = safePhoto;
    }
    return { alreadyBooked: true, booking: existing, session: sanitizeShop(session) };
  }

  const maxRow = db.prepare('SELECT COALESCE(MAX(token_number), 0) AS maxTok FROM bookings_v4 WHERE shop_id = ? AND billing_month = ?').get(shopId, month);
  const nextToken = maxRow.maxTok + 1;
  const offsetMins = (nextToken - 1) * session.slot_minutes;
  const slotStart = addMinutesToTime(session.start_time, offsetMins);
  const slotEnd = addMinutesToTime(session.start_time, offsetMins + session.slot_minutes);

  const quota = calculateQuota(cardType, memberCount, session.commodity_mode);
  const bookingId = `bk-${shopId}-${month}-${nextToken}-${Date.now()}`;

  db.prepare(`
    INSERT INTO bookings_v4 (
      booking_id, shop_id, billing_month, ration_card_no, card_type, head_name, head_photo, member_count,
      rice_kg, ragi_kg, token_number, slot_start, slot_end, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKED', ?)
  `).run(
    bookingId, shopId, month, rc, cardType || 'BPL', headName.trim(), safePhoto, Math.max(1, Number(memberCount) || 1),
    quota.riceKg, quota.ragiKg, nextToken, slotStart, slotEnd, new Date().toISOString()
  );

  const booking = db.prepare('SELECT * FROM bookings_v4 WHERE booking_id = ?').get(bookingId);
  return { alreadyBooked: false, booking, session: sanitizeShop(session) };
});

app.post('/api/queue/book', (req, res) => {
  const { rationCardNo, cardType, headName, headPhoto, memberCount, billingMonth } = req.body;
  const shopId = resolveShopId(req);
  if (!rationCardNo || !headName) {
    return res.status(400).json({ error: 'Ration card number and head of family name are required.' });
  }
  try {
    const result = bookNextSlotTx({ shopId, rationCardNo, cardType, headName, headPhoto, memberCount, billingMonth });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 1-Tap Graceful Rescheduling ("Push Back My Slot")
const rescheduleSlotTx = db.transaction((payload) => {
  const { shopId, rationCardNo, billingMonth } = payload;
  const rc = String(rationCardNo || '').trim().toUpperCase();
  const month = billingMonth || '2026-12';

  const session = getShopRow(shopId);
  if (!session) throw new Error('Fair Price Shop session is not initialized.');

  const booking = db.prepare('SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  if (!booking) throw new Error('No active slot booking found for this ration card.');
  if (booking.status !== 'BOOKED') throw new Error('Only pending (undispensed) bookings can be rescheduled.');
  if ((booking.reschedule_count || 0) >= 2) {
    throw new Error('Maximum 2 slot reschedules reached for this month.');
  }

  const maxRow = db.prepare('SELECT COALESCE(MAX(token_number), 0) AS maxTok FROM bookings_v4 WHERE shop_id = ? AND billing_month = ?').get(shopId, month);
  const nextToken = maxRow.maxTok + 1;
  const offsetMins = (nextToken - 1) * session.slot_minutes;
  const slotStart = addMinutesToTime(session.start_time, offsetMins);
  const slotEnd = addMinutesToTime(session.start_time, offsetMins + session.slot_minutes);

  db.prepare(`
    UPDATE bookings_v4
    SET token_number = ?, slot_start = ?, slot_end = ?, reschedule_count = COALESCE(reschedule_count, 0) + 1
    WHERE booking_id = ?
  `).run(nextToken, slotStart, slotEnd, booking.booking_id);

  const updatedBooking = db.prepare('SELECT * FROM bookings_v4 WHERE booking_id = ?').get(booking.booking_id);
  return { booking: updatedBooking, session: sanitizeShop(session) };
});

app.post('/api/queue/reschedule', (req, res) => {
  const { rationCardNo, billingMonth } = req.body;
  const shopId = resolveShopId(req);
  if (!rationCardNo) {
    return res.status(400).json({ error: 'Ration card number is required to reschedule.' });
  }
  try {
    const result = rescheduleSlotTx({ shopId, rationCardNo, billingMonth });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Receipt-Verified Citizen Transparency Check (Weight & Fair Pricing Only)
app.post('/api/feedback/submit', (req, res) => {
  const { rationCardNo, billingMonth, ratingType } = req.body;
  const shopId = resolveShopId(req);
  const allowedRatings = ['EXACT_WEIGHT', 'LESS_WEIGHT', 'EXTRA_MONEY'];
  if (!rationCardNo || !allowedRatings.includes(ratingType)) {
    return res.status(400).json({ error: 'Valid ration card number and rating type (EXACT_WEIGHT, LESS_WEIGHT, EXTRA_MONEY) required.' });
  }

  const rc = String(rationCardNo).trim().toUpperCase();
  const month = billingMonth || '2026-12';
  const booking = db.prepare('SELECT status FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  if (!booking || booking.status !== 'DISPENSED') {
    return res.status(403).json({ error: 'Feedback is only allowed after your ration delivery receipt is verified.' });
  }

  const existing = db.prepare('SELECT * FROM feedback_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  if (existing) {
    return res.status(409).json({ error: 'Verified transparency audit has already been recorded for this month.' });
  }

  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO feedback_v4 (shop_id, billing_month, ration_card_no, rating_type, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(shopId, month, rc, ratingType, now);

  const feedback = db.prepare('SELECT * FROM feedback_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  const transparencySummary = getTransparencySummary(shopId, month);
  res.json({ submitted: true, feedback, transparencySummary });
});

// Sync updated profile photo to an existing monthly booking
app.post('/api/queue/update-photo', (req, res) => {
  const { rationCardNo, billingMonth, headPhoto } = req.body;
  const shopId = resolveShopId(req);
  const safePhoto = sanitizePhoto(headPhoto);
  if (!rationCardNo || !safePhoto) {
    return res.status(400).json({ error: 'Valid ration card number and image data required.' });
  }
  const rc = String(rationCardNo).trim().toUpperCase();
  const month = billingMonth || '2026-12';
  db.prepare('UPDATE bookings_v4 SET head_photo = ? WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').run(safePhoto, shopId, month, rc);
  res.json({ updated: true });
});

app.post('/api/auth/issue-qr', (req, res) => {
  const { rationCardNo, memberName, idHash, collectorPhoto, billingMonth, livenessPassed, isProxy, proxyName, proxyPhoto } = req.body;
  const shopId = resolveShopId(req);
  if (!livenessPassed) {
    return res.status(400).json({ error: 'Live face verification is required before generating QR pass.' });
  }
  const rc = String(rationCardNo || '').trim().toUpperCase();
  const month = billingMonth || '2026-12';
  const booking = db.prepare('SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);

  if (!booking) {
    return res.status(400).json({ error: 'Book your 5-minute ration slot first before generating QR pass.' });
  }
  if (booking.status === 'DISPENSED') {
    return res.status(409).json({ error: 'Ration has already been collected for this card this month.' });
  }

  const cleanProxyName = isProxy ? String(proxyName || '').trim() : '';
  if (isProxy && !cleanProxyName) {
    return res.status(400).json({ error: 'Proxy helper full name is required for proxy collection.' });
  }

  if (Object.prototype.hasOwnProperty.call(req.body, 'collectorPhoto')) {
    const safeCollectorPhoto = sanitizePhoto(collectorPhoto);
    db.prepare('UPDATE bookings_v4 SET collector_photo = ? WHERE booking_id = ?').run(safeCollectorPhoto, booking.booking_id);
  }

  if (isProxy) {
    const safeProxyPhoto = sanitizePhoto(proxyPhoto);
    db.prepare('UPDATE bookings_v4 SET is_proxy = 1, proxy_name = ?, proxy_photo = ? WHERE booking_id = ?').run(
      cleanProxyName,
      safeProxyPhoto,
      booking.booking_id
    );
  } else {
    db.prepare('UPDATE bookings_v4 SET is_proxy = 0, proxy_name = NULL, proxy_photo = NULL WHERE booking_id = ?').run(
      booking.booking_id
    );
  }

  const updatedBooking = db.prepare('SELECT * FROM bookings_v4 WHERE booking_id = ?').get(booking.booking_id);
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  const payload = {
    v: 4,
    shop: shopId,
    rc,
    ct: updatedBooking.card_type,
    mem: String(memberName || updatedBooking.head_name).trim(),
    idh: String(idHash || '').slice(0, 12),
    mo: month,
    tok: updatedBooking.token_number,
    slot: `${updatedBooking.slot_start}-${updatedBooking.slot_end}`,
    q: { rice: updatedBooking.rice_kg, ragi: updatedBooking.ragi_kg },
    exp: expiresAt
  };
  if (isProxy && cleanProxyName) {
    payload.px = cleanProxyName;
  }

  const payloadStr = JSON.stringify(payload);
  const sig = crypto.sign(null, Buffer.from(payloadStr), keyRow.private_key_pem).toString('base64');

  res.json({
    qrString: JSON.stringify({ payload, sig }),
    expiresAt: new Date(expiresAt).toISOString(),
    booking: updatedBooking
  });
});

app.post('/api/dealer/scan-qr', (req, res) => {
  const { pin, biometricVerified, qrString } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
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

  if (payload.shop && String(payload.shop).trim().toUpperCase() !== shopId) {
    return res.status(403).json({
      error: `Wrong Fair Price Shop: This QR pass was issued for ${payload.shop}, not ${shopId}.`
    });
  }

  if (Date.now() > Number(payload.exp)) {
    return res.status(410).json({ error: 'This 24-hour QR pass has expired. Please re-verify face.' });
  }

  const booking = db.prepare('SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, payload.mo, payload.rc);
  if (!booking) {
    return res.status(404).json({ error: `No slot booking found for ${payload.rc} at ${shopId}.` });
  }

  if (booking.status === 'DISPENSED') {
    return res.status(409).json({
      error: `Duplicate blocked: Ration already delivered to ${booking.collected_by || payload.mem}.`
    });
  }

  const dispensedAt = new Date().toISOString();
  const isProxyCollection = Boolean(payload.px || booking.is_proxy);
  const proxyHelperName = payload.px || booking.proxy_name || null;
  const collectedByLabel = isProxyCollection && proxyHelperName
    ? `${payload.mem} (Proxy: ${proxyHelperName})`
    : payload.mem;

  db.prepare(`
    UPDATE bookings_v4
    SET status = 'DISPENSED', dealer_verified = 1, collected_by = ?, dispensed_at = ?
    WHERE booking_id = ?
  `).run(collectedByLabel, dispensedAt, booking.booking_id);

  db.prepare(`
    UPDATE shops_v4
    SET current_serving_token = CASE WHEN ? > current_serving_token THEN ? ELSE current_serving_token END,
        rice_stock_remaining_kg = MAX(0, rice_stock_remaining_kg - ?),
        ragi_stock_remaining_kg = MAX(0, ragi_stock_remaining_kg - ?),
        updated_at = ?
    WHERE shop_id = ?
  `).run(booking.token_number, booking.token_number, booking.rice_kg, booking.ragi_kg, dispensedAt, shopId);

  const session = sanitizeShop(getShopRow(shopId));
  const beneficiaryPhoto = booking.collector_photo || booking.head_photo || null;

  res.json({
    valid: true,
    session,
    receipt: {
      receiptId: `RCPT-${booking.token_number}-${Date.now().toString().slice(-5)}`,
      shopId,
      shopName: session.shop_name,
      rationCardNo: booking.ration_card_no,
      cardType: booking.card_type,
      headName: booking.head_name,
      beneficiaryName: payload.mem,
      collectedBy: collectedByLabel,
      dealerVerified: true,
      isProxy: isProxyCollection,
      proxyName: proxyHelperName,
      photo: beneficiaryPhoto,
      beneficiaryPhoto,
      proxyPhoto: isProxyCollection ? (booking.proxy_photo || null) : null,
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
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) return res.status(401).json({ error: 'Owner authentication required.' });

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

      if (parsed.payload.shop && String(parsed.payload.shop).trim().toUpperCase() !== shopId) {
        continue;
      }

      const existing = db.prepare(`
        SELECT booking_id, token_number, rice_kg, ragi_kg FROM bookings_v4
        WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ? AND status != 'DISPENSED'
      `).get(shopId, parsed.payload.mo, parsed.payload.rc);
      if (!existing) continue;

      const dispensedAt = rec.dispensedAt || new Date().toISOString();
      const collectedByLabel = parsed.payload.px
        ? `${parsed.payload.mem} (Proxy: ${parsed.payload.px})`
        : parsed.payload.mem;

      const info = db.prepare(`
        UPDATE bookings_v4
        SET status = 'DISPENSED', dealer_verified = 1, collected_by = ?, dispensed_at = ?
        WHERE booking_id = ? AND status != 'DISPENSED'
      `).run(collectedByLabel, dispensedAt, existing.booking_id);

      if (info.changes > 0) {
        db.prepare(`
          UPDATE shops_v4
          SET current_serving_token = CASE WHEN ? > current_serving_token THEN ? ELSE current_serving_token END,
              rice_stock_remaining_kg = MAX(0, rice_stock_remaining_kg - ?),
              ragi_stock_remaining_kg = MAX(0, ragi_stock_remaining_kg - ?),
              updated_at = ?
          WHERE shop_id = ?
        `).run(existing.token_number, existing.token_number, existing.rice_kg, existing.ragi_kg, dispensedAt, shopId);
        synced += 1;
      }
    } catch {}
  }

  res.json({ synced });
});

app.get('/api/dealer/ledger', (req, res) => {
  const shopId = resolveShopId(req);
  const month = req.query.month || '2026-12';
  const rows = db.prepare(`
    SELECT booking_id, shop_id, billing_month, ration_card_no, card_type, head_name, member_count,
           rice_kg, ragi_kg, token_number, slot_start, slot_end, status, dealer_verified,
           collected_by, dispensed_at
    FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ?
    ORDER BY token_number ASC
  `).all(shopId, month);
  res.json({ bookings: rows });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Karnataka Smart PDS Multi-Shop API running on port ${PORT}`);
});
