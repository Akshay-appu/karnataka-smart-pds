const { v4: uuidv4 } = require('uuid');
const { db } = require('../db/database');

function assignWardSlots(shopId, billingMonth) {
  const households = db.prepare(`
    SELECT ration_card_no, ward_number, head_of_family_name, registered_phone
    FROM households
    WHERE shop_id = ?
    ORDER BY ward_number ASC, ration_card_no ASC
  `).all(shopId);

  const insertToken = db.prepare(`
    INSERT OR IGNORE INTO queue_tokens (
      token_id, shop_id, ration_card_no, billing_month,
      token_number, slot_start, slot_end, booking_channel, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'AUTO_WARD', 'BOOKED')
  `);

  const baseTime = new Date();
  baseTime.setDate(baseTime.getDate() + 1);
  baseTime.setHours(9, 0, 0, 0);

  const assigned = [];
  const runBatch = db.transaction(() => {
    households.forEach((h, index) => {
      const slotStart = new Date(baseTime.getTime() + index * 15 * 60000);
      const slotEnd = new Date(slotStart.getTime() + 15 * 60000);
      const tokenNumber = index + 1;

      insertToken.run(
        uuidv4(), shopId, h.ration_card_no, billingMonth,
        tokenNumber, slotStart.toISOString(), slotEnd.toISOString()
      );

      assigned.push({
        ration_card_no: h.ration_card_no,
        ward: h.ward_number,
        token_number: tokenNumber,
        slot: `${slotStart.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${slotEnd.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        notify_phone: h.registered_phone
      });
    });
  });

  runBatch();
  return assigned;
}

module.exports = { assignWardSlots };
