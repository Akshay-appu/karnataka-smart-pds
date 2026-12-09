const { db, initDatabase } = require('./database');
const mockData = require('../data/mockAharaRegistry.json');

initDatabase();

const insertShop = db.prepare(`
  INSERT OR REPLACE INTO shops (shop_id, fps_code, village_name, taluk, district, dealer_name, dealer_phone, last_heartbeat_at)
  VALUES (@shop_id, @fps_code, @village_name, @taluk, @district, @dealer_name, @dealer_phone, datetime('now'))
`);

const insertHousehold = db.prepare(`
  INSERT OR REPLACE INTO households (
    ration_card_no, shop_id, card_type, head_of_family_name, ward_number,
    registered_phone, preferred_language, rice_quota_kg, ragi_jowar_quota_kg, wheat_quota_kg
  ) VALUES (
    @ration_card_no, @shop_id, @card_type, @head_of_family_name, @ward_number,
    @registered_phone, @preferred_language, @rice_quota_kg, @ragi_jowar_quota_kg, @wheat_quota_kg
  )
`);

const insertMember = db.prepare(`
  INSERT OR REPLACE INTO members (member_id, ration_card_no, full_name, ekyc_ref, is_ekyc_verified)
  VALUES (@member_id, @ration_card_no, @full_name, @ekyc_ref, @is_ekyc_verified)
`);

const seedAll = db.transaction(() => {
  insertShop.run(mockData.shop);

  for (const h of mockData.households) {
    insertHousehold.run({
      ration_card_no: h.ration_card_no,
      shop_id: mockData.shop.shop_id,
      card_type: h.card_type,
      head_of_family_name: h.head_of_family_name,
      ward_number: h.ward_number,
      registered_phone: h.registered_phone,
      preferred_language: h.preferred_language,
      rice_quota_kg: h.entitlement_kg.rice,
      ragi_jowar_quota_kg: h.entitlement_kg.ragi_jowar,
      wheat_quota_kg: h.entitlement_kg.wheat
    });

    for (const m of h.members) {
      insertMember.run({
        member_id: m.member_id,
        ration_card_no: h.ration_card_no,
        full_name: m.full_name,
        ekyc_ref: m.ekyc_ref,
        is_ekyc_verified: m.is_ekyc_verified ? 1 : 0
      });
    }
  }
});

seedAll();
console.log('Seeded 1 Fair Price Shop and 3 Karnataka households (AAY, BPL, APL).');
