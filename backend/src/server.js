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
const GENESIS_HASH = 'GENESIS_KARNATAKA_PDS_2026';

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
    stock_verified_by_godown INTEGER NOT NULL DEFAULT 0,
    last_challan_id TEXT,
    shop_lat REAL,
    shop_lng REAL,
    shift_geo_status TEXT DEFAULT 'UNVERIFIED',
    shift_distance_m REAL,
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
    home_shop_id TEXT,
    is_portability INTEGER NOT NULL DEFAULT 0,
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
    rice_dispensed_so_far REAL NOT NULL DEFAULT 0,
    ragi_dispensed_so_far REAL NOT NULL DEFAULT 0,
    split_trips_count INTEGER NOT NULL DEFAULT 0,
    last_tx_hash TEXT,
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

  CREATE TABLE IF NOT EXISTS dispatch_challans_v4 (
    challan_id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    lorry_number TEXT NOT NULL,
    commodity_mode TEXT NOT NULL,
    rice_kg REAL NOT NULL,
    ragi_kg REAL NOT NULL,
    signed_qr TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DISPATCHED',
    received_rice_kg REAL,
    received_ragi_kg REAL,
    shortage_note TEXT,
    dispatched_at TEXT NOT NULL,
    accepted_at TEXT
  );

  CREATE TABLE IF NOT EXISTS grievances_v4 (
    ticket_id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    issue_type TEXT NOT NULL,
    citizen_note TEXT,
    status TEXT NOT NULL DEFAULT 'OPEN',
    dealer_response TEXT,
    dealer_responded_at TEXT,
    inspector_resolution TEXT,
    resolved_at TEXT,
    sla_due_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ledger_chain_v4 (
    seq_no INTEGER PRIMARY KEY AUTOINCREMENT,
    shop_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    collected_by TEXT NOT NULL,
    rice_kg REAL NOT NULL,
    ragi_kg REAL NOT NULL,
    is_portability INTEGER NOT NULL DEFAULT 0,
    dispensed_at TEXT NOT NULL,
    prev_hash TEXT NOT NULL,
    tx_hash TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS used_qr_nonces_v4 (
    nonce TEXT PRIMARY KEY,
    used_at TEXT NOT NULL
  );
`);

// Safe incremental schema migrations for existing v4 SQLite databases
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN dealer_verified INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN is_proxy INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN proxy_name TEXT'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN proxy_photo TEXT'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN reschedule_count INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN home_shop_id TEXT'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN is_portability INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN rice_dispensed_so_far REAL NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN ragi_dispensed_so_far REAL NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN split_trips_count INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN last_tx_hash TEXT'); } catch {}

try { db.exec('ALTER TABLE shops_v4 ADD COLUMN stock_verified_by_godown INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN last_challan_id TEXT'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN shop_lat REAL'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN shop_lng REAL'); } catch {}
try { db.exec("ALTER TABLE shops_v4 ADD COLUMN shift_geo_status TEXT DEFAULT 'UNVERIFIED'"); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN shift_distance_m REAL'); } catch {}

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

function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function computeLedgerTxHash(prevHash, shopId, month, rc, collectedBy, riceKg, ragiKg, dispensedAt) {
  const material = `${prevHash}|${shopId}|${month}|${rc}|${collectedBy}|${Number(riceKg)}|${Number(ragiKg)}|${dispensedAt}`;
  return crypto.createHash('sha256').update(material).digest('hex');
}

function appendToLedgerChain({ shopId, billingMonth, rationCardNo, collectedBy, riceKg, ragiKg, isPortability, dispensedAt }) {
  const latest = db.prepare('SELECT tx_hash FROM ledger_chain_v4 ORDER BY seq_no DESC LIMIT 1').get();
  const prevHash = latest ? latest.tx_hash : GENESIS_HASH;
  const txHash = computeLedgerTxHash(prevHash, shopId, billingMonth, rationCardNo, collectedBy, riceKg, ragiKg, dispensedAt);
  db.prepare(`
    INSERT INTO ledger_chain_v4 (
      shop_id, billing_month, ration_card_no, collected_by, rice_kg, ragi_kg,
      is_portability, dispensed_at, prev_hash, tx_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(shopId, billingMonth, rationCardNo, collectedBy, Number(riceKg), Number(ragiKg), isPortability ? 1 : 0, dispensedAt, prevHash, txHash);
  return { prevHash, txHash, txHashShort: txHash.slice(0, 12) };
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

// Seed 3 realistic Karnataka Fair Price Shops on first boot (with realistic GPS coordinates)
const SEED_COORDS = {
  'FPS-563114-01': { lat: 12.9912, lng: 78.1785 },
  'FPS-563114-02': { lat: 12.9585, lng: 78.2710 },
  'FPS-563101-03': { lat: 13.1362, lng: 78.1291 }
};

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
      ragi_total: 150,
      lat: 12.9912,
      lng: 78.1785
    },
    {
      shop_id: 'FPS-563114-02',
      shop_name: 'FPS #02 - K.G.F Robertsonpet',
      village_name: 'K.G.F, Kolar Dist.',
      taluk_name: 'Bangarapet',
      owner_name: 'FPS Licensed Dealer #02',
      rice_total: 600,
      ragi_total: 180,
      lat: 12.9585,
      lng: 78.2710
    },
    {
      shop_id: 'FPS-563101-03',
      shop_name: 'FPS #03 - Kolar Town Central',
      village_name: 'Kolar, Kolar Dist.',
      taluk_name: 'Kolar',
      owner_name: 'FPS Licensed Dealer #03',
      rice_total: 750,
      ragi_total: 200,
      lat: 13.1362,
      lng: 78.1291
    }
  ];

  const insertShop = db.prepare(`
    INSERT INTO shops_v4 (
      shop_id, shop_name, village_name, taluk_name, owner_name, pin_hash, biometric_enrolled,
      billing_month, dist_date, start_time, end_time, slot_minutes, commodity_mode,
      rice_stock_total_kg, rice_stock_remaining_kg, ragi_stock_total_kg, ragi_stock_remaining_kg,
      shop_lat, shop_lng, shift_geo_status,
      status, announcement_en, announcement_kn, current_serving_token, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, '2026-12', ?, '09:00', '17:00', 5, 'RICE_AND_RAGI', ?, ?, ?, ?, ?, ?, 'UNVERIFIED', 'OPEN', ?, ?, 0, ?)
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
      s.lat,
      s.lng,
      defaultEn,
      defaultKn,
      now
    );
  }
} else {
  // Backfill GPS coordinates on existing seeded shops if missing
  const updateSeedCoord = db.prepare('UPDATE shops_v4 SET shop_lat = ?, shop_lng = ? WHERE shop_id = ? AND (shop_lat IS NULL OR shop_lng IS NULL)');
  for (const [sid, coord] of Object.entries(SEED_COORDS)) {
    updateSeedCoord.run(coord.lat, coord.lng, sid);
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

// List all registered Fair Price Shops (no pin_hash)
app.get('/api/shops', (_req, res) => {
  const rows = db.prepare(`
    SELECT shop_id, shop_name, village_name, taluk_name, owner_name, status, commodity_mode,
           shift_verified_by, shift_verified_at, shift_geo_status, shift_distance_m,
           shop_lat, shop_lng, stock_verified_by_godown, last_challan_id,
           current_serving_token, rice_stock_total_kg, rice_stock_remaining_kg,
           ragi_stock_total_kg, ragi_stock_remaining_kg
    FROM shops_v4
    ORDER BY shop_id ASC
  `).all();
  res.json({ shops: rows });
});

// Register a new Fair Price Shop (with optional GPS coordinates)
app.post('/api/shops/register', (req, res) => {
  const { shopId, shopName, villageName, talukName, ownerName, pin, shopLat, shopLng } = req.body;
  const cleanId = String(shopId || '').trim().toUpperCase();
  const cleanName = String(shopName || '').trim();
  const cleanVillage = String(villageName || '').trim();
  const cleanTaluk = String(talukName || 'Bangarapet').trim() || 'Bangarapet';
  const cleanOwner = String(ownerName || 'FPS Licensed Dealer').trim() || 'FPS Licensed Dealer';
  const cleanPin = String(pin || '').trim();
  const latNum = Number.isFinite(Number(shopLat)) && shopLat !== '' && shopLat != null ? Number(shopLat) : null;
  const lngNum = Number.isFinite(Number(shopLng)) && shopLng !== '' && shopLng != null ? Number(shopLng) : null;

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
      shop_lat, shop_lng, shift_geo_status,
      status, announcement_en, announcement_kn, current_serving_token, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, '2026-12', ?, '09:00', '17:00', 5, 'RICE_AND_RAGI', 500, 500, 150, 150, ?, ?, 'UNVERIFIED', 'OPEN', ?, ?, 0, ?)
  `).run(cleanId, cleanName, cleanVillage, cleanTaluk, cleanOwner, hashPin(cleanPin), today, latNum, lngNum, msgEn, msgKn, now);

  const created = sanitizeShop(getShopRow(cleanId));
  res.status(201).json({ message: `Fair Price Shop ${cleanId} registered successfully.`, shop: created });
});

