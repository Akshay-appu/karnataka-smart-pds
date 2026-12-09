const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const { db, initDatabase } = require('./db/database');
const { PUBLIC_KEY_B64, generateOfflineQRToken, verifyOfflineQRToken } = require('./services/qrSigner');
const { assignWardSlots } = require('./services/slotScheduler');

initDatabase();
const shopCount = db.prepare('SELECT COUNT(*) AS count FROM shops').get().count;
if (shopCount === 0) {
  require('./db/seed');
}
const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/public-key', (req, res) => {
  res.json({ publicKey: PUBLIC_KEY_B64 });
});

app.get('/api/ahara/card/:rationCardNo', (req, res) => {
  const billingMonth = req.query.month || '2026-12';
  const household = db.prepare(`SELECT * FROM households WHERE ration_card_no = ?`).get(req.params.rationCardNo);
  if (!household) return res.status(404).json({ error: 'Ration card not found' });

  const members = db.prepare(`SELECT * FROM members WHERE ration_card_no = ?`).all(req.params.rationCardNo);
  const shop = db.prepare(`SELECT shop_id, fps_code, village_name, server_health_status FROM shops WHERE shop_id = ?`).get(household.shop_id);
  const slot = db.prepare(`SELECT token_number, slot_start, slot_end, status FROM queue_tokens WHERE ration_card_no = ? AND billing_month = ?`).get(req.params.rationCardNo, billingMonth);
  const latestStock = db.prepare(`SELECT rice_kg, ragi_jowar_kg, arrived_at, status FROM stock_dispatches WHERE shop_id = ? AND billing_month = ? ORDER BY arrived_at DESC LIMIT 1`).get(household.shop_id, billingMonth);
  const tx = db.prepare(`SELECT tx_id, dispensed_at FROM transactions WHERE ration_card_no = ? AND billing_month = ?`).get(req.params.rationCardNo, billingMonth);

  res.json({ household, members, shop, slot: slot || null, latestStock: latestStock || null, alreadyCollected: Boolean(tx) });
});

app.post('/api/ahara/register', (req, res) => {
  const { rationCardNo, cardType, headName, wardNumber, phone, members } = req.body;
  if (!rationCardNo || !headName) return res.status(400).json({ error: 'Card number and head name required' });

  const quotas = {
    AAY: { rice: 35, ragi: 0 },
    BPL: { rice: 20, ragi: 5 },
    APL: { rice: 10, ragi: 0 }
  };
  const q = quotas[cardType] || quotas.BPL;
  const shopId = 'shop-fps-563114-01';

  db.prepare(`
    INSERT OR REPLACE INTO households (
      ration_card_no, shop_id, card_type, head_of_family_name, ward_number,
      registered_phone, preferred_language, rice_quota_kg, ragi_jowar_quota_kg, wheat_quota_kg
    ) VALUES (?, ?, ?, ?, ?, ?, 'kn', ?, ?, 0)
  `).run(rationCardNo.trim().toUpperCase(), shopId, cardType || 'BPL', headName.trim(), wardNumber || 'WARD-01', phone || '+919900000000', q.rice, q.ragi);

  const memberList = (members && members.length > 0 ? members : [headName]).map(m => m.trim()).filter(Boolean);
  memberList.forEach((fullName, idx) => {
    const memId = `mem-${rationCardNo.trim().toUpperCase()}-${idx + 1}`;
    db.prepare(`
      INSERT OR REPLACE INTO members (member_id, ration_card_no, full_name, ekyc_ref, is_ekyc_verified)
      VALUES (?, ?, ?, ?, 1)
    `).run(memId, rationCardNo.trim().toUpperCase(), fullName, `EKYC_${memId}`);
  });

  res.json({ message: 'Ration card registered in Ahara mock registry' });
});

app.post('/api/dealer/stock-arrived', (req, res) => {
  const { shopId, billingMonth, riceKg, ragiJowarKg } = req.body;
  db.prepare(`
    INSERT INTO stock_dispatches (dispatch_id, shop_id, billing_month, rice_kg, ragi_jowar_kg, arrived_at, status)
    VALUES (?, ?, ?, ?, ?, datetime('now'), 'ARRIVED')
  `).run(uuidv4(), shopId, billingMonth, riceKg || 0, ragiJowarKg || 0);

  const slots = assignWardSlots(shopId, billingMonth);
  res.json({ message: 'Stock logged and ward slots broadcasted', totalNotified: slots.length, slots });
});

app.get('/api/dealer/ledger/:shopId', (req, res) => {
  const transactions = db.prepare(`SELECT * FROM transactions WHERE shop_id = ? ORDER BY dispensed_at DESC`).all(req.params.shopId);
  res.json({ transactions });
});

app.post('/api/auth/issue-qr', (req, res) => {
  const { rationCardNo, memberId, billingMonth, livenessPassed } = req.body;
  if (!livenessPassed) return res.status(401).json({ error: 'Face liveness check required' });

  const household = db.prepare(`SELECT * FROM households WHERE ration_card_no = ?`).get(rationCardNo);
  if (!household) return res.status(404).json({ error: 'Ration card not found' });

  const alreadyCollected = db.prepare(
    `SELECT tx_id FROM transactions WHERE ration_card_no = ? AND billing_month = ?`
  ).get(rationCardNo, billingMonth);

  if (alreadyCollected) return res.status(409).json({ error: 'Ration already collected for this month' });

  const token = generateOfflineQRToken({
    rationCardNo,
    shopId: household.shop_id,
    memberId,
    billingMonth,
    quota: {
      rice: household.rice_quota_kg,
      ragi_jowar: household.ragi_jowar_quota_kg,
      wheat: household.wheat_quota_kg
    }
  });

  res.json(token);
});

app.post('/api/sync/transactions', (req, res) => {
  const { transactions } = req.body;
  const results = [];

  const insertTx = db.prepare(`
    INSERT INTO transactions (
      tx_id, shop_id, ration_card_no, collected_by_member_id, billing_month,
      auth_method, signed_auth_token, rice_dispensed_kg, ragi_jowar_dispensed_kg, dispensed_at, sync_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED_CLOUD')
  `);

  for (const tx of transactions) {
    const check = verifyOfflineQRToken(tx.signed_auth_token);
    if (!check.valid) {
      results.push({ tx_id: tx.tx_id, status: 'REJECTED', reason: check.reason });
      continue;
    }
    try {
      insertTx.run(
        tx.tx_id, tx.shop_id, tx.ration_card_no, tx.collected_by_member_id,
        tx.billing_month, tx.auth_method, tx.signed_auth_token,
        tx.rice_dispensed_kg, tx.ragi_jowar_dispensed_kg || 0, tx.dispensed_at
      );
      results.push({ tx_id: tx.tx_id, status: 'SYNCED_CLOUD' });
    } catch (err) {
      results.push({ tx_id: tx.tx_id, status: 'CONFLICT', reason: 'Duplicate monthly collection' });
    }
  }

  res.json({ synced: results });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Karnataka Smart PDS API running on http://localhost:${PORT}`));