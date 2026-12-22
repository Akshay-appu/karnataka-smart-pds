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
    emergency_mode INTEGER NOT NULL DEFAULT 0,
    emergency_title TEXT,
    emergency_kits_total INTEGER NOT NULL DEFAULT 0,
    emergency_kits_remaining INTEGER NOT NULL DEFAULT 0,
    emergency_kit_desc TEXT,
    local_ragi_sourced_kg REAL NOT NULL DEFAULT 0,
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
    tx_hash TEXT NOT NULL,
    witness_card_no TEXT,
    witness_status TEXT DEFAULT 'PENDING',
    witness_hash TEXT,
    witnessed_at TEXT,
    scale_detected_kg REAL,
    scale_verified INTEGER NOT NULL DEFAULT 0,
    scale_proof_photo TEXT
  );

  CREATE TABLE IF NOT EXISTS used_qr_nonces_v4 (
    nonce TEXT PRIMARY KEY,
    used_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audio_tokens_v4 (
    audio_code TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    member_name TEXT NOT NULL,
    rice_kg REAL NOT NULL,
    ragi_kg REAL NOT NULL,
    expires_at INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS hamlet_bundles_v4 (
    bundle_id TEXT PRIMARY KEY,
    join_code TEXT UNIQUE NOT NULL,
    shop_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    hamlet_name TEXT NOT NULL,
    carrier_name TEXT NOT NULL,
    carrier_phone TEXT,
    carrier_photo TEXT,
    status TEXT NOT NULL DEFAULT 'COLLECTING',
    master_qr TEXT,
    created_at TEXT NOT NULL,
    dispatched_at TEXT
  );

  CREATE TABLE IF NOT EXISTS hamlet_bundle_items_v4 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bundle_id TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    head_name TEXT NOT NULL,
    head_photo TEXT,
    rice_kg REAL NOT NULL,
    ragi_kg REAL NOT NULL,
    doorstep_pin TEXT NOT NULL,
    delivery_status TEXT NOT NULL DEFAULT 'JOINED',
    delivered_at TEXT,
    UNIQUE(bundle_id, ration_card_no)
  );

  CREATE TABLE IF NOT EXISTS demand_preferences_v4 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shop_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    head_name TEXT NOT NULL,
    card_type TEXT NOT NULL,
    member_count INTEGER NOT NULL,
    preference_type TEXT NOT NULL,
    requested_rice_kg REAL NOT NULL,
    requested_ragi_kg REAL NOT NULL,
    redirect_kg REAL NOT NULL DEFAULT 0,
    recipient_center TEXT,
    certificate_id TEXT,
    cert_hash TEXT,
    updated_at TEXT NOT NULL,
    UNIQUE(shop_id, billing_month, ration_card_no)
  );

  CREATE TABLE IF NOT EXISTS member_splits_v4 (
    split_id TEXT PRIMARY KEY,
    billing_month TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    home_shop_id TEXT NOT NULL,
    member_name TEXT NOT NULL,
    target_shop_id TEXT NOT NULL,
    rice_kg REAL NOT NULL,
    ragi_kg REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'ALLOCATED',
    dispensed_at TEXT,
    tx_hash TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS welfare_alerts_v4 (
    alert_id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    ration_card_no TEXT NOT NULL,
    head_name TEXT NOT NULL,
    card_type TEXT NOT NULL DEFAULT 'AAY',
    missed_months INTEGER NOT NULL DEFAULT 2,
    reason TEXT NOT NULL,
    reported_by TEXT,
    status TEXT NOT NULL DEFAULT 'OPEN',
    volunteer_note TEXT,
    resolved_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS emergency_relief_v4 (
    relief_id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    beneficiary_id TEXT NOT NULL,
    beneficiary_name TEXT NOT NULL,
    kit_desc TEXT NOT NULL,
    dispensed_at TEXT NOT NULL,
    tx_hash TEXT NOT NULL,
    UNIQUE(shop_id, billing_month, beneficiary_id)
  );

  CREATE TABLE IF NOT EXISTS farmer_millet_offers_v4 (
    offer_id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    farmer_name TEXT NOT NULL,
    village_name TEXT NOT NULL,
    crop_type TEXT NOT NULL DEFAULT 'RAGI',
    quantity_kg REAL NOT NULL,
    msp_rate_per_kg REAL NOT NULL DEFAULT 42.9,
    status TEXT NOT NULL DEFAULT 'OFFERED',
    created_at TEXT NOT NULL,
    procured_at TEXT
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
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN scale_detected_kg REAL'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN scale_verified INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN scale_proof_photo TEXT'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN live_selfie TEXT'); } catch {}
try { db.exec('ALTER TABLE bookings_v4 ADD COLUMN liveness_method TEXT'); } catch {}
try { db.exec('ALTER TABLE member_splits_v4 ADD COLUMN live_selfie TEXT'); } catch {}
try { db.exec('ALTER TABLE member_splits_v4 ADD COLUMN liveness_method TEXT'); } catch {}
try { db.exec('ALTER TABLE audio_tokens_v4 ADD COLUMN live_selfie TEXT'); } catch {}
try { db.exec('ALTER TABLE audio_tokens_v4 ADD COLUMN liveness_method TEXT'); } catch {}

try { db.exec('ALTER TABLE ledger_chain_v4 ADD COLUMN witness_card_no TEXT'); } catch {}
try { db.exec("ALTER TABLE ledger_chain_v4 ADD COLUMN witness_status TEXT DEFAULT 'PENDING'"); } catch {}
try { db.exec('ALTER TABLE ledger_chain_v4 ADD COLUMN witness_hash TEXT'); } catch {}
try { db.exec('ALTER TABLE ledger_chain_v4 ADD COLUMN witnessed_at TEXT'); } catch {}
try { db.exec('ALTER TABLE ledger_chain_v4 ADD COLUMN scale_detected_kg REAL'); } catch {}
try { db.exec('ALTER TABLE ledger_chain_v4 ADD COLUMN scale_verified INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE ledger_chain_v4 ADD COLUMN scale_proof_photo TEXT'); } catch {}

try { db.exec('ALTER TABLE shops_v4 ADD COLUMN stock_verified_by_godown INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN last_challan_id TEXT'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN shop_lat REAL'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN shop_lng REAL'); } catch {}
try { db.exec("ALTER TABLE shops_v4 ADD COLUMN shift_geo_status TEXT DEFAULT 'UNVERIFIED'"); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN shift_distance_m REAL'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN emergency_mode INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN emergency_title TEXT'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN emergency_kits_total INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN emergency_kits_remaining INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN emergency_kit_desc TEXT'); } catch {}
try { db.exec('ALTER TABLE shops_v4 ADD COLUMN local_ragi_sourced_kg REAL NOT NULL DEFAULT 0'); } catch {}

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

function generateDtmfAudioCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    const bodyNum = crypto.randomInt(10000000, 99999999);
    const check = String(bodyNum % 97).padStart(2, '0');
    const code = `${bodyNum}${check}`;
    const exists = db.prepare('SELECT audio_code FROM audio_tokens_v4 WHERE audio_code = ?').get(code);
    if (!exists) return code;
  }
  const fallbackBody = Date.now() % 90000000 + 10000000;
  return `${fallbackBody}${String(fallbackBody % 97).padStart(2, '0')}`;
}

function isValidDtmfAudioCode(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length !== 10) return false;
  const body = Number(digits.slice(0, 8));
  const check = Number(digits.slice(8, 10));
  return body % 97 === check;
}

function appendToLedgerChain({
  shopId,
  billingMonth,
  rationCardNo,
  collectedBy,
  riceKg,
  ragiKg,
  isPortability,
  dispensedAt,
  scaleDetectedKg = null,
  scaleVerified = 0,
  scaleProofPhoto = null
}) {
  const latest = db.prepare('SELECT tx_hash FROM ledger_chain_v4 ORDER BY seq_no DESC LIMIT 1').get();
  const prevHash = latest ? latest.tx_hash : GENESIS_HASH;
  const txHash = computeLedgerTxHash(prevHash, shopId, billingMonth, rationCardNo, collectedBy, riceKg, ragiKg, dispensedAt);
  const info = db.prepare(`
    INSERT INTO ledger_chain_v4 (
      shop_id, billing_month, ration_card_no, collected_by, rice_kg, ragi_kg,
      is_portability, dispensed_at, prev_hash, tx_hash,
      scale_detected_kg, scale_verified, scale_proof_photo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    shopId,
    billingMonth,
    rationCardNo,
    collectedBy,
    Number(riceKg),
    Number(ragiKg),
    isPortability ? 1 : 0,
    dispensedAt,
    prevHash,
    txHash,
    scaleDetectedKg !== null && Number.isFinite(Number(scaleDetectedKg)) ? Number(scaleDetectedKg) : null,
    scaleVerified ? 1 : 0,
    sanitizePhoto(scaleProofPhoto)
  );
  return { seqNo: Number(info.lastInsertRowid), prevHash, txHash, txHashShort: txHash.slice(0, 12) };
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

// Phase 7: Seed 2 realistic OPEN Silent Hunger Welfare Radar alerts on first boot if table is empty
const welfareCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM welfare_alerts_v4').get();
if (!welfareCountRow || welfareCountRow.cnt === 0) {
  const seedNow = new Date().toISOString();
  const insertWelfareSeed = db.prepare(`
    INSERT INTO welfare_alerts_v4 (
      alert_id, shop_id, billing_month, ration_card_no, head_name, card_type,
      missed_months, reason, reported_by, status, created_at
    ) VALUES (?, ?, '2026-12', ?, ?, ?, 2, ?, ?, 'OPEN', ?)
  `);
  insertWelfareSeed.run(
    'WLF-202612-001',
    'FPS-563114-01',
    'KA-BGR-AAY-0108',
    'Muniyamma (Senior Citizen, Age 74)',
    'AAY',
    'MISSED_CYCLES',
    'Automated Silent Hunger Radar',
    seedNow
  );
  insertWelfareSeed.run(
    'WLF-202612-002',
    'FPS-563114-02',
    'KA-KGF-BPL-0294',
    'Narayanappa (Single-Member BPL Household)',
    'BPL',
    'BEDRIDDEN_ASSIST',
    'Grama-Mitra Neighbor Alert',
    seedNow
  );
}

// Phase 7: Seed 1 realistic local farmer Ragi offer on FPS-563114-01 if table is empty
const farmerOfferCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM farmer_millet_offers_v4').get();
if (!farmerOfferCountRow || farmerOfferCountRow.cnt === 0) {
  const seedNow = new Date().toISOString();
  db.prepare(`
    INSERT INTO farmer_millet_offers_v4 (
      offer_id, shop_id, billing_month, farmer_name, village_name, crop_type,
      quantity_kg, msp_rate_per_kg, status, created_at
    ) VALUES ('FRM-202612-001', 'FPS-563114-01', '2026-12', 'Basavaraju S', 'Bangarapet Hobli', 'RAGI', 250, 42.9, 'OFFERED', ?)
  `).run(seedNow);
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
           ragi_stock_total_kg, ragi_stock_remaining_kg,
           emergency_mode, emergency_title, emergency_kits_total, emergency_kits_remaining,
           emergency_kit_desc, local_ragi_sourced_kg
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

  // Align any pending un-dispensed BOOKED slots with the new commodity mode (preserving any member splits)
  const pendingBookings = db.prepare(`
    SELECT booking_id, ration_card_no, card_type, member_count FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ? AND status = 'BOOKED'
  `).all(shopId, challan.billing_month);
  const updatePendingStmt = db.prepare('UPDATE bookings_v4 SET rice_kg = ?, ragi_kg = ? WHERE booking_id = ?');
  const sumSplitStmt = db.prepare(`
    SELECT COALESCE(SUM(rice_kg), 0) AS splitRice, COALESCE(SUM(ragi_kg), 0) AS splitRagi
    FROM member_splits_v4 WHERE billing_month = ? AND ration_card_no = ?
  `);
  for (const pb of pendingBookings) {
    const q = calculateQuota(pb.card_type, pb.member_count, mode);
    const sp = sumSplitStmt.get(challan.billing_month, pb.ration_card_no);
    updatePendingStmt.run(
      Math.max(0, Number((q.riceKg - Number(sp?.splitRice || 0)).toFixed(2))),
      Math.max(0, Number((q.ragiKg - Number(sp?.splitRagi || 0)).toFixed(2))),
      pb.booking_id
    );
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

    const splitDispStats = db.prepare(`
      SELECT
        COUNT(*) AS splitDispCount,
        COALESCE(SUM(rice_kg), 0) AS splitRiceKg,
        COALESCE(SUM(ragi_kg), 0) AS splitRagiKg
      FROM member_splits_v4
      WHERE target_shop_id = ? AND billing_month = ? AND status = 'DISPENSED'
    `).get(shop.shop_id, month);

    const transparency = getTransparencySummary(shop.shop_id, month);

    const bookedCount = stats.bookedCount || 0;
    const dispensedCount = (stats.dispensedCount || 0) + (splitDispStats.splitDispCount || 0);
    const partialCount = stats.partialCount || 0;
    const portabilityCount = (stats.portabilityCount || 0) + (splitDispStats.splitDispCount || 0);
    const riceDispensedKg = Number((Number(stats.riceDispensedKg || 0) + Number(splitDispStats.splitRiceKg || 0)).toFixed(2));
    const ragiDispensedKg = Number((Number(stats.ragiDispensedKg || 0) + Number(splitDispStats.splitRagiKg || 0)).toFixed(2));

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

    const witnessStats = db.prepare(`
      SELECT
        COUNT(*) AS totalEntries,
        SUM(CASE WHEN witness_status = 'CONFIRMED' THEN 1 ELSE 0 END) AS confirmedCount,
        SUM(CASE WHEN witness_status = 'DISPUTED' THEN 1 ELSE 0 END) AS disputedCount
      FROM ledger_chain_v4
      WHERE shop_id = ? AND billing_month = ?
    `).get(shop.shop_id, month);

    const witnessConfirmedCount = witnessStats.confirmedCount || 0;
    const witnessDisputedCount = witnessStats.disputedCount || 0;
    const totalChainEntries = witnessStats.totalEntries || 0;
    const witnessCoveragePercent = totalChainEntries > 0
      ? Math.round(((witnessConfirmedCount + witnessDisputedCount) / totalChainEntries) * 100)
      : 0;

    const anomalies = [];
    if (transparency.lessWeightCount > 0) {
      anomalies.push(`Weight Shortage Reports (${transparency.lessWeightCount})`);
    }
    if (transparency.extraMoneyCount > 0) {
      anomalies.push(`Extra Money Reports (${transparency.extraMoneyCount})`);
    }
    if (witnessDisputedCount > 0) {
      anomalies.push(`Peer Witness Disputes (${witnessDisputedCount})`);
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
      witnessConfirmedCount,
      witnessDisputedCount,
      witnessCoveragePercent,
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

  const hamletBundles = db.prepare(`
    SELECT b.*, s.shop_name,
      (SELECT COUNT(*) FROM hamlet_bundle_items_v4 i WHERE i.bundle_id = b.bundle_id) AS householdCount,
      (SELECT COUNT(*) FROM hamlet_bundle_items_v4 i WHERE i.bundle_id = b.bundle_id AND i.delivery_status = 'IN_TRANSIT') AS inTransitCount,
      (SELECT COUNT(*) FROM hamlet_bundle_items_v4 i WHERE i.bundle_id = b.bundle_id AND i.delivery_status = 'DOORSTEP_DELIVERED') AS deliveredCount,
      (SELECT COALESCE(SUM(rice_kg), 0) FROM hamlet_bundle_items_v4 i WHERE i.bundle_id = b.bundle_id) AS totalRiceKg,
      (SELECT COALESCE(SUM(ragi_kg), 0) FROM hamlet_bundle_items_v4 i WHERE i.bundle_id = b.bundle_id) AS totalRagiKg
    FROM hamlet_bundles_v4 b
    LEFT JOIN shops_v4 s ON s.shop_id = b.shop_id
    WHERE b.billing_month = ?
    ORDER BY b.created_at DESC
    LIMIT 15
  `).all(month);

  const welfareAlerts = db.prepare(`
    SELECT w.*, s.shop_name, s.village_name
    FROM welfare_alerts_v4 w
    LEFT JOIN shops_v4 s ON s.shop_id = w.shop_id
    ORDER BY
      CASE w.status WHEN 'OPEN' THEN 0 WHEN 'VISIT_ASSIGNED' THEN 1 ELSE 2 END ASC,
      w.created_at DESC
  `).all();

  const vulnerablePendingCount = welfareAlerts.filter((w) => w.status !== 'ASSISTED').length;

  const farmerOffers = db.prepare(`
    SELECT f.*, s.shop_name
    FROM farmer_millet_offers_v4 f
    LEFT JOIN shops_v4 s ON s.shop_id = f.shop_id
    WHERE f.billing_month = ?
    ORDER BY CASE WHEN f.status = 'OFFERED' THEN 0 ELSE 1 END ASC, f.created_at DESC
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
      totalAlerts,
      vulnerablePendingCount
    },
    shops: shopsOverview,
    reallocationSuggestions,
    grievances,
    recentChallans,
    hamletBundles,
    welfareAlerts,
    vulnerablePendingCount,
    farmerOffers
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
  if (!currentPin || hashPin(currentPin) !== shop.pin_hash) {
    return res.status(401).json({ error: 'Current Security PIN is required and must match the registered shop PIN.' });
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
    SELECT booking_id, ration_card_no, card_type, member_count FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ? AND status = 'BOOKED'
  `).all(shopId, month);
  const updatePendingStmt = db.prepare('UPDATE bookings_v4 SET rice_kg = ?, ragi_kg = ? WHERE booking_id = ?');
  const sumSplitStmt2 = db.prepare(`
    SELECT COALESCE(SUM(rice_kg), 0) AS splitRice, COALESCE(SUM(ragi_kg), 0) AS splitRagi
    FROM member_splits_v4 WHERE billing_month = ? AND ration_card_no = ?
  `);
  for (const pb of pendingBookings) {
    const q = calculateQuota(pb.card_type, pb.member_count, mode);
    const sp = sumSplitStmt2.get(month, pb.ration_card_no);
    updatePendingStmt.run(
      Math.max(0, Number((q.riceKg - Number(sp?.splitRice || 0)).toFixed(2))),
      Math.max(0, Number((q.ragiKg - Number(sp?.splitRagi || 0)).toFixed(2))),
      pb.booking_id
    );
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
  const existingSplitRow = db.prepare(`
    SELECT COALESCE(SUM(rice_kg), 0) AS splitRice, COALESCE(SUM(ragi_kg), 0) AS splitRagi
    FROM member_splits_v4
    WHERE billing_month = ? AND ration_card_no = ?
  `).get(month, rc);
  const netRiceKg = Math.max(0, Number((quota.riceKg - Number(existingSplitRow?.splitRice || 0)).toFixed(2)));
  const netRagiKg = Math.max(0, Number((quota.ragiKg - Number(existingSplitRow?.splitRagi || 0)).toFixed(2)));
  const bookingId = `bk-${shopId}-${month}-${nextToken}-${Date.now()}`;

  db.prepare(`
    INSERT INTO bookings_v4 (
      booking_id, shop_id, home_shop_id, is_portability, billing_month, ration_card_no, card_type, head_name, head_photo, member_count,
      rice_kg, ragi_kg, rice_dispensed_so_far, ragi_dispensed_so_far, split_trips_count,
      token_number, slot_start, slot_end, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, 'BOOKED', ?)
  `).run(
    bookingId, shopId, cleanHomeShop, isPortability, month, rc, cardType || 'BPL', headName.trim(), safePhoto,
    Math.max(1, Number(memberCount) || 1), netRiceKg, netRagiKg, nextToken, slotStart, slotEnd, new Date().toISOString()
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
    requestedRagiKg,
    liveSelfie,
    livenessMethod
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

  const safeLiveSelfie = sanitizePhoto(liveSelfie);
  const cleanLivenessMethod = livenessMethod ? String(livenessMethod).trim().slice(0, 64) : null;
  if (safeLiveSelfie || cleanLivenessMethod) {
    db.prepare(`
      UPDATE bookings_v4
      SET live_selfie = COALESCE(?, live_selfie),
          liveness_method = COALESCE(?, liveness_method)
      WHERE booking_id = ?
    `).run(safeLiveSelfie, cleanLivenessMethod, booking.booking_id);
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

// Scan & Verify Beneficiary QR Pass (Split-Trip + Portability + Optical Scale Proof + Hash-Chain Ledger)
app.post('/api/dealer/scan-qr', (req, res) => {
  const { pin, biometricVerified, qrString, scaleDetectedKg, scaleVerified, scaleProofPhoto } = req.body;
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

  // Phase 7 #1: Member-Level Split Portability QR Dispensation
  if (payload.t === 'MEMBER_SPLIT') {
    const split = db.prepare('SELECT * FROM member_splits_v4 WHERE split_id = ?').get(String(payload.sid || '').trim());
    if (!split) {
      return res.status(404).json({ error: `Member split allocation ${payload.sid} not found.` });
    }
    if (String(split.target_shop_id).trim().toUpperCase() !== shopId) {
      return res.status(403).json({
        error: `Wrong Fair Price Shop: Member split was allocated for ${split.target_shop_id}, not ${shopId}.`
      });
    }
    if (split.status === 'DISPENSED') {
      return res.status(409).json({
        error: `Duplicate blocked: Member split share for ${split.member_name} was already dispensed.`
      });
    }

    const dispensedAt = new Date().toISOString();
    const tripRice = Number(split.rice_kg || 0);
    const tripRagi = Number(split.ragi_kg || 0);
    const collectedByLabel = `${split.member_name} (Member Split)`;
    const safeScalePhoto = sanitizePhoto(scaleProofPhoto);
    const parsedScaleKg = scaleDetectedKg !== undefined && scaleDetectedKg !== null && Number.isFinite(Number(scaleDetectedKg))
      ? Number(scaleDetectedKg)
      : null;
    const scaleVerFlag = scaleVerified || parsedScaleKg !== null ? 1 : 0;

    const chainEntry = appendToLedgerChain({
      shopId,
      billingMonth: split.billing_month,
      rationCardNo: split.ration_card_no,
      collectedBy: collectedByLabel,
      riceKg: tripRice,
      ragiKg: tripRagi,
      isPortability: true,
      dispensedAt,
      scaleDetectedKg: parsedScaleKg,
      scaleVerified: scaleVerFlag,
      scaleProofPhoto: safeScalePhoto
    });

    if (payload.nonce) {
      db.prepare('INSERT OR IGNORE INTO used_qr_nonces_v4 (nonce, used_at) VALUES (?, ?)').run(String(payload.nonce), dispensedAt);
    }

    db.prepare(`
      UPDATE member_splits_v4
      SET status = 'DISPENSED', dispensed_at = ?, tx_hash = ?
      WHERE split_id = ?
    `).run(dispensedAt, chainEntry.txHash, split.split_id);

    db.prepare(`
      UPDATE shops_v4
      SET rice_stock_remaining_kg = MAX(0, rice_stock_remaining_kg - ?),
          ragi_stock_remaining_kg = MAX(0, ragi_stock_remaining_kg - ?),
          updated_at = ?
      WHERE shop_id = ?
    `).run(tripRice, tripRagi, dispensedAt, shopId);

    const session = sanitizeShop(getShopRow(shopId));
    return res.json({
      valid: true,
      session,
      receipt: {
        receiptId: `SPL-${split.split_id.slice(-6)}-${Date.now().toString().slice(-4)}`,
        seqNo: chainEntry.seqNo,
        shopId,
        shopName: session.shop_name,
        homeShopId: split.home_shop_id,
        isPortability: true,
        isMemberSplit: true,
        splitId: split.split_id,
        rationCardNo: split.ration_card_no,
        cardType: 'SPLIT',
        headName: split.member_name,
        beneficiaryName: split.member_name,
        collectedBy: collectedByLabel,
        dealerVerified: true,
        isProxy: false,
        proxyName: null,
        photo: split.live_selfie || null,
        beneficiaryPhoto: split.live_selfie || null,
        liveSelfie: split.live_selfie || null,
        livenessMethod: split.liveness_method || null,
        proxyPhoto: null,
        tokenNumber: 'SPLIT',
        slotTime: 'Member Split Portability',
        riceKg: tripRice,
        ragiKg: tripRagi,
        remainingRiceKg: 0,
        remainingRagiKg: 0,
        isPartial: false,
        status: 'DISPENSED',
        txHash: chainEntry.txHash,
        txHashShort: chainEntry.txHashShort,
        scaleDetectedKg: parsedScaleKg,
        scaleVerified: scaleVerFlag === 1,
        scaleProofPhoto: safeScalePhoto,
        dispensedAt
      }
    });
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
  const safeScalePhoto = sanitizePhoto(scaleProofPhoto);
  const parsedScaleKg = scaleDetectedKg !== undefined && scaleDetectedKg !== null && Number.isFinite(Number(scaleDetectedKg))
    ? Number(scaleDetectedKg)
    : null;
  const scaleVerFlag = scaleVerified || parsedScaleKg !== null ? 1 : 0;

  // Append to Tamper-Proof SHA-256 Hash-Chained Ledger
  const chainEntry = appendToLedgerChain({
    shopId,
    billingMonth: payload.mo,
    rationCardNo: booking.ration_card_no,
    collectedBy: collectedByLabel,
    riceKg: tripRice,
    ragiKg: tripRagi,
    isPortability,
    dispensedAt,
    scaleDetectedKg: parsedScaleKg,
    scaleVerified: scaleVerFlag,
    scaleProofPhoto: safeScalePhoto
  });

  if (payload.nonce) {
    db.prepare('INSERT OR IGNORE INTO used_qr_nonces_v4 (nonce, used_at) VALUES (?, ?)').run(String(payload.nonce), dispensedAt);
  }

  db.prepare(`
    UPDATE bookings_v4
    SET status = ?, dealer_verified = 1, collected_by = ?, dispensed_at = ?,
        rice_dispensed_so_far = ?, ragi_dispensed_so_far = ?,
        split_trips_count = COALESCE(split_trips_count, 0) + 1,
        last_tx_hash = ?,
        scale_detected_kg = COALESCE(?, scale_detected_kg),
        scale_verified = CASE WHEN ? = 1 THEN 1 ELSE scale_verified END,
        scale_proof_photo = COALESCE(?, scale_proof_photo)
    WHERE booking_id = ?
  `).run(
    nextStatus,
    collectedByLabel,
    dispensedAt,
    newRiceDispensed,
    newRagiDispensed,
    chainEntry.txHash,
    parsedScaleKg,
    scaleVerFlag,
    safeScalePhoto,
    booking.booking_id
  );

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
      seqNo: chainEntry.seqNo,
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
      liveSelfie: booking.live_selfie || null,
      livenessMethod: booking.liveness_method || null,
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
      scaleDetectedKg: parsedScaleKg,
      scaleVerified: scaleVerFlag === 1,
      scaleProofPhoto: safeScalePhoto,
      dispensedAt
    }
  });
});

// Phase 6 #2: Attach Optical Scale Weight & Photo Proof post-scan without blocking queue
app.post('/api/dealer/attach-scale-proof', (req, res) => {
  const { pin, biometricVerified, billingMonth, rationCardNo, seqNo, scaleDetectedKg, scaleProofPhoto } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Owner PIN + Biometric shift unlock required.' });
  }
  const rc = String(rationCardNo || '').trim().toUpperCase();
  const month = billingMonth || '2026-12';
  const parsedKg = Number.isFinite(Number(scaleDetectedKg)) && String(scaleDetectedKg ?? '').trim() !== ''
    ? Number(Number(scaleDetectedKg).toFixed(2))
    : null;
  const safePhoto = sanitizePhoto(scaleProofPhoto);

  if (!rc || (parsedKg === null && !safePhoto)) {
    return res.status(400).json({ error: 'Provide scale weight (kg) or captured scale photo.' });
  }

  db.prepare(`
    UPDATE bookings_v4
    SET scale_detected_kg = COALESCE(?, scale_detected_kg),
        scale_verified = 1,
        scale_proof_photo = COALESCE(?, scale_proof_photo)
    WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?
  `).run(parsedKg, safePhoto, shopId, month, rc);

  if (seqNo) {
    db.prepare(`
      UPDATE ledger_chain_v4
      SET scale_detected_kg = COALESCE(?, scale_detected_kg),
          scale_verified = 1,
          scale_proof_photo = COALESCE(?, scale_proof_photo)
      WHERE seq_no = ? AND shop_id = ?
    `).run(parsedKg, safePhoto, Number(seqNo), shopId);
  } else {
    const latestSeq = db.prepare(`
      SELECT seq_no FROM ledger_chain_v4
      WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?
      ORDER BY seq_no DESC LIMIT 1
    `).get(shopId, month, rc);
    if (latestSeq) {
      db.prepare(`
        UPDATE ledger_chain_v4
        SET scale_detected_kg = COALESCE(?, scale_detected_kg),
            scale_verified = 1,
            scale_proof_photo = COALESCE(?, scale_proof_photo)
        WHERE seq_no = ?
      `).run(parsedKg, safePhoto, latestSeq.seq_no);
    }
  }

  res.json({
    attached: true,
    scaleDetectedKg: parsedKg,
    scaleVerified: true,
    scaleProofPhoto: safePhoto
  });
});

// Phase 6 #1: Queue-as-a-Witness ("Human Consensus" Peer Verification)
app.get('/api/witness/pending/:rationCardNo', (req, res) => {
  const shopId = resolveShopId(req);
  const rc = String(req.params.rationCardNo || '').trim().toUpperCase();
  const month = req.query.month || '2026-12';

  const myBooking = db.prepare(`
    SELECT token_number, status FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?
  `).get(shopId, month, rc);

  if (!myBooking) {
    return res.json({ pendingWitness: null });
  }

  // First check immediately preceding token (token_number - 1), then fallback to most recent pending within 30 mins
  const cutoffIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  let candidate = null;

  if (Number(myBooking.token_number) > 1) {
    candidate = db.prepare(`
      SELECT l.seq_no, l.ration_card_no, l.rice_kg, l.ragi_kg, l.dispensed_at,
             b.token_number, b.head_name
      FROM ledger_chain_v4 l
      JOIN bookings_v4 b ON b.shop_id = l.shop_id AND b.billing_month = l.billing_month AND b.ration_card_no = l.ration_card_no
      WHERE l.shop_id = ? AND l.billing_month = ? AND b.token_number = ?
        AND l.ration_card_no != ? AND COALESCE(l.witness_status, 'PENDING') = 'PENDING'
      ORDER BY l.seq_no DESC LIMIT 1
    `).get(shopId, month, Number(myBooking.token_number) - 1, rc);
  }

  if (!candidate) {
    candidate = db.prepare(`
      SELECT l.seq_no, l.ration_card_no, l.rice_kg, l.ragi_kg, l.dispensed_at,
             b.token_number, b.head_name
      FROM ledger_chain_v4 l
      JOIN bookings_v4 b ON b.shop_id = l.shop_id AND b.billing_month = l.billing_month AND b.ration_card_no = l.ration_card_no
      WHERE l.shop_id = ? AND l.billing_month = ? AND l.ration_card_no != ?
        AND COALESCE(l.witness_status, 'PENDING') = 'PENDING'
        AND l.dispensed_at >= ?
      ORDER BY l.seq_no DESC LIMIT 1
    `).get(shopId, month, rc, cutoffIso);
  }

  if (!candidate) {
    return res.json({ pendingWitness: null });
  }

  res.json({
    pendingWitness: {
      seqNo: candidate.seq_no,
      targetToken: candidate.token_number,
      targetHeadName: candidate.head_name,
      riceKg: candidate.rice_kg,
      ragiKg: candidate.ragi_kg,
      dispensedAt: candidate.dispensed_at
    }
  });
});

app.post('/api/witness/confirm', (req, res) => {
  const { seqNo, witnessCardNo, billingMonth, confirmed } = req.body;
  const shopId = resolveShopId(req);
  const wrc = String(witnessCardNo || '').trim().toUpperCase();
  const month = billingMonth || '2026-12';

  if (!seqNo || !wrc || typeof confirmed !== 'boolean') {
    return res.status(400).json({ error: 'seqNo, witnessCardNo, and confirmed (boolean) are required.' });
  }

  const witnessBooking = db.prepare(`
    SELECT booking_id FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?
  `).get(shopId, month, wrc);
  if (!witnessBooking) {
    return res.status(403).json({ error: 'Only citizens with an active booking at this shop can act as a peer witness.' });
  }

  const entry = db.prepare('SELECT * FROM ledger_chain_v4 WHERE seq_no = ? AND shop_id = ?').get(Number(seqNo), shopId);
  if (!entry) {
    return res.status(404).json({ error: 'Ledger entry not found for witness co-signature.' });
  }
  if (entry.ration_card_no === wrc) {
    return res.status(403).json({ error: 'Self-witnessing is not permitted.' });
  }
  if (entry.witness_status && entry.witness_status !== 'PENDING') {
    return res.status(409).json({ error: 'This delivery has already been peer-witnessed.' });
  }

  const status = confirmed ? 'CONFIRMED' : 'DISPUTED';
  const now = new Date().toISOString();
  const witnessHash = crypto
    .createHash('sha256')
    .update(`${entry.tx_hash}|${wrc}|${status}|${now}`)
    .digest('hex');

  db.prepare(`
    UPDATE ledger_chain_v4
    SET witness_card_no = ?, witness_status = ?, witness_hash = ?, witnessed_at = ?
    WHERE seq_no = ?
  `).run(wrc, status, witnessHash, now, entry.seq_no);

  res.json({
    recorded: true,
    seqNo: entry.seq_no,
    witnessStatus: status,
    witnessHashShort: witnessHash.slice(0, 12)
  });
});

// Phase 6 #3: "Ration-Over-Sound" (GSM-Safe 10-Digit DTMF Audio-Modulated Tokens for Keypad Phones)
app.post('/api/auth/issue-audio-token', (req, res) => {
  const { rationCardNo, billingMonth, memberName, requestedRiceKg, requestedRagiKg, livenessPassed, liveSelfie, livenessMethod } = req.body;
  const shopId = resolveShopId(req);
  if (!livenessPassed) {
    return res.status(400).json({ error: 'Face verification is required before generating an audio token.' });
  }
  const rc = String(rationCardNo || '').trim().toUpperCase();
  const month = billingMonth || '2026-12';

  const booking = db.prepare('SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?').get(shopId, month, rc);
  if (!booking) {
    return res.status(400).json({ error: 'Book your 5-minute ration slot first before generating an audio token.' });
  }

  const remainingRice = Math.max(0, Number(booking.rice_kg || 0) - Number(booking.rice_dispensed_so_far || 0));
  const remainingRagi = Math.max(0, Number(booking.ragi_kg || 0) - Number(booking.ragi_dispensed_so_far || 0));
  if (booking.status === 'DISPENSED' || (remainingRice <= 0 && remainingRagi <= 0)) {
    return res.status(409).json({ error: 'Ration has already been fully collected for this month.' });
  }

  const tripRice =
    requestedRiceKg !== undefined && requestedRiceKg !== null && String(requestedRiceKg).trim() !== ''
      ? Math.max(0, Math.min(remainingRice, Number(requestedRiceKg)))
      : remainingRice;
  const tripRagi =
    requestedRagiKg !== undefined && requestedRagiKg !== null && String(requestedRagiKg).trim() !== ''
      ? Math.max(0, Math.min(remainingRagi, Number(requestedRagiKg)))
      : remainingRagi;

  if (tripRice <= 0 && tripRagi <= 0) {
    return res.status(400).json({ error: 'Requested Rice/Ragi weight must be greater than 0 kg.' });
  }

  const audioCode = generateDtmfAudioCode();
  const expiresAtMs = Date.now() + 15 * 60 * 1000; // 15 minutes
  const now = new Date().toISOString();
  const safeLiveSelfie = sanitizePhoto(liveSelfie);
  const cleanLivenessMethod = livenessMethod ? String(livenessMethod).trim().slice(0, 64) : null;

  if (safeLiveSelfie || cleanLivenessMethod) {
    db.prepare(`
      UPDATE bookings_v4
      SET live_selfie = COALESCE(?, live_selfie),
          liveness_method = COALESCE(?, liveness_method)
      WHERE booking_id = ?
    `).run(safeLiveSelfie, cleanLivenessMethod, booking.booking_id);
  }

  db.prepare(`
    INSERT INTO audio_tokens_v4 (
      audio_code, shop_id, billing_month, ration_card_no, member_name,
      rice_kg, ragi_kg, expires_at, used, live_selfie, liveness_method, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
  `).run(
    audioCode,
    shopId,
    month,
    rc,
    String(memberName || booking.head_name).trim(),
    tripRice,
    tripRagi,
    expiresAtMs,
    safeLiveSelfie,
    cleanLivenessMethod,
    now
  );

  res.json({
    audioCode,
    expiresAt: new Date(expiresAtMs).toISOString(),
    riceKg: tripRice,
    ragiKg: tripRagi
  });
});

app.post('/api/dealer/redeem-audio-token', (req, res) => {
  const { pin, biometricVerified, audioCode } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Owner PIN + Biometric shift unlock required.' });
  }

  const cleanCode = String(audioCode || '').replace(/\D/g, '');
  if (!isValidDtmfAudioCode(cleanCode)) {
    return res.status(400).json({ error: 'Invalid 10-digit DTMF Audio Code checksum. Please re-listen or re-enter.' });
  }

  const tokenRow = db.prepare('SELECT * FROM audio_tokens_v4 WHERE audio_code = ?').get(cleanCode);
  if (!tokenRow) {
    return res.status(404).json({ error: 'Audio token not found.' });
  }
  if (tokenRow.shop_id !== shopId) {
    return res.status(403).json({ error: `Wrong Fair Price Shop: Audio token was issued for ${tokenRow.shop_id}.` });
  }
  if (tokenRow.used === 1) {
    return res.status(409).json({ error: 'Duplicate blocked: This DTMF audio token was already redeemed.' });
  }
  if (Date.now() > Number(tokenRow.expires_at)) {
    return res.status(410).json({ error: 'This 15-minute DTMF audio token has expired. Generate a fresh code.' });
  }

  const booking = db.prepare(`
    SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?
  `).get(shopId, tokenRow.billing_month, tokenRow.ration_card_no);
  if (!booking) {
    return res.status(404).json({ error: 'Linked ration slot booking not found.' });
  }

  const remRice = Math.max(0, Number(booking.rice_kg || 0) - Number(booking.rice_dispensed_so_far || 0));
  const remRagi = Math.max(0, Number(booking.ragi_kg || 0) - Number(booking.ragi_dispensed_so_far || 0));
  if (booking.status === 'DISPENSED' || (remRice <= 0 && remRagi <= 0)) {
    return res.status(409).json({ error: 'Ration quota already fully collected for this month.' });
  }

  const tripRice = Math.max(0, Math.min(remRice, Number(tokenRow.rice_kg)));
  const tripRagi = Math.max(0, Math.min(remRagi, Number(tokenRow.ragi_kg)));
  const newRiceDisp = Number((Number(booking.rice_dispensed_so_far || 0) + tripRice).toFixed(2));
  const newRagiDisp = Number((Number(booking.ragi_dispensed_so_far || 0) + tripRagi).toFixed(2));
  const remRiceAfter = Math.max(0, Number((Number(booking.rice_kg || 0) - newRiceDisp).toFixed(2)));
  const remRagiAfter = Math.max(0, Number((Number(booking.ragi_kg || 0) - newRagiDisp).toFixed(2)));
  const isCompleted = remRiceAfter <= 0 && remRagiAfter <= 0;
  const nextStatus = isCompleted ? 'DISPENSED' : 'PARTIAL';
  const dispensedAt = new Date().toISOString();

  db.prepare('UPDATE audio_tokens_v4 SET used = 1 WHERE audio_code = ?').run(cleanCode);

  const chainEntry = appendToLedgerChain({
    shopId,
    billingMonth: tokenRow.billing_month,
    rationCardNo: booking.ration_card_no,
    collectedBy: `${tokenRow.member_name} (DTMF Audio)`,
    riceKg: tripRice,
    ragiKg: tripRagi,
    isPortability: booking.is_portability === 1,
    dispensedAt
  });

  db.prepare(`
    UPDATE bookings_v4
    SET status = ?, dealer_verified = 1, collected_by = ?, dispensed_at = ?,
        rice_dispensed_so_far = ?, ragi_dispensed_so_far = ?,
        split_trips_count = COALESCE(split_trips_count, 0) + 1,
        last_tx_hash = ?
    WHERE booking_id = ?
  `).run(nextStatus, `${tokenRow.member_name} (DTMF Audio)`, dispensedAt, newRiceDisp, newRagiDisp, chainEntry.txHash, booking.booking_id);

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
      receiptId: `DTMF-${booking.token_number}-${Date.now().toString().slice(-5)}`,
      seqNo: chainEntry.seqNo,
      authChannel: 'AUDIO_DTMF_KEYPAD',
      shopId,
      shopName: session.shop_name,
      homeShopId: booking.home_shop_id || shopId,
      isPortability: booking.is_portability === 1,
      rationCardNo: booking.ration_card_no,
      cardType: booking.card_type,
      headName: booking.head_name,
      beneficiaryName: tokenRow.member_name,
      collectedBy: `${tokenRow.member_name} (DTMF Audio)`,
      dealerVerified: true,
      isProxy: false,
      proxyName: null,
      photo: beneficiaryPhoto,
      beneficiaryPhoto,
      liveSelfie: tokenRow.live_selfie || booking.live_selfie || null,
      livenessMethod: tokenRow.liveness_method || booking.liveness_method || null,
      proxyPhoto: null,
      tokenNumber: booking.token_number,
      slotTime: `${booking.slot_start} - ${booking.slot_end}`,
      riceKg: tripRice,
      ragiKg: tripRagi,
      remainingRiceKg: remRiceAfter,
      remainingRagiKg: remRagiAfter,
      isPartial: !isCompleted,
      status: nextStatus,
      txHash: chainEntry.txHash,
      txHashShort: chainEntry.txHashShort,
      dispensedAt
    }
  });
});

// Phase 6 #4: Grama-Mitra "Hamlet Bundle QR" (Collective Last-Mile Pickup for Remote Villages)
app.post('/api/hamlet/create', (req, res) => {
  const { billingMonth, hamletName, carrierName, carrierPhone, carrierPhoto } = req.body;
  const shopId = resolveShopId(req);
  const cleanHamlet = String(hamletName || '').trim();
  const cleanCarrier = String(carrierName || '').trim();
  if (!cleanHamlet || !cleanCarrier) {
    return res.status(400).json({ error: 'Hamlet / Village Name and Volunteer Carrier Name are required.' });
  }
  const shop = getShopRow(shopId);
  if (!shop) {
    return res.status(404).json({ error: `Fair Price Shop ${shopId} not found.` });
  }

  const month = billingMonth || '2026-12';
  const bundleId = `BND-${Date.now()}-${crypto.randomInt(100, 999)}`;
  let joinCode = `HML-${crypto.randomInt(1000, 9999)}`;
  while (db.prepare('SELECT bundle_id FROM hamlet_bundles_v4 WHERE join_code = ?').get(joinCode)) {
    joinCode = `HML-${crypto.randomInt(1000, 9999)}`;
  }

  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO hamlet_bundles_v4 (
      bundle_id, join_code, shop_id, billing_month, hamlet_name, carrier_name,
      carrier_phone, carrier_photo, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'COLLECTING', ?)
  `).run(
    bundleId,
    joinCode,
    shopId,
    month,
    cleanHamlet,
    cleanCarrier,
    carrierPhone ? String(carrierPhone).trim() : null,
    sanitizePhoto(carrierPhoto),
    now
  );

  const bundle = db.prepare('SELECT * FROM hamlet_bundles_v4 WHERE bundle_id = ?').get(bundleId);
  res.status(201).json({ bundle });
});

app.post('/api/hamlet/join', (req, res) => {
  const { joinCode, rationCardNo, headName, headPhoto, cardType, memberCount, billingMonth, livenessPassed, liveSelfie, livenessMethod } = req.body;
  if (!livenessPassed) {
    return res.status(400).json({ error: 'Face verification is required to join a Hamlet Collective Pickup.' });
  }
  const code = String(joinCode || '').trim().toUpperCase();
  const rc = String(rationCardNo || '').trim().toUpperCase();
  if (!code || !rc || !String(headName || '').trim()) {
    return res.status(400).json({ error: 'Join Code, Ration Card Number, and Head of Family Name are required.' });
  }

  const bundle = db.prepare('SELECT * FROM hamlet_bundles_v4 WHERE join_code = ?').get(code);
  if (!bundle) {
    return res.status(404).json({ error: `Hamlet Pickup Group ${code} not found.` });
  }
  if (bundle.status !== 'COLLECTING') {
    return res.status(409).json({ error: `Hamlet Pickup Group ${code} is already ${bundle.status} and closed to new members.` });
  }

  const month = billingMonth || bundle.billing_month || '2026-12';
  // Ensure household has a booking at bundle's shop (auto-books if not booked & not already dispensed)
  let booking = db.prepare(`
    SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?
  `).get(bundle.shop_id, month, rc);

  if (!booking) {
    try {
      const bookRes = bookNextSlotTx({
        shopId: bundle.shop_id,
        homeShopId: bundle.shop_id,
        rationCardNo: rc,
        cardType: cardType || 'BPL',
        headName: String(headName).trim(),
        headPhoto: headPhoto || null,
        memberCount: Math.max(1, Number(memberCount) || 1),
        billingMonth: month
      });
      booking = bookRes.booking;
    } catch (err) {
      return res.status(err.statusCode || 400).json({ error: err.message });
    }
  } else if (booking.status === 'DISPENSED') {
    return res.status(409).json({ error: 'Ration has already been collected for this household this month.' });
  }

  const remRice = Math.max(0, Number(booking.rice_kg || 0) - Number(booking.rice_dispensed_so_far || 0));
  const remRagi = Math.max(0, Number(booking.ragi_kg || 0) - Number(booking.ragi_dispensed_so_far || 0));

  const safeLiveSelfie = sanitizePhoto(liveSelfie);
  const cleanLivenessMethod = livenessMethod ? String(livenessMethod).trim().slice(0, 64) : null;
  if (safeLiveSelfie || cleanLivenessMethod) {
    db.prepare(`
      UPDATE bookings_v4
      SET live_selfie = COALESCE(?, live_selfie),
          liveness_method = COALESCE(?, liveness_method)
      WHERE booking_id = ?
    `).run(safeLiveSelfie, cleanLivenessMethod, booking.booking_id);
  }

  const existingItem = db.prepare(`
    SELECT * FROM hamlet_bundle_items_v4 WHERE bundle_id = ? AND ration_card_no = ?
  `).get(bundle.bundle_id, rc);
  if (existingItem) {
    return res.json({ bundle, item: existingItem, doorstepPin: existingItem.doorstep_pin });
  }

  const doorstepPin = String(crypto.randomInt(1000, 9999));
  db.prepare(`
    INSERT INTO hamlet_bundle_items_v4 (
      bundle_id, ration_card_no, head_name, head_photo, rice_kg, ragi_kg, doorstep_pin, delivery_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'JOINED')
  `).run(bundle.bundle_id, rc, String(headName).trim(), sanitizePhoto(headPhoto) || booking.head_photo || null, remRice, remRagi, doorstepPin);

  const item = db.prepare('SELECT * FROM hamlet_bundle_items_v4 WHERE bundle_id = ? AND ration_card_no = ?').get(bundle.bundle_id, rc);
  res.json({ bundle, item, doorstepPin });
});

app.get('/api/hamlet/status/:joinCode', (req, res) => {
  const code = String(req.params.joinCode || '').trim().toUpperCase();
  const bundle = db.prepare('SELECT * FROM hamlet_bundles_v4 WHERE join_code = ?').get(code);
  if (!bundle) {
    return res.status(404).json({ error: `Hamlet Pickup Group ${code} not found.` });
  }
  // Mask doorstep_pin so only the owning household knows their private delivery PIN
  const items = db.prepare(`
    SELECT id, bundle_id, ration_card_no, head_name, head_photo, rice_kg, ragi_kg,
           delivery_status, delivered_at
    FROM hamlet_bundle_items_v4
    WHERE bundle_id = ?
    ORDER BY id ASC
  `).all(bundle.bundle_id);

  const totalRiceKg = items.reduce((acc, i) => acc + Number(i.rice_kg || 0), 0);
  const totalRagiKg = items.reduce((acc, i) => acc + Number(i.ragi_kg || 0), 0);
  res.json({ bundle, items, totalRiceKg, totalRagiKg });
});

app.post('/api/hamlet/issue-bundle-qr', (req, res) => {
  const { joinCode } = req.body;
  const code = String(joinCode || '').trim().toUpperCase();
  const bundle = db.prepare('SELECT * FROM hamlet_bundles_v4 WHERE join_code = ?').get(code);
  if (!bundle) {
    return res.status(404).json({ error: `Hamlet Pickup Group ${code} not found.` });
  }
  const items = db.prepare('SELECT * FROM hamlet_bundle_items_v4 WHERE bundle_id = ?').all(bundle.bundle_id);
  if (items.length === 0) {
    return res.status(400).json({ error: 'At least 1 household must join the hamlet pickup group first.' });
  }

  const totalRiceKg = Number(items.reduce((acc, i) => acc + Number(i.rice_kg || 0), 0).toFixed(2));
  const totalRagiKg = Number(items.reduce((acc, i) => acc + Number(i.ragi_kg || 0), 0).toFixed(2));
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;

  const payload = {
    t: 'HAMLET_BUNDLE',
    bid: bundle.bundle_id,
    jc: bundle.join_code,
    shop: bundle.shop_id,
    mo: bundle.billing_month,
    hamlet: bundle.hamlet_name,
    carrier: bundle.carrier_name,
    count: items.length,
    rice: totalRiceKg,
    ragi: totalRagiKg,
    exp: expiresAt
  };
  const sig = crypto.sign(null, Buffer.from(JSON.stringify(payload)), keyRow.private_key_pem).toString('base64');
  const masterQrString = JSON.stringify({ payload, sig });

  db.prepare('UPDATE hamlet_bundles_v4 SET master_qr = ? WHERE bundle_id = ?').run(masterQrString, bundle.bundle_id);
  res.json({
    masterQrString,
    expiresAt: new Date(expiresAt).toISOString(),
    householdCount: items.length,
    totalRiceKg,
    totalRagiKg
  });
});

app.post('/api/dealer/scan-bundle-qr', (req, res) => {
  const { pin, biometricVerified, qrString } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Owner PIN + Biometric shift unlock required.' });
  }

  let parsed;
  try {
    parsed = JSON.parse(String(qrString || '').trim());
  } catch {
    return res.status(400).json({ error: 'Invalid Master Hamlet Bundle QR format.' });
  }

  const { payload, sig } = parsed || {};
  if (!payload || !sig || payload.t !== 'HAMLET_BUNDLE') {
    return res.status(400).json({ error: 'Malformed Hamlet Bundle QR payload.' });
  }

  const isValidSig = crypto.verify(
    null,
    Buffer.from(JSON.stringify(payload)),
    keyRow.public_key_pem,
    Buffer.from(sig, 'base64')
  );
  if (!isValidSig) {
    return res.status(403).json({ error: 'Hamlet Bundle QR signature verification failed.' });
  }
  if (String(payload.shop || '').trim().toUpperCase() !== shopId) {
    return res.status(403).json({ error: `Wrong shop: Bundle is assigned to ${payload.shop}, not ${shopId}.` });
  }
  if (Date.now() > Number(payload.exp)) {
    return res.status(410).json({ error: 'This Hamlet Bundle QR pass has expired.' });
  }

  const bundle = db.prepare('SELECT * FROM hamlet_bundles_v4 WHERE bundle_id = ?').get(payload.bid);
  if (!bundle) {
    return res.status(404).json({ error: 'Hamlet pickup bundle not found.' });
  }
  if (bundle.status !== 'COLLECTING') {
    return res.status(409).json({ error: `Duplicate blocked: Hamlet bundle ${bundle.join_code} is already ${bundle.status}.` });
  }

  const items = db.prepare('SELECT * FROM hamlet_bundle_items_v4 WHERE bundle_id = ? ORDER BY id ASC').all(bundle.bundle_id);
  if (items.length === 0) {
    return res.status(400).json({ error: 'No households in this hamlet bundle.' });
  }

  const now = new Date().toISOString();
  let totalRiceKg = 0;
  let totalRagiKg = 0;
  const collectedLabel = `Hamlet Carrier: ${bundle.carrier_name}`;

  const txExec = db.transaction(() => {
    for (const it of items) {
      const bk = db.prepare(`
        SELECT * FROM bookings_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?
      `).get(shopId, bundle.billing_month, it.ration_card_no);
      if (!bk || bk.status === 'DISPENSED') continue;

      const tripRice = Number(it.rice_kg || 0);
      const tripRagi = Number(it.ragi_kg || 0);
      totalRiceKg += tripRice;
      totalRagiKg += tripRagi;

      const chainEntry = appendToLedgerChain({
        shopId,
        billingMonth: bundle.billing_month,
        rationCardNo: it.ration_card_no,
        collectedBy: collectedLabel,
        riceKg: tripRice,
        ragiKg: tripRagi,
        isPortability: bk.is_portability === 1,
        dispensedAt: now
      });

      db.prepare(`
        UPDATE bookings_v4
        SET status = 'DISPENSED', dealer_verified = 1, collected_by = ?, dispensed_at = ?,
            rice_dispensed_so_far = rice_kg, ragi_dispensed_so_far = ragi_kg,
            split_trips_count = COALESCE(split_trips_count, 0) + 1,
            last_tx_hash = ?
        WHERE booking_id = ?
      `).run(collectedLabel, now, chainEntry.txHash, bk.booking_id);
    }

    db.prepare(`
      UPDATE shops_v4
      SET rice_stock_remaining_kg = MAX(0, rice_stock_remaining_kg - ?),
          ragi_stock_remaining_kg = MAX(0, ragi_stock_remaining_kg - ?),
          updated_at = ?
      WHERE shop_id = ?
    `).run(totalRiceKg, totalRagiKg, now, shopId);

    db.prepare(`UPDATE hamlet_bundles_v4 SET status = 'IN_TRANSIT', dispatched_at = ? WHERE bundle_id = ?`).run(now, bundle.bundle_id);
    db.prepare(`UPDATE hamlet_bundle_items_v4 SET delivery_status = 'IN_TRANSIT' WHERE bundle_id = ?`).run(bundle.bundle_id);
  });

  txExec();

  const updatedBundle = db.prepare('SELECT * FROM hamlet_bundles_v4 WHERE bundle_id = ?').get(bundle.bundle_id);
  const safeItems = db.prepare(`
    SELECT id, bundle_id, ration_card_no, head_name, head_photo, rice_kg, ragi_kg, delivery_status, delivered_at
    FROM hamlet_bundle_items_v4 WHERE bundle_id = ? ORDER BY id ASC
  `).all(bundle.bundle_id);

  res.json({
    valid: true,
    bundle: updatedBundle,
    items: safeItems,
    totalRiceKg: Number(totalRiceKg.toFixed(2)),
    totalRagiKg: Number(totalRagiKg.toFixed(2)),
    session: sanitizeShop(getShopRow(shopId))
  });
});