// Phase 5 #1: Godown-to-Shop Dispatch Challan QR (Inspector creates signed Challan)
app.post('/api/inspector/create-challan', (req, res) => {
  const { inspectorPin, shopId, billingMonth, lorryNumber, commodityMode, riceKg, ragiKg } = req.body;
  if (!verifyInspectorPin(inspectorPin)) {
    return res.status(401).json({ error: 'Invalid Taluk Food Inspector Access PIN.' });
  }

  const targetShopId = String(shopId || DEFAULT_SHOP_ID).trim().toUpperCase();
  const shop = getShopRow(targetShopId);
  if (!shop) {
    return res.status(404).json({ error: `Fair Price Shop ${targetShopId} not found.` });
  }

  const lorry = String(lorryNumber || '').trim().toUpperCase();
  if (!lorry) {
    return res.status(400).json({ error: 'Dispatch Lorry Number is required.' });
  }

  const month = billingMonth || '2026-12';
  const mode = commodityMode === 'RICE_ONLY' ? 'RICE_ONLY' : 'RICE_AND_RAGI';
  const riceAmt = Math.max(0, Number(riceKg) || 0);
  const ragiAmt = mode === 'RICE_ONLY' ? 0 : Math.max(0, Number(ragiKg) || 0);
  if (riceAmt <= 0) {
    return res.status(400).json({ error: 'Opening Rice dispatch quantity must be greater than 0 kg.' });
  }

  const now = new Date().toISOString();
  const cid = `CHL-${month.replace('-', '')}-${Math.floor(100000 + Math.random() * 900000)}`;
  const payload = {
    t: 'CHALLAN',
    cid,
    shop: targetShopId,
    mo: month,
    lorry,
    mode,
    rice: riceAmt,
    ragi: ragiAmt,
    ts: Date.now()
  };
  const sig = crypto.sign(null, Buffer.from(JSON.stringify(payload)), keyRow.private_key_pem).toString('base64');
  const challanQrString = JSON.stringify({ payload, sig });

  db.prepare(`
    INSERT INTO dispatch_challans_v4 (
      challan_id, shop_id, billing_month, lorry_number, commodity_mode,
      rice_kg, ragi_kg, signed_qr, status, dispatched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DISPATCHED', ?)
  `).run(cid, targetShopId, month, lorry, mode, riceAmt, ragiAmt, challanQrString, now);

  const challan = db.prepare('SELECT * FROM dispatch_challans_v4 WHERE challan_id = ?').get(cid);
  res.status(201).json({ challan, challanQrString });
});

