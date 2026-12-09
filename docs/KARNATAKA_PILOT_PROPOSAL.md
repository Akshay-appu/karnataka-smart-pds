# Karnataka Smart PDS — 30-Day Rural Fair Price Shop Pilot & Open-Source Contribution Proposal

---

## PART 1: ENGLISH PROPOSAL

### Executive Summary
**Karnataka Smart PDS** is a zero-hardware, open-source (Apache 2.0) companion web and mobile platform designed to eliminate 2 to 3 hour queues at rural Fair Price Shops (FPS), reduce biometric friction for elderly and agricultural beneficiaries, and provide real-time Taluk-level stock and weight-transparency visibility to Food & Civil Supplies Inspectors.

### Why a Zero-Hardware Companion Pilot Works Immediately
- **No New Devices Needed**: Runs as an installable Progressive Web App (PWA) on existing dealer smartphones and citizen phones (`https://ration.bhoomishakti.in`).
- **Complements Existing e-PoS Workflows**: Citizens book sequential 5-minute time slots after the dealer declares monthly stock (`Rice Only` or `Rice + Ragi`), arriving right before their turn instead of crowding the shop at 9:00 AM.
- **Offline-Resilient Cryptography**: Signed 24-hour Ed25519 QR passes work even when village mobile networks drop, automatically syncing back to the central server once connectivity resumes.
- **Inclusive Access**: Supports Photo-First member selection for non-literate citizens, Kannada/English Voice Assistant commands, Neighbor/Elder assisted slot booking, and an Authorized Dual-Photo Proxy Pass for bedridden elders and persons with disabilities.

### 30-Day Single-Shop Pilot Plan (Zero Capital Expenditure)

| Week | Milestone | Activities |
| :--- | :--- | :--- |
| **Week 1** | **Onboarding & Setup** | Register 1 rural FPS (e.g., Bangarapet Taluk), verify dealer Biometric + PIN shift login, and register an initial cohort of 100–200 cardholders (with optional Physical Ration Card OCR auto-fill). |
| **Week 2** | **Stock Broadcast & Auto-Queue** | Dealer declares monthly commodity mode (`Rice Only` or `Rice + Ragi`) and opening stock kg, broadcasts the automated Kannada/English WhatsApp village alert, and opens 5-minute sequential slots. |
| **Week 3** | **Counter Distribution & Audit** | Citizens arrive at their 5-minute slot using Wait ETA, present their Face-Verified 24h QR pass (or Dual-Photo Proxy Pass), receive voice-confirmed rations, and submit 1-tap receipt-verified weight & fair-pricing checks. |
| **Week 4** | **Taluk Inspector Review** | Taluk Food Inspector reviews live KPIs, stock depletion accuracy, transparency score, and multi-shop CSV audit logs in `#/inspector` to evaluate scale-up across the Taluk. |

### Measurable Pilot KPIs
1. **Average Citizen Wait Time**: Reduce from **120–180 minutes** to **under 5 minutes**.
2. **Counter Verification Time**: **Under 15 seconds** per beneficiary (online or offline), with automated Kannada/English audio weight announcement.
3. **Dealer Accountability**: **100% biometric-verified dealer shift openings** and real-time remaining stock visibility.
4. **Weight & Fair-Pricing Transparency**: Target **95%+ Exact Weight** confirmation from receipt-verified beneficiary audits.
5. **Elderly & Bedridden Inclusion**: Track smooth proxy collections verified via side-by-side Beneficiary + Helper portraits.

### Open-Source Contribution Commitment
All source code, Docker deployment manifests (`backend/Dockerfile`, `docker-compose.yml`), and documentation are contributed under the **Apache License 2.0**, enabling zero-vendor-lock-in hosting on Karnataka State Data Centre (KSDC) or NIC MeghRaj and seamless future integration with Karnataka Ahara APIs and UIDAI Aadhaar FaceRD.

---

## PART 2: ಕನ್ನಡ ಪ್ರಸ್ತಾವನೆ (KANNADA PROPOSAL)

