# Karnataka Smart PDS — Zero-Queue Digital Ration Distribution System

An open-source, offline-resilient, citizen-first Public Distribution System (PDS) companion platform built for Karnataka Fair Price Shops (FPS), licensed under the **Apache License 2.0** for public-sector adoption and deployment on Karnataka State Data Centre (KSDC) / NIC MeghRaj infrastructure.

Live Web PWA: `https://ration.bhoomishakti.in`

---

## 1. Problem Solved

Across rural and semi-urban Fair Price Shops, beneficiaries regularly face four avoidable bottlenecks:
1. **2 to 3 Hour Physical Queues**: Households arrive at the same time on stock-arrival days without knowing when their turn will come.
2. **Biometric / Fingerprint Friction**: Farmers, senior citizens, and manual labourers frequently experience worn-fingerprint authentication failures on e-PoS devices.
3. **Connectivity Dropouts**: Intermittent rural mobile coverage halts distribution when verification depends solely on real-time server calls.
4. **Transparency & Stock Uncertainty**: Citizens do not know in advance whether a shop has received **Rice Only** or **Rice + Ragi**, how much stock remains, or whether exact weights were dispensed across the Taluk.

Karnataka Smart PDS eliminates these bottlenecks with **zero new hardware**, running as an installable Progressive Web App (Android, iOS, Desktop) and React Native app.

---

## 2. Three-Portal Architecture

| Portal | Route | Primary Users | Core Capabilities |
| :--- | :--- | :--- | :--- |
| **Citizen Portal** | `#/` | Beneficiaries (`AAY`, `BPL`, `APL`) | Permanent local profile + Google Drive JSON backup, Physical Ration Card OCR auto-fill, Color-Coded Smart Ration Card PNG export, 5-minute sequential Auto-Queue slot booking, Leave-Home Wait ETA, 1-tap slot rescheduling, Photo-first member selector, Live front-camera Face Liveness verification with mandatory quota confirmation, Authorized Dual-Photo Proxy Pass, Receipt-verified weight/pricing transparency audit, 12-month Digital Ration Passbook, and Kannada/English Voice Assistant. |
| **FPS Owner Portal** | `#/owner` | Licensed FPS Dealers | Multi-shop FPS Code login, mandatory two-factor shift authentication (Device Biometric / WebAuthn + PIN), Commodity Mode declaration (`Rice Only` vs `Rice + Ragi`) with opening stock broadcast and WhatsApp Village Alert, online & offline Ed25519 QR verification, Anti-Proxy single/dual photo counter verification pop-up, PhonePe-style audio chime + Kannada/English voice confirmation, live stock auto-deduction, offline scan queue sync, shop security settings, and daily CSV ledger export. |
| **Taluk Food Inspector Portal** | `#/inspector` | Taluk Food & Civil Supplies Inspectors | PIN-protected multi-shop oversight dashboard, 4 real-time Taluk KPIs (Active Shops, Biometric Shifts Verified Today, Rations Dispensed, Taluk Transparency Score), per-shop stock bars, automatic anomaly flags (weight shortages, extra-money reports, <15% critical stock), 10-second live refresh, and multi-shop Taluk Audit CSV export. |

---

## 3. Security & Privacy Design

- **Cryptographic Offline QR Verification (Ed25519)**: Every 24-hour ration pass is signed by the server's Ed25519 private key and bound to `{ shop, rc, mem, mo, tok, slot, q, exp, px? }`. The Owner scanner caches the raw Ed25519 public key locally and verifies passes offline with `tweetnacl`, blocking tampered passes, expired passes, wrong-shop passes, and duplicate scans.
- **Zero Plaintext Government IDs**: Citizen ID numbers entered during household setup are immediately hashed locally on the device (one-way hash) before storage or transmission.
- **Mandatory Owner Biometric-First Shift Unlock**: Opening distribution queues, scanning QR passes, and syncing offline deliveries require both the shop-specific Security PIN and verified device biometric authentication.
- **Anti-Proxy Dual-Photo Counter Verification**: When a bedridden elder or disabled citizen authorizes a trusted helper at home via Face Liveness, the Owner counter displays **both** the Face-Verified Beneficiary portrait and the Authorized Proxy Helper portrait side-by-side alongside exact Rice/Ragi weights.
- **Receipt-Verified Transparency Audits**: Citizens can submit weight and fair-pricing verification (`EXACT_WEIGHT`, `LESS_WEIGHT`, `EXTRA_MONEY`) strictly after the backend confirms `status = 'DISPENSED'` for that ration card and billing month, preventing fake ratings.

---

## 4. Integration Roadmap (Karnataka Ahara API & UIDAI FaceRD)

The codebase is intentionally modular so state e-Governance teams can wire official APIs without changing citizen or dealer workflows:

1. **Karnataka Ahara / PDS Beneficiary API**:
   - Replace client-side household registration with live RC validation against Ahara (`ration_card_no` -> verified `card_type`, `members`, `shop_id`, and monthly entitlement).
   - Sync `bookings_v4` dispensation events directly to Ahara monthly off-take ledgers.
2. **UIDAI Aadhaar FaceRD (Liveness & eKYC)**:
   - Swap the browser/native liveness verification step in `openFaceLivenessModal` / `completeFaceAndIssueQR` with an Android Intent / RD Service call to the official **UIDAI AadhaarFaceRD** app, passing the signed PID block to the backend AUA/KUA gateway.
3. **e-PoS Counter Companion Mode**:
   - Use the 5-minute Auto-Queue token and pre-verified QR pass ahead of the existing e-PoS machine so counter throughput increases immediately while preserving statutory e-PoS reconciliation.

---

## 5. Self-Hosting on KSDC / NIC MeghRaj (Docker)

### Prerequisites
- Docker Engine 24+ and Docker Compose v2

### Quick Start
```bash
# 1. Clone the repository
git clone <repository-url>
cd rationcard

# 2. Configure production PINs (optional; defaults shown below)
export PORT=4000
export DEALER_PIN=1234
export INSPECTOR_PIN=9999

# 3. Build and start the API with persistent SQLite volume
docker compose up -d --build

# 4. Verify health endpoint
curl http://localhost:4000/api/health
```

### Frontend Web Build (PWA)
```bash
cd mobile
npm install
EXPO_PUBLIC_API_URL=https://your-ksdc-api-domain.gov.in npx expo export --platform web
```
Deploy the static `mobile/dist/` output (which includes `manifest.json`, `sw.js`, and PWA icons) to any NIC/KSDC NGINX server or static CDN.

---

## 6. Local Development

```bash
# Terminal 1: Backend API
cd backend
npm install
node src/server.js

# Terminal 2: Expo Web / Mobile Frontend
cd mobile
npm install
npx expo start --web
```

Default demo credentials:
- **Seeded Fair Price Shops**: `FPS-563114-01`, `FPS-563114-02`, `FPS-563101-03`
- **Owner Demo PIN**: `1234` (configurable per shop via `#/owner` Settings or `DEALER_PIN`)
- **Inspector Demo PIN**: `9999` (configurable via `INSPECTOR_PIN`)

---

## 7. License

Released under the [Apache License 2.0](./LICENSE).