// Phase 5 #1: Owner accepts signed Godown Dispatch Challan QR
app.post('/api/dealer/accept-challan', (req, res) => {
  const { pin, biometricVerified, challanQrString, receivedRiceKg, receivedRagiKg, shortageNote } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Owner PIN + Biometric shift unlock required to accept godown stock.' });
  }

  let parsed;
  try {
    parsed = JSON.parse(String(challanQrString || '').trim());
  } catch {
    return res.status(400).json({ error: 'Invalid Godown Challan QR format.' });
  }

  const { payload, sig } = parsed || {};
  if (!payload || !sig || payload.t !== 'CHALLAN') {
    return res.status(400).json({ error: 'Malformed Godown Challan QR payload.' });
  }

  const isValidSig = crypto.verify(
    null,
    Buffer.from(JSON.stringify(payload)),
    keyRow.public_key_pem,
    Buffer.from(sig, 'base64')
  );
  if (!isValidSig) {
    return res.status(403).json({ error: 'Godown Challan Ed25519 signature verification failed.' });
  }

  if (String(payload.shop || '').trim().toUpperCase() !== shopId) {
    return res.status(403).json({
      error: `Challan mismatch: Dispatched for ${payload.shop}, not ${shopId}.`
    });
  }

  const challan = db.prepare('SELECT * FROM dispatch_challans_v4 WHERE challan_id = ?').get(payload.cid);
  if (!challan) {
    return res.status(404).json({ error: `Challan ${payload.cid} not found in Taluk dispatch registry.` });
  }
  if (challan.status !== 'DISPATCHED') {
    return res.status(409).json({ error: `Challan ${payload.cid} was already accepted (${challan.status}).` });
  }

  const actualRice =
    receivedRiceKg !== undefined && receivedRiceKg !== null && String(receivedRiceKg).trim() !== ''
      ? Math.max(0, Number(receivedRiceKg))
      : Number(challan.rice_kg);
  const actualRagi =
    challan.commodity_mode === 'RICE_ONLY'
      ? 0
      : receivedRagiKg !== undefined && receivedRagiKg !== null && String(receivedRagiKg).trim() !== ''
        ? Math.max(0, Number(receivedRagiKg))
        : Number(challan.ragi_kg);

  const isShort = actualRice < Number(challan.rice_kg) || actualRagi < Number(challan.ragi_kg);
  const newStatus = isShort ? 'SHORT_FLAGGED' : 'ACCEPTED';
  const now = new Date().toISOString();
  const mode = challan.commodity_mode === 'RICE_ONLY' ? 'RICE_ONLY' : 'RICE_AND_RAGI';

  db.prepare(`
    UPDATE dispatch_challans_v4
    SET status = ?, received_rice_kg = ?, received_ragi_kg = ?, shortage_note = ?, accepted_at = ?
    WHERE challan_id = ?
  `).run(newStatus, actualRice, actualRagi, shortageNote ? String(shortageNote).trim() : null, now, challan.challan_id);

  const msgEn =
    mode === 'RICE_ONLY'
      ? `Godown-verified stock received (Challan ${challan.challan_id} • Rice Only: ${actualRice} kg Rice). Book your 5-min slot now.`
      : `Godown-verified stock received (Challan ${challan.challan_id} • ${actualRice} kg Rice, ${actualRagi} kg Ragi). Book your 5-min slot now.`;
  const msgKn =
    mode === 'RICE_ONLY'
      ? `ಗೋದಾಮಿನಿಂದ ದೃಢೀಕೃತ ಸರಕು ಬಂದಿದೆ (ಚಲನ್ ${challan.challan_id} • ಅಕ್ಕಿ ಮಾತ್ರ: ${actualRice} ಕೆಜಿ ಅಕ್ಕಿ). ಈಗಲೇ ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.`
      : `ಗೋದಾಮಿನಿಂದ ದೃಢೀಕೃತ ಸರಕು ಬಂದಿದೆ (ಚಲನ್ ${challan.challan_id} • ${actualRice} ಕೆಜಿ ಅಕ್ಕಿ, ${actualRagi} ಕೆಜಿ ರಾಗಿ). ಈಗಲೇ ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.`;

  db.prepare(`
    UPDATE shops_v4
    SET billing_month = ?, status = 'OPEN', commodity_mode = ?,
        rice_stock_total_kg = ?, rice_stock_remaining_kg = ?,
        ragi_stock_total_kg = ?, ragi_stock_remaining_kg = ?,
        stock_verified_by_godown = 1, last_challan_id = ?,
        announcement_en = ?, announcement_kn = ?, updated_at = ?
    WHERE shop_id = ?
  `).run(challan.billing_month, mode, actualRice, actualRice, actualRagi, actualRagi, challan.challan_id, msgEn, msgKn, now, shopId);

  // Align any pending un-dispensed BOOKED slots with the new commodity mode
  const pendingBookings = db.prepare(`
    SELECT booking_id, card_type, member_count FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ? AND status = 'BOOKED'
  `).all(shopId, challan.billing_month);
  const updatePendingStmt = db.prepare('UPDATE bookings_v4 SET rice_kg = ?, ragi_kg = ? WHERE booking_id = ?');
  for (const pb of pendingBookings) {
    const q = calculateQuota(pb.card_type, pb.member_count, mode);
    updatePendingStmt.run(q.riceKg, q.ragiKg, pb.booking_id);
  }

  const updatedChallan = db.prepare('SELECT * FROM dispatch_challans_v4 WHERE challan_id = ?').get(challan.challan_id);
  const session = sanitizeShop(getShopRow(shopId));
  res.json({
    accepted: true,
    flaggedShortage: isShort,
    challan: updatedChallan,
    session
  });
});

// Phase 5 #6: Tamper-Proof SHA-256 Hash-Chain Verification
app.post('/api/inspector/verify-ledger', (req, res) => {
  const { inspectorPin } = req.body;
  if (!verifyInspectorPin(inspectorPin)) {
    return res.status(401).json({ error: 'Invalid Taluk Food Inspector Access PIN.' });
  }

  const entries = db.prepare('SELECT * FROM ledger_chain_v4 ORDER BY seq_no ASC').all();
  let expectedPrev = GENESIS_HASH;
  let intact = true;
  let brokenAtSeq = null;
  let latestHash = GENESIS_HASH;

  for (const row of entries) {
    const recomputed = computeLedgerTxHash(
      row.prev_hash,
      row.shop_id,
      row.billing_month,
      row.ration_card_no,
      row.collected_by,
      row.rice_kg,
      row.ragi_kg,
      row.dispensed_at
    );
    if (row.prev_hash !== expectedPrev || row.tx_hash !== recomputed) {
      intact = false;
      brokenAtSeq = row.seq_no;
      break;
    }
    expectedPrev = row.tx_hash;
    latestHash = row.tx_hash;
  }

  res.json({
    intact,
    totalEntries: entries.length,
    brokenAtSeq,
    latestHash,
    verifiedAt: new Date().toISOString()
  });
});