### ಸಾರಾಂಶ
**ಕರ್ನಾಟಕ ಸ್ಮಾರ್ಟ್ ಪಡಿತರ (Karnataka Smart PDS)** ಎಂಬುದು ಗ್ರಾಮೀಣ ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿಗಳಲ್ಲಿ (FPS) 2 ರಿಂದ 3 ಗಂಟೆಗಳ ಸರತಿ ಸಾಲನ್ನು ಸಂಪೂರ್ಣವಾಗಿ ನಿವಾರಿಸಲು, ಹಿರಿಯ ನಾಗರಿಕರು ಮತ್ತು ರೈತರಿಗೆ ಹೆಬ್ಬೆಟ್ಟು ದೃಢೀಕರಣದ ತೊಂದರೆ ತಪ್ಪಿಸಲು ಹಾಗೂ ತಾಲೂಕು ಆಹಾರ ನಿರೀಕ್ಷಕರಿಗೆ ನೇರ ದಾಸ್ತಾನು ಮತ್ತು ತೂಕದ ಪಾರದರ್ಶಕತೆ ಒದಗಿಸಲು ರೂಪಿಸಲಾದ ಉಚಿತ, ಮುಕ್ತ-ಮೂಲ (Apache 2.0) ಡಿಜಿಟಲ್ ವೇದಿಕೆಯಾಗಿದೆ.

### ಯಾವುದೇ ಹೊಸ ಯಂತ್ರೋಪಕರಣವಿಲ್ಲದೆ ತಕ್ಷಣ ಜಾರಿಗೊಳಿಸುವ ಅನುಕೂಲಗಳು
- **ಹೊಸ ಹಾರ್ಡ್‌ವೇರ್ ಅಗತ್ಯವಿಲ್ಲ**: ಈಗಾಗಲೇ ಇರುವ ಅಂಗಡಿ ಮಾಲೀಕರ ಮತ್ತು ನಾಗರಿಕರ ಸ್ಮಾರ್ಟ್‌ಫೋನ್‌ಗಳಲ್ಲಿ PWA ಆ್ಯಪ್ ಆಗಿ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ (`https://ration.bhoomishakti.in`).
- **ಪ್ರಸ್ತುತ e-PoS ವ್ಯವಸ್ಥೆಗೆ ಪೂರಕ**: ಅಂಗಡಿ ಮಾಲೀಕರು ಮಾಸಿಕ ಸರಕು (`ಅಕ್ಕಿ ಮಾತ್ರ` ಅಥವಾ `ಅಕ್ಕಿ + ರಾಗಿ`) ಬಂದಿರುವುದನ್ನು ಘೋಷಿಸಿದ ನಂತರ, ನಾಗರಿಕರು 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ ತಮ್ಮ ಸರದಿ ಬಂದಾಗ ಮಾತ್ರ ಅಂಗಡಿಗೆ ಬರಬಹುದು.
- **ಆಫ್‌ಲೈನ್ ಸುರಕ್ಷತೆ**: Ed25519 ಕ್ರಿಪ್ಟೋಗ್ರಾಫಿಕ್ ಸಹಿ ಹೊಂದಿರುವ 24 ಗಂಟೆಗಳ QR ಪಾಸ್ ಗ್ರಾಮೀಣ ನೆಟ್‌ವರ್ಕ್ ಇಲ್ಲದ ಸಮಯದಲ್ಲೂ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ ಮತ್ತು ನೆಟ್‌ವರ್ಕ್ ಬಂದಾಗ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಿಂಕ್ ಆಗುತ್ತದೆ.
- **ಎಲ್ಲರಿಗೂ ಸುಲಭ ಬಳಕೆ**: ಓದಲು ಬಾರದವರಿಗೆ ಫೋಟೋ ಆಧಾರಿತ ಸದಸ್ಯರ ಆಯ್ಕೆ, ಕನ್ನಡ ಧ್ವನಿ ಸಹಾಯಕ, ನೆರೆಯವರು/ಹಿರಿಯರಿಗೆ ಸ್ಲಾಟ್ ಬುಕಿಂಗ್, ಹಾಗೂ ಹಾಸಿಗೆ ಹಿಡಿದ ಹಿರಿಯರಿಗಾಗಿ ದ್ವಿ-ಭಾವಚಿತ್ರ ಅಧಿಕೃತ ಪ್ರಾಕ್ಸಿ ಪಾಸ್ ಸೌಲಭ್ಯವಿದೆ.