app.post('/api/hamlet/confirm-doorstep', (req, res) => {
  const { joinCode, rationCardNo, doorstepPin } = req.body;
  const code = String(joinCode || '').trim().toUpperCase();
  const rc = String(rationCardNo || '').trim().toUpperCase();
  const pinStr = String(doorstepPin || '').trim();

  const bundle = db.prepare('SELECT * FROM hamlet_bundles_v4 WHERE join_code = ?').get(code);
  if (!bundle) {
    return res.status(404).json({ error: `Hamlet Pickup Group ${code} not found.` });
  }

  const item = db.prepare(`
    SELECT * FROM hamlet_bundle_items_v4 WHERE bundle_id = ? AND ration_card_no = ?
  `).get(bundle.bundle_id, rc);
  if (!item) {
    return res.status(404).json({ error: `Ration Card ${rc} is not in bundle ${code}.` });
  }
  if (item.delivery_status === 'DOORSTEP_DELIVERED') {
    return res.status(409).json({ error: 'Doorstep delivery already confirmed for this household.' });
  }
  if (String(item.doorstep_pin) !== pinStr) {
    return res.status(401).json({ error: 'Incorrect 4-digit Doorstep Delivery PIN.' });
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE hamlet_bundle_items_v4
    SET delivery_status = 'DOORSTEP_DELIVERED', delivered_at = ?
    WHERE id = ?
  `).run(now, item.id);

  const remaining = db.prepare(`
    SELECT COUNT(*) AS cnt FROM hamlet_bundle_items_v4
    WHERE bundle_id = ? AND delivery_status != 'DOORSTEP_DELIVERED'
  `).get(bundle.bundle_id);

  if (remaining.cnt === 0) {
    db.prepare(`UPDATE hamlet_bundles_v4 SET status = 'COMPLETED' WHERE bundle_id = ?`).run(bundle.bundle_id);
  }

  const updatedBundle = db.prepare('SELECT * FROM hamlet_bundles_v4 WHERE bundle_id = ?').get(bundle.bundle_id);
  res.json({ confirmed: true, bundleStatus: updatedBundle.status, deliveredAt: now });
});

// Phase 6 #5: Pre-Dispatch Demand Lock & Anganwadi / Govt School Mid-Day Meal Redirect
app.post('/api/demand/submit', (req, res) => {
  const { billingMonth, rationCardNo, headName, cardType, memberCount, preferenceType, redirectKg, recipientCenter } = req.body;
  const shopId = resolveShopId(req);
  const rc = String(rationCardNo || '').trim().toUpperCase();
  const cleanHead = String(headName || '').trim();
  const allowedTypes = ['STANDARD', 'RAGI_MILLET_SWAP', 'ANGANWADI_REDIRECT'];
  if (!rc || !cleanHead || !allowedTypes.includes(preferenceType)) {
    return res.status(400).json({ error: 'Valid ration card, head name, and preference type are required.' });
  }

  const month = billingMonth || '2026-12';
  const shop = getShopRow(shopId);
  const ct = cardType || 'BPL';
  const memCount = Math.max(1, Number(memberCount) || 1);
  const baseQuota = calculateQuota(ct, memCount, shop?.commodity_mode || 'RICE_AND_RAGI');
  const totalPoolKg = baseQuota.riceKg + baseQuota.ragiKg;

  let reqRice = baseQuota.riceKg;
  let reqRagi = baseQuota.ragiKg;
  let redirKg = 0;
  let center = null;
  let certificateId = null;
  let certHash = null;
  const now = new Date().toISOString();

  if (preferenceType === 'RAGI_MILLET_SWAP') {
    // Shift up to 40% of household grain weight toward local nutrient-rich Ragi
    const ragiTarget = Math.min(totalPoolKg, Math.max(baseQuota.ragiKg, Math.round(totalPoolKg * 0.4)));
    reqRagi = ragiTarget;
    reqRice = Math.max(0, totalPoolKg - ragiTarget);
  } else if (preferenceType === 'ANGANWADI_REDIRECT') {
    const maxRedirect = Math.max(1, Math.floor(totalPoolKg * 0.5));
    redirKg = Math.max(1, Math.min(maxRedirect, Math.round(Number(redirectKg) || 2)));
    // Deduct redirect from rice portion first
    const riceAfter = Math.max(0, baseQuota.riceKg - redirKg);
    const spill = Math.max(0, redirKg - baseQuota.riceKg);
    reqRice = riceAfter;
    reqRagi = Math.max(0, baseQuota.ragiKg - spill);
    center = String(recipientCenter || 'Local Village Anganwadi Kendra').trim();
    certificateId = `NUTR-${crypto.randomInt(100000, 999999)}`;
    certHash = crypto
      .createHash('sha256')
      .update(`${certificateId}|${shopId}|${month}|${rc}|${redirKg}|${center}|${now}`)
      .digest('hex');
  }

  db.prepare(`
    INSERT INTO demand_preferences_v4 (
      shop_id, billing_month, ration_card_no, head_name, card_type, member_count,
      preference_type, requested_rice_kg, requested_ragi_kg, redirect_kg,
      recipient_center, certificate_id, cert_hash, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(shop_id, billing_month, ration_card_no) DO UPDATE SET
      head_name = excluded.head_name,
      card_type = excluded.card_type,
      member_count = excluded.member_count,
      preference_type = excluded.preference_type,
      requested_rice_kg = excluded.requested_rice_kg,
      requested_ragi_kg = excluded.requested_ragi_kg,
      redirect_kg = excluded.redirect_kg,
      recipient_center = excluded.recipient_center,
      certificate_id = excluded.certificate_id,
      cert_hash = excluded.cert_hash,
      updated_at = excluded.updated_at
  `).run(shopId, month, rc, cleanHead, ct, memCount, preferenceType, reqRice, reqRagi, redirKg, center, certificateId, certHash, now);

  const preference = db.prepare(`
    SELECT * FROM demand_preferences_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?
  `).get(shopId, month, rc);

  res.json({ preference });
});

app.get('/api/demand/my-preference/:rationCardNo', (req, res) => {
  const shopId = resolveShopId(req);
  const rc = String(req.params.rationCardNo || '').trim().toUpperCase();
  const month = req.query.month || '2026-12';
  const preference = db.prepare(`
    SELECT * FROM demand_preferences_v4 WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?
  `).get(shopId, month, rc);
  res.json({ preference: preference || null });
});

app.post('/api/inspector/demand-summary', (req, res) => {
  const { inspectorPin, billingMonth } = req.body;
  if (!verifyInspectorPin(inspectorPin)) {
    return res.status(401).json({ error: 'Invalid Taluk Food Inspector Access PIN.' });
  }
  const shopId = resolveShopId(req);
  const month = billingMonth || '2026-12';

  const agg = db.prepare(`
    SELECT
      COUNT(*) AS totalHouseholdsLocked,
      COALESCE(SUM(requested_rice_kg), 0) AS totalRecommendedRiceKg,
      COALESCE(SUM(requested_ragi_kg), 0) AS totalRecommendedRagiKg,
      COALESCE(SUM(redirect_kg), 0) AS totalAnganwadiRedirectKg
    FROM demand_preferences_v4
    WHERE shop_id = ? AND billing_month = ?
  `).get(shopId, month);

  const centers = db.prepare(`
    SELECT recipient_center AS center,
           COALESCE(SUM(redirect_kg), 0) AS totalKg,
           COUNT(*) AS contributorCount
    FROM demand_preferences_v4
    WHERE shop_id = ? AND billing_month = ? AND redirect_kg > 0
    GROUP BY recipient_center
    ORDER BY totalKg DESC
  `).all(shopId, month);

  res.json({
    shopId,
    billingMonth: month,
    totalHouseholdsLocked: agg.totalHouseholdsLocked || 0,
    totalRecommendedRiceKg: Number(agg.totalRecommendedRiceKg || 0),
    totalRecommendedRagiKg: Number(agg.totalRecommendedRagiKg || 0),
    totalAnganwadiRedirectKg: Number(agg.totalAnganwadiRedirectKg || 0),
    redirectCenters: centers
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

// ============================================================================
// PHASE 7: 5 SOCIETAL IMPACT UPGRADES
// ============================================================================

// Phase 7 #1: Member-Level Split Portability (Migrant Family Quota Sharing)
const allocateMemberSplitTx = db.transaction((params) => {
  const { rc, homeId, targetId, cleanMember, ct, memCount, month } = params;
  const homeShop = getShopRow(homeId);
  const targetShop = getShopRow(targetId);
  if (!targetShop) {
    const err = new Error(`Destination Fair Price Shop ${targetId} not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (targetId === homeId) {
    const err = new Error('Destination shop must be different from your Home Fair Price Shop.');
    err.statusCode = 400;
    throw err;
  }

  const commodityMode = homeShop?.commodity_mode || 'RICE_AND_RAGI';
  const totalQuota = calculateQuota(ct, memCount, commodityMode);
  const roundHalf = (val) => Math.round(val * 2) / 2;
  const perMemberRice = roundHalf(totalQuota.riceKg / Math.max(1, memCount));
  const perMemberRagi = roundHalf(totalQuota.ragiKg / Math.max(1, memCount));

  if (perMemberRice <= 0 && perMemberRagi <= 0) {
    const err = new Error('Computed per-member share is 0 kg.');
    err.statusCode = 400;
    throw err;
  }

  const existingSplits = db.prepare(`
    SELECT COALESCE(SUM(rice_kg), 0) AS allocRice, COALESCE(SUM(ragi_kg), 0) AS allocRagi
    FROM member_splits_v4
    WHERE billing_month = ? AND ration_card_no = ?
  `).get(month, rc);

  const alreadyDispensed = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN rice_dispensed_so_far > 0 THEN rice_dispensed_so_far WHEN status = 'DISPENSED' THEN rice_kg ELSE 0 END), 0) AS dispRice,
      COALESCE(SUM(CASE WHEN ragi_dispensed_so_far > 0 THEN ragi_dispensed_so_far WHEN status = 'DISPENSED' THEN ragi_kg ELSE 0 END), 0) AS dispRagi
    FROM bookings_v4
    WHERE billing_month = ? AND ration_card_no = ?
  `).get(month, rc);

  const usedRice = Number(existingSplits.allocRice || 0) + Number(alreadyDispensed.dispRice || 0);
  const usedRagi = Number(existingSplits.allocRagi || 0) + Number(alreadyDispensed.dispRagi || 0);

  if (usedRice + perMemberRice > totalQuota.riceKg + 0.01 || usedRagi + perMemberRagi > totalQuota.ragiKg + 0.01) {
    const availRice = Math.max(0, Number((totalQuota.riceKg - usedRice).toFixed(2)));
    const availRagi = Math.max(0, Number((totalQuota.ragiKg - usedRagi).toFixed(2)));
    const err = new Error(
      `Monthly household cap reached. Available unallocated quota: ${availRice} kg Rice, ${availRagi} kg Ragi (needed ${perMemberRice} kg Rice, ${perMemberRagi} kg Ragi).`
    );
    err.statusCode = 409;
    throw err;
  }

  const splitId = `SPL-${month.replace('-', '')}-${crypto.randomInt(100000, 999999)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO member_splits_v4 (
      split_id, billing_month, ration_card_no, home_shop_id, member_name,
      target_shop_id, rice_kg, ragi_kg, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ALLOCATED', ?)
  `).run(splitId, month, rc, homeId, cleanMember, targetId, perMemberRice, perMemberRagi, now);

  // Reduce remaining claimable quota on existing home shop booking if present (clamped >= dispensed so far)
  const homeBooking = db.prepare(`
    SELECT * FROM bookings_v4
    WHERE shop_id = ? AND billing_month = ? AND ration_card_no = ?
  `).get(homeId, month, rc);

  if (homeBooking && homeBooking.status !== 'DISPENSED') {
    const dispRice = Number(homeBooking.rice_dispensed_so_far || 0);
    const dispRagi = Number(homeBooking.ragi_dispensed_so_far || 0);
    const nextRice = Math.max(dispRice, Number((Number(homeBooking.rice_kg || 0) - perMemberRice).toFixed(2)));
    const nextRagi = Math.max(dispRagi, Number((Number(homeBooking.ragi_kg || 0) - perMemberRagi).toFixed(2)));
    db.prepare(`
      UPDATE bookings_v4
      SET rice_kg = ?, ragi_kg = ?
      WHERE booking_id = ?
    `).run(nextRice, nextRagi, homeBooking.booking_id);
  }

  const split = db.prepare(`
    SELECT m.*, s.shop_name AS target_shop_name, s.village_name AS target_village_name
    FROM member_splits_v4 m
    LEFT JOIN shops_v4 s ON s.shop_id = m.target_shop_id
    WHERE m.split_id = ?
  `).get(splitId);

  return { split };
});

app.post('/api/split-portability/allocate', (req, res) => {
  const { rationCardNo, homeShopId, targetShopId, memberName, cardType, memberCount, billingMonth } = req.body;
  const rc = String(rationCardNo || '').trim().toUpperCase();
  const homeId = String(homeShopId || DEFAULT_SHOP_ID).trim().toUpperCase();
  const targetId = String(targetShopId || '').trim().toUpperCase();
  const cleanMember = String(memberName || '').trim();
  const month = billingMonth || '2026-12';
  const ct = cardType || 'BPL';
  const memCount = Math.max(1, Number(memberCount) || 1);

  if (!rc || !cleanMember || !targetId) {
    return res.status(400).json({ error: 'Ration card number, member name, and destination shop are required.' });
  }

  try {
    const result = allocateMemberSplitTx({ rc, homeId, targetId, cleanMember, ct, memCount, month });
    res.status(201).json(result);
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: err.message });
  }
});

app.get('/api/split-portability/list/:rationCardNo', (req, res) => {
  const rc = String(req.params.rationCardNo || '').trim().toUpperCase();
  const month = req.query.month || '2026-12';
  const splits = db.prepare(`
    SELECT m.*, s.shop_name AS target_shop_name, s.village_name AS target_village_name
    FROM member_splits_v4 m
    LEFT JOIN shops_v4 s ON s.shop_id = m.target_shop_id
    WHERE m.ration_card_no = ? AND m.billing_month = ?
    ORDER BY m.created_at DESC
  `).all(rc, month);
  res.json({ splits });
});

app.post('/api/auth/issue-split-qr', (req, res) => {
  const { splitId, rationCardNo, livenessPassed, liveSelfie, livenessMethod } = req.body;
  if (!livenessPassed) {
    return res.status(400).json({ error: 'Live face verification is required before generating a Member Split QR pass.' });
  }
  const sid = String(splitId || '').trim();
  const rc = String(rationCardNo || '').trim().toUpperCase();
  if (!sid || !rc) {
    return res.status(400).json({ error: 'Split ID and Ration Card Number are required.' });
  }

  const split = db.prepare('SELECT * FROM member_splits_v4 WHERE split_id = ?').get(sid);
  if (!split) {
    return res.status(404).json({ error: `Member split ${sid} not found.` });
  }
  if (String(split.ration_card_no).trim().toUpperCase() !== rc) {
    return res.status(403).json({ error: 'Ration card number does not match this member split allocation.' });
  }
  if (split.status !== 'ALLOCATED') {
    return res.status(409).json({ error: `Member split share has already been ${split.status}.` });
  }

  const safeLiveSelfie = sanitizePhoto(liveSelfie);
  const cleanLivenessMethod = livenessMethod ? String(livenessMethod).trim().slice(0, 64) : null;
  if (safeLiveSelfie || cleanLivenessMethod) {
    db.prepare(`
      UPDATE member_splits_v4
      SET live_selfie = COALESCE(?, live_selfie),
          liveness_method = COALESCE(?, liveness_method)
      WHERE split_id = ?
    `).run(safeLiveSelfie, cleanLivenessMethod, split.split_id);
  }

  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  const nonce = crypto.randomBytes(6).toString('hex');
  const payload = {
    t: 'MEMBER_SPLIT',
    v: 4,
    sid: split.split_id,
    rc: split.ration_card_no,
    mem: split.member_name,
    shop: split.target_shop_id,
    hshop: split.home_shop_id,
    mo: split.billing_month,
    q: { rice: split.rice_kg, ragi: split.ragi_kg },
    exp: expiresAt,
    nonce
  };

  const sig = crypto.sign(null, Buffer.from(JSON.stringify(payload)), keyRow.private_key_pem).toString('base64');
  res.json({
    qrString: JSON.stringify({ payload, sig }),
    expiresAt: new Date(expiresAt).toISOString(),
    split
  });
});

// Phase 7 #2: "Silent Hunger" Welfare Radar (Protecting Vulnerable Households)
app.post('/api/welfare/flag', (req, res) => {
  const { shopId, billingMonth, rationCardNo, headName, cardType, reason, reportedBy } = req.body;
  const resolvedShop = String(shopId || DEFAULT_SHOP_ID).trim().toUpperCase();
  const rc = String(rationCardNo || '').trim().toUpperCase();
  const cleanHead = String(headName || '').trim();
  const cleanReason = String(reason || 'NEIGHBOR_FLAG').trim().toUpperCase();
  const allowedReasons = ['MISSED_CYCLES', 'NEIGHBOR_FLAG', 'BEDRIDDEN_ASSIST'];

  if (!rc || !cleanHead) {
    return res.status(400).json({ error: 'Vulnerable household Ration Card Number and Head of Family Name are required.' });
  }
  if (!allowedReasons.includes(cleanReason)) {
    return res.status(400).json({ error: 'Reason must be MISSED_CYCLES, NEIGHBOR_FLAG, or BEDRIDDEN_ASSIST.' });
  }
  const shop = getShopRow(resolvedShop);
  if (!shop) {
    return res.status(404).json({ error: `Fair Price Shop ${resolvedShop} not found.` });
  }

  const month = billingMonth || '2026-12';
  const alertId = `WLF-${month.replace('-', '')}-${crypto.randomInt(100000, 999999)}`;
  const ct = ['AAY', 'BPL', 'APL'].includes(String(cardType || '').toUpperCase())
    ? String(cardType).toUpperCase()
    : 'AAY';
  const missedMonths = cleanReason === 'MISSED_CYCLES' ? 2 : 1;
  const reporter = reportedBy && String(reportedBy).trim() ? String(reportedBy).trim() : 'Village Neighbor / Volunteer';
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO welfare_alerts_v4 (
      alert_id, shop_id, billing_month, ration_card_no, head_name, card_type,
      missed_months, reason, reported_by, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
  `).run(alertId, resolvedShop, month, rc, cleanHead, ct, missedMonths, cleanReason, reporter, now);

  const alert = db.prepare(`
    SELECT w.*, s.shop_name, s.village_name
    FROM welfare_alerts_v4 w
    LEFT JOIN shops_v4 s ON s.shop_id = w.shop_id
    WHERE w.alert_id = ?
  `).get(alertId);

  res.status(201).json({ alert });
});

app.get('/api/welfare/radar', (req, res) => {
  const shopFilter = req.query.shopId ? String(req.query.shopId).trim().toUpperCase() : null;
  const alerts = shopFilter
    ? db.prepare(`
        SELECT w.*, s.shop_name, s.village_name
        FROM welfare_alerts_v4 w
        LEFT JOIN shops_v4 s ON s.shop_id = w.shop_id
        WHERE w.shop_id = ?
        ORDER BY CASE w.status WHEN 'OPEN' THEN 0 WHEN 'VISIT_ASSIGNED' THEN 1 ELSE 2 END ASC, w.created_at DESC
      `).all(shopFilter)
    : db.prepare(`
        SELECT w.*, s.shop_name, s.village_name
        FROM welfare_alerts_v4 w
        LEFT JOIN shops_v4 s ON s.shop_id = w.shop_id
        ORDER BY CASE w.status WHEN 'OPEN' THEN 0 WHEN 'VISIT_ASSIGNED' THEN 1 ELSE 2 END ASC, w.created_at DESC
      `).all();

  const openCount = alerts.filter((a) => a.status !== 'ASSISTED').length;
  res.json({ alerts, openCount });
});

app.post('/api/welfare/update', (req, res) => {
  const { alertId, status, volunteerNote, pin, biometricVerified, shopId, inspectorPin } = req.body;
  const isInspector = Boolean(inspectorPin && verifyInspectorPin(inspectorPin));
  const resolvedShop = String(shopId || DEFAULT_SHOP_ID).trim().toUpperCase();
  const isOwner = !isInspector && Boolean(verifyOwnerAuth(resolvedShop, pin, biometricVerified));

  if (!isInspector && !isOwner) {
    return res.status(401).json({ error: 'Authorized FPS Owner (PIN + Biometric) or Taluk Food Inspector PIN required.' });
  }

  const cleanAlertId = String(alertId || '').trim();
  const cleanStatus = String(status || '').trim().toUpperCase();
  if (!cleanAlertId || !['OPEN', 'VISIT_ASSIGNED', 'ASSISTED'].includes(cleanStatus)) {
    return res.status(400).json({ error: 'Valid alertId and status (OPEN, VISIT_ASSIGNED, ASSISTED) are required.' });
  }

  const existing = db.prepare('SELECT * FROM welfare_alerts_v4 WHERE alert_id = ?').get(cleanAlertId);
  if (!existing) {
    return res.status(404).json({ error: `Welfare alert ${cleanAlertId} not found.` });
  }
  if (isOwner && existing.shop_id !== resolvedShop) {
    return res.status(403).json({ error: `Alert ${cleanAlertId} belongs to ${existing.shop_id}, not ${resolvedShop}.` });
  }

  const now = new Date().toISOString();
  const noteVal = volunteerNote !== undefined && volunteerNote !== null && String(volunteerNote).trim()
    ? String(volunteerNote).trim().slice(0, 280)
    : existing.volunteer_note;
  const resolvedAt = cleanStatus === 'ASSISTED' ? now : existing.resolved_at;

  db.prepare(`
    UPDATE welfare_alerts_v4
    SET status = ?, volunteer_note = ?, resolved_at = ?
    WHERE alert_id = ?
  `).run(cleanStatus, noteVal, resolvedAt, cleanAlertId);

  const updated = db.prepare(`
    SELECT w.*, s.shop_name, s.village_name
    FROM welfare_alerts_v4 w
    LEFT JOIN shops_v4 s ON s.shop_id = w.shop_id
    WHERE w.alert_id = ?
  `).get(cleanAlertId);

  res.json({ updated: true, alert: updated });
});

// Phase 7 #3: One-Click Disaster & Emergency Relief Mode
app.post('/api/inspector/emergency-toggle', (req, res) => {
  const { inspectorPin, shopId, enabled, title, kitsTotal, kitDesc } = req.body;
  if (!verifyInspectorPin(inspectorPin)) {
    return res.status(401).json({ error: 'Invalid Taluk Food Inspector Access PIN.' });
  }

  const target = String(shopId || 'ALL').trim().toUpperCase();
  const isEnable = Boolean(enabled);
  const now = new Date().toISOString();

  const targetShops = target === 'ALL'
    ? db.prepare('SELECT * FROM shops_v4 ORDER BY shop_id ASC').all()
    : [getShopRow(target)].filter(Boolean);

  if (targetShops.length === 0) {
    return res.status(404).json({ error: `Fair Price Shop ${target} not found.` });
  }

  const cleanTitle = String(title || 'Taluk Flood & Disaster Emergency Relief').trim();
  const kitsNum = Math.max(1, Number(kitsTotal) || 100);
  const cleanDesc = String(kitDesc || '10 kg Rice + 2 kg Tur Dal + 1L Cooking Oil Emergency Relief Kit').trim();

  const updateEmergencyOn = db.prepare(`
    UPDATE shops_v4
    SET emergency_mode = 1,
        emergency_title = ?,
        emergency_kits_total = ?,
        emergency_kits_remaining = ?,
        emergency_kit_desc = ?,
        status = 'OPEN',
        announcement_en = ?,
        announcement_kn = ?,
        updated_at = ?
    WHERE shop_id = ?
  `);

  const updateEmergencyOff = db.prepare(`
    UPDATE shops_v4
    SET emergency_mode = 0,
        announcement_en = ?,
        announcement_kn = ?,
        updated_at = ?
    WHERE shop_id = ?
  `);

  for (const s of targetShops) {
    if (isEnable) {
      const msgEn = `EMERGENCY RELIEF ACTIVE (${cleanTitle}): ${kitsNum} free relief kits available (${cleanDesc}). Present any ID at this Fair Price Shop immediately.`;
      const msgKn = `ತುರ್ತು ಪರಿಹಾರ ವಿತರಣೆ ಸಕ್ರಿಯ (${cleanTitle}): ${kitsNum} ಉಚಿತ ಪರಿಹಾರ ಕಿಟ್‌ಗಳು ಲಭ್ಯ (${cleanDesc}). ತಕ್ಷಣ ಈ ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿಗೆ ಭೇಟಿ ನೀಡಿ.`;
      updateEmergencyOn.run(cleanTitle, kitsNum, kitsNum, cleanDesc, msgEn, msgKn, now, s.shop_id);
    } else {
      const mode = s.commodity_mode === 'RICE_ONLY' ? 'RICE_ONLY' : 'RICE_AND_RAGI';
      const msgEn = mode === 'RICE_ONLY'
        ? `Regular distribution resumed (Rice Only: ${Math.round(Number(s.rice_stock_remaining_kg || 0))} kg Rice remaining). Book your 5-minute slot.`
        : `Regular distribution resumed (${Math.round(Number(s.rice_stock_remaining_kg || 0))} kg Rice, ${Math.round(Number(s.ragi_stock_remaining_kg || 0))} kg Ragi remaining). Book your 5-minute slot.`;
      const msgKn = mode === 'RICE_ONLY'
        ? `ಸಾಮಾನ್ಯ ಪಡಿತರ ವಿತರಣೆ ಪುನರಾರಂಭವಾಗಿದೆ (ಅಕ್ಕಿ ಮಾತ್ರ: ${Math.round(Number(s.rice_stock_remaining_kg || 0))} ಕೆಜಿ ಅಕ್ಕಿ ಲಭ್ಯ). ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.`
        : `ಸಾಮಾನ್ಯ ಪಡಿತರ ವಿತರಣೆ ಪುನರಾರಂಭವಾಗಿದೆ (${Math.round(Number(s.rice_stock_remaining_kg || 0))} ಕೆಜಿ ಅಕ್ಕಿ, ${Math.round(Number(s.ragi_stock_remaining_kg || 0))} ಕೆಜಿ ರಾಗಿ ಲಭ್ಯ). ನಿಮ್ಮ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ.`;
      updateEmergencyOff.run(msgEn, msgKn, now, s.shop_id);
    }
  }

  const refreshedShops = targetShops.map((s) => sanitizeShop(getShopRow(s.shop_id)));
  res.json({
    updated: true,
    enabled: isEnable,
    affectedCount: refreshedShops.length,
    shops: refreshedShops
  });
});

app.post('/api/dealer/dispense-relief', (req, res) => {
  const { pin, biometricVerified, beneficiaryId, beneficiaryName, billingMonth } = req.body;
  const shopId = resolveShopId(req);
  const shop = verifyOwnerAuth(shopId, pin, biometricVerified);
  if (!shop) {
    return res.status(401).json({ error: 'Owner PIN + Biometric shift unlock required to dispense emergency relief kits.' });
  }

  if (Number(shop.emergency_mode || 0) !== 1) {
    return res.status(400).json({ error: 'Emergency Relief Mode is not currently active for this Fair Price Shop.' });
  }
  if (Number(shop.emergency_kits_remaining || 0) <= 0) {
    return res.status(409).json({ error: 'All allocated Emergency Relief Kits have been dispensed at this shop.' });
  }

  const benId = String(beneficiaryId || '').trim().toUpperCase();
  const benName = String(beneficiaryName || '').trim();
  const month = billingMonth || shop.billing_month || '2026-12';
  if (!benId || !benName) {
    return res.status(400).json({ error: 'Beneficiary ID (Ration Card / Phone / Aadhaar Last-4) and Full Name are required.' });
  }

  const duplicate = db.prepare(`
    SELECT relief_id, dispensed_at FROM emergency_relief_v4
    WHERE shop_id = ? AND billing_month = ? AND beneficiary_id = ?
  `).get(shopId, month, benId);
  if (duplicate) {
    return res.status(409).json({
      error: `Duplicate blocked: Emergency Relief Kit already dispensed to ${benId} (${duplicate.relief_id}).`
    });
  }

  const now = new Date().toISOString();
  const kitDesc = shop.emergency_kit_desc || 'Emergency Relief Kit';
  const reliefId = `RLF-${month.replace('-', '')}-${crypto.randomInt(100000, 999999)}`;

  const chainEntry = appendToLedgerChain({
    shopId,
    billingMonth: month,
    rationCardNo: benId,
    collectedBy: `${benName} (Emergency Relief)`,
    riceKg: 0,
    ragiKg: 0,
    isPortability: false,
    dispensedAt: now
  });

  db.prepare(`
    INSERT INTO emergency_relief_v4 (
      relief_id, shop_id, billing_month, beneficiary_id, beneficiary_name, kit_desc, dispensed_at, tx_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(reliefId, shopId, month, benId, benName, kitDesc, now, chainEntry.txHash);

  db.prepare(`
    UPDATE shops_v4
    SET emergency_kits_remaining = MAX(0, emergency_kits_remaining - 1),
        updated_at = ?
    WHERE shop_id = ?
  `).run(now, shopId);

  const relief = db.prepare('SELECT * FROM emergency_relief_v4 WHERE relief_id = ?').get(reliefId);
  const session = sanitizeShop(getShopRow(shopId));
  res.status(201).json({
    relief,
    txHashShort: chainEntry.txHashShort,
    session
  });
});

// Phase 7 #4: Hyperlocal Farmer-to-FPS Millet & Ragi Sourcing Bridge
app.post('/api/farmer/offer-millet', (req, res) => {
  const { shopId, billingMonth, farmerName, villageName, cropType, quantityKg, mspRatePerKg } = req.body;
  const resolvedShop = String(shopId || DEFAULT_SHOP_ID).trim().toUpperCase();
  const shop = getShopRow(resolvedShop);
  if (!shop) {
    return res.status(404).json({ error: `Fair Price Shop ${resolvedShop} not found.` });
  }

  const cleanFarmer = String(farmerName || '').trim();
  const cleanVillage = String(villageName || '').trim();
  const crop = String(cropType || 'RAGI').trim().toUpperCase() === 'JOWAR' ? 'JOWAR' : 'RAGI';
  const qty = Number(quantityKg);
  const msp = Number.isFinite(Number(mspRatePerKg)) && Number(mspRatePerKg) > 0 ? Number(mspRatePerKg) : 42.9;
  const month = billingMonth || '2026-12';

  if (!cleanFarmer || !cleanVillage) {
    return res.status(400).json({ error: 'Farmer Full Name and Village Name are required.' });
  }
  if (!Number.isFinite(qty) || qty <= 0) {
    return res.status(400).json({ error: 'Harvest quantity (kg) must be greater than 0.' });
  }

  const offerId = `FRM-${month.replace('-', '')}-${crypto.randomInt(100000, 999999)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO farmer_millet_offers_v4 (
      offer_id, shop_id, billing_month, farmer_name, village_name, crop_type,
      quantity_kg, msp_rate_per_kg, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OFFERED', ?)
  `).run(offerId, resolvedShop, month, cleanFarmer, cleanVillage, crop, Number(qty.toFixed(2)), Number(msp.toFixed(2)), now);

  const offer = db.prepare(`
    SELECT f.*, s.shop_name
    FROM farmer_millet_offers_v4 f
    LEFT JOIN shops_v4 s ON s.shop_id = f.shop_id
    WHERE f.offer_id = ?
  `).get(offerId);

  res.status(201).json({ offer });
});

app.get('/api/farmer/offers', (req, res) => {
  const shopFilter = req.query.shopId ? String(req.query.shopId).trim().toUpperCase() : null;
  const month = req.query.month ? String(req.query.month).trim() : null;

  let query = `
    SELECT f.*, s.shop_name
    FROM farmer_millet_offers_v4 f
    LEFT JOIN shops_v4 s ON s.shop_id = f.shop_id
    WHERE 1 = 1
  `;
  const args = [];
  if (shopFilter) {
    query += ' AND f.shop_id = ?';
    args.push(shopFilter);
  }
  if (month) {
    query += ' AND f.billing_month = ?';
    args.push(month);
  }
  query += " ORDER BY CASE WHEN f.status = 'OFFERED' THEN 0 ELSE 1 END ASC, f.created_at DESC";

  const offers = db.prepare(query).all(...args);
  res.json({ offers });
});

app.post('/api/inspector/procure-local-millet', (req, res) => {
  const { inspectorPin, offerId } = req.body;
  if (!verifyInspectorPin(inspectorPin)) {
    return res.status(401).json({ error: 'Invalid Taluk Food Inspector Access PIN.' });
  }
  const cleanId = String(offerId || '').trim();
  if (!cleanId) {
    return res.status(400).json({ error: 'Offer ID is required.' });
  }

  const offer = db.prepare('SELECT * FROM farmer_millet_offers_v4 WHERE offer_id = ?').get(cleanId);
  if (!offer) {
    return res.status(404).json({ error: `Farmer millet offer ${cleanId} not found.` });
  }
  if (offer.status === 'PROCURED_TO_FPS') {
    return res.status(409).json({ error: `Offer ${cleanId} was already procured into ${offer.shop_id}.` });
  }

  const now = new Date().toISOString();
  const procureTx = db.transaction(() => {
    db.prepare(`
      UPDATE farmer_millet_offers_v4
      SET status = 'PROCURED_TO_FPS', procured_at = ?
      WHERE offer_id = ?
    `).run(now, offer.offer_id);

    db.prepare(`
      UPDATE shops_v4
      SET local_ragi_sourced_kg = COALESCE(local_ragi_sourced_kg, 0) + ?,
          ragi_stock_total_kg = COALESCE(ragi_stock_total_kg, 0) + ?,
          ragi_stock_remaining_kg = COALESCE(ragi_stock_remaining_kg, 0) + ?,
          commodity_mode = 'RICE_AND_RAGI',
          stock_verified_by_godown = 1,
          updated_at = ?
      WHERE shop_id = ?
    `).run(offer.quantity_kg, offer.quantity_kg, offer.quantity_kg, now, offer.shop_id);
  });

  procureTx();

  const updatedOffer = db.prepare(`
    SELECT f.*, s.shop_name
    FROM farmer_millet_offers_v4 f
    LEFT JOIN shops_v4 s ON s.shop_id = f.shop_id
    WHERE f.offer_id = ?
  `).get(offer.offer_id);
  const updatedShop = sanitizeShop(getShopRow(offer.shop_id));

  res.json({
    procured: true,
    offer: updatedOffer,
    shop: updatedShop
  });
});

// Phase 7 #5: Public "Grama Sabha" Civic Transparency Wall (Zero-Login, Strictly Privacy-Safe)
app.get('/api/public/transparency-wall', (req, res) => {
  const month = req.query.month ? String(req.query.month).trim() : '2026-12';
  const todayStr = new Date().toISOString().slice(0, 10);
  const allShops = db.prepare('SELECT * FROM shops_v4 ORDER BY shop_id ASC').all();

  let verifiedShifts = 0;
  let totalDispensed = 0;
  let totalRiceDispensedKg = 0;
  let totalRagiDispensedKg = 0;
  let totalLocalRagiSourcedKg = 0;
  let aggRatings = 0;
  let aggExact = 0;
  let aggWitnessTotal = 0;
  let aggWitnessVerified = 0;
  let grievancesTotal = 0;
  let grievancesResolved = 0;
  let emergencyActiveShops = 0;

  const publicShops = allShops.map((s) => {
    const bookingAgg = db.prepare(`
      SELECT
        SUM(CASE WHEN status = 'DISPENSED' THEN 1 ELSE 0 END) AS dispensedCount,
        COALESCE(SUM(CASE WHEN rice_dispensed_so_far > 0 THEN rice_dispensed_so_far WHEN status = 'DISPENSED' THEN rice_kg ELSE 0 END), 0) AS riceDispensedKg,
        COALESCE(SUM(CASE WHEN ragi_dispensed_so_far > 0 THEN ragi_dispensed_so_far WHEN status = 'DISPENSED' THEN ragi_kg ELSE 0 END), 0) AS ragiDispensedKg
      FROM bookings_v4
      WHERE shop_id = ? AND billing_month = ?
    `).get(s.shop_id, month);

    const splitAgg = db.prepare(`
      SELECT
        COUNT(*) AS splitCount,
        COALESCE(SUM(rice_kg), 0) AS splitRiceKg,
        COALESCE(SUM(ragi_kg), 0) AS splitRagiKg
      FROM member_splits_v4
      WHERE target_shop_id = ? AND billing_month = ? AND status = 'DISPENSED'
    `).get(s.shop_id, month);

    const transparency = getTransparencySummary(s.shop_id, month);

    const witnessAgg = db.prepare(`
      SELECT
        COUNT(*) AS totalEntries,
        SUM(CASE WHEN witness_status IN ('CONFIRMED', 'DISPUTED') THEN 1 ELSE 0 END) AS witnessedCount
      FROM ledger_chain_v4
      WHERE shop_id = ? AND billing_month = ?
    `).get(s.shop_id, month);

    const grvAgg = db.prepare(`
      SELECT
        COUNT(*) AS totalCount,
        SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END) AS resolvedCount
      FROM grievances_v4
      WHERE shop_id = ? AND billing_month = ?
    `).get(s.shop_id, month);

    const shopLatestChain = db.prepare(`
      SELECT tx_hash FROM ledger_chain_v4 WHERE shop_id = ? ORDER BY seq_no DESC LIMIT 1
    `).get(s.shop_id);

    const shiftVerifiedToday = Boolean(s.shift_verified_at && String(s.shift_verified_at).startsWith(todayStr));
    const shopDispCount = (bookingAgg.dispensedCount || 0) + (splitAgg.splitCount || 0);
    const shopRiceDisp = Number((Number(bookingAgg.riceDispensedKg || 0) + Number(splitAgg.splitRiceKg || 0)).toFixed(2));
    const shopRagiDisp = Number((Number(bookingAgg.ragiDispensedKg || 0) + Number(splitAgg.splitRagiKg || 0)).toFixed(2));
    const localRagiKg = Number(s.local_ragi_sourced_kg || 0);
    const shopGrvTotal = grvAgg.totalCount || 0;
    const shopGrvResolved = grvAgg.resolvedCount || 0;
    const shopWitnessTotal = witnessAgg.totalEntries || 0;
    const shopWitnessVerified = witnessAgg.witnessedCount || 0;
    const shopWitnessPct = shopWitnessTotal > 0 ? Math.round((shopWitnessVerified / shopWitnessTotal) * 100) : 0;
    const isEmergency = Number(s.emergency_mode || 0) === 1;

    if (shiftVerifiedToday) verifiedShifts += 1;
    totalDispensed += shopDispCount;
    totalRiceDispensedKg = Number((totalRiceDispensedKg + shopRiceDisp).toFixed(2));
    totalRagiDispensedKg = Number((totalRagiDispensedKg + shopRagiDisp).toFixed(2));
    totalLocalRagiSourcedKg = Number((totalLocalRagiSourcedKg + localRagiKg).toFixed(2));
    aggRatings += transparency.totalRatings;
    aggExact += transparency.exactWeightCount;
    aggWitnessTotal += shopWitnessTotal;
    aggWitnessVerified += shopWitnessVerified;
    grievancesTotal += shopGrvTotal;
    grievancesResolved += shopGrvResolved;
    if (isEmergency) emergencyActiveShops += 1;

    return {
      shopId: s.shop_id,
      shopName: s.shop_name,
      villageName: s.village_name,
      talukName: s.taluk_name,
      status: s.status,
      commodityMode: s.commodity_mode,
      shopLat: s.shop_lat,
      shopLng: s.shop_lng,
      riceStockTotalKg: Number(s.rice_stock_total_kg || 0),
      riceStockRemainingKg: Number(s.rice_stock_remaining_kg || 0),
      ragiStockTotalKg: Number(s.ragi_stock_total_kg || 0),
      ragiStockRemainingKg: Number(s.ragi_stock_remaining_kg || 0),
      localRagiSourcedKg: localRagiKg,
      stockVerifiedByGodown: Number(s.stock_verified_by_godown || 0) === 1,
      lastChallanId: s.last_challan_id || null,
      shiftVerifiedToday,
      shiftGeoStatus: s.shift_geo_status || 'UNVERIFIED',
      dispensedCount: shopDispCount,
      riceDispensedKg: shopRiceDisp,
      ragiDispensedKg: shopRagiDisp,
      transparencyScorePercent: transparency.scorePercent,
      totalRatings: transparency.totalRatings,
      witnessCoveragePercent: shopWitnessPct,
      grievancesTotal: shopGrvTotal,
      grievancesResolved: shopGrvResolved,
      grievanceResolutionPercent: shopGrvTotal > 0 ? Math.round((shopGrvResolved / shopGrvTotal) * 100) : 100,
      latestShopHashShort: shopLatestChain ? String(shopLatestChain.tx_hash).slice(0, 12) : GENESIS_HASH.slice(0, 12),
      emergencyMode: isEmergency,
      emergencyTitle: isEmergency ? s.emergency_title : null,
      emergencyKitsTotal: isEmergency ? Number(s.emergency_kits_total || 0) : 0,
      emergencyKitsRemaining: isEmergency ? Number(s.emergency_kits_remaining || 0) : 0,
      emergencyKitDesc: isEmergency ? s.emergency_kit_desc : null
    };
  });

  const ledgerCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM ledger_chain_v4').get();
  const latestGlobalChain = db.prepare('SELECT tx_hash FROM ledger_chain_v4 ORDER BY seq_no DESC LIMIT 1').get();

  const avgTransparencyPercent = aggRatings > 0 ? Math.round((aggExact / aggRatings) * 100) : 100;
  const avgWitnessCoveragePercent = aggWitnessTotal > 0 ? Math.round((aggWitnessVerified / aggWitnessTotal) * 100) : 0;

  res.json({
    billingMonth: month,
    generatedAt: new Date().toISOString(),
    totals: {
      totalShops: allShops.length,
      verifiedShifts,
      totalDispensed,
      totalRiceDispensedKg,
      totalRagiDispensedKg,
      totalLocalRagiSourcedKg,
      avgTransparencyPercent,
      avgWitnessCoveragePercent,
      grievancesTotal,
      grievancesResolved,
      emergencyActiveShops,
      ledgerEntriesCount: ledgerCountRow?.cnt || 0,
      latestLedgerHashShort: latestGlobalChain ? String(latestGlobalChain.tx_hash).slice(0, 12) : GENESIS_HASH.slice(0, 12)
    },
    shops: publicShops
  });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Karnataka Smart PDS Closed-Loop Multi-Shop API running on port ${PORT}`);
});