// Phase 5 #5: Inspector resolves grievance ticket
app.post('/api/inspector/grievances/resolve', (req, res) => {
  const { inspectorPin, ticketId, resolutionNote } = req.body;
  if (!verifyInspectorPin(inspectorPin)) {
    return res.status(401).json({ error: 'Invalid Taluk Food Inspector Access PIN.' });
  }
  const cleanId = String(ticketId || '').trim();
  const note = String(resolutionNote || '').trim();
  if (!cleanId || !note) {
    return res.status(400).json({ error: 'Ticket ID and Inspector resolution note are required.' });
  }
  const existing = db.prepare('SELECT * FROM grievances_v4 WHERE ticket_id = ?').get(cleanId);
  if (!existing) {
    return res.status(404).json({ error: `Grievance ticket ${cleanId} not found.` });
  }
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE grievances_v4
    SET status = 'RESOLVED', inspector_resolution = ?, resolved_at = ?
    WHERE ticket_id = ?
  `).run(note, now, cleanId);

  const updated = db.prepare('SELECT * FROM grievances_v4 WHERE ticket_id = ?').get(cleanId);
  res.json({ resolved: true, ticket: updated });
});

// Taluk Food Inspector Portal Overview (with Phase 5 Portability, Closing Balance Reconciliation, Geo, Challans & Grievances)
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

  const lowStockShops = [];
  const surplusStockShops = [];

  const shopsOverview = allShops.map((shopRow) => {
    const shop = sanitizeShop(shopRow);
    const stats = db.prepare(`
      SELECT
        COUNT(*) AS bookedCount,
        SUM(CASE WHEN status = 'DISPENSED' THEN 1 ELSE 0 END) AS dispensedCount,
        SUM(CASE WHEN status = 'PARTIAL' THEN 1 ELSE 0 END) AS partialCount,
        SUM(CASE WHEN is_portability = 1 THEN 1 ELSE 0 END) AS portabilityCount,
        COALESCE(SUM(CASE WHEN rice_dispensed_so_far > 0 THEN rice_dispensed_so_far WHEN status = 'DISPENSED' THEN rice_kg ELSE 0 END), 0) AS riceDispensedKg,
        COALESCE(SUM(CASE WHEN ragi_dispensed_so_far > 0 THEN ragi_dispensed_so_far WHEN status = 'DISPENSED' THEN ragi_kg ELSE 0 END), 0) AS ragiDispensedKg
      FROM bookings_v4
      WHERE shop_id = ? AND billing_month = ?
    `).get(shop.shop_id, month);

    const transparency = getTransparencySummary(shop.shop_id, month);

    const bookedCount = stats.bookedCount || 0;
    const dispensedCount = stats.dispensedCount || 0;
    const partialCount = stats.partialCount || 0;
    const portabilityCount = stats.portabilityCount || 0;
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

    const riceTotal = Number(shop.rice_stock_total_kg || 0);
    const riceRem = Number(shop.rice_stock_remaining_kg || 0);
    const ragiTotal = Number(shop.ragi_stock_total_kg || 0);
    const ragiRem = Number(shop.ragi_stock_remaining_kg || 0);

    const expectedClosingRice = Math.max(0, Number((riceTotal - riceDispensedKg).toFixed(2)));
    const recordedRemainingRice = Number(riceRem.toFixed(2));
    const reconciled = Math.abs(expectedClosingRice - recordedRemainingRice) < 0.05;

    const riceRatio = riceTotal > 0 ? riceRem / riceTotal : 1;
    if (riceRatio < 0.2) {
      lowStockShops.push({ shopId: shop.shop_id, shopName: shop.shop_name, riceRem, ricePct: Math.round(riceRatio * 100) });
    } else if (riceRatio > 0.6) {
      surplusStockShops.push({ shopId: shop.shop_id, shopName: shop.shop_name, riceRem, ricePct: Math.round(riceRatio * 100) });
    }

    const anomalies = [];
    if (transparency.lessWeightCount > 0) {
      anomalies.push(`Weight Shortage Reports (${transparency.lessWeightCount})`);
    }
    if (transparency.extraMoneyCount > 0) {
      anomalies.push(`Extra Money Reports (${transparency.extraMoneyCount})`);
    }
    if (riceRatio < 0.15) {
      anomalies.push('Critical Low Rice Stock (<15%)');
    }
    if (shop.commodity_mode === 'RICE_AND_RAGI' && ragiTotal > 0 && ragiRem / ragiTotal < 0.15) {
      anomalies.push('Critical Low Ragi Stock (<15%)');
    }
    if (shop.shift_geo_status === 'OFF_SITE') {
      anomalies.push(`Off-Site Shift Login (${shop.shift_distance_m || '?'}m away)`);
    }
    if (!reconciled) {
      anomalies.push('Closing Balance Mismatch');
    }
    if (anomalies.length > 0) totalAlerts += anomalies.length;

    return {
      ...shop,
      bookedCount,
      dispensedCount,
      partialCount,
      portabilityCount,
      riceDispensedKg,
      ragiDispensedKg,
      expectedClosingRice,
      recordedRemainingRice,
      reconciled,
      transparency,
      anomalies
    };
  });

  // Automated Taluk Stock Reallocation Suggestions
  const reallocationSuggestions = [];
  if (lowStockShops.length > 0 && surplusStockShops.length > 0) {
    const donor = surplusStockShops.sort((a, b) => b.riceRem - a.riceRem)[0];
    for (const needy of lowStockShops) {
      const transferKg = Math.min(100, Math.round(donor.riceRem * 0.25));
      if (transferKg > 0) {
        reallocationSuggestions.push({
          fromShopId: donor.shopId,
          fromShopName: donor.shopName,
          toShopId: needy.shopId,
          toShopName: needy.shopName,
          suggestedRiceKg: transferKg,
          reason: `${needy.shopName} is at ${needy.ricePct}% Rice stock while ${donor.shopName} holds ${donor.ricePct}% (${Math.round(donor.riceRem)} kg).`
        });
      }
    }
  }

  const nowMs = Date.now();
  const grievances = db.prepare(`
    SELECT g.*, s.shop_name
    FROM grievances_v4 g
    LEFT JOIN shops_v4 s ON s.shop_id = g.shop_id
    WHERE g.billing_month = ?
    ORDER BY CASE WHEN g.status = 'RESOLVED' THEN 1 ELSE 0 END ASC, g.created_at DESC
  `).all(month).map((g) => ({
    ...g,
    slaHoursRemaining: Math.max(0, Math.round((new Date(g.sla_due_at).getTime() - nowMs) / 3600000))
  }));

  const recentChallans = db.prepare(`
    SELECT c.*, s.shop_name
    FROM dispatch_challans_v4 c
    LEFT JOIN shops_v4 s ON s.shop_id = c.shop_id
    WHERE c.billing_month = ?
    ORDER BY c.dispatched_at DESC
    LIMIT 10
  `).all(month);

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
    shops: shopsOverview,
    reallocationSuggestions,
    grievances,
    recentChallans
  });
});

// Multi-Shop Audit Ledger for Taluk Food Inspector CSV Export
app.post('/api/inspector/audit-ledger', (req, res) => {
  const { inspectorPin, billingMonth } = req.body;
  if (!verifyInspectorPin(inspectorPin)) {
    return res.status(401).json({ error: 'Invalid Taluk Food Inspector Access PIN.' });
  }
  const month = billingMonth || '2026-12';
  const rows = db.prepare(`
    SELECT b.booking_id, b.shop_id, b.home_shop_id, b.is_portability, s.shop_name, s.village_name, s.taluk_name,
           b.billing_month, b.ration_card_no, b.card_type, b.head_name, b.member_count,
           b.rice_kg, b.ragi_kg, b.rice_dispensed_so_far, b.ragi_dispensed_so_far, b.split_trips_count,
           b.last_tx_hash, b.token_number, b.slot_start, b.slot_end,
           b.status, b.dealer_verified, b.is_proxy, b.proxy_name, b.collected_by, b.dispensed_at
    FROM bookings_v4 b
    LEFT JOIN shops_v4 s ON s.shop_id = b.shop_id
    WHERE b.billing_month = ?
    ORDER BY b.shop_id ASC, b.token_number ASC
  `).all(month);

  res.json({ bookings: rows });
});

app.post('/api/owner/setup', (req, res) => {
  const { currentPin, newPin, ownerName, fpsCode, shopName, shopLat, shopLng } = req.body;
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
  const updatedLat = shopLat !== undefined && shopLat !== null && String(shopLat).trim() !== '' && Number.isFinite(Number(shopLat))
    ? Number(shopLat)
    : shop.shop_lat;
  const updatedLng = shopLng !== undefined && shopLng !== null && String(shopLng).trim() !== '' && Number.isFinite(Number(shopLng))
    ? Number(shopLng)
    : shop.shop_lng;

  db.prepare(`
    UPDATE shops_v4
    SET owner_name = ?, shop_name = ?, pin_hash = ?, shop_lat = ?, shop_lng = ?, biometric_enrolled = 1, updated_at = ?
    WHERE shop_id = ?
  `).run(updatedOwnerName, updatedShopName, updatedPinHash, updatedLat, updatedLng, now, shopId);

  const updatedSession = sanitizeShop(getShopRow(shopId));
  res.json({
    message: 'Owner security credentials and shop settings updated.',
    owner: { name: updatedOwnerName, fpsCode: fpsCode ? String(fpsCode).trim().toUpperCase() : shopId },
    session: updatedSession
  });
});

// Phase 5 #4: Geo-Fenced Biometric + PIN Shift Unlock
app.post('/api/owner/authenticate-shift', (req, res) => {
  const { pin, biometricVerified, ownerName, lat, lng } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Both valid Security PIN and Biometric verification are required for this shop.' });
  }

  let geoStatus = 'UNVERIFIED';
  let distanceMeters = null;
  const hasUserGps = lat !== undefined && lat !== null && lng !== undefined && lng !== null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
  const hasShopGps = shop.shop_lat !== null && shop.shop_lng !== null && Number.isFinite(Number(shop.shop_lat)) && Number.isFinite(Number(shop.shop_lng));

  if (hasUserGps && hasShopGps) {
    distanceMeters = haversineMeters(Number(lat), Number(lng), Number(shop.shop_lat), Number(shop.shop_lng));
    geoStatus = distanceMeters <= 150 ? 'ON_SITE' : 'OFF_SITE';
  }

  const now = new Date().toISOString();
  const verifier = ownerName && String(ownerName).trim() ? String(ownerName).trim() : shop.owner_name;
  db.prepare(`
    UPDATE shops_v4
    SET shift_verified_by = ?, shift_verified_at = ?, shift_geo_status = ?, shift_distance_m = ?, updated_at = ?
    WHERE shop_id = ?
  `).run(verifier, now, geoStatus, distanceMeters, now, shopId);

  const session = sanitizeShop(getShopRow(shopId));
  res.json({
    authenticated: true,
    owner: { name: verifier, fpsCode: shopId },
    geoStatus,
    distanceMeters,
    session
  });
});

// Phase 5 #5: Owner Right-to-Respond Grievance Inbox
app.post('/api/dealer/grievances', (req, res) => {
  const { pin, biometricVerified, billingMonth } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Owner authentication required.' });
  }
  const month = billingMonth || '2026-12';
  const rows = db.prepare(`
    SELECT * FROM grievances_v4
    WHERE shop_id = ? AND billing_month = ?
    ORDER BY CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END ASC, created_at DESC
  `).all(shopId, month);
  res.json({ grievances: rows });
});

app.post('/api/dealer/grievances/respond', (req, res) => {
  const { pin, biometricVerified, ticketId, dealerResponse } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Owner PIN + Biometric verification required to respond.' });
  }
  const cleanId = String(ticketId || '').trim();
  const reply = String(dealerResponse || '').trim();
  if (!cleanId || !reply) {
    return res.status(400).json({ error: 'Ticket ID and dealer response are required.' });
  }

  const existing = db.prepare('SELECT * FROM grievances_v4 WHERE ticket_id = ? AND shop_id = ?').get(cleanId, shopId);
  if (!existing) {
    return res.status(404).json({ error: `Ticket ${cleanId} not found for ${shopId}.` });
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE grievances_v4
    SET dealer_response = ?, dealer_responded_at = ?, status = CASE WHEN status = 'RESOLVED' THEN 'RESOLVED' ELSE 'DEALER_RESPONDED' END
    WHERE ticket_id = ?
  `).run(reply, now, cleanId);

  const updated = db.prepare('SELECT * FROM grievances_v4 WHERE ticket_id = ?').get(cleanId);
  res.json({ responded: true, ticket: updated });
});