### 30 ದಿನಗಳ ಪ್ರಾಯೋಗಿಕ ಯೋಜನೆ (ಗ್ರಾಮೀಣ ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ ಪೈಲಟ್)
1. **ವಾರ 1 (ನೋಂದಣಿ)**: 1 ಗ್ರಾಮೀಣ ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿಯನ್ನು ನೋಂದಾಯಿಸಿ, ಮಾಲೀಕರ ಬಯೋಮೆಟ್ರಿಕ್ + PIN ಶಿಫ್ಟ್ ಲಾಗಿನ್ ಸಿದ್ಧಪಡಿಸುವುದು ಹಾಗೂ 100–200 ಕುಟುಂಬಗಳ ಡಿಜಿಟಲ್ ಕಾರ್ಡ್ ನೋಂದಣಿ.
2. **ವಾರ 2 (ಸರಕು ಘೋಷಣೆ ಮತ್ತು ಆಟೋ-ಕ್ಯೂ)**: ಮಾಲೀಕರು ಮಾಸಿಕ ಧಾನ್ಯ ವಿಧ (`ಅಕ್ಕಿ ಮಾತ್ರ` / `ಅಕ್ಕಿ + ರಾಗಿ`) ಮತ್ತು ಪ್ರಾರಂಭಿಕ ದಾಸ್ತಾನು ದಾಖಲಿಸಿ, ಗ್ರಾಮದ WhatsApp ಗುಂಪಿಗೆ ಕನ್ನಡ/ಇಂಗ್ಲಿಷ್ ಸೂಚನೆ ಕಳುಹಿಸಿ 5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ತೆರೆಯುವುದು.
3. **ವಾರ 3 (ವಿತರಣೆ ಮತ್ತು ಪಾರದರ್ಶಕತೆ)**: ನಾಗರಿಕರು ತಮ್ಮ ಸಮಯಕ್ಕೆ ಅಂಗಡಿಗೆ ಬಂದು ಮುಖ ದೃಢೀಕೃತ QR ಪಾಸ್ ತೋರಿಸಿ ಪಡಿತರ ಪಡೆಯುವುದು, ಧ್ವನಿ ದೃಢೀಕರಣ ಕೇಳುವುದು ಹಾಗೂ ರಸೀದಿ ಆಧಾರಿತ ತೂಕ/ದರ ಪರಿಶೀಲನೆ ದಾಖಲಿಸುವುದು.
4. **ವಾರ 4 (ತಾಲೂಕು ನಿರೀಕ್ಷಕರ ಮೌಲ್ಯಮಾಪನ)**: ತಾಲೂಕು ಆಹಾರ ನಿರೀಕ್ಷಕರು `#/inspector` ಪುಟದಲ್ಲಿ ನೇರ ದಾಸ್ತಾನು, ವಿತರಣಾ ವರದಿ (CSV), ಮತ್ತು ಪಾರದರ್ಶಕತೆ ಅಂಕಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ತಾಲೂಕಿನಾದ್ಯಂತ ವಿಸ್ತರಣೆಗೆ ನಿರ್ಧರಿಸುವುದು.

### ಅಳೆಯಬಹುದಾದ ಫಲಿತಾಂಶಗಳು (KPIs)
- **ನಾಗರಿಕರ ಕಾಯುವ ಸಮಯ**: 2–3 ಗಂಟೆಗಳಿಂದ **5 ನಿಮಿಷದ ಒಳಗೆ** ಇಳಿಕೆ.
- **ಕೌಂಟರ್ ದೃಢೀಕರಣ ವೇಗ**: ಪ್ರತಿ ಕುಟುಂಬಕ್ಕೆ **15 ಸೆಕೆಂಡ್‌ಗಳ ಒಳಗೆ** ಆನ್‌ಲೈನ್/ಆಫ್‌ಲೈನ್ ಪರಿಶೀಲನೆ.
- **100% ಮಾಲೀಕರ ಬಯೋಮೆಟ್ರಿಕ್ ಹಾಜರಾತಿ** ಮತ್ತು ನೇರ ದಾಸ್ತಾನು ಪಾರದರ್ಶಕತೆ.
- **ತೂಕ ಮತ್ತು ನ್ಯಾಯಸಮ್ಮತ ದರ**: ರಸೀದಿ ದೃಢೀಕೃತ ಆಡಿಟ್‌ನಲ್ಲಿ **95%+ ಸರಿಯಾದ ತೂಕ** ಗುರಿ.

### ಮುಕ್ತ-ಮೂಲ ಕೊಡುಗೆ
ಈ ಸಂಪೂರ್ಣ ತಂತ್ರಾಂಶ, Docker ಸ್ಥಾಪನಾ ಫೈಲ್‌ಗಳು ಮತ್ತು ದಾಖಲೆಗಳನ್ನು **Apache License 2.0** ಅಡಿಯಲ್ಲಿ ಕರ್ನಾಟಕ ರಾಜ್ಯ ದತ್ತಾಂಶ ಕೇಂದ್ರ (KSDC) / NIC MeghRaj ನಲ್ಲಿ ಸ್ವಯಂ-ಹೋಸ್ಟ್ ಮಾಡಲು ಮತ್ತು ಮುಂದಿನ ಹಂತದಲ್ಲಿ ಕರ್ನಾಟಕ ಆಹಾರ API ಹಾಗೂ UIDAI FaceRD ಜೊತೆ ಸಂಯೋಜಿಸಲು ಮುಕ್ತವಾಗಿ ನೀಡಲಾಗುತ್ತಿದೆ.
