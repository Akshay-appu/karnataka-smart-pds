const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, '../../pds_local.db');
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS shops (
      shop_id TEXT PRIMARY KEY,
      fps_code TEXT UNIQUE NOT NULL,
      village_name TEXT NOT NULL,
      taluk TEXT NOT NULL,
      district TEXT NOT NULL,
      dealer_name TEXT NOT NULL,
      dealer_phone TEXT NOT NULL,
      server_health_status TEXT DEFAULT 'GREEN',
      last_heartbeat_at TEXT
    );

    CREATE TABLE IF NOT EXISTS households (
      ration_card_no TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL REFERENCES shops(shop_id),
      card_type TEXT CHECK (card_type IN ('APL', 'BPL', 'AAY')) NOT NULL,
      head_of_family_name TEXT NOT NULL,
      ward_number TEXT NOT NULL,
      registered_phone TEXT,
      preferred_language TEXT DEFAULT 'kn',
      rice_quota_kg REAL DEFAULT 0,
      ragi_jowar_quota_kg REAL DEFAULT 0,
      wheat_quota_kg REAL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS members (
      member_id TEXT PRIMARY KEY,
      ration_card_no TEXT NOT NULL REFERENCES households(ration_card_no),
      full_name TEXT NOT NULL,
      ekyc_ref TEXT UNIQUE NOT NULL,
      is_ekyc_verified INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS stock_dispatches (
      dispatch_id TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL REFERENCES shops(shop_id),
      billing_month TEXT NOT NULL,
      rice_kg REAL DEFAULT 0,
      ragi_jowar_kg REAL DEFAULT 0,
      arrived_at TEXT,
      status TEXT CHECK (status IN ('IN_TRANSIT', 'ARRIVED', 'DISTRIBUTING', 'CLOSED')) DEFAULT 'ARRIVED'
    );

    CREATE TABLE IF NOT EXISTS queue_tokens (
      token_id TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL REFERENCES shops(shop_id),
      ration_card_no TEXT NOT NULL REFERENCES households(ration_card_no),
      billing_month TEXT NOT NULL,
      token_number INTEGER NOT NULL,
      slot_start TEXT NOT NULL,
      slot_end TEXT NOT NULL,
      booking_channel TEXT DEFAULT 'APP',
      status TEXT DEFAULT 'BOOKED',
      UNIQUE (shop_id, ration_card_no, billing_month)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      tx_id TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL REFERENCES shops(shop_id),
      ration_card_no TEXT NOT NULL REFERENCES households(ration_card_no),
      collected_by_member_id TEXT NOT NULL REFERENCES members(member_id),
      billing_month TEXT NOT NULL,
      auth_method TEXT NOT NULL,
      signed_auth_token TEXT,
      rice_dispensed_kg REAL NOT NULL,
      ragi_jowar_dispensed_kg REAL DEFAULT 0,
      dispensed_at TEXT NOT NULL,
      sync_status TEXT DEFAULT 'SYNCED_CLOUD',
      UNIQUE (ration_card_no, billing_month)
    );
  `);

  console.log('PDS Database initialized at:', dbPath);
}

module.exports = { db, initDatabase };