// Phase 5 #3: Signed Month-End Carry-Forward Closing Balance Certificate
app.post('/api/dealer/closing-certificate', (req, res) => {
  const { pin, biometricVerified, billingMonth } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Owner PIN + Biometric verification required to generate closing certificate.' });
  }

  const month = billingMonth || '2026-12';
  const stats = db.prepare(`
    SELECT
      COUNT(*) AS totalTransactions,
      SUM(CASE WHEN is_portability = 1 THEN 1 ELSE 0 END) AS portabilityTransactions,
      COALESCE(SUM(CASE WHEN rice_dispensed_so_far > 0 THEN rice_dispensed_so_far WHEN status = 'DISPENSED' THEN rice_kg ELSE 0 END), 0) AS dispensedRiceKg,
      COALESCE(SUM(CASE WHEN ragi_dispensed_so_far > 0 THEN ragi_dispensed_so_far WHEN status = 'DISPENSED' THEN ragi_kg ELSE 0 END), 0) AS dispensedRagiKg
    FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ? AND (status = 'DISPENSED' OR status = 'PARTIAL')
  `).get(shopId, month);

  const latestChain = db.prepare('SELECT tx_hash FROM ledger_chain_v4 WHERE shop_id = ? ORDER BY seq_no DESC LIMIT 1').get(shopId);

  const openingRiceKg = Number(shop.rice_stock_total_kg || 0);
  const dispensedRiceKg = Number(stats.dispensedRiceKg || 0);
  const closingRiceKg = Math.max(0, Number((openingRiceKg - dispensedRiceKg).toFixed(2)));

  const openingRagiKg = Number(shop.ragi_stock_total_kg || 0);
  const dispensedRagiKg = Number(stats.dispensedRagiKg || 0);
  const closingRagiKg = Math.max(0, Number((openingRagiKg - dispensedRagiKg).toFixed(2)));

  const certificatePayload = {
    certificateId: `CERT-${shopId}-${month}-${Date.now().toString().slice(-5)}`,
    shopId,
    shopName: shop.shop_name,
    villageName: shop.village_name,
    billingMonth: month,
    commodityMode: shop.commodity_mode,
    openingRiceKg,
    dispensedRiceKg,
    closingRiceKg,
    openingRagiKg,
    dispensedRagiKg,
    closingRagiKg,
    totalTransactions: stats.totalTransactions || 0,
    portabilityTransactions: stats.portabilityTransactions || 0,
    latestChainHash: latestChain ? latestChain.tx_hash : GENESIS_HASH,
    generatedAt: new Date().toISOString()
  };

  const signature = crypto
    .sign(null, Buffer.from(JSON.stringify(certificatePayload)), keyRow.private_key_pem)
    .toString('base64');

  res.json({ certificate: certificatePayload, signature });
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
    SELECT shop_id, home_shop_id, is_portability, ration_card_no, card_type, head_name, head_photo, collector_photo,
           is_proxy, proxy_name, proxy_photo, reschedule_count, dealer_verified,
           member_count, rice_kg, ragi_kg, rice_dispensed_so_far, ragi_dispensed_so_far, split_trips_count,
           last_tx_hash, token_number, slot_start, slot_end, status, collected_by, dispensed_at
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
  const myGrievance = db.prepare('SELECT * FROM grievances_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ? ORDER BY created_at DESC LIMIT 1').get(shopId, month, rc);
  res.json({ session, booking: booking || null, myFeedback: myFeedback || null, myGrievance: myGrievance || null });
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
  const { shopId, homeShopId, rationCardNo, cardType, headName, headPhoto, memberCount, billingMonth } = payload;
  const rc = rationCardNo.trim().toUpperCase();
  const month = billingMonth || '2026-12';
  const safePhoto = sanitizePhoto(headPhoto);
  const cleanHomeShop = homeShopId ? String(homeShopId).trim().toUpperCase() : shopId;
  const isPortability = cleanHomeShop && cleanHomeShop !== shopId ? 1 : 0;

  const session = getShopRow(shopId);
  if (!session || session.status !== 'OPEN') {
    const err = new Error('Slot booking is not open yet for this Fair Price Shop. Wait for the dealer to verify shift & open queue.');
    err.statusCode = 400;
    throw err;
  }

  // ONORC Cross-Shop Double-Collection Prevention (block if fully dispensed at ANY shop this month)
  const dispensedElsewhere = db.prepare(`
    SELECT shop_id, collected_by FROM bookings_v4
    WHERE billing_month = ? AND ration_card_no = ? AND status = 'DISPENSED'
    LIMIT 1
  `).get(month, rc);
  if (dispensedElsewhere) {
    const err = new Error(
      `Cross-shop duplicate blocked: Ration for ${rc} was already collected at ${dispensedElsewhere.shop_id} this month.`
    );
    err.statusCode = 409;
    throw err;
  }

  const existing = db.prepare('SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  if (existing) {
    if (safePhoto && !existing.head_photo) {
      db.prepare('UPDATE bookings_v4 SET head_photo = ? WHERE booking_id = ?').run(safePhoto, existing.booking_id);
      existing.head_photo = safePhoto;
    }
    return { alreadyBooked: true, booking: existing, session: sanitizeShop(session) };
  }

  // If switching shops via ONORC portability before any grain is collected, release unused BOOKED slot at previous shop
  if (isPortability) {
    const partialElsewhere = db.prepare(`
      SELECT shop_id FROM bookings_v4
      WHERE billing_month = ? AND ration_card_no = ? AND status = 'PARTIAL' AND shop_id != ?
      LIMIT 1
    `).get(month, rc, shopId);
    if (partialElsewhere) {
      const err = new Error(
        `Partial collection already started at ${partialElsewhere.shop_id}. Complete remaining quota there first.`
      );
      err.statusCode = 409;
      throw err;
    }
    db.prepare(`
      DELETE FROM bookings_v4
      WHERE billing_month = ? AND ration_card_no = ? AND status = 'BOOKED' AND shop_id != ?
    `).run(month, rc, shopId);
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
      booking_id, shop_id, home_shop_id, is_portability, billing_month, ration_card_no, card_type, head_name, head_photo, member_count,
      rice_kg, ragi_kg, rice_dispensed_so_far, ragi_dispensed_so_far, split_trips_count,
      token_number, slot_start, slot_end, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, 'BOOKED', ?)
  `).run(
    bookingId, shopId, cleanHomeShop, isPortability, month, rc, cardType || 'BPL', headName.trim(), safePhoto,
    Math.max(1, Number(memberCount) || 1), quota.riceKg, quota.ragiKg, nextToken, slotStart, slotEnd, new Date().toISOString()
  );

  const booking = db.prepare('SELECT * FROM bookings_v4 WHERE booking_id = ?').get(bookingId);
  return { alreadyBooked: false, booking, session: sanitizeShop(session) };
});

app.post('/api/queue/book', (req, res) => {
  const { rationCardNo, cardType, headName, headPhoto, memberCount, billingMonth, homeShopId } = req.body;
  const shopId = resolveShopId(req);
  if (!rationCardNo || !headName) {
    return res.status(400).json({ error: 'Ration card number and head of family name are required.' });
  }
  try {
    const result = bookNextSlotTx({ shopId, homeShopId, rationCardNo, cardType, headName, headPhoto, memberCount, billingMonth });
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: err.message });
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

// Receipt-Verified Citizen Transparency Check + Automatic Grievance Ticket Creation (Weight & Extra Money ONLY)
app.post('/api/feedback/submit', (req, res) => {
  const { rationCardNo, billingMonth, ratingType, note } = req.body;
  const shopId = resolveShopId(req);
  const allowedRatings = ['EXACT_WEIGHT', 'LESS_WEIGHT', 'EXTRA_MONEY'];
  if (!rationCardNo || !allowedRatings.includes(ratingType)) {
    return res.status(400).json({ error: 'Valid ration card number and rating type (EXACT_WEIGHT, LESS_WEIGHT, EXTRA_MONEY) required.' });
  }

  const rc = String(rationCardNo).trim().toUpperCase();
  const month = billingMonth || '2026-12';
  const booking = db.prepare('SELECT status FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  if (!booking || (booking.status !== 'DISPENSED' && booking.status !== 'PARTIAL')) {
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

  let ticket = null;
  if (ratingType === 'LESS_WEIGHT' || ratingType === 'EXTRA_MONEY') {
    const ticketId = `TKT-${Math.floor(100000 + Math.random() * 900000)}`;
    const slaDueAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const cleanNote = note && String(note).trim() ? String(note).trim().slice(0, 240) : null;
    db.prepare(`
      INSERT INTO grievances_v4 (
        ticket_id, shop_id, billing_month, ration_card_no, issue_type, citizen_note,
        status, sla_due_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)
    `).run(ticketId, shopId, month, rc, ratingType, cleanNote, slaDueAt, now);
    ticket = db.prepare('SELECT * FROM grievances_v4 WHERE ticket_id = ?').get(ticketId);
  }

  const feedback = db.prepare('SELECT * FROM feedback_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  const transparencySummary = getTransparencySummary(shopId, month);
  res.json({ submitted: true, feedback, ticket, transparencySummary });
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

// Issue 24h Ed25519 Signed QR Pass (Supports Split-Trip Collection, ONORC Portability, & Dual-Photo Proxy)
app.post('/api/auth/issue-qr', (req, res) => {
  const {
    rationCardNo,
    memberName,
    idHash,
    collectorPhoto,
    billingMonth,
    livenessPassed,
    isProxy,
    proxyName,
    proxyPhoto,
    requestedRiceKg,
    requestedRagiKg
  } = req.body;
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

  const remainingRice = Math.max(0, Number(booking.rice_kg || 0) - Number(booking.rice_dispensed_so_far || 0));
  const remainingRagi = Math.max(0, Number(booking.ragi_kg || 0) - Number(booking.ragi_dispensed_so_far || 0));

  if (booking.status === 'DISPENSED' || (remainingRice <= 0 && remainingRagi <= 0)) {
    return res.status(409).json({ error: 'Ration has already been fully collected for this card this month.' });
  }

  const cleanProxyName = isProxy ? String(proxyName || '').trim() : '';
  if (isProxy && !cleanProxyName) {
    return res.status(400).json({ error: 'Proxy helper full name is required for proxy collection.' });
  }

  // Clamp requested split-trip weights to remaining balances (defaulting to full remaining)
  const reqRice =
    requestedRiceKg !== undefined && requestedRiceKg !== null && String(requestedRiceKg).trim() !== ''
      ? Math.max(0, Math.min(remainingRice, Number(requestedRiceKg)))
      : remainingRice;
  const reqRagi =
    requestedRagiKg !== undefined && requestedRagiKg !== null && String(requestedRagiKg).trim() !== ''
      ? Math.max(0, Math.min(remainingRagi, Number(requestedRagiKg)))
      : remainingRagi;

  if (reqRice <= 0 && reqRagi <= 0) {
    return res.status(400).json({ error: 'Select at least 1 kg of Rice or Ragi to collect on this trip.' });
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
  const isPartialTrip = reqRice < remainingRice || reqRagi < remainingRagi;
  const nonce = crypto.randomBytes(6).toString('hex');

  const payload = {
    v: 5,
    shop: shopId,
    port: updatedBooking.is_portability === 1,
    rc,
    ct: updatedBooking.card_type,
    mem: String(memberName || updatedBooking.head_name).trim(),
    idh: String(idHash || '').slice(0, 12),
    mo: month,
    tok: updatedBooking.token_number,
    slot: `${updatedBooking.slot_start}-${updatedBooking.slot_end}`,
    q: { rice: reqRice, ragi: reqRagi },
    part: isPartialTrip,
    nonce,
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
    tripQuota: { rice: reqRice, ragi: reqRagi },
    isPartial: isPartialTrip,
    booking: updatedBooking
  });
});

// Scan & Verify Beneficiary QR Pass (Split-Trip + Portability + Hash-Chain Ledger)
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

  if (payload.nonce) {
    const usedNonce = db.prepare('SELECT nonce FROM used_qr_nonces_v4 WHERE nonce = ?').get(String(payload.nonce));
    if (usedNonce) {
      return res.status(409).json({ error: 'Duplicate blocked: This QR pass has already been scanned.' });
    }
  }

  const booking = db.prepare('SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, payload.mo, payload.rc);
  if (!booking) {
    return res.status(404).json({ error: `No slot booking found for ${payload.rc} at ${shopId}.` });
  }

  const remainingRiceBefore = Math.max(0, Number(booking.rice_kg || 0) - Number(booking.rice_dispensed_so_far || 0));
  const remainingRagiBefore = Math.max(0, Number(booking.ragi_kg || 0) - Number(booking.ragi_dispensed_so_far || 0));

  if (booking.status === 'DISPENSED' || (remainingRiceBefore <= 0 && remainingRagiBefore <= 0)) {
    return res.status(409).json({
      error: `Duplicate blocked: Ration already fully delivered to ${booking.collected_by || payload.mem}.`
    });
  }

  const tripRice = Math.max(0, Math.min(remainingRiceBefore, Number(payload.q?.rice ?? remainingRiceBefore)));
  const tripRagi = Math.max(0, Math.min(remainingRagiBefore, Number(payload.q?.ragi ?? remainingRagiBefore)));

  if (tripRice <= 0 && tripRagi <= 0) {
    return res.status(409).json({ error: 'No remaining ration quota left on this booking.' });
  }

  const newRiceDispensed = Number((Number(booking.rice_dispensed_so_far || 0) + tripRice).toFixed(2));
  const newRagiDispensed = Number((Number(booking.ragi_dispensed_so_far || 0) + tripRagi).toFixed(2));
  const remainingRiceAfter = Math.max(0, Number((Number(booking.rice_kg || 0) - newRiceDispensed).toFixed(2)));
  const remainingRagiAfter = Math.max(0, Number((Number(booking.ragi_kg || 0) - newRagiDispensed).toFixed(2)));
  const isCompleted = remainingRiceAfter <= 0 && remainingRagiAfter <= 0;
  const nextStatus = isCompleted ? 'DISPENSED' : 'PARTIAL';

  const dispensedAt = new Date().toISOString();
  const isProxyCollection = Boolean(payload.px || booking.is_proxy);
  const proxyHelperName = payload.px || booking.proxy_name || null;
  const collectedByLabel = isProxyCollection && proxyHelperName
    ? `${payload.mem} (Proxy: ${proxyHelperName})`
    : payload.mem;
  const isPortability = booking.is_portability === 1 || Boolean(payload.port);

  // Append to Tamper-Proof SHA-256 Hash-Chained Ledger
  const chainEntry = appendToLedgerChain({
    shopId,
    billingMonth: payload.mo,
    rationCardNo: booking.ration_card_no,
    collectedBy: collectedByLabel,
    riceKg: tripRice,
    ragiKg: tripRagi,
    isPortability,
    dispensedAt
  });

  if (payload.nonce) {
    db.prepare('INSERT OR IGNORE INTO used_qr_nonces_v4 (nonce, used_at) VALUES (?, ?)').run(String(payload.nonce), dispensedAt);
  }

  db.prepare(`
    UPDATE bookings_v4
    SET status = ?, dealer_verified = 1, collected_by = ?, dispensed_at = ?,
        rice_dispensed_so_far = ?, ragi_dispensed_so_far = ?,
        split_trips_count = COALESCE(split_trips_count, 0) + 1,
        last_tx_hash = ?
    WHERE booking_id = ?
  `).run(nextStatus, collectedByLabel, dispensedAt, newRiceDispensed, newRagiDispensed, chainEntry.txHash, booking.booking_id);

  db.prepare(`
    UPDATE shops_v4
    SET current_serving_token = CASE WHEN ? > current_serving_token THEN ? ELSE current_serving_token END,
        rice_stock_remaining_kg = MAX(0, rice_stock_remaining_kg - ?),
        ragi_stock_remaining_kg = MAX(0, ragi_stock_remaining_kg - ?),
        updated_at = ?
    WHERE shop_id = ?
  `).run(booking.token_number, booking.token_number, tripRice, tripRagi, dispensedAt, shopId);

  const session = sanitizeShop(getShopRow(shopId));
  const beneficiaryPhoto = booking.collector_photo || booking.head_photo || null;

  res.json({
    valid: true,
    session,
    receipt: {
      receiptId: `RCPT-${booking.token_number}-${Date.now().toString().slice(-5)}`,
      shopId,
      shopName: session.shop_name,
      homeShopId: booking.home_shop_id || shopId,
      isPortability,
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
      riceKg: tripRice,
      ragiKg: tripRagi,
      remainingRiceKg: remainingRiceAfter,
      remainingRagiKg: remainingRagiAfter,
      isPartial: !isCompleted,
      status: nextStatus,
      txHash: chainEntry.txHash,
      txHashShort: chainEntry.txHashShort,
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

      if (parsed.payload.nonce) {
        const used = db.prepare('SELECT nonce FROM used_qr_nonces_v4 WHERE nonce = ?').get(String(parsed.payload.nonce));
        if (used) continue;
      }

      const existing = db.prepare(`
        SELECT booking_id, token_number, rice_kg, ragi_kg, rice_dispensed_so_far, ragi_dispensed_so_far, is_portability, status
        FROM bookings_v4
        WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ? AND status != 'DISPENSED'
      `).get(shopId, parsed.payload.mo, parsed.payload.rc);
      if (!existing) continue;

      const remRice = Math.max(0, Number(existing.rice_kg || 0) - Number(existing.rice_dispensed_so_far || 0));
      const remRagi = Math.max(0, Number(existing.ragi_kg || 0) - Number(existing.ragi_dispensed_so_far || 0));
      const tripRice = Math.max(0, Math.min(remRice, Number(parsed.payload.q?.rice ?? remRice)));
      const tripRagi = Math.max(0, Math.min(remRagi, Number(parsed.payload.q?.ragi ?? remRagi)));
      if (tripRice <= 0 && tripRagi <= 0) continue;

      const newRice = Number((Number(existing.rice_dispensed_so_far || 0) + tripRice).toFixed(2));
      const newRagi = Number((Number(existing.ragi_dispensed_so_far || 0) + tripRagi).toFixed(2));
      const nextStatus = newRice >= Number(existing.rice_kg || 0) && newRagi >= Number(existing.ragi_kg || 0) ? 'DISPENSED' : 'PARTIAL';

      const dispensedAt = rec.dispensedAt || new Date().toISOString();
      const collectedByLabel = parsed.payload.px
        ? `${parsed.payload.mem} (Proxy: ${parsed.payload.px})`
        : parsed.payload.mem;

      const chainEntry = appendToLedgerChain({
        shopId,
        billingMonth: parsed.payload.mo,
        rationCardNo: parsed.payload.rc,
        collectedBy: collectedByLabel,
        riceKg: tripRice,
        ragiKg: tripRagi,
        isPortability: existing.is_portability === 1 || Boolean(parsed.payload.port),
        dispensedAt
      });

      if (parsed.payload.nonce) {
        db.prepare('INSERT OR IGNORE INTO used_qr_nonces_v4 (nonce, used_at) VALUES (?, ?)').run(String(parsed.payload.nonce), dispensedAt);
      }

      const info = db.prepare(`
        UPDATE bookings_v4
        SET status = ?, dealer_verified = 1, collected_by = ?, dispensed_at = ?,
            rice_dispensed_so_far = ?, ragi_dispensed_so_far = ?,
            split_trips_count = COALESCE(split_trips_count, 0) + 1,
            last_tx_hash = ?
        WHERE booking_id = ? AND status != 'DISPENSED'
      `).run(nextStatus, collectedByLabel, dispensedAt, newRice, newRagi, chainEntry.txHash, existing.booking_id);

      if (info.changes > 0) {
        db.prepare(`
          UPDATE shops_v4
          SET current_serving_token = CASE WHEN ? > current_serving_token THEN ? ELSE current_serving_token END,
              rice_stock_remaining_kg = MAX(0, rice_stock_remaining_kg - ?),
              ragi_stock_remaining_kg = MAX(0, ragi_stock_remaining_kg - ?),
              updated_at = ?
          WHERE shop_id = ?
        `).run(existing.token_number, existing.token_number, tripRice, tripRagi, dispensedAt, shopId);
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
    SELECT booking_id, shop_id, home_shop_id, is_portability, billing_month, ration_card_no, card_type, head_name, member_count,
           rice_kg, ragi_kg, rice_dispensed_so_far, ragi_dispensed_so_far, split_trips_count, last_tx_hash,
           token_number, slot_start, slot_end, status, dealer_verified, collected_by, dispensed_at
    FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ?
    ORDER BY token_number ASC
  `).all(shopId, month);
  res.json({ bookings: rows });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Karnataka Smart PDS Closed-Loop Multi-Shop API running on port ${PORT}`);
});
