import React, { useState, useEffect, useRef } from 'react';
import {
  SafeAreaView, ScrollView, View, Text, TextInput, TouchableOpacity,
  StyleSheet, Platform, ActivityIndicator, Modal, Share, Image, Linking, useWindowDimensions
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from 'expo-speech';
import * as LocalAuthentication from 'expo-local-authentication';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import nacl from 'tweetnacl';
import {
  analyzeVideoFrame,
  captureLiveSelfieFromVideo,
  createLivenessState,
  getFaceLandmarker,
  resetLivenessState,
  type LivenessStatus,
  type LivenessTrackerState
} from './src/faceLiveness';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://karnataka-smart-pds.onrender.com';
const BILLING_MONTH = '2026-12';
const DEFAULT_SHOP_ID = 'FPS-563114-01';

const KEYS = {
  PROFILE: '@kpds_citizen_profile_v3',
  PUB_KEY_RAW: '@kpds_pub_key_raw_v3',
  OFFLINE_SCANS: '@kpds_offline_scans_v3',
  OFFLINE_DISPENSED: '@kpds_offline_dispensed_v3',
  OWNER_BIO_CRED: '@kpds_owner_webauthn_id_v3',
  PASSBOOK: '@kpds_passbook_v3',
  SELECTED_ROLE: '@kpds_selected_role_v1',
  LITE_MODE: '@kpds_lite_mode_v1'
};

const CARD_THEMES = {
  AAY: {
    primary: '#b45309',
    soft: '#fef3c7',
    border: '#f59e0b',
    labelEn: 'Antyodaya Anna Yojana (AAY)',
    labelKn: 'ಅಂತ್ಯೋದಯ ಅನ್ನ ಯೋಜನೆ (AAY)'
  },
  BPL: {
    primary: '#1b5e20',
    soft: '#dcfce7',
    border: '#2e7d32',
    labelEn: 'Priority Household (BPL)',
    labelKn: 'ಆದ್ಯತಾ ಕುಟುಂಬ (BPL)'
  },
  APL: {
    primary: '#1e40af',
    soft: '#dbeafe',
    border: '#2563eb',
    labelEn: 'Non-Priority Household (APL)',
    labelKn: 'ಆದ್ಯತೇತರ ಕುಟುಂಬ (APL)'
  }
};

interface FamilyMember {
  id: string;
  name: string;
  idHash: string;
  idHint: string;
  photo?: string | null;
}

interface SavedProfile {
  shopId?: string;
  rationCardNo: string;
  cardType: 'AAY' | 'BPL' | 'APL';
  headName: string;
  headPhoto?: string | null;
  members: FamilyMember[];
  savedAt: string;
}

interface ShopSummary {
  shop_id: string;
  shop_name: string;
  village_name: string;
  taluk_name?: string;
  owner_name?: string;
  status?: string;
  commodity_mode?: 'RICE_AND_RAGI' | 'RICE_ONLY';
  shift_verified_by?: string | null;
  shift_verified_at?: string | null;
  shift_geo_status?: string | null;
  shift_distance_m?: number | null;
  shop_lat?: number | null;
  shop_lng?: number | null;
  stock_verified_by_godown?: number;
  last_challan_id?: string | null;
  rice_stock_total_kg?: number;
  rice_stock_remaining_kg?: number;
  ragi_stock_total_kg?: number;
  ragi_stock_remaining_kg?: number;
  emergency_mode?: number;
  emergency_title?: string | null;
  emergency_kits_total?: number;
  emergency_kits_remaining?: number;
  emergency_kit_desc?: string | null;
  local_ragi_sourced_kg?: number;
}

interface PassbookEntry {
  billingMonth: string;
  rationCardNo: string;
  cardType: string;
  collectedBy: string;
  isProxy?: boolean;
  proxyName?: string | null;
  riceKg: number;
  ragiKg: number;
  dispensedAt: string;
  shopName?: string;
}

interface TransparencySummary {
  totalRatings: number;
  exactWeightCount: number;
  lessWeightCount: number;
  extraMoneyCount: number;
  scorePercent: number;
}

const TEXT = {
  en: {
    appTitle: 'Karnataka Smart PDS',
    appSub: 'Zero-Queue Digital Ration Distribution System',
    ownerPortalLink: 'FPS Owner Portal',
    citizenPortalLink: 'Citizen Portal',
    setupTitle: 'One-Time Household Registration',
    setupHint: 'Saved permanently on your device with Google Drive JSON backup.',
    photoLabel: 'Head of Family Photograph (Displayed on Smart Card & Counter Scan)',
    takePhotoBtn: 'Take Photo',
    uploadPhotoBtn: 'Upload Photo',
    removePhotoBtn: 'Remove',
    cardNoLabel: 'Ration Card Number',
    cardTypeLabel: 'Card Category',
    headNameLabel: 'Head of Family Name',
    addMemberTitle: 'Household Members (For Face Verification)',
    memberNamePh: 'Member Full Name',
    memberIdPh: 'Government ID Number (Hashed locally)',
    memberPhotoLabel: 'Member Portrait (Optional — for Photo-First Selection)',
    addMemberBtn: 'Add Member',
    saveProfileBtn: 'Save Household Profile Permanently',
    editProfileBtn: 'Edit Profile',
    downloadCardBtn: 'Download Smart Card',
    driveBackupBtn: 'Save Backup to Google Drive',
    driveRestoreBtn: 'Restore from Drive Backup',
    stockAlertTitle: 'Fair Price Shop Status & Alert',
    liveAutoRefresh: 'Live • Auto-refresh 10s',
    bookSlotBtn: 'Book My 5-Min Ration Slot (Auto-Queue)',
    elderHelpBtn: 'Assist Neighbor or Elder (Book Next Slot)',
    quotaTitle: 'Monthly Ration Entitlement',
    selectCollector: 'Select Member Collecting Ration',
    tapFaceHint: 'Tap the face of the family member visiting the shop.',
    faceAuthBtn: 'Verify Face & Generate 24h QR Pass',
    qrValidHint: 'Valid for 24 Hours • Works Online & Offline at Shop Counter',
    receiptTitle: 'Verified Digital Ration Receipt',
    ownerHeader: 'Fair Price Shop (FPS) Owner Portal',
    ownerAuthTitle: 'Two-Factor Owner Authentication (Biometric + PIN)',
    ownerAuthHint: 'Mandatory Dealer Shift Verification required before opening slots or scanning passes.',
    pinLabel: 'Owner Security PIN',
    bioBtn: 'Verify Biometric & Unlock Owner Shift',
    openQueueBtn: '1. Broadcast Stock Arrival & Open Auto-Queue',
    shareWaBtn: 'Share Alert to Village WhatsApp Group',
    scanQrBtn: '2. Scan Beneficiary QR Pass',
    closeScanBtn: 'Close Scanner',
    syncOfflineBtn: 'Sync Offline Scans to Cloud',
    exportCsvBtn: '3. Export Daily Ledger (CSV)',
    ownerSettingsTitle: 'Shop & Security Settings',
    shopNameLabel: 'Fair Price Shop Name',
    fpsCodeLabel: 'FPS License Code',
    currentPinLabel: 'Current Security PIN',
    newPinLabel: 'New Security PIN (Optional, min 4 digits)',
    confirmPinLabel: 'Confirm New Security PIN',
    saveSettingsBtn: 'Save Shop & Security Settings',
    faceModalTitle: 'Live Face Liveness Verification',
    faceModalHint: 'Position your face inside the oval, then blink once or gently turn your head.',
    livenessLoadingModel: 'Loading on-device face verification model...',
    livenessNoFace: 'No face detected — position your face inside the oval',
    livenessMultiFace: 'Multiple faces detected — only one person allowed',
    livenessAlignFace: 'Move closer and center your face inside the oval',
    livenessFaceLocked: 'Face detected! Blink your eyes once (or gently turn your head) to verify',
    livenessReady: 'Biometric liveness verified — live selfie captured',
    livenessSelfieCaptured: 'Live Liveness Selfie Captured',
    livenessErrorCameraDenied: 'Camera access denied. Allow front camera permission and retry verification.',
    livenessErrorUnsupported: 'Live front camera is unavailable on this browser. Verification cannot proceed.',
    livenessErrorModelFailed: 'Face detection model failed to load. Check internet connection and retry.',
    retryVerificationBtn: 'Retry Verification',
    confirmFaceBtn: 'Complete Face Check & Issue QR',
    confirmFaceAudioBtn: 'Complete Face Check & Issue Audio Pass',
    confirmFaceHamletBtn: 'Complete Face Check & Join Hamlet',
    cancelBtn: 'Cancel',
    verifyModalTitle: 'Beneficiary Identity Verified',
    verifyModalHint: 'Match the photo below with the person at the counter before handing over rations.',
    biometricLivenessVerifiedBadge: 'Biometric Liveness Verified',
    liveSelfieLabel: 'Live Liveness Selfie',
    registeredPhotoLabel: 'Registered Photo',
    confirmHandoverBtn: 'Confirm Handover & Next Customer',
    // Phase 3 Citizen-First Strings
    commodityModeLabel: 'Monthly Commodity Mode',
    riceOnlyLabel: 'Rice Only',
    riceAndRagiLabel: 'Rice + Ragi',
    riceStockLabel: 'Opening Rice Stock (kg)',
    ragiStockLabel: 'Opening Ragi Stock (kg)',
    liveStockTitle: 'Live Remaining Stock',
    ragiNotAllotted: 'Not allotted this month',
    waitEtaTitle: 'Leave Home Countdown',
    waitEtaNext: 'Your turn is next — please proceed to the shop counter',
    confirmAllotmentTitle: 'Confirming Monthly Allotment',
    proxyToggleLabel: 'Send Trusted Proxy / Helper (For Elders or Bedridden)',
    proxyNamePh: 'Proxy Helper Full Name',
    proxyPhotoLabel: 'Proxy Helper Photo (Matched at Shop Counter)',
    proxyBadgeTitle: 'AUTHORIZED PROXY COLLECTION',
    proxyBeneficiaryLabel: 'Face-Verified Beneficiary',
    proxyHelperLabel: 'Authorized Proxy at Counter',
    pushBackBtn: "I'm Delayed — Move Me Back",
    pushBackLimitReached: 'Reschedule Limit Reached (0 left)',
    auditTitle: 'Receipt-Verified Transparency Check',
    auditHint: 'Confirm accurate weight & fair pricing for this delivery:',
    auditExactWeight: 'Exact Weight Received',
    auditLessWeight: 'Weight Was Less Than Quota',
    auditExtraMoney: 'Asked for Extra Money',
    auditRecorded: 'Thank you — Verified Audit Recorded',
    transparencyScoreLabel: 'Shop Transparency',
    passbookTitle: 'Digital Ration Passbook & Quota Breakdown',
    quotaFormulaHeading: 'Active Monthly Quota Formula',
    passbookHistoryHeading: 'Verified Monthly Receipt History',
    passbookEmpty: 'No verified receipts saved yet. Completed deliveries appear here automatically.',
    voiceAssistantTitle: 'Voice Assistant',
    voiceListeningText: 'Listening... Say "Book slot", "Quota", or "Stock"',
    voiceFallbackHint: 'Speaking live ration summary...',
    // Multi-Shop, Inspector Portal & Physical Card OCR
    inspectorPortalLink: 'Inspector Portal',
    inspectorHeader: 'Taluk Food Inspector Oversight Portal',
    inspectorAuthTitle: 'Taluk Food Inspector Access (PIN Protected)',
    inspectorAuthHint: 'Monitor all Fair Price Shops, biometric dealer shifts, stock levels, and transparency alerts.',
    inspectorPinLabel: 'Officer Access PIN',
    inspectorUnlockBtn: 'Unlock Taluk Inspector Dashboard',
    exportTalukCsvBtn: 'Export Taluk Audit Report (CSV)',
    selectShopLabel: 'Select Assigned Fair Price Shop (FPS)',
    registerShopToggle: 'Register New Fair Price Shop (Dealer Onboarding)',
    registerShopBtn: 'Register Fair Price Shop',
    ocrScanBtn: 'Scan Physical Ration Card (Auto-Fill)',
    ocrReadingText: 'Reading Ration Card...',
    // Phase 5 Closed-Loop Innovations
    godownVerifiedBadge: 'Godown-Verified Stock',
    gpsVerifiedBadge: 'Shop Physically Open (GPS Verified)',
    getDirectionsBtn: 'Get Directions',
    onorcSwitchBtn: 'ONORC: Switch to Nearest Open Shop',
    onorcActiveTag: 'ONORC Portability Shop',
    onorcReturnHome: 'Return to Home Shop',
    monthEndReminder: 'Month-End Reminder: Less than 3 days left to collect your remaining monthly ration quota.',
    splitTripToggle: 'Partial / Split-Trip Collection (Carry Lighter Bags)',
    riceTodayLabel: 'Rice to Collect Today (kg)',
    ragiTodayLabel: 'Ragi to Collect Today (kg)',
    remainingQuotaLabel: 'Remaining Balance',
    ledgerHashLabel: 'Ledger Hash (SHA-256 Proof)',
    grievanceNotePh: 'Optional 1-line note (e.g., 1 kg less weighed or Rs 20 demanded)',
    grievanceTicketTitle: 'Tracked Grievance Ticket',
    acceptChallanTitle: 'Accept Godown Dispatch Challan QR',
    acceptChallanBtn: 'Verify & Accept Godown Stock',
    displayModeBtn: 'Launch Shopfront Display Mode',
    exitDisplayBtn: 'Exit Display Mode',
    nowServingBig: 'NOW SERVING TOKEN',
    captureGpsBtn: 'Capture Current Shop GPS',
    ownerGrievanceTitle: 'Citizen Grievances (Right-to-Respond)',
    submitReplyBtn: 'Submit Response',
    closingCertBtn: 'Month-End Carry-Forward Certificate',
    downloadCertBtn: 'Download Signed Audit Certificate',
    dispatchChallanTitle: 'Dispatch Godown Stock (Generate Challan QR)',
    generateChallanBtn: 'Generate Signed Challan QR',
    verifyLedgerBtn: 'Verify Ledger Integrity (SHA-256 Chain)',
    reallocationTitle: 'Taluk Stock Re-allocation Suggestions',
    grievanceQueueTitle: 'Actionable Grievance Ticket Queue',
    markResolvedBtn: 'Mark Resolved',
    portabilityGuestBadge: 'PORTABILITY / GUEST CARD',
    // Phase 6 Social-Impact Innovations
    witnessCardTitle: 'Peer Witness Check (Queue Consensus)',
    witnessConfirmBtn: 'Confirm Full Delivery',
    witnessDisputeBtn: 'Flag Discrepancy',
    audioTokenGenBtn: 'Generate Audio Token (For Keypad Phones)',
    playAudioTokenBtn: 'Play Sound Token (Over Phone Call)',
    receiveAudioBtn: 'Receive Audio Token (Keypad Phone)',
    startMicBtn: 'Start Listening (Microphone)',
    stopMicBtn: 'Stop Listening',
    redeemAudioBtn: 'Verify & Redeem 10-Digit Audio Token',
    verifyScaleBtn: 'Verify Scale Weight (Camera)',
    attachScaleBtn: 'Save Scale Weight Proof',
    scaleVerifiedTag: 'Scale Verified',
    hamletCardTitle: 'Grama-Mitra Hamlet Collective Pickup',
    hamletJoinTab: 'Join Hamlet Pickup',
    hamletCreateTab: 'Start Hamlet Pickup Group',
    hamletCreateBtn: 'Create Hamlet Pickup Group',
    hamletJoinBtn: 'Join Hamlet Group (Face Verified)',
    hamletIssueQrBtn: 'Generate Master Hamlet Bundle QR',
    hamletModalTitle: 'Hamlet Collective Pickup Verified',
    demandCardTitle: 'Pre-Dispatch Allotment Preference & Anganwadi Redirect',
    demandStandard: 'Standard Allotment',
    demandRagiSwap: 'Higher Ragi / Millet Swap',
    demandAnganwadi: 'Redirect Surplus kg to Anganwadi / Govt School',
    demandSaveBtn: 'Lock Monthly Preference',
    loadDemandBtn: 'Load Pre-Dispatch Village Demand',
    hamletTransitTitle: 'Active Hamlet Last-Mile Deliveries',
    // Phase 7: Societal Impact Upgrades & 3-Tab Rural Citizen UI
    publicWallLink: 'Public Wall',
    publicWallHeader: 'Grama Sabha Public Transparency Wall',
    publicPrivacyBanner: 'Public Civic Audit — Zero Personal Citizen Data Exposed.',
    tabMyRation: 'My Ration',
    tabCommunity: 'Community',
    tabRecords: 'Records',
    emergencyActiveTitle: 'Emergency Relief Active',
    emergencyDispenseTitle: 'Emergency Relief Fast-Dispense Counter',
    emergencyDispenseBtn: 'Dispense Emergency Relief Kit',
    emergencyControlTitle: 'Disaster & Emergency Relief Control',
    emergencyActivateBtn: 'Activate Emergency Relief Mode',
    emergencyDeactivateBtn: 'Deactivate Emergency Relief Mode',
    memberSplitTitle: 'Migrant Family Split Portability',
    memberSplitAllocateBtn: 'Allocate Member Share',
    memberSplitQrBtn: 'Generate 24h Split QR Pass',
    memberSplitBadge: 'MIGRANT MEMBER SPLIT SHARE',
    welfareFlagTitle: 'Silent Hunger Doorstep Assistance Flag',
    welfareFlagBtn: 'Protect Household & Request Outreach',
    welfareRadarTitle: 'Silent Hunger Welfare Radar',
    welfareAssignBtn: 'Protect & Assign Welfare Visit',
    welfareAssistedBtn: 'Mark Assisted',
    ownerWelfareTitle: 'Doorstep Welfare Outreach List',
    farmerOfferTitle: 'Local Farmer Ragi / Millet Direct Offer',
    farmerOfferBtn: 'Submit MSP Harvest Offer for Village FPS',
    farmerBridgeTitle: 'Hyperlocal Farmer-to-FPS Millet Bridge',
    farmerProcureBtn: 'Procure Local Harvest to FPS',
    localTalukRagiBadge: 'Locally Grown Taluk Ragi',
    recordsToolsTitle: 'Smart Card & Device Backup Tools',
    // Production v1.0: Role Selector, Adaptive Nav, Install, Offline, Lite Mode & Receipts
    roleSelectTitle: 'Choose Your Portal to Continue',
    roleSelectSub: 'Saved on this device for instant opening next time. You can switch portals anytime.',
    roleCitizenTitle: 'Citizen / Ration Card Holder',
    roleCitizenDesc: 'Book 5-min slots, manage Smart Card, track rations',
    roleOwnerTitle: 'Fair Price Shop (FPS) Owner',
    roleOwnerDesc: 'Biometric shift unlock, scan QR/audio passes, manage stock',
    roleInspectorTitle: 'Taluk Food Inspector',
    roleInspectorDesc: 'Dispatch godown stock, verify SHA-256 ledger, monitor shops',
    rolePublicTitle: 'Public Village Transparency Board',
    rolePublicDesc: 'Zero-login civic audit of village shop performance',
    navCitizenShort: 'Citizen',
    navOwnerShort: 'Owner',
    navInspectorShort: 'Inspector',
    navPublicShort: 'Public',
    installBannerTitle: 'Install Smart PDS App on This Device',
    installBtn: 'Install',
    iosInstallTip: 'Install on iPhone: Tap Share, then Add to Home Screen.',
    onlineStatus: 'Online',
    offlineStatus: 'Offline Mode',
    offlineOwnerNotice: 'Offline Continuity Active: Ed25519 QR scanning and local queue logging continue working without signal and will sync automatically once internet returns.',
    liteModeLabel: 'Lite Mode',
    liteModeActive: 'Lite 30s',
    printReceiptBtn: 'Print Receipt',
    shareReceiptBtn: 'Share Receipt'
  },
  kn: {
    appTitle: 'ಕರ್ನಾಟಕ ಸ್ಮಾರ್ಟ್ ಪಡಿತರ',
    appSub: 'ಸರತಿ ಸಾಲು ರಹಿತ ಡಿಜಿಟಲ್ ಪಡಿತರ ವಿತರಣಾ ವ್ಯವಸ್ಥೆ',
    ownerPortalLink: 'ಅಂಗಡಿ ಮಾಲೀಕರ ಪುಟ',
    citizenPortalLink: 'ನಾಗರಿಕ ಸೇವಾ ಪುಟ',
    setupTitle: 'ಒಂದು ಬಾರಿಯ ಕುಟುಂಬ ನೋಂದಣಿ',
    setupHint: 'ನಿಮ್ಮ ಸಾಧನದಲ್ಲಿ ಶಾಶ್ವತವಾಗಿ ಉಳಿಯುತ್ತದೆ ಮತ್ತು Google Drive ಬ್ಯಾಕಪ್ ಸೌಲಭ್ಯವಿದೆ.',
    photoLabel: 'ಕುಟುಂಬದ ಮುಖ್ಯಸ್ಥರ ಭಾವಚಿತ್ರ (ಸ್ಮಾರ್ಟ್ ಕಾರ್ಡ್ ಮತ್ತು ಕೌಂಟರ್ ದೃಢೀಕರಣಕ್ಕಾಗಿ)',
    takePhotoBtn: 'ಫೋಟೋ ತೆಗೆಯಿರಿ',
    uploadPhotoBtn: 'ಫೋಟೋ ಅಪ್‌ಲೋಡ್',
    removePhotoBtn: 'ತೆಗೆದುಹಾಕಿ',
    cardNoLabel: 'ಪಡಿತರ ಚೀಟಿ ಸಂಖ್ಯೆ',
    cardTypeLabel: 'ಕಾರ್ಡ್ ವಿಧ ಆಯ್ಕೆಮಾಡಿ',
    headNameLabel: 'ಕುಟುಂಬದ ಮುಖ್ಯಸ್ಥರ ಹೆಸರು',
    addMemberTitle: 'ಕುಟುಂಬದ ಸದಸ್ಯರು (ಮುಖ ದೃಢೀಕರಣಕ್ಕಾಗಿ)',
    memberNamePh: 'ಸದಸ್ಯರ ಪೂರ್ಣ ಹೆಸರು',
    memberIdPh: 'ಗುರುತಿನ ಸಂಖ್ಯೆ (ಸುರಕ್ಷಿತವಾಗಿ ಎನ್‌ಕ್ರಿಪ್ಟ್ ಆಗುತ್ತದೆ)',
    memberPhotoLabel: 'ಸದಸ್ಯರ ಭಾವಚಿತ್ರ (ಐಚ್ಛಿಕ — ಫೋಟೋ ಆಯ್ಕೆಗಾಗಿ)',
    addMemberBtn: 'ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ',
    saveProfileBtn: 'ಕುಟುಂಬದ ವಿವರವನ್ನು ಶಾಶ್ವತವಾಗಿ ಉಳಿಸಿ',
    editProfileBtn: 'ವಿವರ ಬದಲಿಸಿ',
    downloadCardBtn: 'ಸ್ಮಾರ್ಟ್ ಕಾರ್ಡ್ ಡೌನ್‌ಲೋಡ್',
    driveBackupBtn: 'Google Drive ಗೆ ಬ್ಯಾಕಪ್ ಉಳಿಸಿ',
    driveRestoreBtn: 'ಬ್ಯಾಕಪ್ ಫೈಲ್ ಮರುಸ್ಥಾಪಿಸಿ',
    stockAlertTitle: 'ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ ಸರಕು ಮತ್ತು ಸಮಯದ ಸೂಚನೆ',
    liveAutoRefresh: 'ಲೈವ್ • ಪ್ರತಿ 10 ಸೆಕೆಂಡ್‌ಗೆ ನವೀಕರಣ',
    bookSlotBtn: 'ನನ್ನ 5 ನಿಮಿಷದ ಪಡಿತರ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ',
    elderHelpBtn: 'ನೆರೆಯವರು / ಹಿರಿಯರಿಗಾಗಿ ಮುಂದಿನ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ',
    quotaTitle: 'ಮಾಸಿಕ ಪಡಿತರ ಕೋಟಾ',
    selectCollector: 'ಅಂಗಡಿಗೆ ಹೋಗುವವರ ಹೆಸರನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    tapFaceHint: 'ಅಂಗಡಿಗೆ ಭೇಟಿ ನೀಡುವ ಕುಟುಂಬದ ಸದಸ್ಯರ ಫೋಟೋ ಮೇಲೆ ಒತ್ತಿರಿ.',
    faceAuthBtn: 'ಮುಖ ದೃಢೀಕರಿಸಿ & 24 ಗಂಟೆಯ QR ಪಾಸ್ ಪಡೆಯಿರಿ',
    qrValidHint: '24 ಗಂಟೆಗಳ ಕಾಲ ಮಾನ್ಯ • ಆನ್‌ಲೈನ್ ಮತ್ತು ಆಫ್‌ಲೈನ್ ಎರಡರಲ್ಲೂ ಕೆಲಸ ಮಾಡುತ್ತದೆ',
    receiptTitle: 'ದೃಢೀಕೃತ ಡಿಜಿಟಲ್ ಪಡಿತರ ರಸೀದಿ',
    ownerHeader: 'ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ ಮಾಲೀಕರ ನಿಯಂತ್ರಣ ಪುಟ',
    ownerAuthTitle: 'ಮಾಲೀಕರ ದ್ವಿ-ಹಂತದ ದೃಢೀಕರಣ (ಬಯೋಮೆಟ್ರಿಕ್ + PIN)',
    ownerAuthHint: 'ವಿತರಣೆ ಪ್ರಾರಂಭಿಸುವ ಮೊದಲು ಮಾಲೀಕರ ಬಯೋಮೆಟ್ರಿಕ್ ಮತ್ತು PIN ದೃಢೀಕರಣ ಕಡ್ಡಾಯವಾಗಿದೆ.',
    pinLabel: 'ಮಾಲೀಕರ ಭದ್ರತಾ PIN',
    bioBtn: 'ಬಯೋಮೆಟ್ರಿಕ್ ದೃಢೀಕರಿಸಿ & ಶಿಫ್ಟ್ ತೆರೆಯಿರಿ',
    openQueueBtn: '1. ಸರಕು ಬಂದಿದೆ ಎಂದು ತಿಳಿಸಿ & ಆಟೋ-ಕ್ಯೂ ತೆರೆಯಿರಿ',
    shareWaBtn: 'ಗ್ರಾಮದ WhatsApp ಗುಂಪಿನಲ್ಲಿ ಮಾಹಿತಿ ಹಂಚಿಕೊಳ್ಳಿ',
    scanQrBtn: '2. ಫಲಾನುಭವಿ QR ಪಾಸ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ',
    closeScanBtn: 'ಸ್ಕ್ಯಾನರ್ ಮುಚ್ಚಿ',
    syncOfflineBtn: 'ಆಫ್‌ಲೈನ್ ಸ್ಕ್ಯಾನ್‌ಗಳನ್ನು ಸಿಂಕ್ ಮಾಡಿ',
    exportCsvBtn: '3. ದೈನಂದಿನ ವಿತರಣಾ ವರದಿ (CSV)',
    ownerSettingsTitle: 'ಅಂಗಡಿ ಮತ್ತು ಭದ್ರತಾ ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
    shopNameLabel: 'ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿಯ ಹೆಸರು',
    fpsCodeLabel: 'FPS ಪರವಾನಗಿ ಕೋಡ್',
    currentPinLabel: 'ಪ್ರಸ್ತುತ ಭದ್ರತಾ PIN',
    newPinLabel: 'ಹೊಸ ಭದ್ರತಾ PIN (ಐಚ್ಛಿಕ, ಕನಿಷ್ಠ 4 ಅಂಕಿಗಳು)',
    confirmPinLabel: 'ಹೊಸ ಭದ್ರತಾ PIN ದೃಢೀಕರಿಸಿ',
    saveSettingsBtn: 'ಅಂಗಡಿ ಮತ್ತು ಭದ್ರತಾ ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ಉಳಿಸಿ',
    faceModalTitle: 'ನೇರ ಮುಖ ದೃಢೀಕರಣ',
    faceModalHint: 'ನಿಮ್ಮ ಮುಖವನ್ನು ಚೌಕಟ್ಟಿನಲ್ಲಿ ಇರಿಸಿ, ಒಮ್ಮೆ ಕಣ್ಣು ಮಿಟುಕಿಸಿ ಅಥವಾ ತಲೆಯನ್ನು ನಿಧಾನವಾಗಿ ತಿರುಗಿಸಿ.',
    livenessLoadingModel: 'ಸಾಧನದಲ್ಲಿ ಮುಖ ಪರಿಶೀಲನಾ ಮಾದರಿಯನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...',
    livenessNoFace: 'ಮುಖ ಕಂಡುಬಂದಿಲ್ಲ — ನಿಮ್ಮ ಮುಖವನ್ನು ಚೌಕಟ್ಟಿನ ಒಳಗೆ ಇರಿಸಿ',
    livenessMultiFace: 'ಒಂದಕ್ಕಿಂತ ಹೆಚ್ಚು ಮುಖಗಳು ಕಂಡುಬಂದಿವೆ — ಒಬ್ಬ ವ್ಯಕ್ತಿಗೆ ಮಾತ್ರ ಅನುಮತಿ',
    livenessAlignFace: 'ಸ್ವಲ್ಪ ಹತ್ತಿರ ಬಂದು ನಿಮ್ಮ ಮುಖವನ್ನು ಚೌಕಟ್ಟಿನ ಮಧ್ಯದಲ್ಲಿ ಇರಿಸಿ',
    livenessFaceLocked: 'ಮುಖ ಗುರುತಿಸಲಾಗಿದೆ! ದೃಢೀಕರಿಸಲು ಒಮ್ಮೆ ಕಣ್ಣು ಮಿಟುಕಿಸಿ (ಅಥವಾ ತಲೆಯನ್ನು ನಿಧಾನವಾಗಿ ತಿರುಗಿಸಿ)',
    livenessReady: 'ನೇರ ಮುಖ ದೃಢೀಕರಣ ಯಶಸ್ವಿ — ಲೈವ್ ಸೆಲ್ಫಿ ಸೆರೆಹಿಡಿಯಲಾಗಿದೆ',
    livenessSelfieCaptured: 'ಲೈವ್ ಮುಖ ಪರಿಶೀಲನಾ ಸೆಲ್ಫಿ ಸೆರೆಹಿಡಿಯಲಾಗಿದೆ',
    livenessErrorCameraDenied: 'ಕ್ಯಾಮೆರಾ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಮುಂಭಾಗದ ಕ್ಯಾಮೆರಾ ಅನುಮತಿ ನೀಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    livenessErrorUnsupported: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಲೈವ್ ಮುಂಭಾಗದ ಕ್ಯಾಮೆರಾ ಲಭ್ಯವಿಲ್ಲ. ದೃಢೀಕರಣ ಮುಂದುವರಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.',
    livenessErrorModelFailed: 'ಮುಖ ಪತ್ತೆ ಮಾದರಿ ಲೋಡ್ ಆಗಲಿಲ್ಲ. ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    retryVerificationBtn: 'ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ',
    confirmFaceBtn: 'ಮುಖ ದೃಢೀಕರಿಸಿ & QR ಪಡೆಯಿರಿ',
    confirmFaceAudioBtn: 'ಮುಖ ದೃಢೀಕರಿಸಿ & ಆಡಿಯೋ ಪಾಸ್ ಪಡೆಯಿರಿ',
    confirmFaceHamletBtn: 'ಮುಖ ದೃಢೀಕರಿಸಿ & ಗುಂಪಿಗೆ ಸೇರಿ',
    cancelBtn: 'ರದ್ದುಮಾಡಿ',
    verifyModalTitle: 'ಫಲಾನುಭವಿ ಗುರುತು ದೃಢೀಕರಿಸಲಾಗಿದೆ',
    verifyModalHint: 'ಪಡಿತರ ನೀಡುವ ಮೊದಲು ಕೆಳಗಿನ ಭಾವಚಿತ್ರವನ್ನು ಕೌಂಟರ್‌ನಲ್ಲಿರುವ ವ್ಯಕ್ತಿಯೊಂದಿಗೆ ಹೋಲಿಸಿ.',
    biometricLivenessVerifiedBadge: 'ಬಯೋಮೆಟ್ರಿಕ್ ಲೈವ್‌ನೆಸ್ ದೃಢೀಕರಿಸಲಾಗಿದೆ',
    liveSelfieLabel: 'ಲೈವ್ ಮುಖ ಪರಿಶೀಲನಾ ಸೆಲ್ಫಿ',
    registeredPhotoLabel: 'ನೋಂದಾಯಿತ ಭಾವಚಿತ್ರ',
    confirmHandoverBtn: 'ವಿತರಣೆ ದೃಢೀಕರಿಸಿ & ಮುಂದಿನ ಗ್ರಾಹಕರು',
    // Phase 3 Citizen-First Strings
    commodityModeLabel: 'ಮಾಸಿಕ ಧಾನ್ಯ ವಿತರಣಾ ವಿಧ',
    riceOnlyLabel: 'ಅಕ್ಕಿ ಮಾತ್ರ',
    riceAndRagiLabel: 'ಅಕ್ಕಿ + ರಾಗಿ',
    riceStockLabel: 'ಪ್ರಾರಂಭಿಕ ಅಕ್ಕಿ ದಾಸ್ತಾನು (ಕೆಜಿ)',
    ragiStockLabel: 'ಪ್ರಾರಂಭಿಕ ರಾಗಿ ದಾಸ್ತಾನು (ಕೆಜಿ)',
    liveStockTitle: 'ಉಳಿದಿರುವ ನೇರ ದಾಸ್ತಾನು',
    ragiNotAllotted: 'ಈ ತಿಂಗಳು ಹಂಚಿಕೆಯಾಗಿಲ್ಲ',
    waitEtaTitle: 'ಮನೆಯಿಂದ ಹೊರಡುವ ಸಮಯ',
    waitEtaNext: 'ನಿಮ್ಮ ಸರದಿ ಬಂದಿದೆ — ದಯವಿಟ್ಟು ಅಂಗಡಿ ಕೌಂಟರ್‌ಗೆ ಬನ್ನಿ',
    confirmAllotmentTitle: 'ಮಾಸಿಕ ಪಡಿತರ ಹಂಚಿಕೆ ದೃಢೀಕರಣ',
    proxyToggleLabel: 'ನಂಬಿಕಸ್ತ ಸಹಾಯಕರನ್ನು ಕಳುಹಿಸಿ (ಹಿರಿಯರು / ಅನಾರೋಗ್ಯ ಪೀಡಿತರಿಗಾಗಿ)',
    proxyNamePh: 'ಸಹಾಯಕರ ಪೂರ್ಣ ಹೆಸರು',
    proxyPhotoLabel: 'ಸಹಾಯಕರ ಭಾವಚಿತ್ರ (ಅಂಗಡಿ ಕೌಂಟರ್‌ನಲ್ಲಿ ಹೋಲಿಸಲು)',
    proxyBadgeTitle: 'ಅಧಿಕೃತ ಪ್ರಾಕ್ಸಿ ಪಡಿತರ ಸಂಗ್ರಹಣೆ',
    proxyBeneficiaryLabel: 'ಮುಖ ದೃಢೀಕೃತ ಫಲಾನುಭವಿ',
    proxyHelperLabel: 'ಕೌಂಟರ್‌ನಲ್ಲಿರುವ ಅಧಿಕೃತ ಸಹಾಯಕರು',
    pushBackBtn: 'ತಡವಾಗುತ್ತಿದೆ — ನನ್ನ ಸ್ಲಾಟ್ ಮುಂದೂಡಿ',
    pushBackLimitReached: 'ಮುಂದೂಡುವ ಮಿತಿ ಮುಗಿದಿದೆ (0 ಬಾಕಿ)',
    auditTitle: 'ರಸೀದಿ ದೃಢೀಕೃತ ಪಾರದರ್ಶಕತೆ ಪರಿಶೀಲನೆ',
    auditHint: 'ಈ ವಿತರಣೆಯ ಸರಿಯಾದ ತೂಕ ಮತ್ತು ನ್ಯಾಯಸಮ್ಮತ ದರವನ್ನು ದೃಢೀಕರಿಸಿ:',
    auditExactWeight: 'ಸರಿಯಾದ ತೂಕ ದೊರೆತಿದೆ',
    auditLessWeight: 'ಕೋಟಾಗಿಂತ ಕಡಿಮೆ ತೂಕ',
    auditExtraMoney: 'ಹೆಚ್ಚುವರಿ ಹಣ ಕೇಳಿದ್ದಾರೆ',
    auditRecorded: 'ಧನ್ಯವಾದಗಳು — ದೃಢೀಕೃತ ಪರಿಶೀಲನೆ ದಾಖಲಾಗಿದೆ',
    transparencyScoreLabel: 'ಅಂಗಡಿ ಪಾರದರ್ಶಕತೆ',
    passbookTitle: 'ಡಿಜಿಟಲ್ ಪಡಿತರ ಪಾಸ್‌ಬುಕ್ & ಕೋಟಾ ವಿವರ',
    quotaFormulaHeading: 'ಪ್ರಸ್ತುತ ಮಾಸಿಕ ಕೋಟಾ ನಿಯಮ',
    passbookHistoryHeading: 'ದೃಢೀಕೃತ ಮಾಸಿಕ ರಸೀದಿ ಇತಿಹಾಸ',
    passbookEmpty: 'ಇನ್ನೂ ಯಾವುದೇ ದೃಢೀಕೃತ ರಸೀದಿಗಳಿಲ್ಲ. ಪೂರ್ಣಗೊಂಡ ವಿತರಣೆಗಳು ಇಲ್ಲಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಉಳಿಯುತ್ತವೆ.',
    voiceAssistantTitle: 'ಧ್ವನಿ ಸಹಾಯಕ',
    voiceListeningText: 'ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದೆ... "ಸ್ಲಾಟ್ ಬುಕ್", "ಕೋಟಾ", ಅಥವಾ "ಸರಕು" ಎಂದು ಹೇಳಿ',
    voiceFallbackHint: 'ನಿಮ್ಮ ಪಡಿತರ ವಿವರವನ್ನು ಓದಲಾಗುತ್ತಿದೆ...',
    // Multi-Shop, Inspector Portal & Physical Card OCR
    inspectorPortalLink: 'ನಿರೀಕ್ಷಕರ ಪುಟ',
    inspectorHeader: 'ತಾಲೂಕು ಆಹಾರ ನಿರೀಕ್ಷಕರ ಮೇಲ್ವಿಚಾರಣಾ ಪುಟ',
    inspectorAuthTitle: 'ತಾಲೂಕು ಆಹಾರ ನಿರೀಕ್ಷಕರ ಪ್ರವೇಶ (PIN ಸುರಕ್ಷಿತ)',
    inspectorAuthHint: 'ಎಲ್ಲಾ ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿಗಳು, ಮಾಲೀಕರ ಬಯೋಮೆಟ್ರಿಕ್ ಶಿಫ್ಟ್, ದಾಸ್ತಾನು ಮತ್ತು ಪಾರದರ್ಶಕತೆ ವರದಿಗಳನ್ನು ಮೇಲ್ವಿಚಾರಣೆ ಮಾಡಿ.',
    inspectorPinLabel: 'ಅಧಿಕಾರಿ ಪ್ರವೇಶ PIN',
    inspectorUnlockBtn: 'ತಾಲೂಕು ನಿರೀಕ್ಷಕರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯಿರಿ',
    exportTalukCsvBtn: 'ತಾಲೂಕು ಆಡಿಟ್ ವರದಿ ಡೌನ್‌ಲೋಡ್ (CSV)',
    selectShopLabel: 'ನಿಮ್ಮ ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ (FPS) ಆಯ್ಕೆಮಾಡಿ',
    registerShopToggle: 'ಹೊಸ ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ ನೋಂದಾಯಿಸಿ',
    registerShopBtn: 'ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ ನೋಂದಾಯಿಸಿ',
    ocrScanBtn: 'ಭೌತಿಕ ಪಡಿತರ ಚೀಟಿ ಸ್ಕ್ಯಾನ್ (ಸ್ವಯಂ ಭರ್ತಿ)',
    ocrReadingText: 'ಪಡಿತರ ಚೀಟಿ ಓದಲಾಗುತ್ತಿದೆ...',
    // Phase 5 Closed-Loop Innovations
    godownVerifiedBadge: 'ಗೋದಾಮು ದೃಢೀಕೃತ ದಾಸ್ತಾನು',
    gpsVerifiedBadge: 'ಅಂಗಡಿ ಭೌತಿಕವಾಗಿ ತೆರೆದಿದೆ (GPS ದೃಢೀಕೃತ)',
    getDirectionsBtn: 'ದಾರಿ ನೋಡಿ',
    onorcSwitchBtn: 'ONORC: ಹತ್ತಿರದ ತೆರೆದ ಅಂಗಡಿಗೆ ಬದಲಿಸಿ',
    onorcActiveTag: 'ONORC ಪೋರ್ಟಬಿಲಿಟಿ ಅಂಗಡಿ',
    onorcReturnHome: 'ಮೂಲ ಅಂಗಡಿಗೆ ಹಿಂತಿರುಗಿ',
    monthEndReminder: 'ತಿಂಗಳ ಅಂತ್ಯದ ಸೂಚನೆ: ನಿಮ್ಮ ಉಳಿದ ಮಾಸಿಕ ಪಡಿತರ ಪಡೆಯಲು 3 ದಿನಕ್ಕಿಂತ ಕಡಿಮೆ ಸಮಯವಿದೆ.',
    splitTripToggle: 'ಭಾಗಶಃ / ಎರಡು ಬಾರಿ ಪಡಿತರ ಸಂಗ್ರಹಣೆ (ಹಗುರ ಚೀಲ)',
    riceTodayLabel: 'ಇಂದು ಪಡೆಯುವ ಅಕ್ಕಿ (ಕೆಜಿ)',
    ragiTodayLabel: 'ಇಂದು ಪಡೆಯುವ ರಾಗಿ (ಕೆಜಿ)',
    remainingQuotaLabel: 'ಉಳಿದ ಬಾಕಿ ಕೋಟಾ',
    ledgerHashLabel: 'ಲೆಡ್ಜರ್ ಹ್ಯಾಶ್ (SHA-256 ಪುರಾವೆ)',
    grievanceNotePh: 'ಐಚ್ಛಿಕ 1-ಸಾಲಿನ ಟಿಪ್ಪಣಿ (ಉದಾ: 1 ಕೆಜಿ ಕಡಿಮೆ ತೂಕ)',
    grievanceTicketTitle: 'ದೂರು ಟಿಕೆಟ್ ಸ್ಥಿತಿ',
    acceptChallanTitle: 'ಗೋದಾಮು ರವಾನೆ ಚಲನ್ QR ಸ್ವೀಕರಿಸಿ',
    acceptChallanBtn: 'ದೃಢೀಕರಿಸಿ & ಗೋದಾಮು ಸರಕು ಸ್ವೀಕರಿಸಿ',
    displayModeBtn: 'ಅಂಗಡಿ ಮುಂಭಾಗದ ಡಿಸ್ಪ್ಲೇ ಮೋಡ್ ತೆರೆಯಿರಿ',
    exitDisplayBtn: 'ಡಿಸ್ಪ್ಲೇ ಮೋಡ್ ಮುಚ್ಚಿ',
    nowServingBig: 'ಪ್ರಸ್ತುತ ಸೇವೆಯ ಟೋಕನ್',
    captureGpsBtn: 'ಪ್ರಸ್ತುತ ಅಂಗಡಿ GPS ಉಳಿಸಿ',
    ownerGrievanceTitle: 'ನಾಗರಿಕರ ದೂರುಗಳು (ಪ್ರತಿಕ್ರಿಯೆ ಹಕ್ಕು)',
    submitReplyBtn: 'ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಿ',
    closingCertBtn: 'ತಿಂಗಳ ಅಂತ್ಯದ ಕ್ಯಾರಿ-ಫಾರ್ವರ್ಡ್ ಪ್ರಮಾಣಪತ್ರ',
    downloadCertBtn: 'ಸಹಿ ಮಾಡಿದ ಆಡಿಟ್ ಪ್ರಮಾಣಪತ್ರ ಡೌನ್‌ಲೋಡ್',
    dispatchChallanTitle: 'ಗೋದಾಮು ಸರಕು ರವಾನೆ (ಚಲನ್ QR ರಚಿಸಿ)',
    generateChallanBtn: 'ಸಹಿ ಮಾಡಿದ ಚಲನ್ QR ರಚಿಸಿ',
    verifyLedgerBtn: 'ಲೆಡ್ಜರ್ ಸಮಗ್ರತೆ ಪರಿಶೀಲಿಸಿ (SHA-256)',
    reallocationTitle: 'ತಾಲೂಕು ದಾಸ್ತಾನು ಮರು-ಹಂಚಿಕೆ ಸಲಹೆಗಳು',
    grievanceQueueTitle: 'ಕ್ರಮ ಕೈಗೊಳ್ಳಬೇಕಾದ ದೂರು ಟಿಕೆಟ್‌ಗಳು',
    markResolvedBtn: 'ಪರಿಹರಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಿ',
    portabilityGuestBadge: 'ಪೋರ್ಟಬಿಲಿಟಿ / ಅತಿಥಿ ಕಾರ್ಡ್',
    // Phase 6 Social-Impact Innovations
    witnessCardTitle: 'ಸಹ-ನಾಗರಿಕ ಸಾಕ್ಷಿ ಪರಿಶೀಲನೆ',
    witnessConfirmBtn: 'ಪೂರ್ಣ ವಿತರಣೆ ದೃಢೀಕರಿಸಿ',
    witnessDisputeBtn: 'ವ್ಯತ್ಯಾಸ ವರದಿ ಮಾಡಿ',
    audioTokenGenBtn: 'ಆಡಿಯೋ ಟೋಕನ್ ರಚಿಸಿ (ಕೀಪ್ಯಾಡ್ ಫೋನ್‌ಗಾಗಿ)',
    playAudioTokenBtn: 'ಧ್ವನಿ ಟೋಕನ್ ಪ್ಲೇ ಮಾಡಿ (ಕರೆ ಮೂಲಕ)',
    receiveAudioBtn: 'ಆಡಿಯೋ ಟೋಕನ್ ಸ್ವೀಕರಿಸಿ (ಕೀಪ್ಯಾಡ್ ಫೋನ್)',
    startMicBtn: 'ಆಲಿಸಲು ಪ್ರಾರಂಭಿಸಿ (ಮೈಕ್ರೊಫೋನ್)',
    stopMicBtn: 'ಆಲಿಸುವುದನ್ನು ನಿಲ್ಲಿಸಿ',
    redeemAudioBtn: '10-ಅಂಕಿಯ ಆಡಿಯೋ ಟೋಕನ್ ದೃಢೀಕರಿಸಿ',
    verifyScaleBtn: 'ತೂಕದ ಯಂತ್ರ ಪರಿಶೀಲಿಸಿ (ಕ್ಯಾಮೆರಾ)',
    attachScaleBtn: 'ತೂಕದ ಪುರಾವೆ ಉಳಿಸಿ',
    scaleVerifiedTag: 'ತೂಕ ದೃಢೀಕೃತ',
    hamletCardTitle: 'ಗ್ರಾಮ-ಮಿತ್ರ ಹಳ್ಳಿ ಸಾಮೂಹಿಕ ಪಡಿತರ ಸಂಗ್ರಹಣೆ',
    hamletJoinTab: 'ಹಳ್ಳಿ ಗುಂಪಿಗೆ ಸೇರಿ',
    hamletCreateTab: 'ಹೊಸ ಹಳ್ಳಿ ಗುಂಪು ಪ್ರಾರಂಭಿಸಿ',
    hamletCreateBtn: 'ಹಳ್ಳಿ ಸಂಗ್ರಹಣೆ ಗುಂಪು ರಚಿಸಿ',
    hamletJoinBtn: 'ಹಳ್ಳಿ ಗುಂಪಿಗೆ ಸೇರಿ (ಮುಖ ದೃಢೀಕೃತ)',
    hamletIssueQrBtn: 'ಮಾಸ್ಟರ್ ಹಳ್ಳಿ ಬಂಡಲ್ QR ರಚಿಸಿ',
    hamletModalTitle: 'ಹಳ್ಳಿ ಸಾಮೂಹಿಕ ಪಡಿತರ ವಿತರಣೆ ದೃಢೀಕೃತ',
    demandCardTitle: 'ಮಾಸಿಕ ಧಾನ್ಯ ಆಯ್ಕೆ ಮತ್ತು ಅಂಗನವಾಡಿ ಕೊಡುಗೆ',
    demandStandard: 'ಪ್ರಮಾಣಿತ ಹಂಚಿಕೆ',
    demandRagiSwap: 'ಹೆಚ್ಚುವರಿ ರಾಗಿ / ಸಿರಿಧಾನ್ಯ ಬದಲಾವಣೆ',
    demandAnganwadi: 'ಹೆಚ್ಚುವರಿ ಧಾನ್ಯ ಅಂಗನವಾಡಿ / ಸರ್ಕಾರಿ ಶಾಲೆಗೆ ನೀಡಿ',
    demandSaveBtn: 'ಮಾಸಿಕ ಆಯ್ಕೆ ಲಾಕ್ ಮಾಡಿ',
    loadDemandBtn: 'ಗ್ರಾಮದ ಪೂರ್ವ-ಬೇಡಿಕೆ ಲೋಡ್ ಮಾಡಿ',
    hamletTransitTitle: 'ಸಕ್ರಿಯ ಹಳ್ಳಿ ಕೊನೆಯ-ಮೈಲಿ ವಿತರಣೆಗಳು',
    // Phase 7: Societal Impact Upgrades & 3-Tab Rural Citizen UI
    publicWallLink: 'ಸಾರ್ವಜನಿಕ ಫಲಕ',
    publicWallHeader: 'ಗ್ರಾಮ ಸಭಾ ಸಾರ್ವಜನಿಕ ಪಾರದರ್ಶಕತೆ ಫಲಕ',
    publicPrivacyBanner: 'ಸಾರ್ವಜನಿಕ ನಾಗರಿಕ ಆಡಿಟ್ — ಯಾವುದೇ ವೈಯಕ್ತಿಕ ನಾಗರಿಕ ಮಾಹಿತಿ ಪ್ರಕಟಿಸಲಾಗಿಲ್ಲ.',
    tabMyRation: 'ನನ್ನ ಪಡಿತರ',
    tabCommunity: 'ಸಮುದಾಯ',
    tabRecords: 'ದಾಖಲೆಗಳು',
    emergencyActiveTitle: 'ತುರ್ತು ಪರಿಹಾರ ವಿತರಣೆ ಸಕ್ರಿಯ',
    emergencyDispenseTitle: 'ತುರ್ತು ಪರಿಹಾರ ಕಿಟ್ ತ್ವರಿತ ವಿತರಣೆ',
    emergencyDispenseBtn: 'ತುರ್ತು ಪರಿಹಾರ ಕಿಟ್ ವಿತರಿಸಿ',
    emergencyControlTitle: 'ವಿಪತ್ತು ಮತ್ತು ತುರ್ತು ಪರಿಹಾರ ನಿಯಂತ್ರಣ',
    emergencyActivateBtn: 'ತುರ್ತು ಪರಿಹಾರ ಮೋಡ್ ಸಕ್ರಿಯಗೊಳಿಸಿ',
    emergencyDeactivateBtn: 'ತುರ್ತು ಪರಿಹಾರ ಮೋಡ್ ನಿಲ್ಲಿಸಿ',
    memberSplitTitle: 'ವಲಸೆ ಕುಟುಂಬ ಸದಸ್ಯರ ಭಾಗಶಃ ಪೋರ್ಟಬಿಲಿಟಿ',
    memberSplitAllocateBtn: 'ಸದಸ್ಯರ ಪಾಲು ಹಂಚಿಕೆ ಮಾಡಿ',
    memberSplitQrBtn: '24 ಗಂಟೆಯ ಸ್ಪ್ಲಿಟ್ QR ಪಾಸ್ ಪಡೆಯಿರಿ',
    memberSplitBadge: 'ವಲಸೆ ಸದಸ್ಯರ ಭಾಗಶಃ ಪಡಿತರ ಪಾಲು',
    welfareFlagTitle: 'ಮೌನ ಹಸಿವು ಮನೆಬಾಗಿಲು ಸಹಾಯ ವರದಿ',
    welfareFlagBtn: 'ಕುಟುಂಬವನ್ನು ರಕ್ಷಿಸಿ ಮತ್ತು ಸಹಾಯ ವಿನಂತಿಸಿ',
    welfareRadarTitle: 'ಮೌನ ಹಸಿವು ಕಲ್ಯಾಣ ರಾಡಾರ್',
    welfareAssignBtn: 'ರಕ್ಷಿಸಿ ಮತ್ತು ಭೇಟಿ ನಿಯೋಜಿಸಿ',
    welfareAssistedBtn: 'ಸಹಾಯ ಪೂರ್ಣಗೊಂಡಿದೆ',
    ownerWelfareTitle: 'ಮನೆಬಾಗಿಲು ಕಲ್ಯಾಣ ಭೇಟಿ ಪಟ್ಟಿ',
    farmerOfferTitle: 'ಸ್ಥಳೀಯ ರೈತರ ರಾಗಿ / ಸಿರಿಧಾನ್ಯ ನೇರ ಕೊಡುಗೆ',
    farmerOfferBtn: 'ಗ್ರಾಮ FPS ಗೆ MSP ಬೆಳೆ ಕೊಡುಗೆ ಸಲ್ಲಿಸಿ',
    farmerBridgeTitle: 'ಸ್ಥಳೀಯ ರೈತರಿಂದ FPS ಸಿರಿಧಾನ್ಯ ಸೇತುವೆ',
    farmerProcureBtn: 'ಸ್ಥಳೀಯ ಬೆಳೆಯನ್ನು FPS ದಾಸ್ತಾನಿಗೆ ಖರೀದಿಸಿ',
    localTalukRagiBadge: 'ಸ್ಥಳೀಯ ತಾಲೂಕು ರಾಗಿ',
    recordsToolsTitle: 'ಸ್ಮಾರ್ಟ್ ಕಾರ್ಡ್ ಮತ್ತು ಬ್ಯಾಕಪ್ ಸಾಧನಗಳು',
    // Production v1.0: Role Selector, Adaptive Nav, Install, Offline, Lite Mode & Receipts
    roleSelectTitle: 'ಮುಂದುವರಿಯಲು ನಿಮ್ಮ ಪಾತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    roleSelectSub: 'ಮುಂದಿನ ಬಾರಿ ನೇರವಾಗಿ ತೆರೆಯಲು ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿಸಲಾಗುತ್ತದೆ. ನೀವು ಯಾವಾಗ ಬೇಕಾದರೂ ಬದಲಾಯಿಸಬಹುದು.',
    roleCitizenTitle: 'ನಾಗರಿಕರು / ಪಡಿತರ ಚೀಟಿದಾರರು',
    roleCitizenDesc: '5 ನಿಮಿಷದ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ, ಸ್ಮಾರ್ಟ್ ಕಾರ್ಡ್ ಮತ್ತು ಪಡಿತರ ವಿವರ ನೋಡಿ',
    roleOwnerTitle: 'ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ (FPS) ಮಾಲೀಕರು',
    roleOwnerDesc: 'ಬಯೋಮೆಟ್ರಿಕ್ ಶಿಫ್ಟ್ ತೆರೆಯಿರಿ, QR/ಆಡಿಯೋ ಪಾಸ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ, ದಾಸ್ತಾನು ನಿರ್ವಹಿಸಿ',
    roleInspectorTitle: 'ತಾಲೂಕು ಆಹಾರ ನಿರೀಕ್ಷಕರು',
    roleInspectorDesc: 'ಗೋದಾಮು ಸರಕು ರವಾನೆ, SHA-256 ಲೆಡ್ಜರ್ ಪರಿಶೀಲನೆ, ಅಂಗಡಿಗಳ ಮೇಲ್ವಿಚಾರಣೆ',
    rolePublicTitle: 'ಸಾರ್ವಜನಿಕ ಗ್ರಾಮ ಪಾರದರ್ಶಕತೆ ಫಲಕ',
    rolePublicDesc: 'ಲಾಗಿನ್ ಇಲ್ಲದೆ ಗ್ರಾಮದ ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿಗಳ ಸಾರ್ವಜನಿಕ ಆಡಿಟ್ ನೋಡಿ',
    navCitizenShort: 'ನಾಗರಿಕ',
    navOwnerShort: 'ಮಾಲೀಕ',
    navInspectorShort: 'ನಿರೀಕ್ಷಕ',
    navPublicShort: 'ಸಾರ್ವಜನಿಕ',
    installBannerTitle: 'ಈ ಸಾಧನದಲ್ಲಿ ಸ್ಮಾರ್ಟ್ ಪಡಿತರ ಆಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿ',
    installBtn: 'ಇನ್‌ಸ್ಟಾಲ್',
    iosInstallTip: 'iPhone ನಲ್ಲಿ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಲು: Share ಒತ್ತಿ, ನಂತರ Add to Home Screen ಆಯ್ಕೆಮಾಡಿ.',
    onlineStatus: 'ಆನ್‌ಲೈನ್',
    offlineStatus: 'ಆಫ್‌ಲೈನ್ ಮೋಡ್',
    offlineOwnerNotice: 'ಆಫ್‌ಲೈನ್ ಸೇವೆ ಸಕ್ರಿಯವಾಗಿದೆ: ಇಂಟರ್ನೆಟ್ ಇಲ್ಲದಿದ್ದರೂ Ed25519 QR ಸ್ಕ್ಯಾನಿಂಗ್ ಮತ್ತು ಸ್ಥಳೀಯ ದಾಖಲಾತಿ ಮುಂದುವರಿಯುತ್ತದೆ ಹಾಗೂ ಸಿಗ್ನಲ್ ಬಂದಾಗ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಿಂಕ್ ಆಗುತ್ತದೆ.',
    liteModeLabel: 'ಲೈಟ್ ಮೋಡ್',
    liteModeActive: 'ಲೈಟ್ 30ಸೆ',
    printReceiptBtn: 'ರಸೀದಿ ಪ್ರಿಂಟ್',
    shareReceiptBtn: 'ರಸೀದಿ ಹಂಚಿಕೊಳ್ಳಿ'
  }
};

function hashIdentifierLocally(raw: string): string {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `HASH-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function base64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Center-crops and compresses any uploaded/captured web image to a fast 240x240 JPEG (~15-22 KB)
function compressWebImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined' || typeof FileReader === 'undefined') {
      return reject(new Error('Web image compression is unavailable on this platform.'));
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new (window as any).Image();
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));

        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => reject(new Error('Could not decode selected image.'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

// Compresses digital weighing scale capture to crisp 320x240 JPEG (~22 KB) for optical proof
function compressScaleWebImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined' || typeof FileReader === 'undefined') {
      return reject(new Error('Web scale image compression is unavailable on this platform.'));
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new (window as any).Image();
      img.onload = () => {
        const w = 320;
        const h = 240;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
        const scale = Math.max(w / img.width, h / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
        resolve(canvas.toDataURL('image/jpeg', 0.74));
      };
      img.onerror = () => reject(new Error('Could not decode scale image.'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Could not read scale image file.'));
    reader.readAsDataURL(file);
  });
}

// Lazily loads Tesseract.js v5 from CDN only when user invokes OCR (zero static bundle bloat)
function loadTesseractCdn(): Promise<any> {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('OCR is available on web browsers.'));
      return;
    }
    if ((window as any).Tesseract) {
      resolve((window as any).Tesseract);
      return;
    }
    const existing = document.getElementById('kpds-tesseract-cdn') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve((window as any).Tesseract));
      existing.addEventListener('error', () => reject(new Error('Could not load OCR engine.')));
      return;
    }
    const script = document.createElement('script');
    script.id = 'kpds-tesseract-cdn';
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    script.async = true;
    script.onload = () => {
      if ((window as any).Tesseract) resolve((window as any).Tesseract);
      else reject(new Error('OCR engine loaded but unavailable.'));
    };
    script.onerror = () => reject(new Error('Could not reach OCR CDN. Check internet or enter manually.'));
    document.head.appendChild(script);
  });
}

// Standard ITU-T DTMF Frequency Matrix (GSM voice-call safe)
const DTMF_ROW_FREQS = [697, 770, 852, 941];
const DTMF_COL_FREQS = [1209, 1336, 1477];
const DTMF_GRID: string[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['*', '0', '#']
];
const DTMF_DIGIT_FREQS: Record<string, [number, number]> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  '0': [941, 1336]
};

function goertzelPower(samples: Float32Array, targetFreq: number, sampleRate: number): number {
  const N = samples.length;
  const k = Math.round((N * targetFreq) / sampleRate);
  const omega = (2 * Math.PI * k) / N;
  const coeff = 2 * Math.cos(omega);
  let sPrev = 0;
  let sPrev2 = 0;
  for (let i = 0; i < N; i++) {
    const s = samples[i] + coeff * sPrev - sPrev2;
    sPrev2 = sPrev;
    sPrev = s;
  }
  return sPrev2 * sPrev2 + sPrev * sPrev - coeff * sPrev * sPrev2;
}

function playDtmfSequenceWeb(code: string, onDone?: () => void) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    onDone?.();
    return;
  }
  const digits = code.replace(/\D/g, '').split('');
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx || digits.length === 0) {
      onDone?.();
      return;
    }
    const ctx = new AudioCtx();
    const toneSec = 0.14;
    const gapSec = 0.05;
    let cursor = ctx.currentTime + 0.05;

    digits.forEach(d => {
      const pair = DTMF_DIGIT_FREQS[d];
      if (!pair) return;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, cursor);
      gain.gain.linearRampToValueAtTime(0.28, cursor + 0.01);
      gain.gain.setValueAtTime(0.28, cursor + toneSec - 0.01);
      gain.gain.linearRampToValueAtTime(0.0001, cursor + toneSec);
      gain.connect(ctx.destination);

      pair.forEach(freq => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, cursor);
        osc.connect(gain);
        osc.start(cursor);
        osc.stop(cursor + toneSec + 0.01);
      });
      cursor += toneSec + gapSec;
    });

    const totalMs = Math.ceil((cursor - ctx.currentTime + 0.1) * 1000);
    setTimeout(() => {
      try { ctx.close(); } catch {}
      onDone?.();
    }, totalMs);
  } catch {
    onDone?.();
  }
}

function playConfirmationChime() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [
      { freq: 987.77, start: 0, duration: 0.14 },
      { freq: 1318.51, start: 0.13, duration: 0.38 }
    ];
    notes.forEach(n => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.35, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.duration + 0.02);
    });
  } catch {}
}

async function performDeviceBiometricCheck(): Promise<{ ok: boolean; method: string }> {
  if (Platform.OS !== 'web') {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) {
      return { ok: true, method: 'PIN-Fallback (No Sensor)' };
    }
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Verify Owner Fingerprint or Face to Unlock FPS Shift',
      fallbackLabel: 'Use Owner PIN'
    });
    return { ok: res.success, method: 'Native Biometric' };
  }

  if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && window.PublicKeyCredential && navigator.credentials) {
    try {
      const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (available) {
        const existingCredB64 = await AsyncStorage.getItem(KEYS.OWNER_BIO_CRED);
        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);

        if (!existingCredB64) {
          const userId = new Uint8Array(16);
          window.crypto.getRandomValues(userId);
          const cred: any = await navigator.credentials.create({
            publicKey: {
              challenge,
              rp: { name: 'Karnataka Smart PDS', id: window.location.hostname },
              user: { id: userId, name: 'fps-owner@bhoomishakti.in', displayName: 'FPS Licensed Dealer' },
              pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
              authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
              timeout: 45000
            }
          });
          if (cred && cred.rawId) {
            const rawBytes = new Uint8Array(cred.rawId);
            let bin = '';
            rawBytes.forEach(b => (bin += String.fromCharCode(b)));
            await AsyncStorage.setItem(KEYS.OWNER_BIO_CRED, btoa(bin));
            return { ok: true, method: 'WebAuthn Biometric Enrolled' };
          }
        } else {
          const allowId = base64ToUint8Array(existingCredB64);
          const assertion = await navigator.credentials.get({
            publicKey: {
              challenge,
              rpId: window.location.hostname,
              allowCredentials: [{ type: 'public-key', id: allowId }],
              userVerification: 'required',
              timeout: 45000
            }
          });
          if (assertion) {
            return { ok: true, method: 'WebAuthn Biometric Verified' };
          }
        }
      }
    } catch {
      return { ok: false, method: 'Biometric Cancelled' };
    }
  }

  return { ok: true, method: 'Device Verified (No Biometric Sensor)' };
}

function openExternalUrl(url: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.open(url, '_blank');
  } else {
    Linking.openURL(url).catch(() => {});
  }
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildOfficialReceiptText(params: {
  shopName: string;
  fpsCode: string;
  receiptId?: string;
  rationCardNo: string;
  cardType?: string;
  collectorName: string;
  riceKg: number;
  ragiKg: number;
  dispensedAt?: string;
  txHashShort?: string;
}): string {
  const ts = params.dispensedAt ? new Date(params.dispensedAt).toLocaleString() : new Date().toLocaleString();
  const hashVal = params.txHashShort ? String(params.txHashShort).slice(0, 12) : 'VERIFIED';
  return [
    'KARNATAKA SMART PDS / ಕರ್ನಾಟಕ ಸ್ಮಾರ್ಟ್ ಪಡಿತರ',
    'Official Verified Ration Receipt / ಅಧಿಕೃತ ಪಡಿತರ ರಸೀದಿ',
    '----------------------------------------',
    `Shop / ಅಂಗಡಿ: ${params.shopName} (${params.fpsCode})`,
    params.receiptId ? `Receipt ID: ${params.receiptId}` : null,
    `Ration Card / ಪಡಿತರ ಚೀಟಿ: ${params.rationCardNo}${params.cardType ? ` (${params.cardType})` : ''}`,
    `Collector / ಪಡೆದವರು: ${params.collectorName}`,
    `Rice / ಅಕ್ಕಿ: ${params.riceKg} kg`,
    `Ragi / ರಾಗಿ: ${params.ragiKg} kg`,
    `Date & Time / ದಿನಾಂಕ: ${ts}`,
    `SHA-256 Proof Hash: ${hashVal}`,
    '----------------------------------------',
    'Verify Public Civic Audit: https://ration.bhoomishakti.in/#/public'
  ]
    .filter(Boolean)
    .join('\n');
}

function printOfficialReceiptWeb(
  title: string,
  subtitle: string,
  rows: Array<{ label: string; value: string }>,
  hashShort: string
): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const win = window.open('', '_blank', 'width=440,height=680');
  if (!win) return false;
  const rowsHtml = rows
    .map(
      r =>
        `<div class="row"><span class="lbl">${escapeHtml(r.label)}</span><span class="val">${escapeHtml(r.value)}</span></div>`
    )
    .join('');
  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; margin: 0; padding: 18px; max-width: 380px; }
  .head { text-align: center; border-bottom: 2px solid #1b5e20; padding-bottom: 10px; margin-bottom: 12px; }
  .head h1 { font-size: 16px; margin: 0 0 3px; color: #1b5e20; }
  .head p { font-size: 11px; margin: 0; color: #444; }
  .row { display: flex; justify-content: space-between; gap: 10px; padding: 6px 0; border-bottom: 1px dashed #cbd5e1; font-size: 12px; }
  .lbl { color: #475569; font-weight: 600; }
  .val { color: #0f172a; font-weight: 700; text-align: right; }
  .hash { margin-top: 12px; padding: 8px; background: #f1f8e9; border: 1px solid #81c784; border-radius: 6px; font-family: monospace; font-size: 11px; text-align: center; font-weight: 700; color: #1b5e20; }
  .foot { margin-top: 12px; font-size: 10px; text-align: center; color: #64748b; }
  @media print { body { padding: 6px; max-width: 100%; } }
</style>
</head>
<body>
  <div class="head">
    <h1>KARNATAKA SMART PDS</h1>
    <p>ಕರ್ನಾಟಕ ಸ್ಮಾರ್ಟ್ ಪಡಿತರ • ${escapeHtml(subtitle)}</p>
  </div>
  ${rowsHtml}
  <div class="hash">SHA-256 Verification Hash: ${escapeHtml(hashShort || 'VERIFIED')}</div>
  <div class="foot">Government of Karnataka Digital PDS • ration.bhoomishakti.in</div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 180); };</script>
</body>
</html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

async function shareOfficialReceipt(
  title: string,
  text: string,
  onFeedback: (type: 'success' | 'info' | 'error', msg: string) => void
) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (typeof navigator !== 'undefined' && typeof (navigator as any).share === 'function') {
      try {
        await (navigator as any).share({ title, text });
        return;
      } catch {
        // User cancelled or share unsupported — fall through to clipboard
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        onFeedback('success', 'Official receipt copied to clipboard for WhatsApp / SMS sharing.');
        return;
      } catch {}
    }
    onFeedback('info', 'Copy or print the receipt from this screen.');
    return;
  }

  try {
    await Share.share({ title, message: text });
  } catch {}
}

export default function App() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const isWide = width >= 860;

  const [lang, setLang] = useState<'en' | 'kn'>('en');
  const t = TEXT[lang];

  const hasExplicitHashRoute = (): boolean => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const h = window.location.hash.toLowerCase();
      return h.includes('public') || h.includes('inspector') || h.includes('owner');
    }
    return false;
  };

  const parsePageFromHash = (): 'CITIZEN' | 'OWNER' | 'INSPECTOR' | 'PUBLIC' => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const h = window.location.hash.toLowerCase();
      if (h.includes('public')) return 'PUBLIC';
      if (h.includes('inspector')) return 'INSPECTOR';
      if (h.includes('owner')) return 'OWNER';
    }
    return 'CITIZEN';
  };

  const [page, setPage] = useState<'CITIZEN' | 'OWNER' | 'INSPECTOR' | 'PUBLIC'>(parsePageFromHash);
  const [citizenTab, setCitizenTab] = useState<'my_ration' | 'community' | 'records'>('my_ration');
  const [showRoleSelector, setShowRoleSelector] = useState(false);

  // Production v1.0: Install Banner, Live Connectivity & Rural 2G/3G Lite Mode
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true
  );
  const [liteMode, setLiteMode] = useState(false);
  const liteModeRef = useRef(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [isIosSafariInstallHint, setIsIosSafariInstallHint] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState(false);

  const navigateTo = (target: 'CITIZEN' | 'OWNER' | 'INSPECTOR' | 'PUBLIC', persistRole = true) => {
    setPage(target);
    setShowRoleSelector(false);
    setBanner(null);
    if (persistRole) {
      AsyncStorage.setItem(KEYS.SELECTED_ROLE, target).catch(() => {});
    }
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.hash =
        target === 'OWNER'
          ? '#/owner'
          : target === 'INSPECTOR'
            ? '#/inspector'
            : target === 'PUBLIC'
              ? '#/public'
              : '#/';
    }
  };

  const selectFirstLaunchRole = (target: 'CITIZEN' | 'OWNER' | 'INSPECTOR' | 'PUBLIC') => {
    navigateTo(target, true);
  };

  const toggleLiteMode = () => {
    setLiteMode(prev => {
      const next = !prev;
      liteModeRef.current = next;
      AsyncStorage.setItem(KEYS.LITE_MODE, next ? '1' : '0').catch(() => {});
      return next;
    });
  };

  const triggerPwaInstall = async () => {
    if (!deferredInstallPrompt) return;
    try {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
    } catch {}
    setDeferredInstallPrompt(null);
    setShowInstallBanner(false);
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onHashChange = () => {
      setPage(parsePageFromHash());
      setShowRoleSelector(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const [banner, setBanner] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Track A: Multi-Shop List & Selection
  const [shopsList, setShopsList] = useState<ShopSummary[]>([
    { shop_id: 'FPS-563114-01', shop_name: 'FPS #01 - Bangarapet Rural', village_name: 'Bangarapet, Kolar Dist.' },
    { shop_id: 'FPS-563114-02', shop_name: 'FPS #02 - K.G.F Robertsonpet', village_name: 'K.G.F, Kolar Dist.' },
    { shop_id: 'FPS-563101-03', shop_name: 'FPS #03 - Kolar Town Central', village_name: 'Kolar, Kolar Dist.' }
  ]);
  const [shopIdInput, setShopIdInput] = useState(DEFAULT_SHOP_ID);
  const [ownerShopId, setOwnerShopId] = useState(DEFAULT_SHOP_ID);
  const [shopPickerTarget, setShopPickerTarget] = useState<'CITIZEN' | 'OWNER' | null>(null);

  // Register New Fair Price Shop (Owner Onboarding)
  const [registerShopOpen, setRegisterShopOpen] = useState(false);
  const [regShopId, setRegShopId] = useState('');
  const [regShopName, setRegShopName] = useState('');
  const [regVillageName, setRegVillageName] = useState('');
  const [regTalukName, setRegTalukName] = useState('Bangarapet');
  const [regOwnerName, setRegOwnerName] = useState('');
  const [regShopPin, setRegShopPin] = useState('');

  // Taluk Food Inspector Portal (#/inspector)
  const [inspectorPin, setInspectorPin] = useState('');
  const [inspectorUnlocked, setInspectorUnlocked] = useState(false);
  const [inspectorOverview, setInspectorOverview] = useState<any>(null);

  // Physical Ration Card OCR
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgressText, setOcrProgressText] = useState('');

  // Phase 5: Closed-Loop Innovations State
  const [portabilityShopId, setPortabilityShopId] = useState<string | null>(null);
  const [portabilityPickerOpen, setPortabilityPickerOpen] = useState(false);
  const [splitTripEnabled, setSplitTripEnabled] = useState(false);
  const [tripRiceKg, setTripRiceKg] = useState(0);
  const [tripRagiKg, setTripRagiKg] = useState(0);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [myGrievance, setMyGrievance] = useState<any>(null);

  // Phase 5 Owner State: Geo, Challan Acceptance, Display Mode, Grievances & Closing Certificate
  const [ownerShopLat, setOwnerShopLat] = useState('');
  const [ownerShopLng, setOwnerShopLng] = useState('');
  const [challanAcceptOpen, setChallanAcceptOpen] = useState(false);
  const [challanQrPaste, setChallanQrPaste] = useState('');
  const [challanRecvRice, setChallanRecvRice] = useState('');
  const [challanRecvRagi, setChallanRecvRagi] = useState('');
  const [challanShortageNote, setChallanShortageNote] = useState('');
  const [displayModeOpen, setDisplayModeOpen] = useState(false);
  const [ownerGrievances, setOwnerGrievances] = useState<any[]>([]);
  const [ownerReplyMap, setOwnerReplyMap] = useState<Record<string, string>>({});
  const [closingCertModalOpen, setClosingCertModalOpen] = useState(false);
  const [closingCertData, setClosingCertData] = useState<any>(null);

  // Phase 5 Inspector State: Challan Generation, Hash-Chain Verification & Grievance Resolution
  const [challanGenOpen, setChallanGenOpen] = useState(false);
  const [challanShopId, setChallanShopId] = useState(DEFAULT_SHOP_ID);
  const [challanLorryNo, setChallanLorryNo] = useState('KA-07-A-4821');
  const [challanMode, setChallanMode] = useState<'RICE_AND_RAGI' | 'RICE_ONLY'>('RICE_AND_RAGI');
  const [challanRiceInput, setChallanRiceInput] = useState('500');
  const [challanRagiInput, setChallanRagiInput] = useState('150');
  const [generatedChallan, setGeneratedChallan] = useState<any>(null);
  const [ledgerVerifyResult, setLedgerVerifyResult] = useState<any>(null);
  const [inspectorResolveMap, setInspectorResolveMap] = useState<Record<string, string>>({});

  // Phase 6 Social-Impact State
  // 1. Queue-as-a-Witness
  const [pendingWitness, setPendingWitness] = useState<any>(null);
  // 2. Optical Scale Witness
  const [scaleManualKg, setScaleManualKg] = useState('');
  const [scalePhotoPreview, setScalePhotoPreview] = useState<string | null>(null);
  const [scaleOcrBusy, setScaleOcrBusy] = useState(false);
  const [scaleMatchMsg, setScaleMatchMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // 3. Ration-Over-Sound (DTMF)
  const [audioTokenData, setAudioTokenData] = useState<any>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [dtmfModalOpen, setDtmfModalOpen] = useState(false);
  const [dtmfListening, setDtmfListening] = useState(false);
  const [dtmfCodeInput, setDtmfCodeInput] = useState('');
  const [dtmfStatusMsg, setDtmfStatusMsg] = useState('');
  const dtmfStreamRef = useRef<MediaStream | null>(null);
  const dtmfCtxRef = useRef<any>(null);
  const dtmfIntervalRef = useRef<any>(null);
  // 4. Grama-Mitra Hamlet Collective Pickup
  const [hamletOpen, setHamletOpen] = useState(false);
  const [hamletTab, setHamletTab] = useState<'JOIN' | 'CREATE'>('JOIN');
  const [hamletNameInput, setHamletNameInput] = useState('');
  const [carrierNameInput, setCarrierNameInput] = useState('');
  const [carrierPhoneInput, setCarrierPhoneInput] = useState('');
  const [hamletJoinCodeInput, setHamletJoinCodeInput] = useState('');
  const [activeHamletBundle, setActiveHamletBundle] = useState<any>(null);
  const [activeHamletItems, setActiveHamletItems] = useState<any[]>([]);
  const [myDoorstepPin, setMyDoorstepPin] = useState('');
  const [hamletMasterQr, setHamletMasterQr] = useState('');
  const [doorstepPinMap, setDoorstepPinMap] = useState<Record<string, string>>({});
  const [scannedBundleResult, setScannedBundleResult] = useState<any>(null);
  const [bundleVerifyModalOpen, setBundleVerifyModalOpen] = useState(false);
  // 5. Pre-Dispatch Demand Lock & Anganwadi Redirect
  const [demandOpen, setDemandOpen] = useState(false);
  const [demandPrefType, setDemandPrefType] = useState<'STANDARD' | 'RAGI_MILLET_SWAP' | 'ANGANWADI_REDIRECT'>('STANDARD');
  const [demandRedirectKg, setDemandRedirectKg] = useState('2');
  const [demandCenterInput, setDemandCenterInput] = useState('Bangarapet Anganwadi Kendra #01');
  const [myDemandPref, setMyDemandPref] = useState<any>(null);
  const [inspectorDemandSummary, setInspectorDemandSummary] = useState<any>(null);

  // Phase 7: 5 Societal Impact Upgrades State
  // 1. Member-Level Split Portability
  const [memberSplits, setMemberSplits] = useState<any[]>([]);
  const [splitMemberName, setSplitMemberName] = useState('');
  const [splitTargetShopId, setSplitTargetShopId] = useState('FPS-563114-02');
  const [splitQrToken, setSplitQrToken] = useState('');
  const [splitQrExpiresAt, setSplitQrExpiresAt] = useState('');
  const [splitQrMeta, setSplitQrMeta] = useState<any>(null);
  const [pendingFaceSplit, setPendingFaceSplit] = useState<any>(null);
  // 2. Silent Hunger Welfare Radar
  const [welfareFlagOpen, setWelfareFlagOpen] = useState(false);
  const [welfareCardNo, setWelfareCardNo] = useState('');
  const [welfareHeadName, setWelfareHeadName] = useState('');
  const [welfareCardType, setWelfareCardType] = useState<'AAY' | 'BPL' | 'APL'>('AAY');
  const [welfareReason, setWelfareReason] = useState<'MISSED_CYCLES' | 'NEIGHBOR_FLAG' | 'BEDRIDDEN_ASSIST'>('BEDRIDDEN_ASSIST');
  const [welfareReportedBy, setWelfareReportedBy] = useState('');
  const [ownerWelfareOpen, setOwnerWelfareOpen] = useState(false);
  const [ownerWelfareAlerts, setOwnerWelfareAlerts] = useState<any[]>([]);
  const [welfareNoteMap, setWelfareNoteMap] = useState<Record<string, string>>({});
  // 3. Disaster & Emergency Relief Mode
  const [reliefBenId, setReliefBenId] = useState('');
  const [reliefBenName, setReliefBenName] = useState('');
  const [lastReliefReceipt, setLastReliefReceipt] = useState<any>(null);
  const [emergencyControlOpen, setEmergencyControlOpen] = useState(false);
  const [emergencyTargetShop, setEmergencyTargetShop] = useState('ALL');
  const [emergencyTitleInput, setEmergencyTitleInput] = useState('Kolar Flood & Monsoon Emergency Relief');
  const [emergencyKitsInput, setEmergencyKitsInput] = useState('100');
  const [emergencyKitDescInput, setEmergencyKitDescInput] = useState('10 kg Rice + 2 kg Tur Dal + 1L Oil Free Relief Kit');
  // 4. Hyperlocal Farmer-to-FPS Millet Bridge
  const [farmerOfferOpen, setFarmerOfferOpen] = useState(false);
  const [farmerNameInput, setFarmerNameInput] = useState('');
  const [farmerVillageInput, setFarmerVillageInput] = useState('');
  const [farmerCropType, setFarmerCropType] = useState<'RAGI' | 'JOWAR'>('RAGI');
  const [farmerQtyInput, setFarmerQtyInput] = useState('150');
  const [farmerMspInput, setFarmerMspInput] = useState('42.90');
  const [shopFarmerOffers, setShopFarmerOffers] = useState<any[]>([]);
  // 5. Public Grama Sabha Transparency Wall
  const [publicWallData, setPublicWallData] = useState<any>(null);
  const [publicWallLoading, setPublicWallLoading] = useState(false);

  // Citizen Permanent Profile
  const [profile, setProfile] = useState<SavedProfile | null>(null);
  const [editingProfile, setEditingProfile] = useState(true);
  const [cardNoInput, setCardNoInput] = useState('');
  const [cardTypeInput, setCardTypeInput] = useState<'AAY' | 'BPL' | 'APL'>('BPL');
  const [headNameInput, setHeadNameInput] = useState('');
  const [headPhotoInput, setHeadPhotoInput] = useState<string | null>(null);
  const [membersInput, setMembersInput] = useState<FamilyMember[]>([]);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberId, setNewMemberId] = useState('');
  const [newMemberPhoto, setNewMemberPhoto] = useState<string | null>(null);

  // Citizen Queue & QR
  const [shopSession, setShopSession] = useState<any>(null);
  const [totalBooked, setTotalBooked] = useState(0);
  const [booking, setBooking] = useState<any>(null);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [qrToken, setQrToken] = useState('');
  const [qrExpiresAt, setQrExpiresAt] = useState('');
  const [faceModalOpen, setFaceModalOpen] = useState(false);

  // Real On-Device MediaPipe Face Liveness & Live Selfie State
  const webVideoRef = useRef<any>(null);
  const webStreamRef = useRef<MediaStream | null>(null);
  const livenessRafRef = useRef<number | null>(null);
  const livenessTrackerRef = useRef<LivenessTrackerState>(createLivenessState());
  const [webCamReady, setWebCamReady] = useState(false);
  const [livenessStatus, setLivenessStatus] = useState<LivenessStatus>('LOADING_MODEL');
  const [livenessOvalColor, setLivenessOvalColor] = useState<string>('#dc2626');
  const [livenessProgress, setLivenessProgress] = useState(0);
  const [livenessReady, setLivenessReady] = useState(false);
  const [livenessErrorCode, setLivenessErrorCode] = useState<'camera_denied' | 'unsupported' | 'model_failed' | null>(null);
  const [capturedLiveSelfie, setCapturedLiveSelfie] = useState<string | null>(null);
  const [livenessRetryNonce, setLivenessRetryNonce] = useState(0);
  const [pendingFaceAction, setPendingFaceAction] = useState<'QR' | 'SPLIT' | 'AUDIO' | 'HAMLET'>('QR');

  // Neighbor / Elder Assistance
  const [elderOpen, setElderOpen] = useState(false);
  const [elderCardNo, setElderCardNo] = useState('');
  const [elderName, setElderName] = useState('');
  const [elderType, setElderType] = useState<'AAY' | 'BPL' | 'APL'>('AAY');
  const [elderResult, setElderResult] = useState<any>(null);

  // Phase 3: Authorized Proxy, Transparency Audit, Passbook & Voice Assistant
  const [isProxyMode, setIsProxyMode] = useState(false);
  const [proxyNameInput, setProxyNameInput] = useState('');
  const [proxyPhotoInput, setProxyPhotoInput] = useState<string | null>(null);
  const [transparencySummary, setTransparencySummary] = useState<TransparencySummary | null>(null);
  const [myFeedback, setMyFeedback] = useState<any>(null);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [passbook, setPassbook] = useState<PassbookEntry[]>([]);
  const [passbookOpen, setPassbookOpen] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceFeedbackMsg, setVoiceFeedbackMsg] = useState('');
  const speechRecRef = useRef<any>(null);

  // Owner Page State
  const [ownerPin, setOwnerPin] = useState('');
  const [ownerUnlocked, setOwnerUnlocked] = useState(false);
  const [ownerBioMethod, setOwnerBioMethod] = useState('');
  const [ownerFpsCode, setOwnerFpsCode] = useState('FPS-563114-01');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shopNameInput, setShopNameInput] = useState('');
  const [fpsCodeInput, setFpsCodeInput] = useState('FPS-563114-01');
  const [settingsCurrentPin, setSettingsCurrentPin] = useState('');
  const [settingsNewPin, setSettingsNewPin] = useState('');
  const [settingsConfirmPin, setSettingsConfirmPin] = useState('');
  const [distDate, setDistDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [commodityModeInput, setCommodityModeInput] = useState<'RICE_AND_RAGI' | 'RICE_ONLY'>('RICE_AND_RAGI');
  const [riceStockInput, setRiceStockInput] = useState('500');
  const [ragiStockInput, setRagiStockInput] = useState('150');
  const [waShareMsg, setWaShareMsg] = useState('');
  const [scanning, setScanning] = useState(false);
  const [manualQrPaste, setManualQrPaste] = useState('');
  const [lastScannedReceipt, setLastScannedReceipt] = useState<any>(null);
  const [scanVerifyModalOpen, setScanVerifyModalOpen] = useState(false);
  const [queueList, setQueueList] = useState<any[]>([]);
  const [cachedPubKeyRaw, setCachedPubKeyRaw] = useState('');
  const [offlineScans, setOfflineScans] = useState<any[]>([]);
  const [offlineDispensed, setOfflineDispensed] = useState<string[]>([]);
  const scanLockRef = useRef(false);
  const profileRcRef = useRef<string | null>(null);
  const pageRef = useRef<'CITIZEN' | 'OWNER' | 'INSPECTOR' | 'PUBLIC'>(page);
  const activeShopIdRef = useRef<string>(DEFAULT_SHOP_ID);
  const inspectorUnlockedRef = useRef(false);
  const inspectorPinRef = useRef('');
  const [permission, requestPermission] = useCameraPermissions();

  const activeCitizenShopId = portabilityShopId || profile?.shopId || shopIdInput || DEFAULT_SHOP_ID;
  const activePortalShopId = page === 'OWNER' ? ownerShopId : activeCitizenShopId;

  const isWithinLastThreeDaysOfMonth = () => {
    const now = new Date();
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return lastDay - now.getDate() < 3;
  };

  const getBrowserGeoCoords = (): Promise<{ lat: number; lng: number } | null> => {
    return new Promise(resolve => {
      if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.geolocation) {
        resolve(null);
        return;
      }
      let settled = false;
      const done = (val: { lat: number; lng: number } | null) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };
      const timer = setTimeout(() => done(null), 4000);
      navigator.geolocation.getCurrentPosition(
        pos => {
          clearTimeout(timer);
          done({ lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) });
        },
        () => {
          clearTimeout(timer);
          done(null);
        },
        { enableHighAccuracy: true, timeout: 3800, maximumAge: 60000 }
      );
    });
  };

  useEffect(() => {
    profileRcRef.current = profile?.rationCardNo || null;
  }, [profile]);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  useEffect(() => {
    activeShopIdRef.current = activePortalShopId;
  }, [activePortalShopId]);

  useEffect(() => {
    inspectorUnlockedRef.current = inspectorUnlocked;
  }, [inspectorUnlocked]);

  useEffect(() => {
    inspectorPinRef.current = inspectorPin;
  }, [inspectorPin]);

  // PWA Manifest metadata, Install Banner, Live Connectivity & Service Worker registration on Web startup
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    try {
      if (typeof document !== 'undefined' && document.head) {
        if (!document.querySelector('link[rel="manifest"]')) {
          const manifestLink = document.createElement('link');
          manifestLink.rel = 'manifest';
          manifestLink.href = '/manifest.json';
          document.head.appendChild(manifestLink);
        }
        if (!document.querySelector('meta[name="theme-color"]')) {
          const themeMeta = document.createElement('meta');
          themeMeta.name = 'theme-color';
          themeMeta.content = '#1b5e20';
          document.head.appendChild(themeMeta);
        }
        if (!document.querySelector('meta[name="apple-mobile-web-app-capable"]')) {
          const appleCapable = document.createElement('meta');
          appleCapable.name = 'apple-mobile-web-app-capable';
          appleCapable.content = 'yes';
          document.head.appendChild(appleCapable);
        }
        if (!document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')) {
          const appleStatus = document.createElement('meta');
          appleStatus.name = 'apple-mobile-web-app-status-bar-style';
          appleStatus.content = 'black-translucent';
          document.head.appendChild(appleStatus);
        }
        if (!document.querySelector('meta[name="apple-mobile-web-app-title"]')) {
          const appleTitle = document.createElement('meta');
          appleTitle.name = 'apple-mobile-web-app-title';
          appleTitle.content = 'Smart PDS';
          document.head.appendChild(appleTitle);
        }
        if (!document.querySelector('link[rel="apple-touch-icon"]')) {
          const appleIcon = document.createElement('link');
          appleIcon.rel = 'apple-touch-icon';
          appleIcon.href = '/icon-192.png';
          document.head.appendChild(appleIcon);
        }
        const vp = document.querySelector('meta[name="viewport"]') as HTMLMetaElement | null;
        if (vp && !vp.content.includes('viewport-fit=cover')) {
          vp.content = `${vp.content}, viewport-fit=cover`;
        }
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }
    } catch {}

    const isStandalone =
      Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      Boolean(typeof navigator !== 'undefined' && (navigator as any).standalone === true);

    if (!isStandalone && typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      const isIos = /iPad|iPhone|iPod/.test(ua);
      const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS/.test(ua);
      if (isIos && isSafari) {
        setIsIosSafariInstallHint(true);
      }
    }

    const onBeforeInstall = (e: any) => {
      e.preventDefault();
      if (!isStandalone) {
        setDeferredInstallPrompt(e);
        setShowInstallBanner(true);
      }
    };
    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setShowInstallBanner(false);
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const notify = (type: 'error' | 'success' | 'info', text: string) => setBanner({ type, text });

  const fetchShopsList = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/shops`);
      if (res.ok) {
        setIsOnline(true);
        const data = await res.json();
        if (Array.isArray(data.shops) && data.shops.length > 0) {
          setShopsList(data.shops);
        }
      }
    } catch {
      setIsOnline(false);
    }
  };

  useEffect(() => {
    (async () => {
      let initialShopId = DEFAULT_SHOP_ID;
      try {
        const savedLite = await AsyncStorage.getItem(KEYS.LITE_MODE);
        if (savedLite === '1') {
          setLiteMode(true);
          liteModeRef.current = true;
        }

        if (!hasExplicitHashRoute()) {
          const savedRole = await AsyncStorage.getItem(KEYS.SELECTED_ROLE);
          if (savedRole === 'CITIZEN' || savedRole === 'OWNER' || savedRole === 'INSPECTOR' || savedRole === 'PUBLIC') {
            setPage(savedRole);
            setShowRoleSelector(false);
          } else {
            setShowRoleSelector(true);
          }
        }

        const raw = await AsyncStorage.getItem(KEYS.PROFILE);
        if (raw) {
          const parsed: SavedProfile = JSON.parse(raw);
          const resolvedShop = parsed.shopId || DEFAULT_SHOP_ID;
          initialShopId = resolvedShop;
          setProfile({ ...parsed, shopId: resolvedShop });
          setEditingProfile(false);
          setShopIdInput(resolvedShop);
          setCardNoInput(parsed.rationCardNo);
          setCardTypeInput(parsed.cardType);
          setHeadNameInput(parsed.headName);
          setHeadPhotoInput(parsed.headPhoto || null);
          setMembersInput(parsed.members);
          setSelectedMemberId(parsed.members[0]?.id || '');
          await refreshMyBooking(parsed.rationCardNo, resolvedShop);
        }
        const pk = await AsyncStorage.getItem(KEYS.PUB_KEY_RAW);
        const offS = await AsyncStorage.getItem(KEYS.OFFLINE_SCANS);
        const offD = await AsyncStorage.getItem(KEYS.OFFLINE_DISPENSED);
        const savedPb = await AsyncStorage.getItem(KEYS.PASSBOOK);
        if (pk) setCachedPubKeyRaw(pk);
        if (offS) setOfflineScans(JSON.parse(offS));
        if (offD) setOfflineDispensed(JSON.parse(offD));
        if (savedPb) {
          const parsedPb = JSON.parse(savedPb);
          if (Array.isArray(parsedPb)) setPassbook(parsedPb);
        }
      } catch {}

      await fetchShopsList();
      await refreshQueueStatus(initialShopId);
      try {
        const res = await fetch(`${API_BASE}/api/public-key`);
        if (res.ok) {
          setIsOnline(true);
          const d = await res.json();
          if (d.publicKeyRawBase64) {
            setCachedPubKeyRaw(d.publicKeyRawBase64);
            await AsyncStorage.setItem(KEYS.PUB_KEY_RAW, d.publicKeyRawBase64);
          }
        }
      } catch {
        setIsOnline(false);
      }
    })();
  }, []);

  // Re-fetch live status when switching portals or changing selected shop
  useEffect(() => {
    if (page === 'PUBLIC') {
      fetchPublicTransparencyWall(false);
      return;
    }
    if (page === 'INSPECTOR') {
      if (inspectorUnlocked) {
        fetchInspectorOverview(inspectorPin, true);
      }
      return;
    }
    refreshQueueStatus(activePortalShopId);
    if (page === 'OWNER' && ownerUnlocked) {
      fetchOwnerWelfareAlerts(ownerShopId);
    }
    if (page === 'CITIZEN' && profile?.rationCardNo) {
      refreshMyBooking(profile.rationCardNo, activeCitizenShopId);
    }
  }, [page, activePortalShopId]);

  // Dedicated auto-refresh for Public Grama Sabha Transparency Wall (#/public — 15s standard, 30s Lite Mode)
  useEffect(() => {
    if (page !== 'PUBLIC') return;
    const intervalMs = liteMode ? 30000 : 15000;
    const pubTimer = setInterval(() => {
      fetchPublicTransparencyWall(true);
    }, intervalMs);
    return () => clearInterval(pubTimer);
  }, [page, liteMode]);

  const recordDispensedToPassbook = async (bk: any, sess?: any) => {
    if (!bk || bk.status !== 'DISPENSED') return;
    const entry: PassbookEntry = {
      billingMonth: bk.billing_month || BILLING_MONTH,
      rationCardNo: bk.ration_card_no,
      cardType: bk.card_type,
      collectedBy: bk.collected_by || bk.head_name,
      isProxy: Boolean(bk.is_proxy),
      proxyName: bk.proxy_name || null,
      riceKg: Number(bk.rice_kg || 0),
      ragiKg: Number(bk.ragi_kg || 0),
      dispensedAt: bk.dispensed_at || new Date().toISOString(),
      shopName: sess?.shop_name || shopSession?.shop_name || 'Fair Price Shop'
    };

    setPassbook(prev => {
      const dedupKey = `${entry.billingMonth}::${entry.rationCardNo}`;
      const exists = prev.some(p => `${p.billingMonth}::${p.rationCardNo}` === dedupKey);
      const next = exists
        ? prev.map(p => (`${p.billingMonth}::${p.rationCardNo}` === dedupKey ? entry : p))
        : [entry, ...prev].slice(0, 12);
      AsyncStorage.setItem(KEYS.PASSBOOK, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const refreshQueueStatus = async (shopOverride?: string) => {
    const sid = shopOverride || activeShopIdRef.current || DEFAULT_SHOP_ID;
    try {
      const res = await fetch(`${API_BASE}/api/queue/status?month=${BILLING_MONTH}&shopId=${encodeURIComponent(sid)}`);
      if (res.ok) {
        setIsOnline(true);
        const data = await res.json();
        setShopSession(data.session);
        if (data.session?.shop_name) {
          setShopNameInput(data.session.shop_name);
        }
        if (data.session?.commodity_mode === 'RICE_ONLY' || data.session?.commodity_mode === 'RICE_AND_RAGI') {
          setCommodityModeInput(prev => prev || data.session.commodity_mode);
        }
        setTotalBooked(data.totalBooked || 0);
        setQueueList(data.recentBookings || []);
        if (data.transparencySummary) setTransparencySummary(data.transparencySummary);
      }
    } catch {
      setIsOnline(false);
    }
  };

  const fetchPendingWitness = async (rc: string, shopOverride?: string) => {
    const sid = shopOverride || activeCitizenShopId || DEFAULT_SHOP_ID;
    try {
      const res = await fetch(
        `${API_BASE}/api/witness/pending/${encodeURIComponent(rc)}?shopId=${encodeURIComponent(sid)}&month=${BILLING_MONTH}`
      );
      if (res.ok) {
        const data = await res.json();
        setPendingWitness(data.pendingWitness || null);
      }
    } catch {}
  };

  const fetchMyDemandPreference = async (rc: string, shopOverride?: string) => {
    const sid = shopOverride || activeCitizenShopId || DEFAULT_SHOP_ID;
    try {
      const res = await fetch(
        `${API_BASE}/api/demand/my-preference/${encodeURIComponent(rc)}?shopId=${encodeURIComponent(sid)}&month=${BILLING_MONTH}`
      );
      if (res.ok) {
        const data = await res.json();
        setMyDemandPref(data.preference || null);
        if (data.preference?.preference_type) {
          setDemandPrefType(data.preference.preference_type);
        }
      }
    } catch {}
  };

  const submitPeerWitness = async (confirmed: boolean) => {
    if (!profile || !pendingWitness) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/witness/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seqNo: pendingWitness.seqNo,
          witnessCardNo: profile.rationCardNo,
          shopId: activeCitizenShopId,
          billingMonth: BILLING_MONTH,
          confirmed
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not record peer witness');
      setPendingWitness(null);
      notify(
        confirmed ? 'success' : 'info',
        confirmed
          ? `Peer witness co-signature recorded (Hash: ${data.witnessHashShort}).`
          : `Discrepancy flagged on SHA-256 ledger for Inspector review.`
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  // Phase 6 #3: Ration-Over-Sound (DTMF Audio Pass — Issue, Synthesize, Goertzel Decode, Redeem)
  const openAudioFaceVerification = () => {
    if (!profile) return;
    setPendingFaceSplit(null);
    setPendingFaceAction('AUDIO');
    setFaceModalOpen(true);
  };

  const issueAudioTokenForKeypad = async (verifiedLiveSelfie: string) => {
    if (!profile) return;
    const member = profile.members.find(m => m.id === selectedMemberId) || profile.members[0];
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/issue-audio-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: activeCitizenShopId,
          rationCardNo: profile.rationCardNo,
          billingMonth: BILLING_MONTH,
          memberName: member?.name || profile.headName,
          requestedRiceKg: splitTripEnabled ? tripRiceKg : undefined,
          requestedRagiKg: splitTripEnabled ? tripRagiKg : undefined,
          livenessPassed: true,
          liveSelfie: verifiedLiveSelfie,
          livenessMethod: 'MEDIAPIPE_BLINK_LIVENESS'
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate DTMF audio token');
      setAudioTokenData(data);
      notify('success', `10-digit DTMF Audio Token generated (${data.audioCode.slice(0, 4)}-${data.audioCode.slice(4, 8)}-${data.audioCode.slice(8)}). Valid 15 mins.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const playCurrentAudioToken = () => {
    if (!audioTokenData?.audioCode || audioPlaying) return;
    setAudioPlaying(true);
    playDtmfSequenceWeb(audioTokenData.audioCode, () => setAudioPlaying(false));
  };

  const stopDtmfListening = () => {
    try {
      if (dtmfIntervalRef.current) {
        clearInterval(dtmfIntervalRef.current);
        dtmfIntervalRef.current = null;
      }
      if (dtmfStreamRef.current) {
        dtmfStreamRef.current.getTracks().forEach(tr => tr.stop());
        dtmfStreamRef.current = null;
      }
      if (dtmfCtxRef.current) {
        dtmfCtxRef.current.close().catch(() => {});
        dtmfCtxRef.current = null;
      }
    } catch {}
    setDtmfListening(false);
  };

  const startDtmfListening = async () => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setDtmfStatusMsg('Browser microphone unavailable — use the 10-digit manual keypad below.');
      return;
    }
    stopDtmfListening();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } as any
      });
      dtmfStreamRef.current = stream;
      const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      dtmfCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      const buf = new Float32Array(analyser.fftSize);
      const sampleRate = ctx.sampleRate || 44100;
      let lastDetected: string | null = null;
      let silenceFrames = 0;

      setDtmfListening(true);
      setDtmfStatusMsg('Listening for DTMF tones... Hold keypad phone speaker near mic.');

      dtmfIntervalRef.current = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        const rowPowers = DTMF_ROW_FREQS.map(f => goertzelPower(buf, f, sampleRate));
        const colPowers = DTMF_COL_FREQS.map(f => goertzelPower(buf, f, sampleRate));

        const maxRowIdx = rowPowers.indexOf(Math.max(...rowPowers));
        const maxColIdx = colPowers.indexOf(Math.max(...colPowers));
        const rowAvg = rowPowers.reduce((a, b) => a + b, 0) / rowPowers.length;
        const colAvg = colPowers.reduce((a, b) => a + b, 0) / colPowers.length;

        const rowPeak = rowPowers[maxRowIdx];
        const colPeak = colPowers[maxColIdx];

        if (rowPeak > 8 && colPeak > 8 && rowPeak > rowAvg * 2.6 && colPeak > colAvg * 2.6) {
          const digit = DTMF_GRID[maxRowIdx]?.[maxColIdx];
          if (digit && /^\d$/.test(digit)) {
            if (digit !== lastDetected || silenceFrames >= 1) {
              lastDetected = digit;
              silenceFrames = 0;
              setDtmfCodeInput(prev => {
                const cleaned = prev.replace(/\D/g, '');
                if (cleaned.length >= 10) return cleaned;
                return cleaned + digit;
              });
            }
          }
        } else {
          silenceFrames += 1;
          if (silenceFrames >= 2) lastDetected = null;
        }
      }, 40);
    } catch {
      setDtmfStatusMsg('Microphone permission denied — type the 10-digit Audio Code manually below.');
      setDtmfListening(false);
    }
  };

  useEffect(() => {
    if (!dtmfModalOpen) stopDtmfListening();
    return () => stopDtmfListening();
  }, [dtmfModalOpen]);

  const redeemAudioTokenAtCounter = async () => {
    const clean = dtmfCodeInput.replace(/\D/g, '');
    if (clean.length !== 10) {
      notify('error', 'Enter or decode all 10 digits of the DTMF Audio Token.');
      return;
    }
    stopDtmfListening();
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/redeem-audio-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: ownerShopId,
          pin: ownerPin.trim(),
          biometricVerified: true,
          audioCode: clean
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Audio token verification failed');
      setDtmfModalOpen(false);
      setDtmfCodeInput('');
      setScaleManualKg('');
      setScalePhotoPreview(null);
      setScaleMatchMsg(null);
      setLastScannedReceipt({ ...data.receipt, mode: 'AUDIO DTMF VERIFIED (KEYPAD PHONE)' });
      setScanVerifyModalOpen(true);
      await refreshQueueStatus(ownerShopId);
      announceScanSuccess(data.receipt);
      notify('success', `Audio Token Verified: Token #${data.receipt.tokenNumber} (${data.receipt.collectedBy})`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  // Phase 6 #2: Zero-Hardware Optical Scale Witness (Camera + Lazy Tesseract OCR + Manual Fallback)
  const captureOpticalScalePhoto = () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
      notify('info', 'Optical camera scale verification is available on the web portal. Enter kg manually below.');
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('capture', 'environment');
    input.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setScaleOcrBusy(true);
      setScaleMatchMsg(null);
      try {
        const compressed = await compressScaleWebImageFile(file);
        setScalePhotoPreview(compressed);
        const expectedTotal = Number(lastScannedReceipt?.riceKg || 0) + Number(lastScannedReceipt?.ragiKg || 0);

        try {
          const Tesseract = await loadTesseractCdn();
          const res = await Tesseract.recognize(file, 'eng');
          const txt = String(res?.data?.text || '');
          const nums = txt.match(/\d{1,3}(?:[.,]\d{1,3})?/g) || [];
          const parsedCandidates = nums
            .map(n => Number(n.replace(',', '.')))
            .filter(v => Number.isFinite(v) && v > 0.2 && v <= 100);
          if (parsedCandidates.length > 0) {
            // Pick candidate closest to expectedTotal if multiple digits appear on scale bezel
            const best = parsedCandidates.sort((a, b) => Math.abs(a - expectedTotal) - Math.abs(b - expectedTotal))[0];
            setScaleManualKg(String(best));
            const diff = Math.abs(best - expectedTotal);
            setScaleMatchMsg({
              ok: diff <= 0.35,
              text:
                diff <= 0.35
                  ? `Optical Match: ${best} kg (Expected ${expectedTotal} kg — within +/-0.35 kg)`
                  : `Check Weight: Detected ${best} kg vs Expected ${expectedTotal} kg (Adjust or confirm)`
            });
          } else {
            setScaleMatchMsg({ ok: false, text: 'Scale photo captured. Enter digital reading (kg) below to attach.' });
          }
        } catch {
          setScaleMatchMsg({ ok: false, text: 'Scale photo captured (OCR offline). Enter reading (kg) below to attach.' });
        }
      } catch (err: any) {
        notify('error', err?.message || 'Could not process scale image.');
      } finally {
        setScaleOcrBusy(false);
      }
    };
    input.click();
  };

  const attachScaleProofToReceipt = async () => {
    if (!lastScannedReceipt) return;
    const kgVal = scaleManualKg.trim();
    if (!kgVal && !scalePhotoPreview) {
      notify('error', 'Capture a scale photo or enter the weighing scale reading (kg).');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/attach-scale-proof`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: ownerShopId,
          pin: ownerPin.trim(),
          biometricVerified: true,
          billingMonth: BILLING_MONTH,
          rationCardNo: lastScannedReceipt.rationCardNo,
          seqNo: lastScannedReceipt.seqNo,
          scaleDetectedKg: kgVal ? Number(kgVal) : undefined,
          scaleProofPhoto: scalePhotoPreview || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not attach scale proof');
      setLastScannedReceipt((prev: any) =>
        prev
          ? {
              ...prev,
              scaleDetectedKg: data.scaleDetectedKg,
              scaleVerified: true,
              scaleProofPhoto: data.scaleProofPhoto || prev.scaleProofPhoto
            }
          : prev
      );
      notify('success', `Optical scale proof attached (${data.scaleDetectedKg ?? 'Photo'} kg) to citizen receipt & ledger.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  // Phase 6 #4: Grama-Mitra Hamlet Collective Pickup Actions
  const refreshHamletStatus = async (joinCode: string) => {
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    try {
      const res = await fetch(`${API_BASE}/api/hamlet/status/${encodeURIComponent(code)}`);
      if (res.ok) {
        const data = await res.json();
        setActiveHamletBundle(data.bundle);
        setActiveHamletItems(data.items || []);
        if (data.bundle?.master_qr) setHamletMasterQr(data.bundle.master_qr);
      }
    } catch {}
  };

  const createHamletGroup = async () => {
    if (!hamletNameInput.trim() || !carrierNameInput.trim()) {
      notify('error', 'Enter Hamlet Name and Volunteer Carrier Name.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/hamlet/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: activeCitizenShopId,
          billingMonth: BILLING_MONTH,
          hamletName: hamletNameInput.trim(),
          carrierName: carrierNameInput.trim(),
          carrierPhone: carrierPhoneInput.trim() || undefined,
          carrierPhoto: profile?.headPhoto || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create hamlet pickup group');
      setActiveHamletBundle(data.bundle);
      setActiveHamletItems([]);
      setHamletJoinCodeInput(data.bundle.join_code);
      setHamletMasterQr('');
      notify('success', `Hamlet Pickup Group created! Share Join Code ${data.bundle.join_code} with village households.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const openHamletJoinFaceVerification = () => {
    if (!profile) {
      notify('error', 'Save your household profile first before joining a hamlet pickup.');
      return;
    }
    if (!hamletJoinCodeInput.trim()) {
      notify('error', 'Enter the Hamlet Join Code (e.g. HML-4829).');
      return;
    }
    setPendingFaceSplit(null);
    setPendingFaceAction('HAMLET');
    setFaceModalOpen(true);
  };

  const joinHamletGroup = async (verifiedLiveSelfie: string) => {
    if (!profile) {
      notify('error', 'Save your household profile first before joining a hamlet pickup.');
      return;
    }
    if (!hamletJoinCodeInput.trim()) {
      notify('error', 'Enter the Hamlet Join Code (e.g. HML-4829).');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/hamlet/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          joinCode: hamletJoinCodeInput.trim().toUpperCase(),
          rationCardNo: profile.rationCardNo,
          headName: profile.headName,
          headPhoto: profile.headPhoto || null,
          cardType: profile.cardType,
          memberCount: profile.members.length,
          billingMonth: BILLING_MONTH,
          livenessPassed: true,
          liveSelfie: verifiedLiveSelfie,
          livenessMethod: 'MEDIAPIPE_BLINK_LIVENESS'
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not join hamlet pickup');
      setMyDoorstepPin(String(data.doorstepPin));
      await refreshHamletStatus(data.bundle.join_code);
      await refreshMyBooking(profile.rationCardNo, data.bundle.shop_id);
      notify('success', `Joined ${data.bundle.hamlet_name} pickup! Keep your private Doorstep PIN (${data.doorstepPin}) safe until grain arrives.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const issueHamletMasterQr = async () => {
    const code = activeHamletBundle?.join_code || hamletJoinCodeInput.trim().toUpperCase();
    if (!code) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/hamlet/issue-bundle-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ joinCode: code })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate Master Hamlet Bundle QR');
      setHamletMasterQr(data.masterQrString);
      await refreshHamletStatus(code);
      notify('success', `Master Hamlet Bundle QR generated for ${data.householdCount} household(s) (${data.totalRiceKg} kg Rice, ${data.totalRagiKg} kg Ragi).`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const confirmHamletDoorstepDelivery = async (rationCardNo: string) => {
    const code = activeHamletBundle?.join_code;
    const pinVal = (doorstepPinMap[rationCardNo] || '').trim();
    if (!code || pinVal.length !== 4) {
      notify('error', 'Enter the household 4-digit Doorstep Delivery PIN.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/hamlet/confirm-doorstep`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ joinCode: code, rationCardNo, doorstepPin: pinVal })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Doorstep PIN verification failed');
      setDoorstepPinMap(prev => ({ ...prev, [rationCardNo]: '' }));
      await refreshHamletStatus(code);
      notify('success', `Doorstep delivery verified for ${rationCardNo}! Bundle status: ${data.bundleStatus}`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  // Phase 6 #5: Pre-Dispatch Demand Lock & Anganwadi Redirect Actions
  const submitDemandPreference = async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/demand/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: activeCitizenShopId,
          billingMonth: BILLING_MONTH,
          rationCardNo: profile.rationCardNo,
          headName: profile.headName,
          cardType: profile.cardType,
          memberCount: profile.members.length,
          preferenceType: demandPrefType,
          redirectKg: demandPrefType === 'ANGANWADI_REDIRECT' ? Number(demandRedirectKg) || 2 : 0,
          recipientCenter: demandPrefType === 'ANGANWADI_REDIRECT' ? demandCenterInput.trim() : undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save demand preference');
      setMyDemandPref(data.preference);
      notify(
        'success',
        data.preference.certificate_id
          ? `Surplus redirected to ${data.preference.recipient_center}. Certificate ${data.preference.certificate_id} issued.`
          : 'Monthly allotment preference locked for Pre-Dispatch planning.'
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadInspectorDemandSummary = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/inspector/demand-summary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inspectorPin: inspectorPin.trim(),
          shopId: challanShopId,
          billingMonth: BILLING_MONTH
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load village demand summary');
      setInspectorDemandSummary(data);
      if (data.totalRecommendedRiceKg > 0) {
        setChallanRiceInput(String(Math.ceil(data.totalRecommendedRiceKg)));
      }
      if (data.totalRecommendedRagiKg > 0) {
        setChallanMode('RICE_AND_RAGI');
        setChallanRagiInput(String(Math.ceil(data.totalRecommendedRagiKg)));
      }
      notify('success', `Loaded Pre-Dispatch Demand for ${challanShopId} (${data.totalHouseholdsLocked} locked households).`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  // Phase 7: Public Transparency Wall, Member Split Portability, Welfare Radar, Emergency Relief & Farmer Millet Bridge
  const fetchPublicTransparencyWall = async (silent = false) => {
    if (!silent) setPublicWallLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/public/transparency-wall?month=${BILLING_MONTH}`);
      if (res.ok) {
        setIsOnline(true);
        const data = await res.json();
        setPublicWallData(data);
      }
    } catch {
      setIsOnline(false);
    } finally {
      if (!silent) setPublicWallLoading(false);
    }
  };

  const fetchMemberSplits = async (rc: string) => {
    try {
      const res = await fetch(
        `${API_BASE}/api/split-portability/list/${encodeURIComponent(rc)}?month=${BILLING_MONTH}`
      );
      if (res.ok) {
        const data = await res.json();
        setMemberSplits(data.splits || []);
      }
    } catch {}
  };

  const allocateMemberSplit = async () => {
    if (!profile) return;
    const homeShop = profile.shopId || shopIdInput || DEFAULT_SHOP_ID;
    const chosenMember = splitMemberName.trim() || profile.members[0]?.name || profile.headName;
    if (!chosenMember) {
      notify('error', 'Select or enter the migrating family member name.');
      return;
    }
    if (!splitTargetShopId || splitTargetShopId === homeShop) {
      notify('error', 'Select a destination Fair Price Shop different from your Home Shop.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/split-portability/allocate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rationCardNo: profile.rationCardNo,
          homeShopId: homeShop,
          targetShopId: splitTargetShopId,
          memberName: chosenMember,
          cardType: profile.cardType,
          memberCount: profile.members.length,
          billingMonth: BILLING_MONTH
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not allocate member split share');
      await fetchMemberSplits(profile.rationCardNo);
      await refreshMyBooking(profile.rationCardNo, homeShop);
      notify(
        'success',
        `Allocated ${data.split.rice_kg} kg Rice, ${data.split.ragi_kg} kg Ragi for ${data.split.member_name} at ${data.split.target_shop_id}.`
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const openSplitFaceVerification = (splitObj: any) => {
    setPendingFaceSplit(splitObj);
    setPendingFaceAction('SPLIT');
    setFaceModalOpen(true);
  };

  const submitWelfareFlag = async () => {
    if (!welfareCardNo.trim() || !welfareHeadName.trim()) {
      notify('error', 'Enter the vulnerable household Ration Card Number and Head of Family Name.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/welfare/flag`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: activeCitizenShopId,
          billingMonth: BILLING_MONTH,
          rationCardNo: welfareCardNo.trim().toUpperCase(),
          headName: welfareHeadName.trim(),
          cardType: welfareCardType,
          reason: welfareReason,
          reportedBy: welfareReportedBy.trim() || profile?.headName || 'Village Neighbor'
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit welfare protection flag');
      setWelfareCardNo('');
      setWelfareHeadName('');
      setWelfareReportedBy('');
      notify(
        'success',
        `Silent Hunger Protection Flag ${data.alert.alert_id} logged. Card protected from cancellation and routed for doorstep outreach.`
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchOwnerWelfareAlerts = async (shopOverride?: string) => {
    const sid = shopOverride || ownerShopId;
    try {
      const res = await fetch(`${API_BASE}/api/welfare/radar?shopId=${encodeURIComponent(sid)}`);
      if (res.ok) {
        const data = await res.json();
        setOwnerWelfareAlerts(data.alerts || []);
      }
    } catch {}
  };

  const updateWelfareAlert = async (
    alertId: string,
    status: 'VISIT_ASSIGNED' | 'ASSISTED',
    role: 'OWNER' | 'INSPECTOR'
  ) => {
    const note = (welfareNoteMap[alertId] || '').trim();
    setLoading(true);
    try {
      const payload: any = {
        alertId,
        status,
        volunteerNote: note || (status === 'VISIT_ASSIGNED' ? 'Doorstep welfare visit scheduled.' : 'Household assisted and ration ensured.')
      };
      if (role === 'INSPECTOR') {
        payload.inspectorPin = inspectorPin.trim();
      } else {
        payload.shopId = ownerShopId;
        payload.pin = ownerPin.trim();
        payload.biometricVerified = true;
      }
      const res = await fetch(`${API_BASE}/api/welfare/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update welfare outreach status');
      setWelfareNoteMap(prev => ({ ...prev, [alertId]: '' }));
      if (role === 'INSPECTOR') {
        await fetchInspectorOverview(inspectorPin, true);
      } else {
        await fetchOwnerWelfareAlerts(ownerShopId);
      }
      notify('success', `Welfare alert ${alertId} updated to ${status}.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleEmergencyReliefMode = async (enabled: boolean) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/inspector/emergency-toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inspectorPin: inspectorPin.trim(),
          shopId: emergencyTargetShop,
          enabled,
          title: emergencyTitleInput.trim() || 'Taluk Disaster Emergency Relief',
          kitsTotal: Number(emergencyKitsInput) || 100,
          kitDesc: emergencyKitDescInput.trim() || '10 kg Rice + 2 kg Dal + 1L Oil Relief Kit'
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update emergency relief mode');
      await fetchShopsList();
      await fetchInspectorOverview(inspectorPin, true);
      notify(
        enabled ? 'info' : 'success',
        enabled
          ? `Emergency Relief Mode ACTIVATED on ${data.affectedCount} shop(s). Announcement banners updated.`
          : `Emergency Relief Mode DEACTIVATED on ${data.affectedCount} shop(s). Regular distribution resumed.`
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const dispenseEmergencyReliefKit = async () => {
    if (!reliefBenId.trim() || !reliefBenName.trim()) {
      notify('error', 'Enter Beneficiary ID (Ration Card / Phone / Aadhaar Last-4) and Full Name.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/dispense-relief`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: ownerShopId,
          pin: ownerPin.trim(),
          biometricVerified: true,
          beneficiaryId: reliefBenId.trim().toUpperCase(),
          beneficiaryName: reliefBenName.trim(),
          billingMonth: BILLING_MONTH
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not dispense emergency relief kit');
      setLastReliefReceipt({ ...data.relief, txHashShort: data.txHashShort });
      if (data.session) setShopSession(data.session);
      setReliefBenId('');
      setReliefBenName('');
      await refreshQueueStatus(ownerShopId);
      playConfirmationChime();
      notify('success', `Emergency Relief Kit dispensed to ${data.relief.beneficiary_name} (SHA-256: ${data.txHashShort}).`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchShopFarmerOffers = async (shopOverride?: string) => {
    const sid = shopOverride || activeCitizenShopId || DEFAULT_SHOP_ID;
    try {
      const res = await fetch(
        `${API_BASE}/api/farmer/offers?shopId=${encodeURIComponent(sid)}&month=${BILLING_MONTH}`
      );
      if (res.ok) {
        const data = await res.json();
        setShopFarmerOffers(data.offers || []);
      }
    } catch {}
  };

  const submitFarmerMilletOffer = async () => {
    if (!farmerNameInput.trim() || !farmerVillageInput.trim() || Number(farmerQtyInput) <= 0) {
      notify('error', 'Enter Farmer Full Name, Village Name, and valid Harvest Quantity (kg).');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/farmer/offer-millet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: activeCitizenShopId,
          billingMonth: BILLING_MONTH,
          farmerName: farmerNameInput.trim(),
          villageName: farmerVillageInput.trim(),
          cropType: farmerCropType,
          quantityKg: Number(farmerQtyInput),
          mspRatePerKg: Number(farmerMspInput) || 42.9
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit local farmer harvest offer');
      setFarmerNameInput('');
      setFarmerVillageInput('');
      await fetchShopFarmerOffers(activeCitizenShopId);
      notify(
        'success',
        `Farmer offer ${data.offer.offer_id} (${data.offer.quantity_kg} kg ${data.offer.crop_type} at Rs ${data.offer.msp_rate_per_kg}/kg) listed for ${activeCitizenShopId}.`
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const procureLocalFarmerMillet = async (offerId: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/inspector/procure-local-millet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inspectorPin: inspectorPin.trim(),
          offerId
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not procure local millet harvest');
      await fetchShopsList();
      await fetchInspectorOverview(inspectorPin, true);
      notify(
        'success',
        `Procured ${data.offer.quantity_kg} kg local ${data.offer.crop_type} from ${data.offer.farmer_name} directly into ${data.offer.shop_id} stock.`
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const refreshMyBooking = async (rc: string, shopOverride?: string) => {
    const sid = shopOverride || activeCitizenShopId || DEFAULT_SHOP_ID;
    try {
      const res = await fetch(
        `${API_BASE}/api/queue/my-booking/${encodeURIComponent(rc)}?month=${BILLING_MONTH}&shopId=${encodeURIComponent(sid)}`
      );
      if (res.ok) {
        const data = await res.json();
        if (data.session) setShopSession(data.session);
        setBooking(data.booking);
        setMyFeedback(data.myFeedback || null);
        setMyGrievance(data.myGrievance || null);
        if (data.booking) {
          const remRice = Math.max(0, Number(data.booking.rice_kg || 0) - Number(data.booking.rice_dispensed_so_far || 0));
          const remRagi = Math.max(0, Number(data.booking.ragi_kg || 0) - Number(data.booking.ragi_dispensed_so_far || 0));
          setTripRiceKg(prev => (prev > 0 && prev <= remRice ? prev : remRice));
          setTripRagiKg(prev => (prev >= 0 && prev <= remRagi ? prev : remRagi));
          fetchPendingWitness(rc, sid);
        }
        fetchMyDemandPreference(rc, sid);
        fetchMemberSplits(rc);
        fetchShopFarmerOffers(sid);
        if (data.booking && data.booking.status === 'DISPENSED') {
          recordDispensedToPassbook(data.booking, data.session);
        }
      }
    } catch {}
  };

  // Phase 5 Inspector Actions: Create Challan QR, Verify SHA-256 Ledger Chain, Resolve Grievance
  const createGodownChallan = async () => {
    if (!challanLorryNo.trim()) {
      notify('error', 'Enter Dispatch Lorry Number.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/inspector/create-challan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inspectorPin: inspectorPin.trim(),
          shopId: challanShopId,
          billingMonth: BILLING_MONTH,
          lorryNumber: challanLorryNo.trim().toUpperCase(),
          commodityMode: challanMode,
          riceKg: Number(challanRiceInput) || 500,
          ragiKg: challanMode === 'RICE_ONLY' ? 0 : Number(challanRagiInput) || 150
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate Godown Challan');
      setGeneratedChallan(data);
      await fetchInspectorOverview(inspectorPin, true);
      notify('success', `Signed Godown Challan ${data.challan.challan_id} generated for ${challanShopId}.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const verifyLedgerIntegrity = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/inspector/verify-ledger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inspectorPin: inspectorPin.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Ledger verification failed');
      setLedgerVerifyResult(data);
      notify(
        data.intact ? 'success' : 'error',
        data.intact
          ? `SHA-256 Hash-Chain Intact: ${data.totalEntries} transaction(s) verified.`
          : `TAMPER ALERT: Hash chain broken at sequence #${data.brokenAtSeq}!`
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const resolveInspectorGrievance = async (ticketId: string) => {
    const resolutionNote = (inspectorResolveMap[ticketId] || '').trim();
    if (!resolutionNote) {
      notify('error', 'Enter an Inspector resolution note before resolving.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/inspector/grievances/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inspectorPin: inspectorPin.trim(),
          ticketId,
          resolutionNote
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to resolve ticket');
      setInspectorResolveMap(prev => ({ ...prev, [ticketId]: '' }));
      await fetchInspectorOverview(inspectorPin, true);
      notify('success', `Grievance ticket ${ticketId} marked RESOLVED.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchInspectorOverview = async (pinToUse: string, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/inspector/overview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inspectorPin: pinToUse.trim(), billingMonth: BILLING_MONTH })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Inspector authentication failed');
      setInspectorOverview(data);
      setInspectorUnlocked(true);
      if (!silent) notify('success', 'Taluk Food Inspector Dashboard unlocked.');
    } catch (e: any) {
      if (!silent) notify('error', e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const exportTalukAuditCsv = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/inspector/audit-ledger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inspectorPin: inspectorPin.trim(), billingMonth: BILLING_MONTH })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch Taluk audit ledger');
      const rows = data.bookings || [];
      if (rows.length === 0) {
        notify('info', 'No distribution records across Taluk shops yet.');
        return;
      }
      const header =
        'FPS_Code,Home_FPS_Code,Portability,Shop_Name,Village,Taluk,Token,Ration_Card,Card_Type,Head_Name,Members,Rice_KG,Ragi_KG,Rice_Dispensed,Ragi_Dispensed,Split_Trips,Slot,Status,Dealer_Verified,Proxy_Used,Collected_By,Last_Tx_Hash,Dispensed_At\n';
      const body = rows
        .map((r: any) =>
          [
            r.shop_id,
            r.home_shop_id || r.shop_id,
            r.is_portability ? 'YES' : 'NO',
            `"${r.shop_name || ''}"`,
            `"${r.village_name || ''}"`,
            `"${r.taluk_name || ''}"`,
            r.token_number,
            r.ration_card_no,
            r.card_type,
            `"${r.head_name || ''}"`,
            r.member_count,
            r.rice_kg,
            r.ragi_kg,
            r.rice_dispensed_so_far || 0,
            r.ragi_dispensed_so_far || 0,
            r.split_trips_count || 0,
            `${r.slot_start}-${r.slot_end}`,
            r.status,
            r.dealer_verified ? 'YES' : 'NO',
            r.is_proxy ? 'YES' : 'NO',
            `"${r.collected_by || ''}"`,
            r.last_tx_hash || '',
            r.dispensed_at || ''
          ].join(',')
        )
        .join('\n');

      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
        const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Karnataka_Taluk_Audit_${BILLING_MONTH}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        notify('success', 'Taluk Multi-Shop Audit CSV downloaded.');
      } else {
        await Share.share({ message: header + body, title: `Karnataka_Taluk_Audit_${BILLING_MONTH}.csv` });
      }
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const registerNewFairPriceShop = async () => {
    if (!regShopId.trim() || !regShopName.trim() || !regVillageName.trim() || regShopPin.trim().length < 4) {
      notify('error', 'Enter FPS Code, Shop Name, Village Name, and a 4+ digit Owner PIN.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/shops/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: regShopId.trim().toUpperCase(),
          shopName: regShopName.trim(),
          villageName: regVillageName.trim(),
          talukName: regTalukName.trim() || 'Bangarapet',
          ownerName: regOwnerName.trim() || 'FPS Licensed Dealer',
          pin: regShopPin.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not register shop');
      await fetchShopsList();
      const createdId = data.shop?.shop_id || regShopId.trim().toUpperCase();
      setOwnerShopId(createdId);
      setOwnerFpsCode(createdId);
      setFpsCodeInput(createdId);
      setOwnerPin(regShopPin.trim());
      setRegisterShopOpen(false);
      setRegShopId('');
      setRegShopName('');
      setRegVillageName('');
      setRegOwnerName('');
      setRegShopPin('');
      notify('success', `Fair Price Shop ${createdId} registered and selected for shift login.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  // Track C: Physical Ration Card OCR Quick-Fill (Web Lazy-Loaded Tesseract.js v5 from CDN)
  const scanPhysicalRationCardOcr = () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
      notify('info', 'Physical Ration Card OCR auto-fill is available on the web portal.');
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setOcrLoading(true);
      setOcrProgressText(t.ocrReadingText);
      try {
        const Tesseract = await loadTesseractCdn();
        const result = await Tesseract.recognize(file, 'eng', {
          logger: (m: any) => {
            if (m && typeof m.progress === 'number') {
              const pct = Math.round(m.progress * 100);
              setOcrProgressText(`${t.ocrReadingText} ${pct}%`);
            }
          }
        });

        const rawText = String(result?.data?.text || '');
        const upper = rawText.toUpperCase();
        const detected: string[] = [];

        // Extract 10 to 16-char Ration Card Number (preferring alphanumeric/digit runs with >= 6 digits)
        const cardMatches = upper.match(/\b[A-Z0-9]{10,16}\b/g) || [];
        const bestCard = cardMatches.find(tok => (tok.match(/\d/g) || []).length >= 6);
        if (bestCard) {
          setCardNoInput(bestCard);
          detected.push(`Card No: ${bestCard}`);
        }

        // Extract Card Category (AAY, BPL/PHH -> BPL, APL/NPHH -> APL)
        if (/\bAAY\b|ANTYODAYA/.test(upper)) {
          setCardTypeInput('AAY');
          detected.push('Category: AAY');
        } else if (/\bNPHH\b|\bAPL\b|NON[-\s]?PRIORITY/.test(upper)) {
          setCardTypeInput('APL');
          detected.push('Category: APL');
        } else if (/\bBPL\b|\bPHH\b|PRIORITY/.test(upper)) {
          setCardTypeInput('BPL');
          detected.push('Category: BPL');
        }

        // Extract Head of Family Name near Name / Head labels
        const nameMatch = rawText.match(/(?:Head\s+of\s+Family|Hof\s+Name|Card\s+Holder|Name)\s*[:\-]?\s*([A-Za-z][A-Za-z\s\.]{2,36})/i);
        if (nameMatch && nameMatch[1]) {
          const cleanName = nameMatch[1].split(/\r?\n/)[0].replace(/\s+/g, ' ').trim();
          if (cleanName.length >= 3) {
            setHeadNameInput(cleanName);
            detected.push(`Head: ${cleanName}`);
          }
        }

        if (detected.length > 0) {
          notify('success', `Auto-filled from card (${detected.join(', ')}). Please verify before saving.`);
        } else {
          notify('info', 'Could not clearly detect fields from the image. Please verify and enter details manually.');
        }
      } catch (err: any) {
        notify('info', err?.message || 'OCR unavailable (offline or blurry image). You can enter details manually.');
      } finally {
        setOcrLoading(false);
        setOcrProgressText('');
      }
    };
    input.click();
  };

  // Automatic live polling (10s standard, 30s in Rural 2G/3G Lite Mode)
  useEffect(() => {
    const intervalMs = liteMode ? 30000 : 10000;
    const timer = setInterval(() => {
      if (pageRef.current === 'PUBLIC') return;
      if (pageRef.current === 'INSPECTOR') {
        if (inspectorUnlockedRef.current) {
          fetchInspectorOverview(inspectorPinRef.current, true);
        }
        return;
      }
      refreshQueueStatus(activeShopIdRef.current);
      if (pageRef.current === 'CITIZEN' && profileRcRef.current) {
        refreshMyBooking(profileRcRef.current, activeShopIdRef.current);
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [liteMode]);

  // Stop any active animation loop & Web MediaStream tracks cleanly
  const stopLivenessLoop = () => {
    try {
      if (livenessRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(livenessRafRef.current);
        livenessRafRef.current = null;
      }
    } catch {}
  };

  const stopWebCameraStream = () => {
    stopLivenessLoop();
    try {
      if (webStreamRef.current) {
        webStreamRef.current.getTracks().forEach(track => track.stop());
        webStreamRef.current = null;
      }
      if (webVideoRef.current) {
        webVideoRef.current.srcObject = null;
      }
    } catch {}
    setWebCamReady(false);
  };

  const retryFaceVerification = () => {
    stopWebCameraStream();
    setLivenessRetryNonce(n => n + 1);
  };

  // Real On-Device MediaPipe Face Detection + Active Blink / Head-Turn Liveness (Fail-Closed)
  useEffect(() => {
    if (!faceModalOpen) {
      stopWebCameraStream();
      resetLivenessState(livenessTrackerRef.current);
      setLivenessProgress(0);
      setLivenessReady(false);
      setLivenessStatus('LOADING_MODEL');
      setLivenessOvalColor('#dc2626');
      setLivenessErrorCode(null);
      setCapturedLiveSelfie(null);
      return;
    }

    let cancelled = false;
    livenessTrackerRef.current = createLivenessState();
    setLivenessProgress(0);
    setLivenessReady(false);
    setLivenessStatus('LOADING_MODEL');
    setLivenessOvalColor('#0277bd');
    setLivenessErrorCode(null);
    setCapturedLiveSelfie(null);
    setWebCamReady(false);

    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setLivenessStatus('ERROR');
      setLivenessOvalColor('#dc2626');
      setLivenessProgress(0);
      setLivenessReady(false);
      setLivenessErrorCode('unsupported');
      return () => {
        cancelled = true;
        stopWebCameraStream();
      };
    }

    const startRealFaceLiveness = async () => {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
      } catch {
        if (!cancelled) {
          setWebCamReady(false);
          setLivenessStatus('ERROR');
          setLivenessOvalColor('#dc2626');
          setLivenessProgress(0);
          setLivenessReady(false);
          setLivenessErrorCode('camera_denied');
        }
        return;
      }

      if (cancelled) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      webStreamRef.current = stream;
      if (webVideoRef.current) {
        webVideoRef.current.muted = true;
        webVideoRef.current.srcObject = stream;
        const playPromise = webVideoRef.current.play?.();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {});
        }
      }
      setWebCamReady(true);

      let landmarker: any;
      try {
        landmarker = await getFaceLandmarker();
      } catch {
        if (!cancelled) {
          setLivenessStatus('ERROR');
          setLivenessOvalColor('#dc2626');
          setLivenessProgress(0);
          setLivenessReady(false);
          setLivenessErrorCode('model_failed');
        }
        return;
      }

      if (cancelled) return;
      setLivenessStatus('NO_FACE');
      setLivenessOvalColor('#dc2626');
      setLivenessProgress(0);

      const analyzeLoop = () => {
        if (cancelled) return;
        const videoEl = webVideoRef.current as HTMLVideoElement | null;
        if (videoEl && webStreamRef.current && videoEl.srcObject !== webStreamRef.current) {
          videoEl.muted = true;
          videoEl.srcObject = webStreamRef.current;
          const p = videoEl.play?.();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }

        if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
          try {
            const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
            const frame = analyzeVideoFrame(landmarker, videoEl, livenessTrackerRef.current, nowMs);
            if (frame) {
              setLivenessStatus(frame.status);
              setLivenessProgress(frame.progress);
              setLivenessOvalColor(frame.ovalColor);

              if (frame.livenessPassed) {
                const liveSnapshot = captureLiveSelfieFromVideo(videoEl);
                if (liveSnapshot) {
                  setCapturedLiveSelfie(liveSnapshot);
                  setLivenessReady(true);
                  livenessRafRef.current = null;
                  return;
                }
                // Fail-closed: if live snapshot could not be captured, reset and continue
                resetLivenessState(livenessTrackerRef.current);
                setLivenessStatus('NO_FACE');
                setLivenessOvalColor('#dc2626');
                setLivenessProgress(0);
                setLivenessReady(false);
              } else {
                setLivenessReady(false);
              }
            }
          } catch {
            if (!cancelled) {
              resetLivenessState(livenessTrackerRef.current);
              setLivenessStatus('ERROR');
              setLivenessOvalColor('#dc2626');
              setLivenessProgress(0);
              setLivenessReady(false);
              setLivenessErrorCode('model_failed');
            }
            livenessRafRef.current = null;
            return;
          }
        }

        livenessRafRef.current = requestAnimationFrame(analyzeLoop);
      };

      livenessRafRef.current = requestAnimationFrame(analyzeLoop);
    };

    startRealFaceLiveness();

    return () => {
      cancelled = true;
      stopWebCameraStream();
    };
  }, [faceModalOpen, livenessRetryNonce]);

  // Ensure <video> element attaches active MediaStream even if RN-Web Modal portal mounts a tick later
  useEffect(() => {
    if (Platform.OS !== 'web' || !faceModalOpen || !webCamReady) return;
    if (webVideoRef.current && webStreamRef.current && webVideoRef.current.srcObject !== webStreamRef.current) {
      webVideoRef.current.muted = true;
      webVideoRef.current.srcObject = webStreamRef.current;
      const playPromise = webVideoRef.current.play?.();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    }
  }, [faceModalOpen, webCamReady]);

  // Shared Cross-Device Photo Capture / Upload (240x240 JPEG compression on web, expo-image-picker on native)
  const pickCompressedPhoto = async (useCamera: boolean, onPicked: (dataUrl: string) => void) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      if (useCamera) input.setAttribute('capture', 'user');
      input.onchange = async (e: any) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await compressWebImageFile(file);
          onPicked(dataUrl);
        } catch (err: any) {
          notify('error', err.message || 'Could not process selected photo.');
        }
      };
      input.click();
      return;
    }

    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          notify('error', 'Camera permission is required to take a profile photo.');
          return;
        }
      }
      const result = useCamera
        ? await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.35, base64: true })
        : await ImagePicker.launchImageLibraryAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.35, base64: true });

      if (!result.canceled && result.assets?.[0]?.base64) {
        const mime = result.assets[0].mimeType || 'image/jpeg';
        onPicked(`data:${mime};base64,${result.assets[0].base64}`);
      }
    } catch (err: any) {
      notify('error', err.message || 'Could not pick photo.');
    }
  };

  const pickHeadPhoto = (useCamera: boolean) => {
    pickCompressedPhoto(useCamera, dataUrl => {
      setHeadPhotoInput(dataUrl);
      notify('success', 'Photo captured and optimized for your Smart Ration Card.');
    });
  };

  const pickNewMemberPhoto = (useCamera: boolean) => {
    pickCompressedPhoto(useCamera, dataUrl => {
      setNewMemberPhoto(dataUrl);
      notify('success', 'Member portrait captured and optimized.');
    });
  };

  const updateExistingMemberPhoto = (memberId: string, useCamera: boolean) => {
    pickCompressedPhoto(useCamera, dataUrl => {
      setMembersInput(prev => prev.map(m => (m.id === memberId ? { ...m, photo: dataUrl } : m)));
      notify('success', 'Member portrait updated.');
    });
  };

  const pickProxyPhoto = (useCamera: boolean) => {
    pickCompressedPhoto(useCamera, dataUrl => {
      setProxyPhotoInput(dataUrl);
      notify('success', 'Proxy helper portrait captured and optimized.');
    });
  };

  const addFamilyMember = () => {
    if (!newMemberName.trim()) {
      notify('error', 'Enter family member full name.');
      return;
    }
    const cleanId = newMemberId.trim();
    const hashed = cleanId ? hashIdentifierLocally(cleanId) : hashIdentifierLocally(newMemberName + Date.now());
    const hint = cleanId.length >= 4 ? `ID-XXXX-${cleanId.slice(-4)}` : 'ID-VERIFIED';
    setMembersInput([
      ...membersInput,
      {
        id: `mem-${Date.now()}`,
        name: newMemberName.trim(),
        idHash: hashed,
        idHint: hint,
        photo: newMemberPhoto
      }
    ]);
    setNewMemberName('');
    setNewMemberId('');
    setNewMemberPhoto(null);
    setBanner(null);
  };

  const saveProfilePermanently = async () => {
    const cleanCard = cardNoInput.trim().toUpperCase();
    if (!cleanCard || !headNameInput.trim()) {
      notify('error', 'Enter Ration Card Number and Head of Family Name.');
      return;
    }
    const finalMembers: FamilyMember[] =
      membersInput.length > 0
        ? membersInput
        : [
            {
              id: `mem-${Date.now()}`,
              name: headNameInput.trim(),
              idHash: hashIdentifierLocally(cleanCard),
              idHint: 'HEAD-ID',
              photo: headPhotoInput
            }
          ];

    const saved: SavedProfile = {
      shopId: shopIdInput || DEFAULT_SHOP_ID,
      rationCardNo: cleanCard,
      cardType: cardTypeInput,
      headName: headNameInput.trim(),
      headPhoto: headPhotoInput,
      members: finalMembers,
      savedAt: new Date().toISOString()
    };

    await AsyncStorage.setItem(KEYS.PROFILE, JSON.stringify(saved));
    setProfile(saved);
    setMembersInput(finalMembers);
    setSelectedMemberId(finalMembers[0].id);
    setEditingProfile(false);

    // Sync updated photo to existing monthly booking if present
    if (headPhotoInput) {
      fetch(`${API_BASE}/api/queue/update-photo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId: saved.shopId, rationCardNo: cleanCard, billingMonth: BILLING_MONTH, headPhoto: headPhotoInput })
      }).catch(() => {});
    }

    notify('success', 'Smart Ration Card profile saved permanently on this device.');
    await refreshQueueStatus(saved.shopId);
    await refreshMyBooking(cleanCard, saved.shopId);
  };

  const backupProfileToDriveFile = async () => {
    if (!profile) return;
    const jsonStr = JSON.stringify(
      { app: 'KarnatakaSmartPDS', version: 3, profile, lastBooking: booking, passbook },
      null,
      2
    );
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Karnataka_Smart_PDS_${profile.rationCardNo}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify('success', 'Backup JSON (with photo & passbook) downloaded. Save it in your Google Drive.');
    } else {
      await Share.share({ message: jsonStr, title: `Karnataka_Smart_PDS_${profile.rationCardNo}.json` });
    }
  };

  const restoreProfileFromWebFile = () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const restored: SavedProfile = parsed.profile || parsed;
        if (!restored.rationCardNo || !restored.headName) throw new Error('Invalid backup file');
        await AsyncStorage.setItem(KEYS.PROFILE, JSON.stringify(restored));
        if (Array.isArray(parsed.passbook)) {
          setPassbook(parsed.passbook);
          await AsyncStorage.setItem(KEYS.PASSBOOK, JSON.stringify(parsed.passbook));
        }
        const restoredShopId = restored.shopId || DEFAULT_SHOP_ID;
        setProfile({ ...restored, shopId: restoredShopId });
        setShopIdInput(restoredShopId);
        setCardNoInput(restored.rationCardNo);
        setCardTypeInput(restored.cardType);
        setHeadNameInput(restored.headName);
        setHeadPhotoInput(restored.headPhoto || null);
        setMembersInput(restored.members || []);
        setSelectedMemberId(restored.members?.[0]?.id || '');
        setEditingProfile(false);
        await refreshQueueStatus(restoredShopId);
        await refreshMyBooking(restored.rationCardNo, restoredShopId);
        notify('success', `Restored Smart Ration Card & Passbook for ${restored.headName}.`);
      } catch {
        notify('error', 'Could not parse backup JSON file.');
      }
    };
    input.click();
  };

  const bookAutoQueueSlot = async (targetShopOverride?: string): Promise<any | null> => {
    if (!profile) return null;
    setLoading(true);
    try {
      const homeShop = profile.shopId || shopIdInput || DEFAULT_SHOP_ID;
      const sid = targetShopOverride || activeCitizenShopId;
      const res = await fetch(`${API_BASE}/api/queue/book`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: sid,
          homeShopId: homeShop,
          rationCardNo: profile.rationCardNo,
          cardType: profile.cardType,
          headName: profile.headName,
          headPhoto: profile.headPhoto || null,
          memberCount: profile.members.length,
          billingMonth: BILLING_MONTH
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Booking failed');
      setBooking(data.booking);
      if (data.session) setShopSession(data.session);
      const remRice = Math.max(0, Number(data.booking.rice_kg || 0) - Number(data.booking.rice_dispensed_so_far || 0));
      const remRagi = Math.max(0, Number(data.booking.ragi_kg || 0) - Number(data.booking.ragi_dispensed_so_far || 0));
      setTripRiceKg(remRice);
      setTripRagiKg(remRagi);
      await refreshQueueStatus(sid);
      notify(
        'success',
        data.booking.is_portability
          ? `ONORC Portability Slot confirmed at ${sid}: Token #${data.booking.token_number} (${data.booking.slot_start} - ${data.booking.slot_end})`
          : `Slot confirmed: Token #${data.booking.token_number} (${data.booking.slot_start} - ${data.booking.slot_end})`
      );
      return data.booking;
    } catch (e: any) {
      notify('error', e.message);
      return null;
    } finally {
      setLoading(false);
    }
  };

  const switchPortabilityShop = async (targetShopId: string) => {
    const homeShop = profile?.shopId || shopIdInput || DEFAULT_SHOP_ID;
    setPortabilityPickerOpen(false);
    if (targetShopId === homeShop) {
      setPortabilityShopId(null);
      setQrToken('');
      await refreshQueueStatus(homeShop);
      if (profile?.rationCardNo) await refreshMyBooking(profile.rationCardNo, homeShop);
      notify('info', `Switched back to your Home Fair Price Shop (${homeShop}).`);
      return;
    }
    setPortabilityShopId(targetShopId);
    setQrToken('');
    await refreshQueueStatus(targetShopId);
    if (profile?.rationCardNo) {
      await bookAutoQueueSlot(targetShopId);
    }
  };

  const rescheduleMySlot = async () => {
    if (!profile || !booking) return;
    setLoading(true);
    try {
      const sid = profile.shopId || shopIdInput || DEFAULT_SHOP_ID;
      const res = await fetch(`${API_BASE}/api/queue/reschedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: sid,
          rationCardNo: profile.rationCardNo,
          billingMonth: BILLING_MONTH
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not reschedule slot');
      setBooking(data.booking);
      if (data.session) setShopSession(data.session);
      setQrToken('');
      setQrExpiresAt('');
      await refreshQueueStatus(sid);
      notify(
        'success',
        `Slot pushed back to Token #${data.booking.token_number} (${data.booking.slot_start} - ${data.booking.slot_end}).`
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const submitTransparencyFeedback = async (ratingType: 'EXACT_WEIGHT' | 'LESS_WEIGHT' | 'EXTRA_MONEY') => {
    if (!profile) return;
    setSubmittingFeedback(true);
    try {
      const sid = activeCitizenShopId;
      const res = await fetch(`${API_BASE}/api/feedback/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: sid,
          rationCardNo: profile.rationCardNo,
          billingMonth: BILLING_MONTH,
          ratingType,
          note: ratingType !== 'EXACT_WEIGHT' ? feedbackNote.trim() || undefined : undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit verification');
      setMyFeedback(data.feedback);
      if (data.ticket) setMyGrievance(data.ticket);
      setFeedbackNote('');
      if (data.transparencySummary) setTransparencySummary(data.transparencySummary);
      notify(
        'success',
        data.ticket
          ? `Audit recorded & Grievance Ticket ${data.ticket.ticket_id} opened (48h SLA).`
          : t.auditRecorded
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const bookNeighborElderSlot = async () => {
    if (!elderCardNo.trim() || !elderName.trim()) {
      notify('error', 'Enter neighbor or elder ration card number and name.');
      return;
    }
    setLoading(true);
    try {
      const sid = activeCitizenShopId;
      const res = await fetch(`${API_BASE}/api/queue/book`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: sid,
          rationCardNo: elderCardNo.trim().toUpperCase(),
          cardType: elderType,
          headName: elderName.trim(),
          memberCount: 1,
          billingMonth: BILLING_MONTH
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Booking failed');
      setElderResult(data.booking);
      await refreshQueueStatus(sid);
      notify('success', `Assigned Token #${data.booking.token_number} (${data.booking.slot_start} - ${data.booking.slot_end}) to ${elderName}.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const openFaceLivenessModal = () => {
    if (isProxyMode && !proxyNameInput.trim()) {
      notify('error', 'Enter the Authorized Proxy Helper full name before verifying face.');
      return;
    }
    setPendingFaceSplit(null);
    setPendingFaceAction('QR');
    setFaceModalOpen(true);
  };

  const completeFaceAndIssueQR = async () => {
    // Strict fail-closed guard: never proceed without real MediaPipe liveness + live selfie capture
    if (!livenessReady || !capturedLiveSelfie) {
      return;
    }
    const verifiedLiveSelfie = capturedLiveSelfie;
    const action = pendingFaceAction;
    stopWebCameraStream();
    setFaceModalOpen(false);
    if (!profile) return;

    if (action === 'AUDIO') {
      await issueAudioTokenForKeypad(verifiedLiveSelfie);
      return;
    }

    if (action === 'HAMLET') {
      await joinHamletGroup(verifiedLiveSelfie);
      return;
    }

    // If authenticating a Member-Level Split Portability share
    if (action === 'SPLIT' && pendingFaceSplit) {
      const splitTarget = pendingFaceSplit;
      setPendingFaceSplit(null);
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE}/api/auth/issue-split-qr`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            splitId: splitTarget.split_id,
            rationCardNo: profile.rationCardNo,
            livenessPassed: true,
            liveSelfie: verifiedLiveSelfie,
            livenessMethod: 'MEDIAPIPE_BLINK_LIVENESS'
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to generate Member Split QR pass');
        setSplitQrToken(data.qrString);
        setSplitQrExpiresAt(data.expiresAt);
        setSplitQrMeta(data.split);
        notify(
          'success',
          `Face verified! 24h Member Split QR Pass issued for ${splitTarget.member_name} at ${splitTarget.target_shop_id}.`
        );
      } catch (e: any) {
        notify('error', e.message);
      } finally {
        setLoading(false);
      }
      return;
    }

    const member = profile.members.find(m => m.id === selectedMemberId) || profile.members[0];
    setLoading(true);
    try {
      const sid = activeCitizenShopId;
      const res = await fetch(`${API_BASE}/api/auth/issue-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: sid,
          rationCardNo: profile.rationCardNo,
          memberName: member.name,
          idHash: member.idHash,
          collectorPhoto: member.photo || profile.headPhoto || null,
          isProxy: isProxyMode,
          proxyName: isProxyMode ? proxyNameInput.trim() : undefined,
          proxyPhoto: isProxyMode ? proxyPhotoInput : undefined,
          requestedRiceKg: splitTripEnabled ? tripRiceKg : undefined,
          requestedRagiKg: splitTripEnabled ? tripRagiKg : undefined,
          billingMonth: BILLING_MONTH,
          livenessPassed: true,
          liveSelfie: verifiedLiveSelfie,
          livenessMethod: 'MEDIAPIPE_BLINK_LIVENESS'
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate QR pass');
      setQrToken(data.qrString);
      setQrExpiresAt(data.expiresAt);
      if (data.booking) setBooking(data.booking);
      const tripLabel = data.isPartial
        ? ` (Partial Trip: ${data.tripQuota?.rice || 0} kg Rice, ${data.tripQuota?.ragi || 0} kg Ragi)`
        : '';
      notify(
        'success',
        isProxyMode
          ? `Face verified for ${member.name}. Authorized Proxy QR pass issued for ${proxyNameInput.trim()}${tripLabel}.`
          : `Face verified for ${member.name}. 24-hour QR pass generated${tripLabel}.`
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  // Downloadable 900x520 Digital Smart Ration Card PNG Export (Web Canvas)
  const downloadSmartRationCardPng = async () => {
    if (!profile) return;
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
      notify('info', 'Smart Ration Card PNG download is available on the web portal.');
      return;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 520;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas rendering context unavailable.');

      const theme = CARD_THEMES[profile.cardType];
      const quota = previewQuota();

      const drawRoundedRect = (x: number, y: number, w: number, h: number, r: number) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      };

      // Outer background
      ctx.fillStyle = '#f2f5f3';
      ctx.fillRect(0, 0, 900, 520);

      // Card container with rounded corners
      ctx.save();
      drawRoundedRect(14, 14, 872, 492, 22);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.clip();

      // Themed header bar
      ctx.fillStyle = theme.primary;
      ctx.fillRect(14, 14, 872, 114);

      // Header text
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('KARNATAKA SMART PDS', 44, 62);

      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('Government of Karnataka  •  Digital Smart Ration Card', 44, 92);

      // Header category pill (top right)
      drawRoundedRect(746, 42, 112, 46, 23);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(profile.cardType, 802, 73);
      ctx.textAlign = 'left';

      // Portrait frame on left
      const px = 44;
      const py = 158;
      const pw = 196;
      const ph = 196;

      ctx.save();
      drawRoundedRect(px, py, pw, ph, 18);
      ctx.fillStyle = '#f1f5f9';
      ctx.fill();
      ctx.clip();

      let photoDrawn = false;
      if (profile.headPhoto) {
        try {
          const img: HTMLImageElement = await new Promise((resolve, reject) => {
            const imageEl = new (window as any).Image();
            imageEl.crossOrigin = 'anonymous';
            imageEl.onload = () => resolve(imageEl);
            imageEl.onerror = () => reject(new Error('Image load failed'));
            imageEl.src = profile.headPhoto;
          });
          const minDim = Math.min(img.width, img.height);
          const sx = (img.width - minDim) / 2;
          const sy = (img.height - minDim) / 2;
          ctx.drawImage(img, sx, sy, minDim, minDim, px, py, pw, ph);
          photoDrawn = true;
        } catch {}
      }

      if (!photoDrawn) {
        // Minimal clean silhouette placeholder
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(px + pw / 2, py + 76, 36, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px + pw / 2, py + 196, 68, Math.PI, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Portrait border
      drawRoundedRect(px, py, pw, ph, 18);
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // Right-hand citizen details
      const tx = 272;
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('HEAD OF FAMILY', tx, 178);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const displayName = profile.headName.length > 26 ? `${profile.headName.slice(0, 25)}...` : profile.headName;
      ctx.fillText(displayName, tx, 218);

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('RATION CARD NUMBER', tx, 256);

      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 26px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillText(profile.rationCardNo, tx, 290);

      // Category label badge
      ctx.font = 'bold 15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const catText = theme.labelEn;
      const catW = Math.min(370, Math.ceil(ctx.measureText(catText).width) + 28);
      drawRoundedRect(tx, 314, catW, 38, 19);
      ctx.fillStyle = theme.soft;
      ctx.fill();
      ctx.fillStyle = theme.primary;
      ctx.fillText(catText, tx + 14, 339);

      // Member count badge
      const memText = `${profile.members.length} ${profile.members.length === 1 ? 'Member' : 'Members'}`;
      const memW = Math.ceil(ctx.measureText(memText).width) + 28;
      const memX = tx + catW + 12;
      drawRoundedRect(memX, 314, memW, 38, 19);
      ctx.fillStyle = '#f1f5f9';
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillText(memText, memX + 14, 339);

      // Monthly Ration Quota Banner
      drawRoundedRect(44, 384, 812, 74, 14);
      ctx.fillStyle = theme.soft;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = theme.primary;
      ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('MONTHLY RATION ENTITLEMENT', 66, 415);
      ctx.fillStyle = '#475569';
      ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(`Billing Cycle: ${BILLING_MONTH}`, 66, 439);

      ctx.fillStyle = theme.primary;
      ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${quota.rice} kg Rice   |   ${quota.ragi} kg Ragi`, 834, 431);
      ctx.textAlign = 'left';

      // Footer strip
      ctx.fillStyle = '#64748b';
      ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('Official Digital Smart Ration Card  •  Zero-Queue PDS', 44, 487);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('ration.bhoomishakti.in', 856, 487);
      ctx.textAlign = 'left';

      ctx.restore();

      // Outer border stroke
      drawRoundedRect(14, 14, 872, 492, 22);
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 4;
      ctx.stroke();

      const safeCardNo = profile.rationCardNo.replace(/[^A-Za-z0-9_-]/g, '_');
      const pngUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `Smart_Ration_Card_${safeCardNo}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      notify('success', `Downloaded Smart_Ration_Card_${safeCardNo}.png`);
    } catch (err: any) {
      notify('error', err.message || 'Could not export Smart Ration Card PNG.');
    }
  };

  // Owner Actions (Phase 5: Geo-Fenced Biometric Unlock, Challan Acceptance, Grievances, Closing Cert)
  const fetchOwnerGrievances = async (shopOverride?: string, pinOverride?: string) => {
    const sid = shopOverride || ownerShopId;
    const pinVal = (pinOverride || ownerPin).trim();
    try {
      const res = await fetch(`${API_BASE}/api/dealer/grievances`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId: sid, pin: pinVal, biometricVerified: true, billingMonth: BILLING_MONTH })
      });
      if (res.ok) {
        const data = await res.json();
        setOwnerGrievances(data.grievances || []);
      }
    } catch {}
  };

  const unlockOwnerPortal = async () => {
    if (!ownerPin.trim()) {
      notify('error', 'Enter your Owner Security PIN.');
      return;
    }
    setLoading(true);
    try {
      const bio = await performDeviceBiometricCheck();
      if (!bio.ok) {
        notify('error', 'Biometric verification failed or was cancelled.');
        setLoading(false);
        return;
      }

      // Non-blocking 4-second GPS lookup for Geo-Fenced Shift Proof
      const coords = await getBrowserGeoCoords();

      const res = await fetch(`${API_BASE}/api/owner/authenticate-shift`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: ownerShopId,
          pin: ownerPin.trim(),
          biometricVerified: true,
          lat: coords?.lat,
          lng: coords?.lng
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed');

      setOwnerUnlocked(true);
      setOwnerBioMethod(bio.method);
      setOwnerFpsCode(data.owner?.fpsCode || ownerShopId);
      setFpsCodeInput(data.owner?.fpsCode || ownerShopId);
      if (data.session) {
        setShopSession(data.session);
        if (data.session.shop_name) setShopNameInput(data.session.shop_name);
        if (data.session.shop_lat != null) setOwnerShopLat(String(data.session.shop_lat));
        if (data.session.shop_lng != null) setOwnerShopLng(String(data.session.shop_lng));
      }
      await refreshQueueStatus(ownerShopId);
      await fetchOwnerGrievances(ownerShopId, ownerPin.trim());
      await fetchOwnerWelfareAlerts(ownerShopId);
      const geoMsg =
        data.geoStatus === 'ON_SITE'
          ? `GPS On-Site (${data.distanceMeters}m)`
          : data.geoStatus === 'OFF_SITE'
            ? `GPS Off-Site (${data.distanceMeters}m away)`
            : 'GPS Unverified';
      notify('success', `Owner Shift Unlocked (${bio.method} • ${geoMsg}). Counter is authorized.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const captureCurrentShopGps = async () => {
    const coords = await getBrowserGeoCoords();
    if (!coords) {
      notify('info', 'Could not read device GPS. Allow location permission or enter coordinates manually.');
      return;
    }
    setOwnerShopLat(String(coords.lat));
    setOwnerShopLng(String(coords.lng));
    notify('success', `Captured Shop GPS (${coords.lat}, ${coords.lng}). Save settings to apply.`);
  };

  const saveOwnerSecuritySettings = async () => {
    const curPin = settingsCurrentPin.trim() || ownerPin.trim();
    const nextPin = settingsNewPin.trim();
    const confPin = settingsConfirmPin.trim();

    if (!curPin) {
      notify('error', 'Enter your current Owner Security PIN to save changes.');
      return;
    }
    if (nextPin && nextPin.length < 4) {
      notify('error', 'New Security PIN must be at least 4 digits.');
      return;
    }
    if (nextPin && nextPin !== confPin) {
      notify('error', 'New Security PIN and confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/owner/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: ownerShopId,
          currentPin: curPin,
          newPin: nextPin || undefined,
          shopName: shopNameInput.trim() || undefined,
          fpsCode: fpsCodeInput.trim() || undefined,
          shopLat: ownerShopLat.trim() || undefined,
          shopLng: ownerShopLng.trim() || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update settings');

      if (nextPin) setOwnerPin(nextPin);
      if (data.owner?.fpsCode) setOwnerFpsCode(data.owner.fpsCode);
      if (data.session) setShopSession(data.session);
      setSettingsCurrentPin('');
      setSettingsNewPin('');
      setSettingsConfirmPin('');
      await fetchShopsList();
      await refreshQueueStatus(ownerShopId);
      notify('success', nextPin ? 'Shop details, GPS, and new Security PIN saved.' : 'Shop details and GPS updated.');
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const acceptGodownChallan = async () => {
    if (!challanQrPaste.trim()) {
      notify('error', 'Paste the signed Godown Dispatch Challan QR payload.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/accept-challan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: ownerShopId,
          pin: ownerPin.trim(),
          biometricVerified: true,
          challanQrString: challanQrPaste.trim(),
          receivedRiceKg: challanRecvRice.trim() || undefined,
          receivedRagiKg: challanRecvRagi.trim() || undefined,
          shortageNote: challanShortageNote.trim() || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Challan verification failed');
      if (data.session) setShopSession(data.session);
      setChallanQrPaste('');
      setChallanRecvRice('');
      setChallanRecvRagi('');
      setChallanShortageNote('');
      setChallanAcceptOpen(false);
      await fetchShopsList();
      await refreshQueueStatus(ownerShopId);
      notify(
        data.flaggedShortage ? 'info' : 'success',
        data.flaggedShortage
          ? `Challan ${data.challan.challan_id} accepted with SHORT-DELIVERY flag logged for Inspector review.`
          : `Godown Challan ${data.challan.challan_id} verified & accepted. Stock updated automatically.`
      );
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const respondToGrievance = async (ticketId: string) => {
    const reply = (ownerReplyMap[ticketId] || '').trim();
    if (!reply) {
      notify('error', 'Enter your explanation / response before submitting.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/grievances/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: ownerShopId,
          pin: ownerPin.trim(),
          biometricVerified: true,
          ticketId,
          dealerResponse: reply
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit response');
      setOwnerReplyMap(prev => ({ ...prev, [ticketId]: '' }));
      await fetchOwnerGrievances();
      notify('success', `Dealer response recorded on Ticket ${ticketId}.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const generateClosingCertificate = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/closing-certificate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: ownerShopId,
          pin: ownerPin.trim(),
          biometricVerified: true,
          billingMonth: BILLING_MONTH
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate closing certificate');
      setClosingCertData(data);
      setClosingCertModalOpen(true);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const downloadClosingCertificate = () => {
    if (!closingCertData || Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') return;
    const jsonStr = JSON.stringify(closingCertData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Closing_Certificate_${ownerShopId}_${BILLING_MONTH}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', `Downloaded signed Carry-Forward Certificate (${closingCertData.certificate.certificateId}).`);
  };

  const broadcastStockArrival = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/open-queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: ownerShopId,
          pin: ownerPin.trim(),
          biometricVerified: true,
          distDate,
          startTime,
          endTime,
          commodityMode: commodityModeInput,
          riceStockKg: Number(riceStockInput) || 500,
          ragiStockKg: commodityModeInput === 'RICE_ONLY' ? 0 : Number(ragiStockInput) || 150,
          billingMonth: BILLING_MONTH
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to open queue');
      setShopSession(data.session);
      setWaShareMsg(data.whatsappMessage);
      await refreshQueueStatus(ownerShopId);
      notify('success', 'Stock arrival alert published and Auto-Queue opened for citizens.');
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const announceScanSuccess = (receipt: any) => {
    playConfirmationChime();
    Speech.stop();
    const hasRagi = Number(receipt.ragiKg || 0) > 0;
    const recipient = receipt.isProxy && receipt.proxyName ? receipt.proxyName : receipt.collectedBy;
    const voiceMsg =
      lang === 'kn'
        ? hasRagi
          ? `ಪಡಿತರ ದೃಢೀಕರಿಸಲಾಗಿದೆ. ${recipient} ಅವರಿಗೆ ${receipt.riceKg} ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ${receipt.ragiKg} ಕೆಜಿ ರಾಗಿ ನೀಡಲಾಗಿದೆ.`
          : `ಪಡಿತರ ದೃಢೀಕರಿಸಲಾಗಿದೆ. ${recipient} ಅವರಿಗೆ ${receipt.riceKg} ಕೆಜಿ ಅಕ್ಕಿ ನೀಡಲಾಗಿದೆ.`
        : hasRagi
          ? `Ration verified for ${recipient}. ${receipt.riceKg} kg rice and ${receipt.ragiKg} kg ragi confirmed.`
          : `Ration verified for ${recipient}. ${receipt.riceKg} kg rice confirmed.`;
    setTimeout(() => {
      Speech.speak(voiceMsg, { language: lang === 'kn' ? 'kn-IN' : 'en-IN', rate: 0.95 });
    }, 320);
  };

  const processScannedQr = async (rawQr: string) => {
    setLoading(true);
    const trimmed = rawQr.trim();
    try {
      // Detect Grama-Mitra Master Hamlet Bundle QR automatically
      let preParsed: any = null;
      try {
        preParsed = JSON.parse(trimmed);
      } catch {}

      if (preParsed?.payload?.t === 'HAMLET_BUNDLE') {
        const bRes = await fetch(`${API_BASE}/api/dealer/scan-bundle-qr`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shopId: ownerShopId, pin: ownerPin.trim(), biometricVerified: true, qrString: trimmed })
        });
        const bData = await bRes.json();
        if (!bRes.ok) throw new Error(bData.error || 'Hamlet Bundle QR verification failed');
        setScannedBundleResult(bData);
        setBundleVerifyModalOpen(true);
        setManualQrPaste('');
        await refreshQueueStatus(ownerShopId);
        playConfirmationChime();
        notify(
          'success',
          `Hamlet Bundle Verified (${bData.bundle.hamlet_name}): ${bData.items.length} households • ${bData.totalRiceKg} kg Rice, ${bData.totalRagiKg} kg Ragi`
        );
        return;
      }

      const res = await fetch(`${API_BASE}/api/dealer/scan-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId: ownerShopId, pin: ownerPin.trim(), biometricVerified: true, qrString: trimmed })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification failed');

      setScaleManualKg('');
      setScalePhotoPreview(null);
      setScaleMatchMsg(null);
      setLastScannedReceipt({ ...data.receipt, mode: 'ONLINE VERIFIED' });
      setScanVerifyModalOpen(true);
      setManualQrPaste('');
      await refreshQueueStatus(ownerShopId);
      announceScanSuccess(data.receipt);
      notify('success', `Verified Online: Token #${data.receipt.tokenNumber} (${data.receipt.collectedBy})`);
    } catch (e: any) {
      if (e.message && e.message.toLowerCase().includes('fetch') && cachedPubKeyRaw) {
        try {
          const parsed = JSON.parse(trimmed);
          const msgBytes = new TextEncoder().encode(JSON.stringify(parsed.payload));
          const sigBytes = base64ToUint8Array(parsed.sig);
          const pubBytes = base64ToUint8Array(cachedPubKeyRaw);
          const valid = nacl.sign.detached.verify(msgBytes, sigBytes, pubBytes);

          if (!valid) throw new Error('Offline cryptographic signature invalid.');
          if (parsed.payload.shop && String(parsed.payload.shop).toUpperCase() !== ownerShopId) {
            throw new Error(`Wrong Fair Price Shop: QR pass is for ${parsed.payload.shop}, not ${ownerShopId}.`);
          }
          if (Date.now() > Number(parsed.payload.exp)) throw new Error('24-hour QR pass expired.');
          const dedupToken = parsed.payload.nonce
            ? `${ownerShopId}:nonce:${parsed.payload.nonce}`
            : `${ownerShopId}:${parsed.payload.rc}`;
          if (offlineDispensed.includes(dedupToken)) {
            throw new Error('Duplicate offline scan blocked.');
          }

          const cachedEntry = queueList.find(q => q.ration_card_no === parsed.payload.rc);
          const isMemberSplitOffline = parsed.payload.t === 'MEMBER_SPLIT';
          const isProxyOffline = Boolean(parsed.payload.px || cachedEntry?.is_proxy);
          const proxyNameOffline = parsed.payload.px || cachedEntry?.proxy_name || null;
          const beneficiaryPhotoOffline = cachedEntry?.collector_photo || cachedEntry?.head_photo || null;
          const offlineReceipt = {
            receiptId: `OFFLINE-${isMemberSplitOffline ? 'SPLIT' : parsed.payload.tok}-${Date.now().toString().slice(-4)}`,
            rationCardNo: parsed.payload.rc,
            cardType: isMemberSplitOffline ? 'SPLIT' : parsed.payload.ct,
            beneficiaryName: parsed.payload.mem,
            collectedBy: isMemberSplitOffline
              ? `${parsed.payload.mem} (Member Split)`
              : isProxyOffline && proxyNameOffline
                ? `${parsed.payload.mem} (Proxy: ${proxyNameOffline})`
                : parsed.payload.mem,
            isProxy: isProxyOffline,
            isMemberSplit: isMemberSplitOffline,
            homeShopId: parsed.payload.hshop || cachedEntry?.home_shop_id || ownerShopId,
            isPortability: isMemberSplitOffline || Boolean(parsed.payload.port || cachedEntry?.is_portability),
            isPartial: Boolean(parsed.payload.part),
            proxyName: proxyNameOffline,
            photo: beneficiaryPhotoOffline,
            beneficiaryPhoto: beneficiaryPhotoOffline,
            proxyPhoto: isProxyOffline ? (cachedEntry?.proxy_photo || null) : null,
            tokenNumber: isMemberSplitOffline ? 'SPLIT' : parsed.payload.tok,
            slotTime: isMemberSplitOffline ? 'Member Split Portability' : parsed.payload.slot,
            riceKg: parsed.payload.q.rice,
            ragiKg: parsed.payload.q.ragi,
            mode: 'OFFLINE VERIFIED (QUEUED FOR SYNC)'
          };

          const nextScans = [...offlineScans, { qrString: trimmed, dispensedAt: new Date().toISOString() }];
          const nextDisp = [...offlineDispensed, dedupToken];
          setOfflineScans(nextScans);
          setOfflineDispensed(nextDisp);
          await AsyncStorage.setItem(KEYS.OFFLINE_SCANS, JSON.stringify(nextScans));
          await AsyncStorage.setItem(KEYS.OFFLINE_DISPENSED, JSON.stringify(nextDisp));

          setLastScannedReceipt(offlineReceipt);
          setScanVerifyModalOpen(true);
          setManualQrPaste('');
          announceScanSuccess(offlineReceipt);
          notify('success', `Verified Offline: Token #${offlineReceipt.tokenNumber} saved for auto-sync.`);
        } catch (offErr: any) {
          notify('error', offErr.message);
        }
      } else {
        notify('error', e.message);
      }
    } finally {
      setLoading(false);
      scanLockRef.current = false;
    }
  };

  const syncOfflineRecords = async () => {
    if (offlineScans.length === 0) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/sync-offline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId: ownerShopId, pin: ownerPin.trim(), biometricVerified: true, records: offlineScans })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      setOfflineScans([]);
      await AsyncStorage.setItem(KEYS.OFFLINE_SCANS, JSON.stringify([]));
      await refreshQueueStatus(ownerShopId);
      notify('success', `Synced ${data.synced} offline delivery record(s) to cloud.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const exportLedgerCsv = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/dealer/ledger?month=${BILLING_MONTH}&shopId=${encodeURIComponent(ownerShopId)}`);
      const data = await res.json();
      const rows = data.bookings || [];
      if (rows.length === 0) {
        notify('info', 'No distribution records available to export.');
        return;
      }
      const header =
        'Token,Ration_Card,Card_Type,Portability,Head_Name,Members,Rice_KG,Ragi_KG,Rice_Dispensed,Ragi_Dispensed,Split_Trips,Slot,Status,Collected_By,Last_Tx_Hash,Dispensed_At\n';
      const body = rows
        .map((r: any) =>
          [
            r.token_number,
            r.ration_card_no,
            r.card_type,
            r.is_portability ? 'YES' : 'NO',
            `"${r.head_name}"`,
            r.member_count,
            r.rice_kg,
            r.ragi_kg,
            r.rice_dispensed_so_far || 0,
            r.ragi_dispensed_so_far || 0,
            r.split_trips_count || 0,
            `${r.slot_start}-${r.slot_end}`,
            r.status,
            `"${r.collected_by || ''}"`,
            r.last_tx_hash || '',
            r.dispensed_at || ''
          ].join(',')
        )
        .join('\n');

      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
        const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Karnataka_PDS_Ledger_${BILLING_MONTH}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        notify('success', 'Daily distribution ledger CSV downloaded.');
      } else {
        await Share.share({ message: header + body, title: `Karnataka_PDS_Ledger_${BILLING_MONTH}.csv` });
      }
    } catch (e: any) {
      notify('error', e.message);
    }
  };

  const activeCommodityMode: 'RICE_AND_RAGI' | 'RICE_ONLY' =
    shopSession?.commodity_mode === 'RICE_ONLY' ? 'RICE_ONLY' : 'RICE_AND_RAGI';

  const previewQuota = () => {
    const count = Math.max(1, (profile ? profile.members.length : membersInput.length) || 1);
    const ct = profile ? profile.cardType : cardTypeInput;
    if (activeCommodityMode === 'RICE_ONLY') {
      if (ct === 'AAY') return { rice: 35, ragi: 0 };
      if (ct === 'APL') return { rice: count > 1 ? 10 : 5, ragi: 0 };
      return { rice: count * 5, ragi: 0 };
    }
    if (ct === 'AAY') return { rice: 25, ragi: 10 };
    if (ct === 'APL') return { rice: count > 1 ? 8 : 4, ragi: count > 1 ? 2 : 1 };
    return { rice: count * 4, ragi: count * 1 };
  };

  const qPreview = previewQuota();
  const activeTheme = CARD_THEMES[profile?.cardType || cardTypeInput];
  const selectedMember = profile?.members.find(m => m.id === selectedMemberId) || profile?.members[0] || null;
  const activeAllotment = booking
    ? { rice: Number(booking.rice_kg || 0), ragi: Number(booking.ragi_kg || 0) }
    : qPreview;
  const remainingRiceBalance = booking
    ? Math.max(0, Number(booking.rice_kg || 0) - Number(booking.rice_dispensed_so_far || 0))
    : qPreview.rice;
  const remainingRagiBalance = booking
    ? Math.max(0, Number(booking.ragi_kg || 0) - Number(booking.ragi_dispensed_so_far || 0))
    : qPreview.ragi;
  const todayTripQuota = splitTripEnabled
    ? {
        rice: Math.min(remainingRiceBalance, Math.max(0, tripRiceKg)),
        ragi: Math.min(remainingRagiBalance, Math.max(0, tripRagiKg))
      }
    : { rice: remainingRiceBalance, ragi: remainingRagiBalance };

  const getStockColor = (remaining: number, total: number) => {
    if (total <= 0) return '#64748b';
    const ratio = remaining / total;
    if (ratio > 0.4) return '#1b5e20';
    if (ratio >= 0.15) return '#d97706';
    return '#c62828';
  };

  const getQuotaFormulaText = () => {
    const ct = profile?.cardType || cardTypeInput;
    const count = Math.max(1, (profile ? profile.members.length : membersInput.length) || 1);
    if (activeCommodityMode === 'RICE_ONLY') {
      if (ct === 'AAY') {
        return lang === 'kn'
          ? 'AAY (ಅಕ್ಕಿ ಮಾತ್ರ): ಪ್ರತಿ ಕುಟುಂಬಕ್ಕೆ 35 ಕೆಜಿ ಅಕ್ಕಿ, 0 ಕೆಜಿ ರಾಗಿ'
          : 'AAY (Rice Only): Fixed 35 kg Rice per household, 0 kg Ragi';
      }
      if (ct === 'APL') {
        return lang === 'kn'
          ? `APL (ಅಕ್ಕಿ ಮಾತ್ರ): ${count > 1 ? 'ಬಹು-ಸದಸ್ಯ ಕುಟುಂಬ — 10 ಕೆಜಿ ಅಕ್ಕಿ' : 'ಏಕ-ಸದಸ್ಯ — 5 ಕೆಜಿ ಅಕ್ಕಿ'}, 0 ಕೆಜಿ ರಾಗಿ`
          : `APL (Rice Only): ${count > 1 ? 'Multi-member — 10 kg Rice' : 'Single member — 5 kg Rice'}, 0 kg Ragi`;
      }
      return lang === 'kn'
        ? `BPL (ಅಕ್ಕಿ ಮಾತ್ರ): ${count} ಸದಸ್ಯರು × 5 ಕೆಜಿ = ${count * 5} ಕೆಜಿ ಅಕ್ಕಿ, 0 ಕೆಜಿ ರಾಗಿ`
        : `BPL (Rice Only): ${count} member(s) × 5 kg = ${count * 5} kg Rice, 0 kg Ragi`;
    }

    if (ct === 'AAY') {
      return lang === 'kn'
        ? 'AAY (ಅಕ್ಕಿ + ರಾಗಿ): ಪ್ರತಿ ಕುಟುಂಬಕ್ಕೆ 25 ಕೆಜಿ ಅಕ್ಕಿ + 10 ಕೆಜಿ ರಾಗಿ'
        : 'AAY (Rice + Ragi): Fixed 25 kg Rice + 10 kg Ragi per household';
    }
    if (ct === 'APL') {
      return lang === 'kn'
        ? `APL (ಅಕ್ಕಿ + ರಾಗಿ): ${count > 1 ? '8 ಕೆಜಿ ಅಕ್ಕಿ + 2 ಕೆಜಿ ರಾಗಿ' : '4 ಕೆಜಿ ಅಕ್ಕಿ + 1 ಕೆಜಿ ರಾಗಿ'}`
        : `APL (Rice + Ragi): ${count > 1 ? '8 kg Rice + 2 kg Ragi (multi-member)' : '4 kg Rice + 1 kg Ragi (single member)'}`;
    }
    return lang === 'kn'
      ? `BPL (ಅಕ್ಕಿ + ರಾಗಿ): ${count} × 4 ಕೆಜಿ ಅಕ್ಕಿ (${count * 4} ಕೆಜಿ) + ${count} × 1 ಕೆಜಿ ರಾಗಿ (${count} ಕೆಜಿ)`
      : `BPL (Rice + Ragi): ${count} × 4 kg Rice (${count * 4} kg) + ${count} × 1 kg Ragi (${count} kg)`;
  };

  // Voice-First Kannada / English Assistant
  const speakAssistant = (msgEn: string, msgKn: string) => {
    const out = lang === 'kn' ? msgKn : msgEn;
    setVoiceFeedbackMsg(out);
    Speech.stop();
    Speech.speak(out, { language: lang === 'kn' ? 'kn-IN' : 'en-IN', rate: 0.95 });
  };

  const handleVoiceCommand = async (rawTranscript: string) => {
    const text = rawTranscript.toLowerCase().trim();
    const isBookCmd = /(book|slot|ಸ್ಲಾಟ್|ಬುಕ್)/i.test(text);
    const isQuotaCmd = /(quota|rice|ragi|ಅಕ್ಕಿ|ರಾಗಿ|ಕೋಟಾ)/i.test(text);
    const isStockCmd = /(stock|queue|token|status|ಸರಕು|ಟೋಕನ್|ಸಾಲು)/i.test(text);

    if (isBookCmd) {
      if (!profile) {
        speakAssistant(
          'Please save your household profile first before booking a slot.',
          'ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡುವ ಮೊದಲು ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕುಟುಂಬದ ವಿವರವನ್ನು ಉಳಿಸಿ.'
        );
        return;
      }
      if (booking) {
        speakAssistant(
          `Your slot is already booked. Token number ${booking.token_number}, from ${booking.slot_start} to ${booking.slot_end}.`,
          `ನಿಮ್ಮ ಸ್ಲಾಟ್ ಈಗಾಗಲೇ ಬುಕ್ ಆಗಿದೆ. ಟೋಕನ್ ಸಂಖ್ಯೆ ${booking.token_number}, ಸಮಯ ${booking.slot_start} ರಿಂದ ${booking.slot_end}.`
        );
        return;
      }
      const created = await bookAutoQueueSlot();
      if (created) {
        speakAssistant(
          `Slot booked successfully. Your token number is ${created.token_number}, from ${created.slot_start} to ${created.slot_end}.`,
          `ಸ್ಲಾಟ್ ಯಶಸ್ವಿಯಾಗಿ ಬುಕ್ ಆಗಿದೆ. ನಿಮ್ಮ ಟೋಕನ್ ಸಂಖ್ಯೆ ${created.token_number}, ಸಮಯ ${created.slot_start} ರಿಂದ ${created.slot_end}.`
        );
      }
      return;
    }

    if (isQuotaCmd) {
      const q = activeAllotment;
      if (q.ragi > 0) {
        speakAssistant(
          `Your monthly entitlement is ${q.rice} kilograms of rice and ${q.ragi} kilograms of ragi. Both rice and ragi are allotted this month.`,
          `ನಿಮ್ಮ ಮಾಸಿಕ ಕೋಟಾ ${q.rice} ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ${q.ragi} ಕೆಜಿ ರಾಗಿ. ಈ ತಿಂಗಳು ಅಕ್ಕಿ ಮತ್ತು ರಾಗಿ ಎರಡೂ ಹಂಚಿಕೆಯಾಗಿವೆ.`
        );
      } else {
        speakAssistant(
          `Your monthly entitlement is ${q.rice} kilograms of rice. Ragi is not allotted this month.`,
          `ನಿಮ್ಮ ಮಾಸಿಕ ಕೋಟಾ ${q.rice} ಕೆಜಿ ಅಕ್ಕಿ. ಈ ತಿಂಗಳು ರಾಗಿ ಹಂಚಿಕೆಯಾಗಿಲ್ಲ.`
        );
      }
      return;
    }

    if (isStockCmd) {
      const serving = Number(shopSession?.current_serving_token || 0);
      const riceRem = Math.round(Number(shopSession?.rice_stock_remaining_kg ?? 0));
      const ragiRem = Math.round(Number(shopSession?.ragi_stock_remaining_kg ?? 0));
      if (activeCommodityMode === 'RICE_AND_RAGI') {
        speakAssistant(
          `Currently serving token ${serving} out of ${totalBooked}. Remaining stock is ${riceRem} kg rice and ${ragiRem} kg ragi.`,
          `ಪ್ರಸ್ತುತ ${totalBooked} ರಲ್ಲಿ ಟೋಕನ್ ${serving} ವಿತರಿಸಲಾಗುತ್ತಿದೆ. ಉಳಿದ ದಾಸ್ತಾನು ${riceRem} ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ${ragiRem} ಕೆಜಿ ರಾಗಿ.`
        );
      } else {
        speakAssistant(
          `Currently serving token ${serving} out of ${totalBooked}. Remaining stock is ${riceRem} kg rice. Rice only mode is active.`,
          `ಪ್ರಸ್ತುತ ${totalBooked} ರಲ್ಲಿ ಟೋಕನ್ ${serving} ವಿತರಿಸಲಾಗುತ್ತಿದೆ. ಉಳಿದ ದಾಸ್ತಾನು ${riceRem} ಕೆಜಿ ಅಕ್ಕಿ. ಅಕ್ಕಿ ಮಾತ್ರ ವಿತರಣೆ ಚಾಲನೆಯಲ್ಲಿದೆ.`
        );
      }
      return;
    }

    speakAssistant(
      `Heard "${rawTranscript}". You can say Book slot, Quota, or Stock status.`,
      `"${rawTranscript}" ಕೇಳಿಸಿತು. ನೀವು ಸ್ಲಾಟ್ ಬುಕ್, ಕೋಟಾ, ಅಥವಾ ಸರಕು ಎಂದು ಹೇಳಬಹುದು.`
    );
  };

  const toggleVoiceAssistant = () => {
    if (voiceListening && speechRecRef.current) {
      try { speechRecRef.current.stop(); } catch {}
      setVoiceListening(false);
      return;
    }

    const SpeechRec =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (!SpeechRec) {
      // Graceful fallback voice summary when SpeechRecognition is unsupported
      const serving = Number(shopSession?.current_serving_token || 0);
      const riceRem = Math.round(Number(shopSession?.rice_stock_remaining_kg ?? 0));
      const q = activeAllotment;
      speakAssistant(
        `Your quota is ${q.rice} kg rice and ${q.ragi} kg ragi. Shop is serving token ${serving} of ${totalBooked} with ${riceRem} kg rice remaining.`,
        `ನಿಮ್ಮ ಕೋಟಾ ${q.rice} ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ${q.ragi} ಕೆಜಿ ರಾಗಿ. ಅಂಗಡಿಯಲ್ಲಿ ಟೋಕನ್ ${serving} ವಿತರಣೆ ನಡೆಯುತ್ತಿದೆ ಮತ್ತು ${riceRem} ಕೆಜಿ ಅಕ್ಕಿ ಉಳಿದಿದೆ.`
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = lang === 'kn' ? 'kn-IN' : 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      speechRecRef.current = rec;

      rec.onstart = () => {
        setVoiceListening(true);
        setVoiceFeedbackMsg(t.voiceListeningText);
      };
      rec.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || '';
        setVoiceListening(false);
        if (transcript) handleVoiceCommand(transcript);
      };
      rec.onerror = () => {
        setVoiceListening(false);
        const q = activeAllotment;
        speakAssistant(
          `Your quota is ${q.rice} kg rice and ${q.ragi} kg ragi. Currently serving token ${shopSession?.current_serving_token || 0}.`,
          `ನಿಮ್ಮ ಕೋಟಾ ${q.rice} ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ${q.ragi} ಕೆಜಿ ರಾಗಿ. ಪ್ರಸ್ತುತ ಟೋಕನ್ ${shopSession?.current_serving_token || 0} ನಡೆಯುತ್ತಿದೆ.`
        );
      };
      rec.onend = () => {
        setVoiceListening(false);
      };
      rec.start();
    } catch {
      setVoiceListening(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Adaptive Top Navigation Bar (Compact on Phones, Full Navigation on Tablet/Desktop) */}
      <View style={[styles.header, !isDesktop && styles.headerCompact]}>
        <View style={[styles.headerInner, isDesktop && { flexWrap: 'wrap' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: isDesktop ? 220 : 120 }}>
            <MaterialCommunityIcons name="shield-check" size={isDesktop ? 28 : 24} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, !isDesktop && { fontSize: 15 }]} numberOfLines={1}>
                {showRoleSelector
                  ? t.appTitle
                  : page === 'OWNER'
                    ? isDesktop ? t.ownerHeader : t.ownerPortalLink
                    : page === 'INSPECTOR'
                      ? isDesktop ? t.inspectorHeader : t.inspectorPortalLink
                      : page === 'PUBLIC'
                        ? isDesktop ? t.publicWallHeader : t.publicWallLink
                        : t.appTitle}
              </Text>
              {isDesktop && <Text style={styles.subtitle} numberOfLines={1}>{t.appSub}</Text>}
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {isDesktop && !showRoleSelector && (
              <>
                <TouchableOpacity
                  style={[styles.navPill, page === 'CITIZEN' && styles.navPillActive]}
                  onPress={() => navigateTo('CITIZEN')}
                >
                  <Ionicons name="people-outline" size={14} color={page === 'CITIZEN' ? '#1b5e20' : '#fff'} />
                  <Text style={[styles.navPillText, page === 'CITIZEN' && { color: '#1b5e20' }]}>{t.citizenPortalLink}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.navPill, page === 'OWNER' && styles.navPillActive]}
                  onPress={() => navigateTo('OWNER')}
                >
                  <Ionicons name="storefront-outline" size={14} color={page === 'OWNER' ? '#1b5e20' : '#fff'} />
                  <Text style={[styles.navPillText, page === 'OWNER' && { color: '#1b5e20' }]}>{t.ownerPortalLink}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.navPill, page === 'INSPECTOR' && styles.navPillActive]}
                  onPress={() => navigateTo('INSPECTOR')}
                >
                  <Ionicons name="analytics-outline" size={14} color={page === 'INSPECTOR' ? '#1b5e20' : '#fff'} />
                  <Text style={[styles.navPillText, page === 'INSPECTOR' && { color: '#1b5e20' }]}>{t.inspectorPortalLink}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.navPill, page === 'PUBLIC' && styles.navPillActive]}
                  onPress={() => navigateTo('PUBLIC')}
                >
                  <Ionicons name="globe-outline" size={14} color={page === 'PUBLIC' ? '#1b5e20' : '#fff'} />
                  <Text style={[styles.navPillText, page === 'PUBLIC' && { color: '#1b5e20' }]}>{t.publicWallLink}</Text>
                </TouchableOpacity>
              </>
            )}

            {/* Live Connectivity Pill */}
            <View style={[styles.connPill, isOnline ? styles.connOnline : styles.connOffline]}>
              <View style={[styles.connDot, { backgroundColor: isOnline ? '#4ade80' : '#fbbf24' }]} />
              <Text style={styles.connPillText}>
                {isOnline ? (isDesktop ? t.onlineStatus : '') : t.offlineStatus}
              </Text>
            </View>

            {/* Rural 2G/3G Lite Mode Toggle */}
            <TouchableOpacity
              style={[styles.litePill, liteMode && styles.litePillActive]}
              onPress={toggleLiteMode}
              accessibilityLabel={t.liteModeLabel}
            >
              <Ionicons name="cellular-outline" size={13} color={liteMode ? '#1b5e20' : '#fff'} />
              <Text style={[styles.litePillText, liteMode && { color: '#1b5e20' }]}>
                {liteMode ? t.liteModeActive : t.liteModeLabel}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.langBtn} onPress={() => setLang(lang === 'kn' ? 'en' : 'kn')}>
              <Text style={styles.langText}>{lang === 'kn' ? 'EN' : 'ಕನ್ನಡ'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Smart Device App Install Banner (Web Only, Auto-Hidden in Standalone / Native) */}
      {Platform.OS === 'web' && !installBannerDismissed && (showInstallBanner || isIosSafariInstallHint) && (
        <View style={styles.installBanner}>
          <View style={styles.installBannerInner}>
            <Ionicons name="phone-portrait-outline" size={18} color="#1b5e20" />
            <Text style={styles.installBannerText}>
              {showInstallBanner ? t.installBannerTitle : t.iosInstallTip}
            </Text>
            {showInstallBanner && (
              <TouchableOpacity style={styles.installActionBtn} onPress={triggerPwaInstall}>
                <Ionicons name="download-outline" size={14} color="#fff" />
                <Text style={styles.installActionText}>{t.installBtn}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => setInstallBannerDismissed(true)}
              style={{ padding: 4 }}
              accessibilityLabel="Dismiss install prompt"
            >
              <Ionicons name="close" size={18} color="#475569" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      <ScrollView contentContainerStyle={[styles.body, !isDesktop && !showRoleSelector && { paddingBottom: 136 }]}>
        {banner && (
          <View style={[styles.banner, banner.type === 'error' ? styles.bannerErr : banner.type === 'success' ? styles.bannerOk : styles.bannerInfo]}>
            <Ionicons
              name={banner.type === 'error' ? 'alert-circle' : banner.type === 'success' ? 'checkmark-circle' : 'information-circle'}
              size={20}
              color={banner.type === 'error' ? '#b71c1c' : banner.type === 'success' ? '#1b5e20' : '#01579b'}
            />
            <Text style={styles.bannerText}>{banner.text}</Text>
          </View>
        )}

        {loading && <ActivityIndicator size="large" color="#1b5e20" style={{ marginBottom: 12 }} />}

        {/* First-Launch Role Selector (Shown once on fresh device without explicit URL hash) */}
        {showRoleSelector ? (
          <View style={styles.roleSelectorWrap}>
            <View style={styles.roleHeroBox}>
              <MaterialCommunityIcons name="shield-check" size={44} color="#1b5e20" />
              <Text style={styles.roleHeroTitle}>{t.roleSelectTitle}</Text>
              <Text style={styles.roleHeroSub}>{t.roleSelectSub}</Text>
            </View>

            <View style={styles.roleGrid}>
              <TouchableOpacity
                style={[styles.roleCard, { borderColor: '#2e7d32' }]}
                onPress={() => selectFirstLaunchRole('CITIZEN')}
              >
                <View style={[styles.roleIconCircle, { backgroundColor: '#dcfce7' }]}>
                  <Ionicons name="people-outline" size={28} color="#1b5e20" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.roleCardTitle}>{t.roleCitizenTitle}</Text>
                  <Text style={styles.roleCardDesc}>{t.roleCitizenDesc}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#1b5e20" />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.roleCard, { borderColor: '#0284c7' }]}
                onPress={() => selectFirstLaunchRole('OWNER')}
              >
                <View style={[styles.roleIconCircle, { backgroundColor: '#e0f2fe' }]}>
                  <Ionicons name="storefront-outline" size={28} color="#0277bd" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.roleCardTitle}>{t.roleOwnerTitle}</Text>
                  <Text style={styles.roleCardDesc}>{t.roleOwnerDesc}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#0277bd" />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.roleCard, { borderColor: '#1e40af' }]}
                onPress={() => selectFirstLaunchRole('INSPECTOR')}
              >
                <View style={[styles.roleIconCircle, { backgroundColor: '#dbeafe' }]}>
                  <Ionicons name="analytics-outline" size={28} color="#1e40af" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.roleCardTitle}>{t.roleInspectorTitle}</Text>
                  <Text style={styles.roleCardDesc}>{t.roleInspectorDesc}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#1e40af" />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.roleCard, { borderColor: '#15803d' }]}
                onPress={() => selectFirstLaunchRole('PUBLIC')}
              >
                <View style={[styles.roleIconCircle, { backgroundColor: '#dcfce7' }]}>
                  <Ionicons name="globe-outline" size={28} color="#15803d" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.roleCardTitle}>{t.rolePublicTitle}</Text>
                  <Text style={styles.roleCardDesc}>{t.rolePublicDesc}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#15803d" />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
        <>

        {/* Live Shop Session Status Bar + Stock Meter + Transparency Score */}
        {page !== 'INSPECTOR' && page !== 'PUBLIC' && shopSession && (() => {
          const riceTot = Number(shopSession.rice_stock_total_kg || 500);
          const riceRem = Math.max(0, Number(shopSession.rice_stock_remaining_kg ?? riceTot));
          const ricePct = riceTot > 0 ? Math.min(100, Math.round((riceRem / riceTot) * 100)) : 0;
          const riceColor = getStockColor(riceRem, riceTot);

          const ragiTot = Number(shopSession.ragi_stock_total_kg || 0);
          const ragiRem = Math.max(0, Number(shopSession.ragi_stock_remaining_kg ?? ragiTot));
          const ragiPct = ragiTot > 0 ? Math.min(100, Math.round((ragiRem / ragiTot) * 100)) : 0;
          const ragiColor = getStockColor(ragiRem, ragiTot);

          return (
            <View style={styles.alertCard}>
              <View style={[styles.rowBetween, { flexWrap: 'wrap' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="notifications-outline" size={18} color="#e65100" />
                  <Text style={styles.alertTitle}>{t.stockAlertTitle}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {transparencySummary && (
                    <View style={styles.transparencyBadge}>
                      <Ionicons name="shield-checkmark-outline" size={13} color="#1b5e20" />
                      <Text style={styles.transparencyBadgeText}>
                        {t.transparencyScoreLabel}: {transparencySummary.scorePercent}%
                        {transparencySummary.totalRatings > 0 ? ` (${transparencySummary.totalRatings})` : ''}
                      </Text>
                    </View>
                  )}
                  <View style={styles.liveBadge}>
                    <Text style={styles.liveBadgeText}>Serving Token #{shopSession.current_serving_token || 0} / {totalBooked}</Text>
                  </View>
                </View>
              </View>

              <Text style={styles.alertBody}>{lang === 'kn' ? shopSession.announcement_kn : shopSession.announcement_en}</Text>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6, alignItems: 'center' }}>
                {shopSession.shop_name ? <Text style={styles.alertMeta}>{shopSession.shop_name}</Text> : null}
                <Text style={styles.alertMeta}>Date: {shopSession.dist_date} ({shopSession.start_time} - {shopSession.end_time})</Text>
                <Text style={styles.alertMeta}>
                  Dealer Shift: {shopSession.shift_verified_by ? `Verified (${shopSession.shift_verified_by})` : 'Pending Owner Biometric'}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name="radio-outline" size={13} color="#1b5e20" />
                  <Text style={[styles.alertMeta, { color: '#1b5e20' }]}>
                    {liteMode ? t.liteModeActive : t.liveAutoRefresh}
                  </Text>
                </View>
              </View>

              {/* Phase 5: Godown-Verified Stock, Geo-Verified Shop & Get Directions Pills */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, alignItems: 'center' }}>
                {Number(shopSession.stock_verified_by_godown || 0) === 1 && (
                  <View style={styles.trustPillGreen}>
                    <Ionicons name="checkmark-done-circle" size={13} color="#1b5e20" />
                    <Text style={styles.trustPillGreenText}>
                      {t.godownVerifiedBadge}
                      {shopSession.last_challan_id ? ` (${shopSession.last_challan_id})` : ''}
                    </Text>
                  </View>
                )}
                {shopSession.shift_geo_status === 'ON_SITE' && (
                  <View style={styles.trustPillGreen}>
                    <Ionicons name="location" size={13} color="#1b5e20" />
                    <Text style={styles.trustPillGreenText}>{t.gpsVerifiedBadge}</Text>
                  </View>
                )}
                {shopSession.shift_geo_status === 'OFF_SITE' && page === 'OWNER' && (
                  <View style={styles.anomalyBadge}>
                    <Ionicons name="warning" size={13} color="#b71c1c" />
                    <Text style={styles.anomalyBadgeText}>
                      Off-Site Flagged ({shopSession.shift_distance_m ?? '?'}m)
                    </Text>
                  </View>
                )}
                {shopSession.shop_lat != null && shopSession.shop_lng != null && (
                  <TouchableOpacity
                    style={styles.directionsPill}
                    onPress={() => {
                      const mapUrl = `https://www.google.com/maps/search/?api=1&query=${shopSession.shop_lat},${shopSession.shop_lng}`;
                      openExternalUrl(mapUrl);
                    }}
                  >
                    <Ionicons name="navigate-outline" size={13} color="#01579b" />
                    <Text style={styles.directionsPillText}>{t.getDirectionsBtn}</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Color-Coded Live Stock Meter */}
              <View style={styles.stockMeterCard}>
                <View style={[styles.rowBetween, { marginBottom: 6, flexWrap: 'wrap' }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <MaterialCommunityIcons name="scale-balance" size={15} color="#334155" />
                    <Text style={styles.stockMeterHeading}>{t.liveStockTitle}</Text>
                    {Number(shopSession.local_ragi_sourced_kg || 0) > 0 && (
                      <View style={styles.localRagiPill}>
                        <Ionicons name="leaf-outline" size={12} color="#1b5e20" />
                        <Text style={styles.localRagiPillText}>
                          {t.localTalukRagiBadge}: {Math.round(Number(shopSession.local_ragi_sourced_kg))} kg
                        </Text>
                      </View>
                    )}
                  </View>
                  <View style={styles.modeTag}>
                    <Text style={styles.modeTagText}>
                      {activeCommodityMode === 'RICE_ONLY' ? t.riceOnlyLabel : t.riceAndRagiLabel}
                    </Text>
                  </View>
                </View>

                <View style={styles.stockRow}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.stockItemLabel}>Rice</Text>
                      <Text style={[styles.stockItemVal, { color: riceColor }]}>
                        {Math.round(riceRem)} / {Math.round(riceTot)} kg ({ricePct}%)
                      </Text>
                    </View>
                    <View style={styles.stockBarTrack}>
                      <View style={[styles.stockBarFill, { width: `${ricePct}%`, backgroundColor: riceColor }]} />
                    </View>
                  </View>

                  <View style={{ flex: 1 }}>
                    {activeCommodityMode === 'RICE_AND_RAGI' && ragiTot > 0 ? (
                      <>
                        <View style={styles.rowBetween}>
                          <Text style={styles.stockItemLabel}>Ragi</Text>
                          <Text style={[styles.stockItemVal, { color: ragiColor }]}>
                            {Math.round(ragiRem)} / {Math.round(ragiTot)} kg ({ragiPct}%)
                          </Text>
                        </View>
                        <View style={styles.stockBarTrack}>
                          <View style={[styles.stockBarFill, { width: `${ragiPct}%`, backgroundColor: ragiColor }]} />
                        </View>
                      </>
                    ) : (
                      <View style={styles.ragiOffPill}>
                        <Ionicons name="information-circle-outline" size={14} color="#64748b" />
                        <Text style={styles.ragiOffText}>Ragi: 0 kg — {t.ragiNotAllotted}</Text>
                      </View>
                    )}
                  </View>
                </View>
              </View>
            </View>
          );
        })()}

        {/* PAGE 1: CITIZEN PORTAL (Simplified 3-Tab Rural UI once profile is saved) */}
        {page === 'CITIZEN' ? (
          editingProfile || !profile ? (
            <View style={{ maxWidth: 680, width: '100%', alignSelf: 'center' }}>
              <View style={styles.card}>
                  <View style={styles.cardHeaderRow}>
                    <Ionicons name="person-add-outline" size={20} color="#1b5e20" />
                    <Text style={styles.cardTitle}>{t.setupTitle}</Text>
                  </View>
                  <Text style={styles.meta}>{t.setupHint}</Text>

                  {/* Track C: Physical Ration Card OCR Quick-Fill (Web Lazy-Loaded CDN) */}
                  {Platform.OS === 'web' && (
                    <View style={styles.ocrBox}>
                      <TouchableOpacity
                        style={[styles.ocrBtn, ocrLoading && styles.btnDisabled]}
                        disabled={ocrLoading}
                        onPress={scanPhysicalRationCardOcr}
                      >
                        <Ionicons name="document-text-outline" size={18} color="#01579b" />
                        <Text style={styles.ocrBtnText}>
                          {ocrLoading ? ocrProgressText || t.ocrReadingText : t.ocrScanBtn}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Track A: Assigned Fair Price Shop Selector */}
                  <Text style={styles.label}>{t.selectShopLabel}</Text>
                  <TouchableOpacity style={styles.shopSelectBtn} onPress={() => setShopPickerTarget('CITIZEN')}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.shopSelectCode}>{shopIdInput}</Text>
                      <Text style={styles.shopSelectName}>
                        {shopsList.find(s => s.shop_id === shopIdInput)?.shop_name || 'Fair Price Shop'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-down" size={18} color="#1b5e20" />
                  </TouchableOpacity>

                  {/* Head of Family Photo Capture / Upload */}
                  <Text style={styles.label}>{t.photoLabel}</Text>
                  <View style={styles.photoSetupRow}>
                    {headPhotoInput ? (
                      <Image source={{ uri: headPhotoInput }} style={styles.photoPreview} />
                    ) : (
                      <View style={styles.photoPlaceholder}>
                        <Ionicons name="person" size={38} color="#6b7280" />
                      </View>
                    )}
                    <View style={{ flex: 1, gap: 8 }}>
                      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                        <TouchableOpacity style={styles.photoBtn} onPress={() => pickHeadPhoto(true)}>
                          <Ionicons name="camera-outline" size={16} color="#fff" />
                          <Text style={styles.photoBtnText}>{t.takePhotoBtn}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.photoOutlineBtn} onPress={() => pickHeadPhoto(false)}>
                          <Ionicons name="image-outline" size={16} color="#1b5e20" />
                          <Text style={styles.photoOutlineText}>{t.uploadPhotoBtn}</Text>
                        </TouchableOpacity>
                        {headPhotoInput && (
                          <TouchableOpacity style={styles.photoRemoveBtn} onPress={() => setHeadPhotoInput(null)}>
                            <Ionicons name="trash-outline" size={16} color="#b71c1c" />
                            <Text style={styles.photoRemoveText}>{t.removePhotoBtn}</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={styles.meta}>Auto-compressed for fast dashboard display & counter verification.</Text>
                    </View>
                  </View>

                  <Text style={styles.label}>{t.cardNoLabel}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Enter Ration Card Number"
                    value={cardNoInput}
                    onChangeText={setCardNoInput}
                    autoCapitalize="characters"
                  />

                  <Text style={styles.label}>{t.cardTypeLabel}</Text>
                  <View style={styles.chipRow}>
                    {(['AAY', 'BPL', 'APL'] as const).map(ct => (
                      <TouchableOpacity
                        key={ct}
                        style={[
                          styles.typeChip,
                          { borderColor: CARD_THEMES[ct].primary },
                          cardTypeInput === ct && { backgroundColor: CARD_THEMES[ct].primary }
                        ]}
                        onPress={() => setCardTypeInput(ct)}
                      >
                        <Text style={[styles.typeChipText, { color: cardTypeInput === ct ? '#fff' : CARD_THEMES[ct].primary }]}>{ct}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.label}>{t.headNameLabel}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Head of Family Full Name"
                    value={headNameInput}
                    onChangeText={setHeadNameInput}
                  />

                  <Text style={styles.label}>{t.addMemberTitle}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t.memberNamePh}
                    value={newMemberName}
                    onChangeText={setNewMemberName}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder={t.memberIdPh}
                    value={newMemberId}
                    onChangeText={setNewMemberId}
                    secureTextEntry
                  />
                  <Text style={styles.meta}>{t.memberPhotoLabel}</Text>
                  <View style={styles.memberPhotoRow}>
                    {newMemberPhoto ? (
                      <Image source={{ uri: newMemberPhoto }} style={styles.memberPhotoPreview} />
                    ) : (
                      <View style={styles.memberPhotoPlaceholder}>
                        <Ionicons name="person" size={24} color="#6b7280" />
                      </View>
                    )}
                    <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      <TouchableOpacity style={styles.photoBtn} onPress={() => pickNewMemberPhoto(true)}>
                        <Ionicons name="camera-outline" size={14} color="#fff" />
                        <Text style={styles.photoBtnText}>{t.takePhotoBtn}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.photoOutlineBtn} onPress={() => pickNewMemberPhoto(false)}>
                        <Ionicons name="image-outline" size={14} color="#1b5e20" />
                        <Text style={styles.photoOutlineText}>{t.uploadPhotoBtn}</Text>
                      </TouchableOpacity>
                      {newMemberPhoto && (
                        <TouchableOpacity style={styles.photoRemoveBtn} onPress={() => setNewMemberPhoto(null)}>
                          <Ionicons name="trash-outline" size={14} color="#b71c1c" />
                          <Text style={styles.photoRemoveText}>{t.removePhotoBtn}</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                  <TouchableOpacity style={styles.secondaryBtn} onPress={addFamilyMember}>
                    <Ionicons name="add-circle-outline" size={18} color="#1b5e20" />
                    <Text style={styles.secondaryBtnText}>{t.addMemberBtn}</Text>
                  </TouchableOpacity>

                  {membersInput.map(m => (
                    <View key={m.id} style={styles.savedMemberPill}>
                      {m.photo ? (
                        <Image source={{ uri: m.photo }} style={styles.savedMemberThumb} />
                      ) : (
                        <Ionicons name="person-circle-outline" size={28} color="#1b5e20" />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '600', color: '#111' }}>{m.name}</Text>
                        <Text style={{ color: '#555', fontSize: 11 }}>{m.idHint}</Text>
                      </View>
                      <TouchableOpacity
                        style={styles.memberPillIconBtn}
                        onPress={() => updateExistingMemberPhoto(m.id, false)}
                      >
                        <Ionicons name="camera-outline" size={16} color="#1b5e20" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.memberPillIconBtn}
                        onPress={() => setMembersInput(prev => prev.filter(item => item.id !== m.id))}
                      >
                        <Ionicons name="trash-outline" size={16} color="#b71c1c" />
                      </TouchableOpacity>
                    </View>
                  ))}

                  <TouchableOpacity style={styles.primaryBtn} onPress={saveProfilePermanently}>
                    <Ionicons name="save-outline" size={18} color="#fff" />
                    <Text style={styles.btnText}>{t.saveProfileBtn}</Text>
                  </TouchableOpacity>

                  {Platform.OS === 'web' && (
                    <TouchableOpacity style={styles.driveBtn} onPress={restoreProfileFromWebFile}>
                      <Ionicons name="cloud-upload-outline" size={18} color="#333" />
                      <Text style={styles.driveBtnText}>{t.driveRestoreBtn}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ) : (
              <View>
                {/* High-Contrast 3-Tab Rural Citizen Switcher */}
                <View style={styles.citizenTabBar}>
                  <TouchableOpacity
                    style={[styles.citizenTabBtn, citizenTab === 'my_ration' && styles.citizenTabBtnActive]}
                    onPress={() => setCitizenTab('my_ration')}
                  >
                    <Ionicons
                      name="basket-outline"
                      size={18}
                      color={citizenTab === 'my_ration' ? '#fff' : '#1b5e20'}
                    />
                    <Text style={[styles.citizenTabText, citizenTab === 'my_ration' && styles.citizenTabTextActive]}>
                      {t.tabMyRation}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.citizenTabBtn, citizenTab === 'community' && styles.citizenTabBtnActive]}
                    onPress={() => setCitizenTab('community')}
                  >
                    <Ionicons
                      name="people-outline"
                      size={18}
                      color={citizenTab === 'community' ? '#fff' : '#1b5e20'}
                    />
                    <Text style={[styles.citizenTabText, citizenTab === 'community' && styles.citizenTabTextActive]}>
                      {t.tabCommunity}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.citizenTabBtn, citizenTab === 'records' && styles.citizenTabBtnActive]}
                    onPress={() => setCitizenTab('records')}
                  >
                    <Ionicons
                      name="document-text-outline"
                      size={18}
                      color={citizenTab === 'records' ? '#fff' : '#1b5e20'}
                    />
                    <Text style={[styles.citizenTabText, citizenTab === 'records' && styles.citizenTabTextActive]}>
                      {t.tabRecords}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* TAB 1: MY RATION (Effortless Daily Routine for Rural Citizens & Elders) */}
                {citizenTab === 'my_ration' && (
                  <View style={{ maxWidth: 760, width: '100%', alignSelf: 'center' }}>
                    {/* Emergency Relief Active Banner (Only when emergency_mode === 1) */}
                    {Number(shopSession?.emergency_mode || 0) === 1 && (
                      <View style={styles.emergencyBanner}>
                        <View style={[styles.rowBetween, { flexWrap: 'wrap', marginBottom: 6 }]}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <Ionicons name="alert-circle" size={22} color="#b71c1c" />
                            <Text style={styles.emergencyBannerTitle}>
                              {t.emergencyActiveTitle}: {shopSession.emergency_title || 'Disaster Relief'}
                            </Text>
                          </View>
                          <View style={styles.emergencyKitBadge}>
                            <Text style={styles.emergencyKitBadgeText}>
                              {shopSession.emergency_kits_remaining ?? 0} / {shopSession.emergency_kits_total ?? 0} Kits Left
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.emergencyBannerBody}>
                          {shopSession.emergency_kit_desc || 'Emergency Food Relief Kit available immediately at this Fair Price Shop.'}
                        </Text>
                        {shopSession.shop_lat != null && shopSession.shop_lng != null && (
                          <TouchableOpacity
                            style={[styles.directionsPill, { alignSelf: 'flex-start', marginTop: 8 }]}
                            onPress={() => {
                              const mapUrl = `https://www.google.com/maps/search/?api=1&query=${shopSession.shop_lat},${shopSession.shop_lng}`;
                              openExternalUrl(mapUrl);
                            }}
                          >
                            <Ionicons name="navigate-outline" size={14} color="#01579b" />
                            <Text style={styles.directionsPillText}>{t.getDirectionsBtn}</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )}

                    {/* Color-Coded Digital Smart Ration Card */}
                    <View style={[styles.smartCard, { borderColor: activeTheme.border }]}>
                      <View style={[styles.smartCardBanner, { backgroundColor: activeTheme.primary }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                          <MaterialCommunityIcons name="card-account-details-outline" size={20} color="#fff" />
                          <Text style={styles.smartCardBannerTitle}>
                            {lang === 'kn' ? activeTheme.labelKn : activeTheme.labelEn}
                          </Text>
                        </View>
                        <TouchableOpacity style={styles.smartCardEditBtn} onPress={() => setEditingProfile(true)}>
                          <Ionicons name="create-outline" size={14} color="#fff" />
                          <Text style={styles.smartCardEditText}>{t.editProfileBtn}</Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.smartCardBody}>
                        {profile.headPhoto ? (
                          <Image source={{ uri: profile.headPhoto }} style={[styles.smartCardPhoto, { borderColor: activeTheme.border }]} />
                        ) : (
                          <TouchableOpacity
                            style={[styles.smartCardPhotoPlaceholder, { borderColor: activeTheme.border }]}
                            onPress={() => setEditingProfile(true)}
                          >
                            <Ionicons name="camera-outline" size={28} color={activeTheme.primary} />
                            <Text style={{ fontSize: 10, color: activeTheme.primary, fontWeight: 'bold', marginTop: 2 }}>Add Photo</Text>
                          </TouchableOpacity>
                        )}

                        <View style={{ flex: 1 }}>
                          <Text style={styles.smartCardName}>{profile.headName}</Text>
                          <Text style={styles.smartCardNo}>Card No: {profile.rationCardNo}</Text>
                          <View style={styles.smartCardBadges}>
                            <View style={[styles.catBadge, { backgroundColor: activeTheme.soft }]}>
                              <Text style={[styles.catBadgeText, { color: activeTheme.primary }]}>{profile.cardType}</Text>
                            </View>
                            <View style={styles.catBadgeNeutral}>
                              <Ionicons name="people-outline" size={13} color="#374151" />
                              <Text style={styles.catBadgeNeutralText}>{profile.members.length} Member(s)</Text>
                            </View>
                            <View style={styles.catBadgeNeutral}>
                              <Ionicons name="storefront-outline" size={13} color="#374151" />
                              <Text style={styles.catBadgeNeutralText}>{profile.shopId || DEFAULT_SHOP_ID}</Text>
                            </View>
                            {Number(shopSession?.local_ragi_sourced_kg || 0) > 0 && (
                              <View style={styles.localRagiPill}>
                                <Ionicons name="leaf-outline" size={12} color="#1b5e20" />
                                <Text style={styles.localRagiPillText}>{t.localTalukRagiBadge}</Text>
                              </View>
                            )}
                          </View>
                        </View>
                      </View>

                    <View style={[styles.smartCardQuotaBar, { backgroundColor: activeTheme.soft }]}>
                      <View>
                        <Text style={[styles.quotaTitle, { color: activeTheme.primary }]}>{t.quotaTitle}</Text>
                        <Text style={[styles.quotaVal, { color: activeTheme.primary }]}>
                          {qPreview.rice} kg Rice  |  {qPreview.ragi} kg Ragi
                        </Text>
                        {booking && booking.status === 'PARTIAL' && (
                          <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#b45309', marginTop: 2 }}>
                            {t.remainingQuotaLabel}: {remainingRiceBalance} kg Rice | {remainingRagiBalance} kg Ragi
                          </Text>
                        )}
                      </View>
                      <TouchableOpacity
                        style={[styles.downloadCardBtn, { backgroundColor: activeTheme.primary }]}
                        onPress={downloadSmartRationCardPng}
                      >
                        <Ionicons name="download-outline" size={16} color="#fff" />
                        <Text style={styles.downloadCardBtnText}>{t.downloadCardBtn}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Last-3-Days Month-End Uncollected Quota Reminder */}
                  {isWithinLastThreeDaysOfMonth() && (!booking || booking.status !== 'DISPENSED') && (
                    <View style={styles.monthEndBanner}>
                      <Ionicons name="alarm-outline" size={18} color="#b45309" />
                      <Text style={styles.monthEndBannerText}>{t.monthEndReminder}</Text>
                    </View>
                  )}

                  {/* Queue-as-a-Witness Non-Intrusive Peer Verification Card */}
                  {pendingWitness && booking && (
                    <View style={styles.witnessCard}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <Ionicons name="people-circle-outline" size={20} color="#01579b" />
                        <Text style={styles.witnessTitle}>{t.witnessCardTitle}</Text>
                      </View>
                      <Text style={styles.witnessBody}>
                        Did Token #{pendingWitness.targetToken} ({pendingWitness.targetHeadName}) receive their full ration bags ({pendingWitness.riceKg} kg Rice{Number(pendingWitness.ragiKg || 0) > 0 ? `, ${pendingWitness.ragiKg} kg Ragi` : ''})?
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                        <TouchableOpacity
                          style={[styles.photoBtn, { flex: 1, justifyContent: 'center' }]}
                          onPress={() => submitPeerWitness(true)}
                        >
                          <Ionicons name="checkmark-circle-outline" size={16} color="#fff" />
                          <Text style={styles.photoBtnText}>{t.witnessConfirmBtn}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.photoRemoveBtn, { flex: 1, justifyContent: 'center' }]}
                          onPress={() => submitPeerWitness(false)}
                        >
                          <Ionicons name="flag-outline" size={16} color="#b71c1c" />
                          <Text style={styles.photoRemoveText}>{t.witnessDisputeBtn}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  {/* Slot Booking + ONORC Portability + Split-Trip + Face Auth + QR Pass Card */}
                  <View style={styles.card}>
                    {/* Active ONORC Portability Banner (if collecting away from Home Shop) */}
                    {portabilityShopId && portabilityShopId !== (profile.shopId || DEFAULT_SHOP_ID) ? (
                      <View style={styles.portabilityActiveBar}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                          <Ionicons name="swap-horizontal" size={16} color="#01579b" />
                          <Text style={styles.portabilityActiveText}>
                            {t.onorcActiveTag}: {portabilityShopId}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={styles.smallOutlineBtn}
                          onPress={() => switchPortabilityShop(profile.shopId || DEFAULT_SHOP_ID)}
                        >
                          <Text style={styles.smallOutlineText}>{t.onorcReturnHome}</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}

                    {!booking ? (
                      <TouchableOpacity style={styles.primaryBtn} onPress={() => bookAutoQueueSlot()}>
                        <Ionicons name="calendar-outline" size={18} color="#fff" />
                        <Text style={styles.btnText}>{t.bookSlotBtn}</Text>
                      </TouchableOpacity>
                    ) : (() => {
                      const peopleAhead = Math.max(
                        0,
                        Number(booking.token_number || 0) - Number(shopSession?.current_serving_token || 0) - 1
                      );
                      const estMins = peopleAhead * Number(shopSession?.slot_minutes || 5);
                      const reschedulesLeft = Math.max(0, 2 - Number(booking.reschedule_count || 0));

                      return (
                        <View style={styles.slotConfirmedBox}>
                          <View style={[styles.rowBetween, { flexWrap: 'wrap' }]}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Ionicons name="ticket-outline" size={20} color="#01579b" />
                              <Text style={styles.slotConfirmedTitle}>
                                Token #{booking.token_number} • {booking.slot_start} – {booking.slot_end}
                              </Text>
                            </View>
                            {booking.is_portability === 1 && (
                              <View style={styles.portabilityTag}>
                                <Text style={styles.portabilityTagText}>ONORC</Text>
                              </View>
                            )}
                          </View>
                          <Text style={[styles.meta, { marginTop: 4, marginBottom: 4 }]}>
                            Status:{' '}
                            {booking.status === 'DISPENSED'
                              ? `Collected by ${booking.collected_by}`
                              : booking.status === 'PARTIAL'
                                ? `Partial Collected (${booking.rice_dispensed_so_far || 0} kg Rice, ${booking.ragi_dispensed_so_far || 0} kg Ragi) • Remaining: ${remainingRiceBalance} kg Rice, ${remainingRagiBalance} kg Ragi`
                                : 'Booked (5-Minute Slot Reserved)'}
                          </Text>

                          {booking.status !== 'DISPENSED' && (
                            <>
                              {/* Wait ETA / Leave Home Countdown Badge */}
                              <View style={styles.waitEtaBadge}>
                                <Ionicons name="time-outline" size={16} color="#01579b" />
                                <Text style={styles.waitEtaText}>
                                  {t.waitEtaTitle}:{' '}
                                  {peopleAhead === 0
                                    ? t.waitEtaNext
                                    : lang === 'kn'
                                      ? `${peopleAhead} ಜನರು ಮುಂದಿದ್ದಾರೆ — ಅಂದಾಜು ಕಾಯುವಿಕೆ ~${estMins} ನಿಮಿಷ`
                                      : `${peopleAhead} ${peopleAhead === 1 ? 'person' : 'people'} ahead — estimated wait ~${estMins} mins`}
                                </Text>
                              </View>

                              {/* 1-Tap Push Back My Slot (Available while still BOOKED) */}
                              {booking.status === 'BOOKED' && (
                                <TouchableOpacity
                                  style={[styles.pushBackBtn, reschedulesLeft === 0 && styles.btnDisabled]}
                                  disabled={reschedulesLeft === 0}
                                  onPress={rescheduleMySlot}
                                >
                                  <Ionicons name="arrow-forward-circle-outline" size={16} color="#01579b" />
                                  <Text style={styles.pushBackBtnText}>
                                    {reschedulesLeft > 0
                                      ? `${t.pushBackBtn} (${reschedulesLeft} left)`
                                      : t.pushBackLimitReached}
                                  </Text>
                                </TouchableOpacity>
                              )}
                            </>
                          )}
                        </View>
                      );
                    })()}

                    {booking && booking.status !== 'DISPENSED' && (
                      <View style={{ marginTop: 12 }}>
                        <Text style={styles.label}>{t.selectCollector}</Text>
                        <Text style={styles.meta}>{t.tapFaceHint}</Text>
                        <View style={styles.memberTileGrid}>
                          {profile.members.map(m => {
                            const isSelected = selectedMemberId === m.id;
                            return (
                              <TouchableOpacity
                                key={m.id}
                                style={[styles.memberTile, isSelected && styles.memberTileSelected]}
                                onPress={() => setSelectedMemberId(m.id)}
                              >
                                <View style={styles.memberTileAvatarWrap}>
                                  {!liteMode && m.photo ? (
                                    <Image
                                      source={{ uri: m.photo }}
                                      style={[styles.memberTileAvatar, isSelected && styles.memberTileAvatarSelected]}
                                    />
                                  ) : (
                                    <View style={[styles.memberTilePlaceholder, isSelected && styles.memberTileAvatarSelected]}>
                                      <Ionicons name="person" size={30} color={isSelected ? '#0277bd' : '#64748b'} />
                                    </View>
                                  )}
                                  {isSelected && (
                                    <View style={styles.memberTileCheckBadge}>
                                      <Ionicons name="checkmark-circle" size={20} color="#0277bd" />
                                    </View>
                                  )}
                                </View>
                                <Text style={[styles.memberTileName, isSelected && { color: '#01579b' }]} numberOfLines={2}>
                                  {m.name}
                                </Text>
                                <Text style={styles.memberTileHint} numberOfLines={1}>{m.idHint}</Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>

                        {/* Authorized Dual-Photo Proxy Toggle (For Elders / Bedridden / Disabled) */}
                        <TouchableOpacity
                          style={[styles.proxyToggleRow, isProxyMode && styles.proxyToggleActive]}
                          onPress={() => setIsProxyMode(!isProxyMode)}
                        >
                          <Ionicons
                            name={isProxyMode ? 'checkbox' : 'square-outline'}
                            size={20}
                            color={isProxyMode ? '#b45309' : '#475569'}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.proxyToggleText, isProxyMode && { color: '#92400e' }]}>
                              {t.proxyToggleLabel}
                            </Text>
                          </View>
                          <Ionicons name="people-outline" size={18} color={isProxyMode ? '#b45309' : '#64748b'} />
                        </TouchableOpacity>

                        {isProxyMode && (
                          <View style={styles.proxyBox}>
                            <TextInput
                              style={styles.input}
                              placeholder={t.proxyNamePh}
                              value={proxyNameInput}
                              onChangeText={setProxyNameInput}
                            />
                            <Text style={styles.meta}>{t.proxyPhotoLabel}</Text>
                            <View style={styles.memberPhotoRow}>
                              {proxyPhotoInput ? (
                                <Image source={{ uri: proxyPhotoInput }} style={styles.memberPhotoPreview} />
                              ) : (
                                <View style={styles.memberPhotoPlaceholder}>
                                  <Ionicons name="person" size={24} color="#6b7280" />
                                </View>
                              )}
                              <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                                <TouchableOpacity style={styles.photoBtn} onPress={() => pickProxyPhoto(true)}>
                                  <Ionicons name="camera-outline" size={14} color="#fff" />
                                  <Text style={styles.photoBtnText}>{t.takePhotoBtn}</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.photoOutlineBtn} onPress={() => pickProxyPhoto(false)}>
                                  <Ionicons name="image-outline" size={14} color="#1b5e20" />
                                  <Text style={styles.photoOutlineText}>{t.uploadPhotoBtn}</Text>
                                </TouchableOpacity>
                                {proxyPhotoInput && (
                                  <TouchableOpacity style={styles.photoRemoveBtn} onPress={() => setProxyPhotoInput(null)}>
                                    <Ionicons name="trash-outline" size={14} color="#b71c1c" />
                                    <Text style={styles.photoRemoveText}>{t.removePhotoBtn}</Text>
                                  </TouchableOpacity>
                                )}
                              </View>
                            </View>
                          </View>
                        )}

                        {/* Partial / Split-Trip Collection Toggle (Carry Lighter Bags) */}
                        <TouchableOpacity
                          style={[styles.proxyToggleRow, splitTripEnabled && styles.splitToggleActive]}
                          onPress={() => {
                            const next = !splitTripEnabled;
                            setSplitTripEnabled(next);
                            if (next) {
                              setTripRiceKg(remainingRiceBalance);
                              setTripRagiKg(remainingRagiBalance);
                            }
                          }}
                        >
                          <Ionicons
                            name={splitTripEnabled ? 'checkbox' : 'square-outline'}
                            size={20}
                            color={splitTripEnabled ? '#1b5e20' : '#475569'}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.proxyToggleText, splitTripEnabled && { color: '#1b5e20' }]}>
                              {t.splitTripToggle}
                            </Text>
                          </View>
                          <MaterialCommunityIcons name="scale-balance" size={18} color={splitTripEnabled ? '#1b5e20' : '#64748b'} />
                        </TouchableOpacity>

                        {splitTripEnabled && (
                          <View style={styles.splitBox}>
                            <View style={styles.stepperRow}>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.stepperLabel}>{t.riceTodayLabel}</Text>
                                <Text style={styles.meta}>Max remaining: {remainingRiceBalance} kg</Text>
                              </View>
                              <View style={styles.stepperControls}>
                                <TouchableOpacity
                                  style={styles.stepperBtn}
                                  onPress={() => setTripRiceKg(v => Math.max(0, v - 1))}
                                >
                                  <Ionicons name="remove" size={18} color="#1b5e20" />
                                </TouchableOpacity>
                                <Text style={styles.stepperVal}>{Math.min(remainingRiceBalance, tripRiceKg)} kg</Text>
                                <TouchableOpacity
                                  style={styles.stepperBtn}
                                  onPress={() => setTripRiceKg(v => Math.min(remainingRiceBalance, v + 1))}
                                >
                                  <Ionicons name="add" size={18} color="#1b5e20" />
                                </TouchableOpacity>
                              </View>
                            </View>

                            {remainingRagiBalance > 0 && (
                              <View style={[styles.stepperRow, { marginTop: 8 }]}>
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.stepperLabel}>{t.ragiTodayLabel}</Text>
                                  <Text style={styles.meta}>Max remaining: {remainingRagiBalance} kg</Text>
                                </View>
                                <View style={styles.stepperControls}>
                                  <TouchableOpacity
                                    style={styles.stepperBtn}
                                    onPress={() => setTripRagiKg(v => Math.max(0, v - 1))}
                                  >
                                    <Ionicons name="remove" size={18} color="#1b5e20" />
                                  </TouchableOpacity>
                                  <Text style={styles.stepperVal}>{Math.min(remainingRagiBalance, tripRagiKg)} kg</Text>
                                  <TouchableOpacity
                                    style={styles.stepperBtn}
                                    onPress={() => setTripRagiKg(v => Math.min(remainingRagiBalance, v + 1))}
                                  >
                                    <Ionicons name="add" size={18} color="#1b5e20" />
                                  </TouchableOpacity>
                                </View>
                              </View>
                            )}
                          </View>
                        )}

                        <TouchableOpacity style={styles.accentBtn} onPress={openFaceLivenessModal}>
                          <Ionicons name="scan-outline" size={18} color="#fff" />
                          <Text style={styles.btnText}>{t.faceAuthBtn}</Text>
                        </TouchableOpacity>

                        {/* Ration-Over-Sound (GSM-Safe DTMF Audio Pass for Keypad Phones) */}
                        <TouchableOpacity style={styles.audioGenBtn} onPress={openAudioFaceVerification}>
                          <Ionicons name="volume-high-outline" size={18} color="#1e40af" />
                          <Text style={styles.audioGenBtnText}>{t.audioTokenGenBtn}</Text>
                        </TouchableOpacity>

                        {audioTokenData && (
                          <View style={styles.audioTokenBox}>
                            <View style={styles.rowBetween}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Ionicons name="musical-notes-outline" size={16} color="#1e40af" />
                                <Text style={{ fontWeight: 'bold', color: '#1e40af', fontSize: 12 }}>
                                  DTMF Acoustic Pass (15-Min Validity)
                                </Text>
                              </View>
                              <Text style={{ fontSize: 11, color: '#475569', fontWeight: '600' }}>
                                Exp: {new Date(audioTokenData.expiresAt).toLocaleTimeString()}
                              </Text>
                            </View>
                            <Text style={styles.audioCodeDisplay}>
                              {String(audioTokenData.audioCode).slice(0, 4)}-{String(audioTokenData.audioCode).slice(4, 8)}-{String(audioTokenData.audioCode).slice(8)}
                            </Text>
                            <Text style={styles.meta}>
                              Quota: {audioTokenData.riceKg} kg Rice | {audioTokenData.ragiKg} kg Ragi
                            </Text>
                            <TouchableOpacity
                              style={[styles.primaryBtn, { backgroundColor: '#1e40af' }, audioPlaying && styles.btnDisabled]}
                              disabled={audioPlaying}
                              onPress={playCurrentAudioToken}
                            >
                              <Ionicons name="volume-high" size={18} color="#fff" />
                              <Text style={styles.btnText}>
                                {audioPlaying ? 'Transmitting DTMF Tones...' : t.playAudioTokenBtn}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    )}

                    {qrToken ? (
                      <View style={styles.qrBox}>
                        <QRCode value={qrToken} size={200} />
                        <Text style={styles.qrHint}>{t.qrValidHint}</Text>
                        <Text style={styles.meta}>Expires: {new Date(qrExpiresAt).toLocaleString()}</Text>
                        {Platform.OS === 'web' && (
                          <TouchableOpacity
                            style={styles.smallOutlineBtn}
                            onPress={() => {
                              if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.clipboard) {
                                navigator.clipboard.writeText(qrToken);
                                notify('success', 'QR pass token copied to clipboard.');
                              }
                            }}
                          >
                            <Ionicons name="copy-outline" size={14} color="#1b5e20" />
                            <Text style={styles.smallOutlineText}>Copy QR Code</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    ) : null}

                    {booking && (booking.status === 'DISPENSED' || booking.status === 'PARTIAL') && (
                      <View style={styles.receiptBox}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                          <Ionicons name="checkmark-done-circle" size={20} color="#1b5e20" />
                          <Text style={styles.receiptHeader}>
                            {t.receiptTitle} {booking.status === 'PARTIAL' ? '(PARTIAL TRIP)' : ''}
                          </Text>
                        </View>
                        <Text style={styles.receiptLine}>Card: {booking.ration_card_no} ({booking.card_type})</Text>
                        <Text style={styles.receiptLine}>Collected By: {booking.collected_by}</Text>
                        <Text style={styles.receiptLine}>
                          Delivered: {booking.rice_dispensed_so_far || booking.rice_kg} kg Rice
                          {Number(booking.ragi_dispensed_so_far || booking.ragi_kg || 0) > 0
                            ? ` + ${booking.ragi_dispensed_so_far || booking.ragi_kg} kg Ragi`
                            : ` | 0 kg Ragi (${t.ragiNotAllotted})`}
                        </Text>
                        {booking.last_tx_hash ? (
                          <View style={styles.hashProofPill}>
                            <Ionicons name="link-outline" size={13} color="#1b5e20" />
                            <Text style={styles.hashProofText}>
                              {t.ledgerHashLabel}: {String(booking.last_tx_hash).slice(0, 12)}
                            </Text>
                          </View>
                        ) : null}

                        {/* Zero-Hardware Optical Scale Proof on Citizen Digital Receipt */}
                        {(booking.scale_proof_photo || booking.scale_verified === 1) && (
                          <View style={styles.scaleReceiptBox}>
                            {!liteMode && booking.scale_proof_photo ? (
                              <Image source={{ uri: booking.scale_proof_photo }} style={styles.scaleReceiptThumb} />
                            ) : (
                              <View style={styles.scaleReceiptIcon}>
                                <MaterialCommunityIcons name="scale-balance" size={24} color="#1b5e20" />
                              </View>
                            )}
                            <View style={{ flex: 1 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                <Ionicons name="checkmark-circle" size={15} color="#1b5e20" />
                                <Text style={{ fontWeight: 'bold', color: '#1b5e20', fontSize: 12 }}>
                                  {t.scaleVerifiedTag}
                                  {booking.scale_detected_kg != null ? `: ${booking.scale_detected_kg} kg` : ''}
                                </Text>
                              </View>
                              <Text style={styles.meta}>
                                Photographic counter scale verification attached to SHA-256 ledger.
                              </Text>
                            </View>
                          </View>
                        )}

                        {booking.dispensed_at ? (
                          <Text style={styles.meta}>Timestamp: {new Date(booking.dispensed_at).toLocaleString()}</Text>
                        ) : null}

                        {/* Official Printable & Shareable Receipt Actions */}
                        <View style={styles.receiptActionRow}>
                          {Platform.OS === 'web' && (
                            <TouchableOpacity
                              style={[styles.photoOutlineBtn, { flex: 1, justifyContent: 'center' }]}
                              onPress={() => {
                                const hashShort = booking.last_tx_hash ? String(booking.last_tx_hash).slice(0, 12) : 'VERIFIED';
                                const ok = printOfficialReceiptWeb(
                                  `Ration Receipt - ${booking.ration_card_no}`,
                                  'Verified Digital Ration Receipt',
                                  [
                                    { label: 'Fair Price Shop / ಅಂಗಡಿ', value: `${shopSession?.shop_name || activeCitizenShopId} (${activeCitizenShopId})` },
                                    { label: 'Ration Card / ಪಡಿತರ ಚೀಟಿ', value: `${booking.ration_card_no} (${booking.card_type})` },
                                    { label: 'Collector / ಪಡೆದವರು', value: booking.collected_by || booking.head_name },
                                    { label: 'Rice / ಅಕ್ಕಿ', value: `${booking.rice_dispensed_so_far || booking.rice_kg} kg` },
                                    { label: 'Ragi / ರಾಗಿ', value: `${booking.ragi_dispensed_so_far || booking.ragi_kg || 0} kg` },
                                    { label: 'Date & Time / ದಿನಾಂಕ', value: booking.dispensed_at ? new Date(booking.dispensed_at).toLocaleString() : new Date().toLocaleString() }
                                  ],
                                  hashShort
                                );
                                if (!ok) notify('info', 'Allow popups to open the print dialog, or use Share Receipt.');
                              }}
                            >
                              <Ionicons name="print-outline" size={15} color="#1b5e20" />
                              <Text style={styles.photoOutlineText}>{t.printReceiptBtn}</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            style={[styles.photoBtn, { flex: 1, justifyContent: 'center' }]}
                            onPress={() => {
                              const text = buildOfficialReceiptText({
                                shopName: shopSession?.shop_name || 'Fair Price Shop',
                                fpsCode: activeCitizenShopId,
                                rationCardNo: booking.ration_card_no,
                                cardType: booking.card_type,
                                collectorName: booking.collected_by || booking.head_name,
                                riceKg: Number(booking.rice_dispensed_so_far || booking.rice_kg || 0),
                                ragiKg: Number(booking.ragi_dispensed_so_far || booking.ragi_kg || 0),
                                dispensedAt: booking.dispensed_at,
                                txHashShort: booking.last_tx_hash ? String(booking.last_tx_hash).slice(0, 12) : undefined
                              });
                              shareOfficialReceipt(`Ration Receipt - ${booking.ration_card_no}`, text, notify);
                            }}
                          >
                            <Ionicons name="share-social-outline" size={15} color="#fff" />
                            <Text style={styles.photoBtnText}>{t.shareReceiptBtn}</Text>
                          </TouchableOpacity>
                        </View>

                        {/* Receipt-Verified Transparency Audit (Weight & Fair Pricing Only) */}
                        <View style={styles.auditSection}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                            <MaterialCommunityIcons name="scale-balance" size={16} color="#1b5e20" />
                            <Text style={styles.auditHeading}>{t.auditTitle}</Text>
                          </View>
                          {myFeedback ? (
                            <View style={styles.auditDoneBadge}>
                              <Ionicons name="checkmark-circle" size={16} color="#1b5e20" />
                              <Text style={styles.auditDoneText}>{t.auditRecorded}</Text>
                            </View>
                          ) : (
                            <>
                              <Text style={[styles.meta, { marginBottom: 6 }]}>{t.auditHint}</Text>
                              <TextInput
                                style={styles.input}
                                placeholder={t.grievanceNotePh}
                                value={feedbackNote}
                                onChangeText={setFeedbackNote}
                              />
                              <View style={styles.auditBtnStack}>
                                <TouchableOpacity
                                  style={[styles.auditBtn, styles.auditBtnOk]}
                                  disabled={submittingFeedback}
                                  onPress={() => submitTransparencyFeedback('EXACT_WEIGHT')}
                                >
                                  <Ionicons name="checkmark-circle-outline" size={16} color="#1b5e20" />
                                  <Text style={[styles.auditBtnText, { color: '#1b5e20' }]}>{t.auditExactWeight}</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                  style={[styles.auditBtn, styles.auditBtnWarn]}
                                  disabled={submittingFeedback}
                                  onPress={() => submitTransparencyFeedback('LESS_WEIGHT')}
                                >
                                  <Ionicons name="alert-circle-outline" size={16} color="#b45309" />
                                  <Text style={[styles.auditBtnText, { color: '#b45309' }]}>{t.auditLessWeight}</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                  style={[styles.auditBtn, styles.auditBtnErr]}
                                  disabled={submittingFeedback}
                                  onPress={() => submitTransparencyFeedback('EXTRA_MONEY')}
                                >
                                  <Ionicons name="warning-outline" size={16} color="#b71c1c" />
                                  <Text style={[styles.auditBtnText, { color: '#b71c1c' }]}>{t.auditExtraMoney}</Text>
                                </TouchableOpacity>
                              </View>
                            </>
                          )}

                          {/* Tracked Grievance Ticket Status Card */}
                          {myGrievance && (
                            <View style={styles.grievanceTrackCard}>
                              <View style={styles.rowBetween}>
                                <Text style={styles.grievanceTrackTitle}>
                                  {t.grievanceTicketTitle}: {myGrievance.ticket_id}
                                </Text>
                                <View
                                  style={[
                                    styles.grievanceStatusPill,
                                    myGrievance.status === 'RESOLVED'
                                      ? { backgroundColor: '#dcfce7' }
                                      : myGrievance.status === 'DEALER_RESPONDED'
                                        ? { backgroundColor: '#dbeafe' }
                                        : { backgroundColor: '#fef3c7' }
                                  ]}
                                >
                                  <Text style={styles.grievanceStatusText}>{myGrievance.status}</Text>
                                </View>
                              </View>
                              {myGrievance.citizen_note ? (
                                <Text style={styles.meta}>Your Note: {myGrievance.citizen_note}</Text>
                              ) : null}
                              {myGrievance.dealer_response ? (
                                <Text style={styles.grievanceReplyLine}>
                                  Dealer Response: {myGrievance.dealer_response}
                                </Text>
                              ) : null}
                              {myGrievance.inspector_resolution ? (
                                <Text style={[styles.grievanceReplyLine, { color: '#1b5e20' }]}>
                                  Inspector Resolution: {myGrievance.inspector_resolution}
                                </Text>
                              ) : null}
                            </View>
                          )}
                        </View>
                      </View>
                    )}
                  </View>
                </View>
                )}

                {/* TAB 2: COMMUNITY (Migrant Split Portability, ONORC, Hamlet Pickup, Elder Assist, Silent Hunger Flag, Demand & Farmer Bridge) */}
                {citizenTab === 'community' && (
                  <View style={isWide ? styles.gridTwoCol : undefined}>
                    <View style={isWide ? styles.colMain : undefined}>
                      {/* Migrant Family Split Portability Card */}
                      <View style={styles.card}>
                        <View style={styles.cardHeaderRow}>
                          <Ionicons name="git-branch-outline" size={20} color="#01579b" />
                          <Text style={styles.cardTitle}>{t.memberSplitTitle}</Text>
                        </View>
                        <Text style={styles.meta}>
                          Share 1 migrating family member's monthly Rice/Ragi portion to a different city/taluk Fair Price Shop without splitting your ration card.
                        </Text>

                        <Text style={styles.label}>Select Migrating Family Member</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                          {profile.members.map(m => {
                            const active = (splitMemberName || profile.members[0]?.name) === m.name;
                            return (
                              <TouchableOpacity
                                key={m.id}
                                style={[
                                  styles.smallOutlineBtn,
                                  active && { backgroundColor: '#01579b', borderColor: '#01579b' }
                                ]}
                                onPress={() => setSplitMemberName(m.name)}
                              >
                                <Ionicons name="person-outline" size={13} color={active ? '#fff' : '#01579b'} />
                                <Text style={[styles.smallOutlineText, { color: active ? '#fff' : '#01579b' }]}>
                                  {m.name}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                        <TextInput
                          style={styles.input}
                          placeholder="Or type migrating member name"
                          value={splitMemberName}
                          onChangeText={setSplitMemberName}
                        />

                        <Text style={styles.label}>Destination Fair Price Shop (Away from Home Shop)</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                          {shopsList
                            .filter(s => s.shop_id !== (profile.shopId || DEFAULT_SHOP_ID))
                            .map(s => {
                              const selected = splitTargetShopId === s.shop_id;
                              return (
                                <TouchableOpacity
                                  key={s.shop_id}
                                  style={[
                                    styles.smallOutlineBtn,
                                    selected && { backgroundColor: '#1b5e20', borderColor: '#1b5e20' }
                                  ]}
                                  onPress={() => setSplitTargetShopId(s.shop_id)}
                                >
                                  <Text style={[styles.smallOutlineText, selected && { color: '#fff' }]}>
                                    {s.shop_id} • {s.village_name}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                        </View>

                        <TouchableOpacity style={styles.accentBtn} onPress={allocateMemberSplit}>
                          <Ionicons name="share-outline" size={18} color="#fff" />
                          <Text style={styles.btnText}>{t.memberSplitAllocateBtn}</Text>
                        </TouchableOpacity>

                        {memberSplits.length > 0 && (
                          <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#e2e8f0' }}>
                            <Text style={styles.label}>Active Member Split Shares ({memberSplits.length})</Text>
                            {memberSplits.map(sp => (
                              <View key={sp.split_id} style={styles.splitShareCard}>
                                <View style={styles.rowBetween}>
                                  <Text style={{ fontWeight: 'bold', fontSize: 13, color: '#0f172a' }}>
                                    {sp.member_name} • {sp.target_shop_id}
                                  </Text>
                                  <View
                                    style={[
                                      styles.grievanceStatusPill,
                                      { backgroundColor: sp.status === 'DISPENSED' ? '#dcfce7' : '#e0f2fe' }
                                    ]}
                                  >
                                    <Text style={styles.grievanceStatusText}>{sp.status}</Text>
                                  </View>
                                </View>
                                <Text style={styles.meta}>
                                  {sp.target_shop_name || sp.target_shop_id} • Share: {sp.rice_kg} kg Rice | {sp.ragi_kg} kg Ragi
                                </Text>
                                {sp.tx_hash && (
                                  <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#1b5e20', marginBottom: 4 }}>
                                    SHA-256 Proof: {String(sp.tx_hash).slice(0, 12)}
                                  </Text>
                                )}
                                {sp.status === 'ALLOCATED' && (
                                  <TouchableOpacity
                                    style={[styles.photoBtn, { backgroundColor: '#0277bd', alignSelf: 'flex-start', marginTop: 4 }]}
                                    onPress={() => openSplitFaceVerification(sp)}
                                  >
                                    <Ionicons name="qr-code-outline" size={15} color="#fff" />
                                    <Text style={styles.photoBtnText}>{t.memberSplitQrBtn}</Text>
                                  </TouchableOpacity>
                                )}
                              </View>
                            ))}
                          </View>
                        )}

                        {splitQrToken ? (
                          <View style={styles.qrBox}>
                            <QRCode value={splitQrToken} size={190} />
                            <Text style={styles.qrHint}>
                              {t.memberSplitBadge}: {splitQrMeta?.member_name} ({splitQrMeta?.target_shop_id})
                            </Text>
                            <Text style={styles.meta}>
                              Share: {splitQrMeta?.rice_kg} kg Rice | {splitQrMeta?.ragi_kg} kg Ragi • Exp: {new Date(splitQrExpiresAt).toLocaleString()}
                            </Text>
                            {Platform.OS === 'web' && (
                              <TouchableOpacity
                                style={styles.smallOutlineBtn}
                                onPress={() => {
                                  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.clipboard) {
                                    navigator.clipboard.writeText(splitQrToken);
                                    notify('success', 'Member Split QR token copied to clipboard.');
                                  }
                                }}
                              >
                                <Ionicons name="copy-outline" size={14} color="#1b5e20" />
                                <Text style={styles.smallOutlineText}>Copy Split QR</Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        ) : null}
                      </View>

                      {/* ONORC Cross-Shop Portability Card */}
                      <View style={styles.card}>
                        <View style={styles.cardHeaderRow}>
                          <Ionicons name="swap-horizontal-outline" size={20} color="#01579b" />
                          <Text style={styles.cardTitle}>{t.onorcSwitchBtn}</Text>
                        </View>
                        <Text style={styles.meta}>
                          Collect your entire household's ration from any open Fair Price Shop across the Taluk or State under One Nation One Ration Card.
                        </Text>
                        {portabilityShopId && portabilityShopId !== (profile.shopId || DEFAULT_SHOP_ID) ? (
                          <View style={styles.portabilityActiveBar}>
                            <Text style={styles.portabilityActiveText}>
                              {t.onorcActiveTag}: {portabilityShopId}
                            </Text>
                            <TouchableOpacity
                              style={styles.smallOutlineBtn}
                              onPress={() => switchPortabilityShop(profile.shopId || DEFAULT_SHOP_ID)}
                            >
                              <Text style={styles.smallOutlineText}>{t.onorcReturnHome}</Text>
                            </TouchableOpacity>
                          </View>
                        ) : null}
                        <TouchableOpacity
                          style={[styles.onorcBtn, { marginBottom: 0 }]}
                          onPress={() => setPortabilityPickerOpen(true)}
                        >
                          <Ionicons name="storefront-outline" size={16} color="#01579b" />
                          <Text style={styles.onorcBtnText}>{t.onorcSwitchBtn}</Text>
                        </TouchableOpacity>
                      </View>

                      {/* Collapsible Grama-Mitra Hamlet Collective Pickup Card */}
                      <View style={styles.card}>
                        <TouchableOpacity style={styles.rowBetween} onPress={() => setHamletOpen(!hamletOpen)}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <MaterialCommunityIcons name="truck-outline" size={20} color="#1b5e20" />
                            <Text style={styles.cardTitle}>{t.hamletCardTitle}</Text>
                          </View>
                          <Ionicons name={hamletOpen ? 'chevron-up' : 'chevron-down'} size={20} color="#333" />
                        </TouchableOpacity>
                        <Text style={[styles.meta, { marginTop: 4, marginBottom: hamletOpen ? 10 : 0 }]}>
                          Collective last-mile village pickup with private 4-digit doorstep PINs.
                        </Text>

                        {hamletOpen && (
                          <View>
                            <View style={styles.chipRow}>
                              <TouchableOpacity
                                style={[styles.typeChip, hamletTab === 'JOIN' && styles.typeChipActive]}
                                onPress={() => setHamletTab('JOIN')}
                              >
                                <Text style={[styles.typeChipText, hamletTab === 'JOIN' && { color: '#fff' }]}>
                                  {t.hamletJoinTab}
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.typeChip, hamletTab === 'CREATE' && styles.typeChipActive]}
                                onPress={() => setHamletTab('CREATE')}
                              >
                                <Text style={[styles.typeChipText, hamletTab === 'CREATE' && { color: '#fff' }]}>
                                  {t.hamletCreateTab}
                                </Text>
                              </TouchableOpacity>
                            </View>

                            {hamletTab === 'JOIN' ? (
                              <View>
                                <TextInput
                                  style={styles.input}
                                  placeholder="Enter Hamlet Join Code (e.g. HML-4829)"
                                  value={hamletJoinCodeInput}
                                  onChangeText={setHamletJoinCodeInput}
                                  autoCapitalize="characters"
                                />
                                <TouchableOpacity style={styles.primaryBtn} onPress={openHamletJoinFaceVerification}>
                                  <Ionicons name="people-outline" size={18} color="#fff" />
                                  <Text style={styles.btnText}>{t.hamletJoinBtn}</Text>
                                </TouchableOpacity>

                                {myDoorstepPin ? (
                                  <View style={styles.doorstepPinCard}>
                                    <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#92400e', textTransform: 'uppercase' }}>
                                      Your Private Doorstep Delivery PIN
                                    </Text>
                                    <Text style={styles.doorstepPinValue}>{myDoorstepPin}</Text>
                                    <Text style={styles.meta}>
                                      Share this 4-digit PIN with the volunteer carrier ONLY after grain reaches your doorstep.
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                            ) : (
                              <View>
                                <TextInput
                                  style={styles.input}
                                  placeholder="Remote Hamlet / Village Name"
                                  value={hamletNameInput}
                                  onChangeText={setHamletNameInput}
                                />
                                <TextInput
                                  style={styles.input}
                                  placeholder="Volunteer Carrier Full Name"
                                  value={carrierNameInput}
                                  onChangeText={setCarrierNameInput}
                                />
                                <TextInput
                                  style={styles.input}
                                  placeholder="Carrier Phone (Optional)"
                                  value={carrierPhoneInput}
                                  onChangeText={setCarrierPhoneInput}
                                  keyboardType="phone-pad"
                                />
                                <TouchableOpacity style={styles.primaryBtn} onPress={createHamletGroup}>
                                  <Ionicons name="add-circle-outline" size={18} color="#fff" />
                                  <Text style={styles.btnText}>{t.hamletCreateBtn}</Text>
                                </TouchableOpacity>
                              </View>
                            )}

                            {activeHamletBundle && (
                              <View style={styles.hamletStatusBox}>
                                <View style={styles.rowBetween}>
                                  <Text style={{ fontWeight: 'bold', color: '#1b5e20', fontSize: 13 }}>
                                    {activeHamletBundle.hamlet_name} • {activeHamletBundle.join_code}
                                  </Text>
                                  <TouchableOpacity
                                    style={styles.smallOutlineBtn}
                                    onPress={() => refreshHamletStatus(activeHamletBundle.join_code)}
                                  >
                                    <Ionicons name="refresh-outline" size={13} color="#1b5e20" />
                                    <Text style={styles.smallOutlineText}>Refresh</Text>
                                  </TouchableOpacity>
                                </View>
                                <Text style={styles.meta}>
                                  Carrier: {activeHamletBundle.carrier_name} • Status: {activeHamletBundle.status} • Joined: {activeHamletItems.length}
                                </Text>

                                {activeHamletBundle.status === 'COLLECTING' && activeHamletItems.length > 0 && (
                                  <TouchableOpacity style={styles.accentBtn} onPress={issueHamletMasterQr}>
                                    <Ionicons name="qr-code-outline" size={17} color="#fff" />
                                    <Text style={styles.btnText}>{t.hamletIssueQrBtn}</Text>
                                  </TouchableOpacity>
                                )}

                                {hamletMasterQr ? (
                                  <View style={styles.qrBox}>
                                    <QRCode value={hamletMasterQr} size={170} />
                                    <Text style={styles.qrHint}>Master Hamlet Bundle QR ({activeHamletBundle.join_code})</Text>
                                    {Platform.OS === 'web' && (
                                      <TouchableOpacity
                                        style={styles.smallOutlineBtn}
                                        onPress={() => {
                                          if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.clipboard) {
                                            navigator.clipboard.writeText(hamletMasterQr);
                                            notify('success', 'Master Hamlet Bundle QR copied to clipboard.');
                                          }
                                        }}
                                      >
                                        <Ionicons name="copy-outline" size={13} color="#1b5e20" />
                                        <Text style={styles.smallOutlineText}>Copy Bundle QR</Text>
                                      </TouchableOpacity>
                                    )}
                                  </View>
                                ) : null}

                                {activeHamletItems.map(it => (
                                  <View key={it.ration_card_no} style={styles.hamletItemRow}>
                                    <View style={styles.rowBetween}>
                                      <Text style={{ fontWeight: 'bold', fontSize: 12, color: '#111' }}>
                                        {it.head_name} ({it.ration_card_no})
                                      </Text>
                                      <Text style={{ fontSize: 11, fontWeight: 'bold', color: it.delivery_status === 'DOORSTEP_DELIVERED' ? '#1b5e20' : '#0277bd' }}>
                                        {it.delivery_status}
                                      </Text>
                                    </View>
                                    <Text style={styles.meta}>
                                      {it.rice_kg} kg Rice | {it.ragi_kg} kg Ragi
                                    </Text>
                                    {it.delivery_status === 'IN_TRANSIT' && (
                                      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                                        <TextInput
                                          style={[styles.input, { flex: 1, marginBottom: 0, paddingVertical: 8 }]}
                                          placeholder="4-digit Doorstep PIN"
                                          value={doorstepPinMap[it.ration_card_no] || ''}
                                          onChangeText={v => setDoorstepPinMap(prev => ({ ...prev, [it.ration_card_no]: v }))}
                                          keyboardType="numeric"
                                          maxLength={4}
                                        />
                                        <TouchableOpacity
                                          style={styles.photoBtn}
                                          onPress={() => confirmHamletDoorstepDelivery(it.ration_card_no)}
                                        >
                                          <Text style={styles.photoBtnText}>Verify PIN</Text>
                                        </TouchableOpacity>
                                      </View>
                                    )}
                                  </View>
                                ))}
                              </View>
                            )}
                          </View>
                        )}
                      </View>
                    </View>

                    <View style={isWide ? styles.colSide : undefined}>
                      {/* Assist Neighbor or Elder Card */}
                      <View style={styles.card}>
                        <TouchableOpacity style={styles.rowBetween} onPress={() => setElderOpen(!elderOpen)}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <Ionicons name="people-circle-outline" size={22} color="#1b5e20" />
                            <Text style={styles.cardTitle}>{t.elderHelpBtn}</Text>
                          </View>
                          <Ionicons name={elderOpen ? 'chevron-up' : 'chevron-down'} size={20} color="#333" />
                        </TouchableOpacity>
                        {elderOpen && (
                          <View style={{ marginTop: 10 }}>
                            <TextInput style={styles.input} placeholder="Neighbor / Elder Ration Card No." value={elderCardNo} onChangeText={setElderCardNo} autoCapitalize="characters" />
                            <TextInput style={styles.input} placeholder="Neighbor / Elder Full Name" value={elderName} onChangeText={setElderName} />
                            <View style={styles.chipRow}>
                              {(['AAY', 'BPL', 'APL'] as const).map(ct => (
                                <TouchableOpacity key={ct} style={[styles.typeChip, elderType === ct && styles.typeChipActive]} onPress={() => setElderType(ct)}>
                                  <Text style={[styles.typeChipText, elderType === ct && { color: '#fff' }]}>{ct}</Text>
                                </TouchableOpacity>
                              ))}
                            </View>
                            <TouchableOpacity style={styles.primaryBtn} onPress={bookNeighborElderSlot}>
                              <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
                              <Text style={styles.btnText}>Assign Next 5-Min Slot</Text>
                            </TouchableOpacity>
                            {elderResult && (
                              <Text style={[styles.slotConfirmedTitle, { marginTop: 8 }]}>
                                Assigned Token #{elderResult.token_number}: {elderResult.slot_start} – {elderResult.slot_end}
                              </Text>
                            )}
                          </View>
                        )}
                      </View>

                      {/* Silent Hunger Doorstep Assistance Flag Card */}
                      <View style={styles.card}>
                        <TouchableOpacity style={styles.rowBetween} onPress={() => setWelfareFlagOpen(!welfareFlagOpen)}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <Ionicons name="shield-half-outline" size={20} color="#b45309" />
                            <Text style={styles.cardTitle}>{t.welfareFlagTitle}</Text>
                          </View>
                          <Ionicons name={welfareFlagOpen ? 'chevron-up' : 'chevron-down'} size={20} color="#333" />
                        </TouchableOpacity>
                        <Text style={[styles.meta, { marginTop: 4, marginBottom: welfareFlagOpen ? 10 : 0 }]}>
                          Flag a bedridden, senior, or missed-cycle family so their ration card is protected from wrongful cancellation and assigned doorstep outreach.
                        </Text>

                        {welfareFlagOpen && (
                          <View>
                            <TextInput
                              style={styles.input}
                              placeholder="Vulnerable Household Ration Card No."
                              value={welfareCardNo}
                              onChangeText={setWelfareCardNo}
                              autoCapitalize="characters"
                            />
                            <TextInput
                              style={styles.input}
                              placeholder="Head of Family Name"
                              value={welfareHeadName}
                              onChangeText={setWelfareHeadName}
                            />
                            <View style={styles.chipRow}>
                              {(['AAY', 'BPL', 'APL'] as const).map(ct => (
                                <TouchableOpacity
                                  key={ct}
                                  style={[styles.typeChip, welfareCardType === ct && styles.typeChipActive]}
                                  onPress={() => setWelfareCardType(ct)}
                                >
                                  <Text style={[styles.typeChipText, welfareCardType === ct && { color: '#fff' }]}>{ct}</Text>
                                </TouchableOpacity>
                              ))}
                            </View>
                            <Text style={styles.label}>Assistance Reason</Text>
                            {([
                              { key: 'BEDRIDDEN_ASSIST', label: 'Bedridden / Elder Needs Doorstep Delivery' },
                              { key: 'MISSED_CYCLES', label: 'Missed Monthly Cycles (Protect Card)' },
                              { key: 'NEIGHBOR_FLAG', label: 'Neighbor Urgent Food Welfare Alert' }
                            ] as const).map(opt => (
                              <TouchableOpacity
                                key={opt.key}
                                style={[styles.memberRow, welfareReason === opt.key && styles.memberSelected]}
                                onPress={() => setWelfareReason(opt.key)}
                              >
                                <Ionicons
                                  name={welfareReason === opt.key ? 'radio-button-on' : 'radio-button-off'}
                                  size={18}
                                  color="#b45309"
                                />
                                <Text style={{ fontWeight: '600', flex: 1, fontSize: 12 }}>{opt.label}</Text>
                              </TouchableOpacity>
                            ))}
                            <TextInput
                              style={styles.input}
                              placeholder="Your Name / Volunteer Role (Optional)"
                              value={welfareReportedBy}
                              onChangeText={setWelfareReportedBy}
                            />
                            <TouchableOpacity
                              style={[styles.primaryBtn, { backgroundColor: '#b45309' }]}
                              onPress={submitWelfareFlag}
                            >
                              <Ionicons name="shield-checkmark-outline" size={18} color="#fff" />
                              <Text style={styles.btnText}>{t.welfareFlagBtn}</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>

                      {/* Pre-Dispatch Allotment Preference & Anganwadi Redirect Card */}
                      <View style={styles.card}>
                        <TouchableOpacity style={styles.rowBetween} onPress={() => setDemandOpen(!demandOpen)}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <Ionicons name="heart-outline" size={20} color="#1b5e20" />
                            <Text style={styles.cardTitle}>{t.demandCardTitle}</Text>
                          </View>
                          <Ionicons name={demandOpen ? 'chevron-up' : 'chevron-down'} size={20} color="#333" />
                        </TouchableOpacity>
                        <Text style={[styles.meta, { marginTop: 4, marginBottom: demandOpen ? 10 : 0 }]}>
                          {myDemandPref
                            ? `Locked: ${myDemandPref.preference_type} (${myDemandPref.requested_rice_kg} kg Rice, ${myDemandPref.requested_ragi_kg} kg Ragi)`
                            : 'Help the Taluk Inspector load exact Rice/Ragi demand or redirect surplus to local Anganwadi.'}
                        </Text>

                        {demandOpen && (
                          <View>
                            {([
                              { key: 'STANDARD', label: t.demandStandard },
                              { key: 'RAGI_MILLET_SWAP', label: t.demandRagiSwap },
                              { key: 'ANGANWADI_REDIRECT', label: t.demandAnganwadi }
                            ] as const).map(opt => (
                              <TouchableOpacity
                                key={opt.key}
                                style={[styles.memberRow, demandPrefType === opt.key && styles.memberSelected]}
                                onPress={() => setDemandPrefType(opt.key)}
                              >
                                <Ionicons
                                  name={demandPrefType === opt.key ? 'radio-button-on' : 'radio-button-off'}
                                  size={18}
                                  color="#1b5e20"
                                />
                                <Text style={{ fontWeight: '600', flex: 1, fontSize: 13 }}>{opt.label}</Text>
                              </TouchableOpacity>
                            ))}

                            {demandPrefType === 'ANGANWADI_REDIRECT' && (
                              <View style={{ marginTop: 6 }}>
                                <TextInput
                                  style={styles.input}
                                  placeholder="Surplus Rice to Redirect (kg, e.g. 2)"
                                  value={demandRedirectKg}
                                  onChangeText={setDemandRedirectKg}
                                  keyboardType="numeric"
                                />
                                <TextInput
                                  style={styles.input}
                                  placeholder="Local Anganwadi / Govt Primary School Name"
                                  value={demandCenterInput}
                                  onChangeText={setDemandCenterInput}
                                />
                              </View>
                            )}

                            <TouchableOpacity style={styles.primaryBtn} onPress={submitDemandPreference}>
                              <Ionicons name="lock-closed-outline" size={17} color="#fff" />
                              <Text style={styles.btnText}>{t.demandSaveBtn}</Text>
                            </TouchableOpacity>

                            {myDemandPref?.certificate_id && (
                              <View style={styles.nutritionCertCard}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                                  <Ionicons name="ribbon" size={18} color="#1b5e20" />
                                  <Text style={{ fontWeight: 'bold', color: '#1b5e20', fontSize: 13 }}>
                                    Village Nutrition Contribution Certificate
                                  </Text>
                                </View>
                                <Text style={styles.receiptLine}>Certificate ID: {myDemandPref.certificate_id}</Text>
                                <Text style={styles.receiptLine}>
                                  Redirected: {myDemandPref.redirect_kg} kg to {myDemandPref.recipient_center}
                                </Text>
                                <Text style={styles.meta}>
                                  SHA-256 Proof: {String(myDemandPref.cert_hash || '').slice(0, 16)}...
                                </Text>
                              </View>
                            )}
                          </View>
                        )}
                      </View>

                      {/* Local Farmer Ragi / Millet Direct Offer Card */}
                      <View style={styles.card}>
                        <TouchableOpacity style={styles.rowBetween} onPress={() => setFarmerOfferOpen(!farmerOfferOpen)}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <Ionicons name="leaf-outline" size={20} color="#1b5e20" />
                            <Text style={styles.cardTitle}>{t.farmerOfferTitle}</Text>
                          </View>
                          <Ionicons name={farmerOfferOpen ? 'chevron-up' : 'chevron-down'} size={20} color="#333" />
                        </TouchableOpacity>
                        <Text style={[styles.meta, { marginTop: 4, marginBottom: farmerOfferOpen ? 10 : 0 }]}>
                          Local taluk farmers can list surplus Ragi or Jowar harvest at MSP directly for {activeCitizenShopId}.
                        </Text>

                        {farmerOfferOpen && (
                          <View>
                            <TextInput
                              style={styles.input}
                              placeholder="Farmer Full Name"
                              value={farmerNameInput}
                              onChangeText={setFarmerNameInput}
                            />
                            <TextInput
                              style={styles.input}
                              placeholder="Village / Hobli Name"
                              value={farmerVillageInput}
                              onChangeText={setFarmerVillageInput}
                            />
                            <View style={styles.chipRow}>
                              {(['RAGI', 'JOWAR'] as const).map(cr => (
                                <TouchableOpacity
                                  key={cr}
                                  style={[styles.typeChip, farmerCropType === cr && styles.typeChipActive]}
                                  onPress={() => setFarmerCropType(cr)}
                                >
                                  <Text style={[styles.typeChipText, farmerCropType === cr && { color: '#fff' }]}>{cr}</Text>
                                </TouchableOpacity>
                              ))}
                            </View>
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                              <TextInput
                                style={[styles.input, { flex: 1 }]}
                                placeholder="Quantity (kg)"
                                value={farmerQtyInput}
                                onChangeText={setFarmerQtyInput}
                                keyboardType="numeric"
                              />
                              <TextInput
                                style={[styles.input, { flex: 1 }]}
                                placeholder="MSP Rs/kg (e.g. 42.90)"
                                value={farmerMspInput}
                                onChangeText={setFarmerMspInput}
                                keyboardType="decimal-pad"
                              />
                            </View>
                            <TouchableOpacity style={styles.primaryBtn} onPress={submitFarmerMilletOffer}>
                              <Ionicons name="leaf-outline" size={17} color="#fff" />
                              <Text style={styles.btnText}>{t.farmerOfferBtn}</Text>
                            </TouchableOpacity>

                            {shopFarmerOffers.length > 0 && (
                              <View style={{ marginTop: 10 }}>
                                <Text style={styles.label}>Village Harvest Offers ({shopFarmerOffers.length})</Text>
                                {shopFarmerOffers.map(fo => (
                                  <View key={fo.offer_id} style={styles.hamletItemRow}>
                                    <View style={styles.rowBetween}>
                                      <Text style={{ fontWeight: 'bold', fontSize: 12, color: '#111' }}>
                                        {fo.farmer_name} ({fo.village_name})
                                      </Text>
                                      <View
                                        style={[
                                          styles.grievanceStatusPill,
                                          { backgroundColor: fo.status === 'PROCURED_TO_FPS' ? '#dcfce7' : '#fef3c7' }
                                        ]}
                                      >
                                        <Text style={styles.grievanceStatusText}>{fo.status}</Text>
                                      </View>
                                    </View>
                                    <Text style={styles.meta}>
                                      {fo.quantity_kg} kg {fo.crop_type} @ Rs {fo.msp_rate_per_kg}/kg MSP
                                    </Text>
                                  </View>
                                ))}
                              </View>
                            )}
                          </View>
                        )}
                      </View>
                    </View>
                  </View>
                )}

                {/* TAB 3: RECORDS (Passbook, Tracked Grievance Status, Smart Card PNG & Drive Backup/Restore) */}
                {citizenTab === 'records' && (
                  <View style={isWide ? styles.gridTwoCol : undefined}>
                    <View style={isWide ? styles.colMain : undefined}>
                      {/* 12-Month Digital Ration Passbook & Quota Breakdown */}
                      <View style={styles.card}>
                        <TouchableOpacity style={styles.rowBetween} onPress={() => setPassbookOpen(!passbookOpen)}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <Ionicons name="book-outline" size={20} color="#1b5e20" />
                            <Text style={styles.cardTitle}>{t.passbookTitle}</Text>
                          </View>
                          <Ionicons name={passbookOpen ? 'chevron-down' : 'chevron-up'} size={20} color="#333" />
                        </TouchableOpacity>
                        <Text style={[styles.meta, { marginTop: 4, marginBottom: 10 }]}>
                          {passbook.length} verified receipt(s) saved locally
                        </Text>

                        {!passbookOpen && (
                          <View>
                            <View style={styles.formulaBox}>
                              <Text style={styles.formulaLabel}>{t.quotaFormulaHeading}</Text>
                              <Text style={styles.formulaVal}>{getQuotaFormulaText()}</Text>
                            </View>

                            <Text style={[styles.label, { marginTop: 10 }]}>{t.passbookHistoryHeading}</Text>
                            {passbook.length === 0 ? (
                              <Text style={styles.meta}>{t.passbookEmpty}</Text>
                            ) : (
                              passbook.map((item, idx) => (
                                <View key={`${item.billingMonth}-${item.rationCardNo}-${idx}`} style={styles.passbookRow}>
                                  <View style={styles.rowBetween}>
                                    <Text style={styles.passbookMonth}>{item.billingMonth} • {item.cardType}</Text>
                                    <Text style={styles.passbookDate}>
                                      {new Date(item.dispensedAt).toLocaleDateString()}
                                    </Text>
                                  </View>
                                  <Text style={styles.passbookCollector}>
                                    Collector: {item.collectedBy}
                                    {item.isProxy && item.proxyName && !item.collectedBy.includes(item.proxyName)
                                      ? ` (Proxy: ${item.proxyName})`
                                      : ''}
                                  </Text>
                                  <Text style={styles.passbookWeights}>
                                    {item.riceKg} kg Rice  |  {item.ragiKg} kg Ragi
                                  </Text>
                                </View>
                              ))
                            )}
                          </View>
                        )}
                      </View>
                    </View>

                    <View style={isWide ? styles.colSide : undefined}>
                      {/* Tracked Grievance Status Card */}
                      <View style={styles.card}>
                        <View style={styles.cardHeaderRow}>
                          <Ionicons name="shield-checkmark-outline" size={20} color="#b45309" />
                          <Text style={styles.cardTitle}>{t.grievanceTicketTitle}</Text>
                        </View>
                        {myGrievance ? (
                          <View style={styles.grievanceTrackCard}>
                            <View style={styles.rowBetween}>
                              <Text style={styles.grievanceTrackTitle}>
                                {myGrievance.ticket_id} • {myGrievance.issue_type}
                              </Text>
                              <View
                                style={[
                                  styles.grievanceStatusPill,
                                  myGrievance.status === 'RESOLVED'
                                    ? { backgroundColor: '#dcfce7' }
                                    : myGrievance.status === 'DEALER_RESPONDED'
                                      ? { backgroundColor: '#dbeafe' }
                                      : { backgroundColor: '#fef3c7' }
                                ]}
                              >
                                <Text style={styles.grievanceStatusText}>{myGrievance.status}</Text>
                              </View>
                            </View>
                            {myGrievance.citizen_note ? (
                              <Text style={[styles.meta, { marginTop: 4 }]}>Your Note: {myGrievance.citizen_note}</Text>
                            ) : null}
                            {myGrievance.dealer_response ? (
                              <Text style={styles.grievanceReplyLine}>
                                Dealer Response: {myGrievance.dealer_response}
                              </Text>
                            ) : (
                              <Text style={styles.meta}>Dealer Response: Pending</Text>
                            )}
                            {myGrievance.inspector_resolution ? (
                              <Text style={[styles.grievanceReplyLine, { color: '#1b5e20' }]}>
                                Inspector Resolution: {myGrievance.inspector_resolution}
                              </Text>
                            ) : null}
                          </View>
                        ) : (
                          <Text style={styles.meta}>
                            No weight or fair-pricing grievance tickets logged for {BILLING_MONTH}. Submit a check on your digital receipt if needed.
                          </Text>
                        )}
                      </View>

                      {/* Smart Card PNG, Google Drive Backup/Restore & Edit Profile Tools */}
                      <View style={styles.card}>
                        <View style={styles.cardHeaderRow}>
                          <Ionicons name="folder-open-outline" size={20} color="#1b5e20" />
                          <Text style={styles.cardTitle}>{t.recordsToolsTitle}</Text>
                        </View>
                        <Text style={styles.meta}>
                          Export your color-coded Smart Ration Card or save an encrypted JSON backup with your photo and 12-month passbook.
                        </Text>

                        <TouchableOpacity style={styles.primaryBtn} onPress={downloadSmartRationCardPng}>
                          <Ionicons name="download-outline" size={18} color="#fff" />
                          <Text style={styles.btnText}>{t.downloadCardBtn} (PNG)</Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={styles.driveBtn} onPress={backupProfileToDriveFile}>
                          <Ionicons name="cloud-download-outline" size={18} color="#333" />
                          <Text style={styles.driveBtnText}>{t.driveBackupBtn}</Text>
                        </TouchableOpacity>

                        {Platform.OS === 'web' && (
                          <TouchableOpacity style={styles.driveBtn} onPress={restoreProfileFromWebFile}>
                            <Ionicons name="cloud-upload-outline" size={18} color="#333" />
                            <Text style={styles.driveBtnText}>{t.driveRestoreBtn}</Text>
                          </TouchableOpacity>
                        )}

                        <TouchableOpacity style={[styles.secondaryBtn, { marginTop: 10, marginBottom: 0 }]} onPress={() => setEditingProfile(true)}>
                          <Ionicons name="create-outline" size={18} color="#1b5e20" />
                          <Text style={styles.secondaryBtnText}>{t.editProfileBtn}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                )}
              </View>
            )
        ) : page === 'OWNER' ? (
          /* PAGE 2: FPS OWNER PORTAL */
          <View>
            {!isOnline && (
              <View style={styles.offlineNoticeBanner}>
                <Ionicons name="cloud-offline-outline" size={20} color="#92400e" />
                <Text style={styles.offlineNoticeText}>{t.offlineOwnerNotice}</Text>
              </View>
            )}

            {!ownerUnlocked ? (
              <View style={[styles.card, { maxWidth: 500, alignSelf: 'center', width: '100%' }]}>
                <View style={styles.cardHeaderRow}>
                  <Ionicons name="finger-print" size={26} color="#1b5e20" />
                  <Text style={styles.cardTitle}>{t.ownerAuthTitle}</Text>
                </View>
                <Text style={styles.meta}>{t.ownerAuthHint}</Text>

                {/* Multi-Shop Selector for FPS Dealer Login */}
                <Text style={styles.label}>{t.selectShopLabel}</Text>
                <TouchableOpacity style={styles.shopSelectBtn} onPress={() => setShopPickerTarget('OWNER')}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.shopSelectCode}>{ownerShopId}</Text>
                    <Text style={styles.shopSelectName}>
                      {shopsList.find(s => s.shop_id === ownerShopId)?.shop_name || 'Select Fair Price Shop'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-down" size={18} color="#1b5e20" />
                </TouchableOpacity>

                <Text style={styles.label}>{t.pinLabel}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter Owner Security PIN"
                  value={ownerPin}
                  onChangeText={setOwnerPin}
                  secureTextEntry
                  keyboardType="numeric"
                />

                <TouchableOpacity style={styles.primaryBtn} onPress={unlockOwnerPortal}>
                  <Ionicons name="finger-print-outline" size={20} color="#fff" />
                  <Text style={styles.btnText}>{t.bioBtn}</Text>
                </TouchableOpacity>

                {/* Collapsible New Fair Price Shop Onboarding */}
                <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#e2e8f0' }}>
                  <TouchableOpacity style={styles.rowBetween} onPress={() => setRegisterShopOpen(!registerShopOpen)}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <Ionicons name="add-circle-outline" size={18} color="#1b5e20" />
                      <Text style={{ fontWeight: 'bold', color: '#1b5e20', fontSize: 13 }}>{t.registerShopToggle}</Text>
                    </View>
                    <Ionicons name={registerShopOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#333" />
                  </TouchableOpacity>

                  {registerShopOpen && (
                    <View style={{ marginTop: 10 }}>
                      <TextInput
                        style={styles.input}
                        placeholder="FPS Code (e.g. FPS-563114-04)"
                        value={regShopId}
                        onChangeText={setRegShopId}
                        autoCapitalize="characters"
                      />
                      <TextInput
                        style={styles.input}
                        placeholder="Shop Name (e.g. FPS #04 - Malur Rural)"
                        value={regShopName}
                        onChangeText={setRegShopName}
                      />
                      <TextInput
                        style={styles.input}
                        placeholder="Village / Town & District"
                        value={regVillageName}
                        onChangeText={setRegVillageName}
                      />
                      <TextInput
                        style={styles.input}
                        placeholder="Taluk Name"
                        value={regTalukName}
                        onChangeText={setRegTalukName}
                      />
                      <TextInput
                        style={styles.input}
                        placeholder="Dealer Full Name"
                        value={regOwnerName}
                        onChangeText={setRegOwnerName}
                      />
                      <TextInput
                        style={styles.input}
                        placeholder="Set Owner Security PIN (min 4 digits)"
                        value={regShopPin}
                        onChangeText={setRegShopPin}
                        secureTextEntry
                        keyboardType="numeric"
                      />
                      <TouchableOpacity style={styles.secondaryBtn} onPress={registerNewFairPriceShop}>
                        <Ionicons name="storefront-outline" size={18} color="#1b5e20" />
                        <Text style={styles.secondaryBtnText}>{t.registerShopBtn}</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              </View>
            ) : (
              <View>
                {/* Emergency Relief Fast-Dispense Card (Appears automatically when emergency_mode === 1) */}
                {Number(shopSession?.emergency_mode || 0) === 1 && (
                  <View style={styles.emergencyOwnerCard}>
                    <View style={[styles.rowBetween, { flexWrap: 'wrap', marginBottom: 6 }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                        <Ionicons name="alert-circle" size={24} color="#b71c1c" />
                        <Text style={styles.emergencyBannerTitle}>
                          {t.emergencyDispenseTitle}
                        </Text>
                      </View>
                      <View style={styles.emergencyKitBadge}>
                        <Text style={styles.emergencyKitBadgeText}>
                          {shopSession.emergency_kits_remaining ?? 0} / {shopSession.emergency_kits_total ?? 0} Kits Remaining
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.emergencyBannerBody}>
                      {shopSession.emergency_title || 'Emergency Relief'} • {shopSession.emergency_kit_desc || 'Relief Kit'}
                    </Text>
                    <View style={{ flexDirection: isWide ? 'row' : 'column', gap: 8, marginTop: 10 }}>
                      <TextInput
                        style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: '#fff' }]}
                        placeholder="Beneficiary ID (Ration Card / Phone / Aadhaar Last-4)"
                        value={reliefBenId}
                        onChangeText={setReliefBenId}
                        autoCapitalize="characters"
                      />
                      <TextInput
                        style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: '#fff' }]}
                        placeholder="Beneficiary Full Name"
                        value={reliefBenName}
                        onChangeText={setReliefBenName}
                      />
                      <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: '#b71c1c', marginTop: 0, paddingHorizontal: 16 }]}
                        onPress={dispenseEmergencyReliefKit}
                      >
                        <Ionicons name="medkit-outline" size={18} color="#fff" />
                        <Text style={styles.btnText}>{t.emergencyDispenseBtn}</Text>
                      </TouchableOpacity>
                    </View>
                    {lastReliefReceipt && (
                      <View style={[styles.hashProofPill, { marginTop: 10 }]}>
                        <Ionicons name="checkmark-done-circle" size={15} color="#1b5e20" />
                        <Text style={styles.hashProofText}>
                          Dispensed {lastReliefReceipt.relief_id} to {lastReliefReceipt.beneficiary_name} ({lastReliefReceipt.beneficiary_id}) • SHA-256: {lastReliefReceipt.txHashShort}
                        </Text>
                      </View>
                    )}
                  </View>
                )}

                <View style={isWide ? styles.gridTwoCol : undefined}>
                  <View style={isWide ? styles.colMain : undefined}>
                    <View style={styles.card}>
                    <View style={styles.rowBetween}>
                      <View style={styles.cardHeaderRow}>
                        <Ionicons name="shield-checkmark" size={22} color="#1b5e20" />
                        <Text style={styles.cardTitle}>Authenticated Dealer Shift</Text>
                      </View>
                      <TouchableOpacity style={styles.smallOutlineBtn} onPress={() => setOwnerUnlocked(false)}>
                        <Ionicons name="lock-closed-outline" size={14} color="#1b5e20" />
                        <Text style={styles.smallOutlineText}>Lock</Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={styles.meta}>
                      Auth Method: {ownerBioMethod} • Offline Cache: {cachedPubKeyRaw ? 'Ready' : 'Pending'}
                    </Text>

                    {/* GPS Shift Compliance Badge & Shopfront Counter Display Mode Button */}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10, alignItems: 'center' }}>
                      <View
                        style={[
                          styles.geoStatusPill,
                          shopSession?.shift_geo_status === 'ON_SITE'
                            ? styles.geoOnSite
                            : shopSession?.shift_geo_status === 'OFF_SITE'
                              ? styles.geoOffSite
                              : styles.geoUnverified
                        ]}
                      >
                        <Ionicons
                          name={shopSession?.shift_geo_status === 'ON_SITE' ? 'location' : 'location-outline'}
                          size={14}
                          color={
                            shopSession?.shift_geo_status === 'ON_SITE'
                              ? '#1b5e20'
                              : shopSession?.shift_geo_status === 'OFF_SITE'
                                ? '#b71c1c'
                                : '#475569'
                          }
                        />
                        <Text
                          style={[
                            styles.geoStatusText,
                            {
                              color:
                                shopSession?.shift_geo_status === 'ON_SITE'
                                  ? '#1b5e20'
                                  : shopSession?.shift_geo_status === 'OFF_SITE'
                                    ? '#b71c1c'
                                    : '#475569'
                            }
                          ]}
                        >
                          {shopSession?.shift_geo_status === 'ON_SITE'
                            ? `On-Site Verified (${shopSession?.shift_distance_m ?? 0}m)`
                            : shopSession?.shift_geo_status === 'OFF_SITE'
                              ? `Off-Site Flagged (${shopSession?.shift_distance_m ?? '?'}m)`
                              : 'GPS Unverified'}
                        </Text>
                      </View>

                      <TouchableOpacity style={styles.displayLaunchBtn} onPress={() => setDisplayModeOpen(true)}>
                        <Ionicons name="tv-outline" size={15} color="#fff" />
                        <Text style={styles.photoBtnText}>{t.displayModeBtn}</Text>
                      </TouchableOpacity>
                    </View>

                    {/* Collapsible Godown Dispatch Challan QR Acceptance */}
                    <View style={styles.challanAcceptBox}>
                      <TouchableOpacity
                        style={styles.rowBetween}
                        onPress={() => setChallanAcceptOpen(!challanAcceptOpen)}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                          <MaterialCommunityIcons name="truck-check-outline" size={18} color="#1b5e20" />
                          <Text style={{ fontWeight: 'bold', color: '#1b5e20', fontSize: 13 }}>
                            {t.acceptChallanTitle}
                          </Text>
                        </View>
                        <Ionicons name={challanAcceptOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#1b5e20" />
                      </TouchableOpacity>

                      {challanAcceptOpen && (
                        <View style={{ marginTop: 8 }}>
                          <TextInput
                            style={styles.input}
                            placeholder="Paste signed Godown Challan QR JSON string"
                            value={challanQrPaste}
                            onChangeText={setChallanQrPaste}
                          />
                          <View style={{ flexDirection: 'row', gap: 8 }}>
                            <TextInput
                              style={[styles.input, { flex: 1 }]}
                              placeholder="Actual Rice Received kg (optional)"
                              value={challanRecvRice}
                              onChangeText={setChallanRecvRice}
                              keyboardType="numeric"
                            />
                            <TextInput
                              style={[styles.input, { flex: 1 }]}
                              placeholder="Actual Ragi Received kg (optional)"
                              value={challanRecvRagi}
                              onChangeText={setChallanRecvRagi}
                              keyboardType="numeric"
                            />
                          </View>
                          <TextInput
                            style={styles.input}
                            placeholder="Short-delivery note if actual < dispatched (optional)"
                            value={challanShortageNote}
                            onChangeText={setChallanShortageNote}
                          />
                          <TouchableOpacity style={styles.primaryBtn} onPress={acceptGodownChallan}>
                            <Ionicons name="checkmark-done-outline" size={18} color="#fff" />
                            <Text style={styles.btnText}>{t.acceptChallanBtn}</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                      <TextInput style={[styles.input, { flex: 1 }]} value={distDate} onChangeText={setDistDate} placeholder="YYYY-MM-DD" />
                      <TextInput style={[styles.input, { width: 82 }]} value={startTime} onChangeText={setStartTime} placeholder="09:00" />
                      <TextInput style={[styles.input, { width: 82 }]} value={endTime} onChangeText={setEndTime} placeholder="17:00" />
                    </View>

                    {/* Owner-Declared Commodity Mode & Opening Stock Inputs */}
                    <Text style={styles.label}>{t.commodityModeLabel}</Text>
                    <View style={styles.chipRow}>
                      <TouchableOpacity
                        style={[styles.typeChip, commodityModeInput === 'RICE_AND_RAGI' && styles.typeChipActive]}
                        onPress={() => setCommodityModeInput('RICE_AND_RAGI')}
                      >
                        <Text style={[styles.typeChipText, commodityModeInput === 'RICE_AND_RAGI' && { color: '#fff' }]}>
                          {t.riceAndRagiLabel}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.typeChip, commodityModeInput === 'RICE_ONLY' && styles.typeChipActive]}
                        onPress={() => setCommodityModeInput('RICE_ONLY')}
                      >
                        <Text style={[styles.typeChipText, commodityModeInput === 'RICE_ONLY' && { color: '#fff' }]}>
                          {t.riceOnlyLabel}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.meta}>{t.riceStockLabel}</Text>
                        <TextInput
                          style={styles.input}
                          value={riceStockInput}
                          onChangeText={setRiceStockInput}
                          keyboardType="numeric"
                          placeholder="500"
                        />
                      </View>
                      {commodityModeInput === 'RICE_AND_RAGI' && (
                        <View style={{ flex: 1 }}>
                          <Text style={styles.meta}>{t.ragiStockLabel}</Text>
                          <TextInput
                            style={styles.input}
                            value={ragiStockInput}
                            onChangeText={setRagiStockInput}
                            keyboardType="numeric"
                            placeholder="150"
                          />
                        </View>
                      )}
                    </View>

                    <TouchableOpacity style={styles.primaryBtn} onPress={broadcastStockArrival}>
                      <Ionicons name="megaphone-outline" size={18} color="#fff" />
                      <Text style={styles.btnText}>{t.openQueueBtn}</Text>
                    </TouchableOpacity>

                    {waShareMsg ? (
                      <TouchableOpacity
                        style={styles.waBtn}
                        onPress={() => {
                          if (Platform.OS === 'web' && typeof window !== 'undefined') {
                            window.open(`https://wa.me/?text=${encodeURIComponent(waShareMsg)}`, '_blank');
                          } else {
                            Share.share({ message: waShareMsg });
                          }
                        }}
                      >
                        <Ionicons name="share-social-outline" size={18} color="#fff" />
                        <Text style={styles.btnText}>{t.shareWaBtn}</Text>
                      </TouchableOpacity>
                    ) : null}

                    <TouchableOpacity
                      style={styles.accentBtn}
                      onPress={async () => {
                        if (!permission?.granted && Platform.OS !== 'web') await requestPermission();
                        scanLockRef.current = false;
                        setScanning(!scanning);
                      }}
                    >
                      <Ionicons name="qr-code-outline" size={18} color="#fff" />
                      <Text style={styles.btnText}>{scanning ? t.closeScanBtn : t.scanQrBtn}</Text>
                    </TouchableOpacity>

                    {/* Ration-Over-Sound Keypad Phone Receiver Button */}
                    <TouchableOpacity
                      style={styles.audioRecvBtn}
                      onPress={() => {
                        setDtmfCodeInput('');
                        setDtmfStatusMsg('');
                        setDtmfModalOpen(true);
                      }}
                    >
                      <Ionicons name="mic-outline" size={18} color="#fff" />
                      <Text style={styles.btnText}>{t.receiveAudioBtn}</Text>
                    </TouchableOpacity>

                    {offlineScans.length > 0 && (
                      <TouchableOpacity style={styles.syncBtn} onPress={syncOfflineRecords}>
                        <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
                        <Text style={styles.btnText}>{t.syncOfflineBtn} ({offlineScans.length})</Text>
                      </TouchableOpacity>
                    )}

                    <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#eee' }}>
                      <Text style={styles.meta}>Manual QR Pass Verification (Online & Offline):</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="Paste QR Pass payload string"
                        value={manualQrPaste}
                        onChangeText={setManualQrPaste}
                      />
                      <TouchableOpacity
                        style={styles.secondaryBtn}
                        onPress={() => manualQrPaste.trim() && processScannedQr(manualQrPaste)}
                      >
                        <Ionicons name="volume-high-outline" size={18} color="#1b5e20" />
                        <Text style={styles.secondaryBtnText}>Verify Pass & Play Audio Confirmation</Text>
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity style={styles.driveBtn} onPress={exportLedgerCsv}>
                      <Ionicons name="document-text-outline" size={18} color="#333" />
                      <Text style={styles.driveBtnText}>{t.exportCsvBtn}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.secondaryBtn} onPress={generateClosingCertificate}>
                      <Ionicons name="ribbon-outline" size={18} color="#1b5e20" />
                      <Text style={styles.secondaryBtnText}>{t.closingCertBtn}</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Collapsible Shop & Security Settings Card */}
                  <View style={styles.card}>
                    <TouchableOpacity style={styles.rowBetween} onPress={() => setSettingsOpen(!settingsOpen)}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                        <Ionicons name="settings-outline" size={20} color="#1b5e20" />
                        <Text style={styles.cardTitle}>{t.ownerSettingsTitle}</Text>
                      </View>
                      <Ionicons name={settingsOpen ? 'chevron-up' : 'chevron-down'} size={20} color="#333" />
                    </TouchableOpacity>
                    <Text style={[styles.meta, { marginTop: 4, marginBottom: settingsOpen ? 10 : 0 }]}>
                      {shopSession?.shop_name || 'Fair Price Shop'} • {ownerFpsCode}
                    </Text>

                    {settingsOpen && (
                      <View>
                        <Text style={styles.label}>{t.shopNameLabel}</Text>
                        <TextInput
                          style={styles.input}
                          placeholder="FPS #01 - Bangarapet Rural"
                          value={shopNameInput}
                          onChangeText={setShopNameInput}
                        />

                        <Text style={styles.label}>{t.fpsCodeLabel}</Text>
                        <TextInput
                          style={styles.input}
                          placeholder="FPS-563114-01"
                          value={fpsCodeInput}
                          onChangeText={setFpsCodeInput}
                          autoCapitalize="characters"
                        />

                        <Text style={styles.label}>{t.currentPinLabel}</Text>
                        <TextInput
                          style={styles.input}
                          placeholder="Enter current PIN"
                          value={settingsCurrentPin}
                          onChangeText={setSettingsCurrentPin}
                          secureTextEntry
                          keyboardType="numeric"
                        />

                        <Text style={styles.label}>{t.newPinLabel}</Text>
                        <TextInput
                          style={styles.input}
                          placeholder="Enter new 4-6 digit PIN"
                          value={settingsNewPin}
                          onChangeText={setSettingsNewPin}
                          secureTextEntry
                          keyboardType="numeric"
                        />

                        {settingsNewPin.trim().length > 0 && (
                          <View>
                            <Text style={styles.label}>{t.confirmPinLabel}</Text>
                            <TextInput
                              style={styles.input}
                              placeholder="Re-enter new PIN"
                              value={settingsConfirmPin}
                              onChangeText={setSettingsConfirmPin}
                              secureTextEntry
                              keyboardType="numeric"
                            />
                          </View>
                        )}

                        <Text style={styles.label}>Shop GPS Coordinates (For 150m Shift Geo-Fence & Directions)</Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <TextInput
                            style={[styles.input, { flex: 1 }]}
                            placeholder="Latitude (e.g. 12.9912)"
                            value={ownerShopLat}
                            onChangeText={setOwnerShopLat}
                          />
                          <TextInput
                            style={[styles.input, { flex: 1 }]}
                            placeholder="Longitude (e.g. 78.1785)"
                            value={ownerShopLng}
                            onChangeText={setOwnerShopLng}
                          />
                        </View>
                        <TouchableOpacity style={styles.secondaryBtn} onPress={captureCurrentShopGps}>
                          <Ionicons name="locate-outline" size={16} color="#1b5e20" />
                          <Text style={styles.secondaryBtnText}>{t.captureGpsBtn}</Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={styles.primaryBtn} onPress={saveOwnerSecuritySettings}>
                          <Ionicons name="shield-checkmark-outline" size={18} color="#fff" />
                          <Text style={styles.btnText}>{t.saveSettingsBtn}</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>

                  {scanning && (
                    <View style={styles.cameraBox}>
                      <CameraView
                        style={{ flex: 1 }}
                        facing="back"
                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                        onBarcodeScanned={({ data }) => {
                          if (scanLockRef.current) return;
                          scanLockRef.current = true;
                          setScanning(false);
                          processScannedQr(data);
                        }}
                      />
                    </View>
                  )}

                  {lastScannedReceipt && (
                    <TouchableOpacity style={styles.receiptBox} onPress={() => setScanVerifyModalOpen(true)}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        {lastScannedReceipt.photo ? (
                          <Image source={{ uri: lastScannedReceipt.photo }} style={styles.receiptThumb} />
                        ) : (
                          <View style={styles.receiptThumbPlaceholder}>
                            <Ionicons name="person" size={26} color="#1b5e20" />
                          </View>
                        )}
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                            <Ionicons name="volume-high" size={18} color="#1b5e20" />
                            <Text style={styles.receiptHeader}>
                              {lastScannedReceipt.mode} (Token #{lastScannedReceipt.tokenNumber})
                            </Text>
                          </View>
                          <Text style={styles.receiptLine}>Collector: {lastScannedReceipt.collectedBy} ({lastScannedReceipt.cardType})</Text>
                          <View style={styles.receiptWeightRow}>
                            <View style={styles.receiptWeightPill}>
                              <Text style={styles.receiptWeightText}>Rice: {lastScannedReceipt.riceKg} kg</Text>
                            </View>
                            <View style={[styles.receiptWeightPill, Number(lastScannedReceipt.ragiKg || 0) === 0 && styles.receiptWeightPillMuted]}>
                              <Text style={[styles.receiptWeightText, Number(lastScannedReceipt.ragiKg || 0) === 0 && { color: '#64748b' }]}>
                                Ragi: {lastScannedReceipt.ragiKg} kg{Number(lastScannedReceipt.ragiKg || 0) === 0 ? ` (${t.ragiNotAllotted})` : ''}
                              </Text>
                            </View>
                          </View>
                        </View>
                      </View>
                    </TouchableOpacity>
                  )}
                </View>

                <View style={isWide ? styles.colSide : undefined}>
                  {/* Owner Dashboard Transparency Summary Card */}
                  {transparencySummary && (
                    <View style={styles.card}>
                      <View style={styles.rowBetween}>
                        <View style={styles.cardHeaderRow}>
                          <Ionicons name="shield-checkmark-outline" size={20} color="#1b5e20" />
                          <Text style={styles.cardTitle}>{t.transparencyScoreLabel}</Text>
                        </View>
                        <View style={styles.liveBadge}>
                          <Text style={styles.liveBadgeText}>{transparencySummary.scorePercent}%</Text>
                        </View>
                      </View>
                      <Text style={styles.meta}>
                        Verified receipt audits this month: {transparencySummary.totalRatings}
                      </Text>
                      <View style={styles.ownerAuditGrid}>
                        <View style={[styles.ownerAuditTile, { backgroundColor: '#e8f5e9', borderColor: '#a5d6a7' }]}>
                          <Text style={[styles.ownerAuditVal, { color: '#1b5e20' }]}>{transparencySummary.exactWeightCount}</Text>
                          <Text style={styles.ownerAuditLabel}>{t.auditExactWeight}</Text>
                        </View>
                        <View style={[styles.ownerAuditTile, { backgroundColor: '#fef3c7', borderColor: '#fcd34d' }]}>
                          <Text style={[styles.ownerAuditVal, { color: '#b45309' }]}>{transparencySummary.lessWeightCount}</Text>
                          <Text style={styles.ownerAuditLabel}>{t.auditLessWeight}</Text>
                        </View>
                        <View style={[styles.ownerAuditTile, { backgroundColor: '#fee2e2', borderColor: '#fca5a5' }]}>
                          <Text style={[styles.ownerAuditVal, { color: '#b71c1c' }]}>{transparencySummary.extraMoneyCount}</Text>
                          <Text style={styles.ownerAuditLabel}>{t.auditExtraMoney}</Text>
                        </View>
                      </View>
                    </View>
                  )}

                  <View style={styles.card}>
                    <View style={styles.cardHeaderRow}>
                      <Ionicons name="list-outline" size={20} color="#1b5e20" />
                      <Text style={styles.cardTitle}>Live Distribution Queue ({queueList.length})</Text>
                    </View>
                    {queueList.length === 0 ? (
                      <Text style={styles.meta}>No slots booked yet for {BILLING_MONTH}.</Text>
                    ) : (
                      queueList.map(b => (
                        <View key={b.ration_card_no} style={styles.queueRow}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            {!liteMode && b.head_photo ? (
                              <Image source={{ uri: b.head_photo }} style={styles.queueThumb} />
                            ) : (
                              <View style={styles.queueThumbPlaceholder}>
                                <Ionicons name="person" size={16} color="#6b7280" />
                              </View>
                            )}
                            <View style={{ flex: 1 }}>
                              <Text style={{ fontWeight: '600', fontSize: 13 }}>
                                #{b.token_number} ({b.slot_start}-{b.slot_end}) • {b.head_name}
                              </Text>
                              <Text style={{ color: '#555', fontSize: 11 }}>
                                {b.ration_card_no} [{b.card_type}] {b.is_portability ? '• ONORC' : ''}
                              </Text>
                            </View>
                          </View>
                          <Text
                            style={{
                              color: b.status === 'DISPENSED' ? '#1b5e20' : b.status === 'PARTIAL' ? '#0277bd' : '#e65100',
                              fontWeight: 'bold',
                              fontSize: 12
                            }}
                          >
                            {b.status === 'DISPENSED' ? 'Delivered' : b.status === 'PARTIAL' ? 'Partial' : 'Scheduled'}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>

                  {/* Owner Right-to-Respond Citizen Grievance Inbox */}
                  <View style={styles.card}>
                    <View style={styles.rowBetween}>
                      <View style={styles.cardHeaderRow}>
                        <Ionicons name="chatbox-ellipses-outline" size={20} color="#b45309" />
                        <Text style={styles.cardTitle}>{t.ownerGrievanceTitle}</Text>
                      </View>
                      <TouchableOpacity style={styles.smallOutlineBtn} onPress={() => fetchOwnerGrievances()}>
                        <Ionicons name="refresh-outline" size={14} color="#1b5e20" />
                        <Text style={styles.smallOutlineText}>Refresh</Text>
                      </TouchableOpacity>
                    </View>

                    {ownerGrievances.length === 0 ? (
                      <Text style={styles.meta}>No grievance tickets logged for {ownerShopId} this month.</Text>
                    ) : (
                      ownerGrievances.map(g => (
                        <View key={g.ticket_id} style={styles.grievanceInboxCard}>
                          <View style={styles.rowBetween}>
                            <Text style={{ fontWeight: 'bold', color: '#111', fontSize: 13 }}>
                              {g.ticket_id} • {g.issue_type}
                            </Text>
                            <View style={[styles.grievanceStatusPill, { backgroundColor: g.status === 'RESOLVED' ? '#dcfce7' : '#fef3c7' }]}>
                              <Text style={styles.grievanceStatusText}>{g.status}</Text>
                            </View>
                          </View>
                          <Text style={styles.meta}>Card: {g.ration_card_no}</Text>
                          {g.citizen_note ? <Text style={{ fontSize: 12, color: '#334155', marginBottom: 6 }}>Citizen Note: {g.citizen_note}</Text> : null}
                          {g.dealer_response ? (
                            <Text style={styles.grievanceReplyLine}>Your Response: {g.dealer_response}</Text>
                          ) : null}
                          {g.status !== 'RESOLVED' && (
                            <View style={{ marginTop: 6 }}>
                              <TextInput
                                style={styles.input}
                                placeholder="Enter explanation / weighment proof response"
                                value={ownerReplyMap[g.ticket_id] || ''}
                                onChangeText={val => setOwnerReplyMap(prev => ({ ...prev, [g.ticket_id]: val }))}
                              />
                              <TouchableOpacity style={styles.secondaryBtn} onPress={() => respondToGrievance(g.ticket_id)}>
                                <Ionicons name="send-outline" size={15} color="#1b5e20" />
                                <Text style={styles.secondaryBtnText}>{t.submitReplyBtn}</Text>
                              </TouchableOpacity>
                            </View>
                          )}
                        </View>
                      ))
                    )}
                  </View>

                  {/* Collapsible Doorstep Welfare Outreach List (Silent Hunger Radar) */}
                  <View style={styles.card}>
                    <TouchableOpacity
                      style={styles.rowBetween}
                      onPress={() => {
                        const next = !ownerWelfareOpen;
                        setOwnerWelfareOpen(next);
                        if (next) fetchOwnerWelfareAlerts(ownerShopId);
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                        <Ionicons name="shield-half-outline" size={20} color="#b45309" />
                        <Text style={styles.cardTitle}>
                          {t.ownerWelfareTitle} ({ownerWelfareAlerts.filter(a => a.status !== 'ASSISTED').length})
                        </Text>
                      </View>
                      <Ionicons name={ownerWelfareOpen ? 'chevron-up' : 'chevron-down'} size={20} color="#333" />
                    </TouchableOpacity>
                    <Text style={[styles.meta, { marginTop: 4, marginBottom: ownerWelfareOpen ? 10 : 0 }]}>
                      Vulnerable or missed-cycle households protected for doorstep outreach at {ownerShopId}.
                    </Text>

                    {ownerWelfareOpen && (
                      <View>
                        {ownerWelfareAlerts.length === 0 ? (
                          <Text style={styles.meta}>No vulnerable household welfare alerts for {ownerShopId}.</Text>
                        ) : (
                          ownerWelfareAlerts.map(w => (
                            <View key={w.alert_id} style={styles.grievanceInboxCard}>
                              <View style={[styles.rowBetween, { flexWrap: 'wrap' }]}>
                                <Text style={{ fontWeight: 'bold', color: '#111', fontSize: 13 }}>
                                  {w.head_name} ({w.card_type})
                                </Text>
                                <View
                                  style={[
                                    styles.grievanceStatusPill,
                                    {
                                      backgroundColor:
                                        w.status === 'ASSISTED'
                                          ? '#dcfce7'
                                          : w.status === 'VISIT_ASSIGNED'
                                            ? '#dbeafe'
                                            : '#fef3c7'
                                    }
                                  ]}
                                >
                                  <Text style={styles.grievanceStatusText}>{w.status}</Text>
                                </View>
                              </View>
                              <Text style={styles.meta}>
                                Card: {w.ration_card_no} • Reason: {w.reason} • Missed: {w.missed_months} mo
                              </Text>
                              {w.volunteer_note ? (
                                <Text style={styles.grievanceReplyLine}>Outreach Note: {w.volunteer_note}</Text>
                              ) : null}
                              {w.status !== 'ASSISTED' && (
                                <View style={{ marginTop: 6 }}>
                                  <TextInput
                                    style={styles.input}
                                    placeholder="Volunteer visit or doorstep delivery note"
                                    value={welfareNoteMap[w.alert_id] || ''}
                                    onChangeText={val => setWelfareNoteMap(prev => ({ ...prev, [w.alert_id]: val }))}
                                  />
                                  <View style={{ flexDirection: 'row', gap: 8 }}>
                                    {w.status === 'OPEN' && (
                                      <TouchableOpacity
                                        style={[styles.photoOutlineBtn, { flex: 1, justifyContent: 'center' }]}
                                        onPress={() => updateWelfareAlert(w.alert_id, 'VISIT_ASSIGNED', 'OWNER')}
                                      >
                                        <Ionicons name="walk-outline" size={14} color="#1b5e20" />
                                        <Text style={styles.photoOutlineText}>Visit Assigned</Text>
                                      </TouchableOpacity>
                                    )}
                                    <TouchableOpacity
                                      style={[styles.photoBtn, { flex: 1, justifyContent: 'center' }]}
                                      onPress={() => updateWelfareAlert(w.alert_id, 'ASSISTED', 'OWNER')}
                                    >
                                      <Ionicons name="checkmark-done-outline" size={14} color="#fff" />
                                      <Text style={styles.photoBtnText}>{t.welfareAssistedBtn}</Text>
                                    </TouchableOpacity>
                                  </View>
                                </View>
                              )}
                            </View>
                          ))
                        )}
                      </View>
                    )}
                  </View>
                </View>
              </View>
              </View>
            )}
          </View>
        ) : page === 'INSPECTOR' ? (
          /* PAGE 3: TALUK FOOD INSPECTOR PORTAL (#/inspector) */
          <View>
            {!inspectorUnlocked || !inspectorOverview ? (
              <View style={[styles.card, { maxWidth: 480, alignSelf: 'center', width: '100%' }]}>
                <View style={styles.cardHeaderRow}>
                  <Ionicons name="shield-checkmark" size={26} color="#1e40af" />
                  <Text style={styles.cardTitle}>{t.inspectorAuthTitle}</Text>
                </View>
                <Text style={styles.meta}>{t.inspectorAuthHint}</Text>

                <Text style={styles.label}>{t.inspectorPinLabel}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter Officer Access PIN"
                  value={inspectorPin}
                  onChangeText={setInspectorPin}
                  secureTextEntry
                  keyboardType="numeric"
                />

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#1e40af' }]}
                  onPress={() => fetchInspectorOverview(inspectorPin, false)}
                >
                  <Ionicons name="analytics-outline" size={20} color="#fff" />
                  <Text style={styles.btnText}>{t.inspectorUnlockBtn}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                {/* Inspector Top Action Bar */}
                <View style={styles.card}>
                  <View style={[styles.rowBetween, { flexWrap: 'wrap' }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons name="analytics" size={22} color="#1e40af" />
                      <View>
                        <Text style={styles.cardTitle}>Taluk Live PDS Oversight ({BILLING_MONTH})</Text>
                        <Text style={[styles.meta, { marginBottom: 0 }]}>{t.liveAutoRefresh}</Text>
                      </View>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                      <TouchableOpacity style={[styles.photoBtn, { backgroundColor: '#1e40af' }]} onPress={verifyLedgerIntegrity}>
                        <Ionicons name="link-outline" size={16} color="#fff" />
                        <Text style={styles.photoBtnText}>{t.verifyLedgerBtn}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.photoBtn} onPress={exportTalukAuditCsv}>
                        <Ionicons name="download-outline" size={16} color="#fff" />
                        <Text style={styles.photoBtnText}>{t.exportTalukCsvBtn}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.smallOutlineBtn}
                        onPress={() => setInspectorUnlocked(false)}
                      >
                        <Ionicons name="lock-closed-outline" size={14} color="#1b5e20" />
                        <Text style={styles.smallOutlineText}>Lock</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Hash-Chain Integrity Verification Banner */}
                  {ledgerVerifyResult && (
                    <View
                      style={[
                        styles.ledgerVerifyBanner,
                        ledgerVerifyResult.intact ? styles.ledgerIntact : styles.ledgerBroken
                      ]}
                    >
                      <Ionicons
                        name={ledgerVerifyResult.intact ? 'shield-checkmark' : 'alert-circle'}
                        size={20}
                        color={ledgerVerifyResult.intact ? '#1b5e20' : '#b71c1c'}
                      />
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 12,
                          fontWeight: 'bold',
                          color: ledgerVerifyResult.intact ? '#1b5e20' : '#b71c1c'
                        }}
                      >
                        {ledgerVerifyResult.intact
                          ? `Ledger Intact: ${ledgerVerifyResult.totalEntries} Transactions Verified | Head Hash: ${String(ledgerVerifyResult.latestHash || '').slice(0, 14)}...`
                          : `TAMPER DETECTED at Ledger Sequence #${ledgerVerifyResult.brokenAtSeq}!`}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Taluk Stock Re-allocation Suggestions Banner */}
                {Array.isArray(inspectorOverview.reallocationSuggestions) &&
                  inspectorOverview.reallocationSuggestions.length > 0 && (
                    <View style={styles.reallocationBanner}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                        <Ionicons name="swap-horizontal" size={18} color="#92400e" />
                        <Text style={{ fontWeight: 'bold', color: '#92400e', fontSize: 14 }}>{t.reallocationTitle}</Text>
                      </View>
                      {inspectorOverview.reallocationSuggestions.map((sug: any, idx: number) => (
                        <Text key={idx} style={{ fontSize: 12, color: '#78350f', marginBottom: 4 }}>
                          • Transfer {sug.suggestedRiceKg} kg Rice from {sug.fromShopId} to {sug.toShopId}: {sug.reason}
                        </Text>
                      ))}
                    </View>
                  )}

                {/* Phase 7 #3: One-Click Disaster & Emergency Relief Control Card */}
                <View style={styles.card}>
                  <TouchableOpacity
                    style={styles.rowBetween}
                    onPress={() => setEmergencyControlOpen(!emergencyControlOpen)}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Ionicons name="medkit-outline" size={22} color="#b71c1c" />
                      <Text style={styles.cardTitle}>{t.emergencyControlTitle}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {inspectorOverview.shops.some((s: any) => Number(s.emergency_mode || 0) === 1) && (
                        <View style={styles.emergencyKitBadge}>
                          <Text style={styles.emergencyKitBadgeText}>ACTIVE</Text>
                        </View>
                      )}
                      <Ionicons name={emergencyControlOpen ? 'chevron-up' : 'chevron-down'} size={20} color="#333" />
                    </View>
                  </TouchableOpacity>
                  <Text style={[styles.meta, { marginTop: 4, marginBottom: emergencyControlOpen ? 10 : 0 }]}>
                    Convert any Fair Price Shop (or all Taluk shops) into a disaster relief center with instant SHA-256 kit tracking.
                  </Text>

                  {emergencyControlOpen && (
                    <View>
                      <Text style={styles.label}>Target Fair Price Shop(s)</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                        <TouchableOpacity
                          style={[
                            styles.smallOutlineBtn,
                            emergencyTargetShop === 'ALL' && { backgroundColor: '#b71c1c', borderColor: '#b71c1c' }
                          ]}
                          onPress={() => setEmergencyTargetShop('ALL')}
                        >
                          <Text style={[styles.smallOutlineText, emergencyTargetShop === 'ALL' && { color: '#fff' }]}>
                            ALL SHOPS
                          </Text>
                        </TouchableOpacity>
                        {shopsList.map(s => (
                          <TouchableOpacity
                            key={s.shop_id}
                            style={[
                              styles.smallOutlineBtn,
                              emergencyTargetShop === s.shop_id && { backgroundColor: '#b71c1c', borderColor: '#b71c1c' }
                            ]}
                            onPress={() => setEmergencyTargetShop(s.shop_id)}
                          >
                            <Text style={[styles.smallOutlineText, emergencyTargetShop === s.shop_id && { color: '#fff' }]}>
                              {s.shop_id}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>

                      <TextInput
                        style={styles.input}
                        placeholder="Emergency Relief Title"
                        value={emergencyTitleInput}
                        onChangeText={setEmergencyTitleInput}
                      />
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TextInput
                          style={[styles.input, { width: 120 }]}
                          placeholder="Kit Count"
                          value={emergencyKitsInput}
                          onChangeText={setEmergencyKitsInput}
                          keyboardType="numeric"
                        />
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          placeholder="Kit Contents Description"
                          value={emergencyKitDescInput}
                          onChangeText={setEmergencyKitDescInput}
                        />
                      </View>

                      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                        <TouchableOpacity
                          style={[styles.primaryBtn, { flex: 1, backgroundColor: '#b71c1c' }]}
                          onPress={() => toggleEmergencyReliefMode(true)}
                        >
                          <Ionicons name="alert-circle-outline" size={18} color="#fff" />
                          <Text style={styles.btnText}>{t.emergencyActivateBtn}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.secondaryBtn, { flex: 1, marginTop: 8, marginBottom: 0 }]}
                          onPress={() => toggleEmergencyReliefMode(false)}
                        >
                          <Ionicons name="checkmark-circle-outline" size={18} color="#1b5e20" />
                          <Text style={styles.secondaryBtnText}>{t.emergencyDeactivateBtn}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>

                {/* Collapsible Godown-to-Shop Dispatch Challan QR Generator */}
                <View style={styles.card}>
                  <TouchableOpacity style={styles.rowBetween} onPress={() => setChallanGenOpen(!challanGenOpen)}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <MaterialCommunityIcons name="truck-delivery-outline" size={22} color="#1e40af" />
                      <Text style={styles.cardTitle}>{t.dispatchChallanTitle}</Text>
                    </View>
                    <Ionicons name={challanGenOpen ? 'chevron-up' : 'chevron-down'} size={20} color="#333" />
                  </TouchableOpacity>

                  {challanGenOpen && (
                    <View style={{ marginTop: 10 }}>
                      <Text style={styles.label}>Target Fair Price Shop</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                        {shopsList.map(s => (
                          <TouchableOpacity
                            key={s.shop_id}
                            style={[
                              styles.smallOutlineBtn,
                              challanShopId === s.shop_id && { backgroundColor: '#1e40af', borderColor: '#1e40af' }
                            ]}
                            onPress={() => setChallanShopId(s.shop_id)}
                          >
                            <Text style={[styles.smallOutlineText, challanShopId === s.shop_id && { color: '#fff' }]}>
                              {s.shop_id}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>

                      <TextInput
                        style={styles.input}
                        placeholder="Lorry Number (e.g. KA-07-A-4821)"
                        value={challanLorryNo}
                        onChangeText={setChallanLorryNo}
                        autoCapitalize="characters"
                      />

                      {/* Pre-Dispatch Village Demand Auto-Fill */}
                      <TouchableOpacity style={styles.secondaryBtn} onPress={loadInspectorDemandSummary}>
                        <Ionicons name="stats-chart-outline" size={16} color="#1b5e20" />
                        <Text style={styles.secondaryBtnText}>{t.loadDemandBtn}</Text>
                      </TouchableOpacity>

                      {inspectorDemandSummary && inspectorDemandSummary.shopId === challanShopId && (
                        <View style={styles.demandSummaryBox}>
                          <Text style={{ fontWeight: 'bold', color: '#1b5e20', fontSize: 12 }}>
                            Locked Village Demand ({inspectorDemandSummary.totalHouseholdsLocked} Households)
                          </Text>
                          <Text style={styles.meta}>
                            Recommended Dispatch: {inspectorDemandSummary.totalRecommendedRiceKg} kg Rice | {inspectorDemandSummary.totalRecommendedRagiKg} kg Ragi
                          </Text>
                          {inspectorDemandSummary.totalAnganwadiRedirectKg > 0 && (
                            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#01579b', marginBottom: 4 }}>
                              Anganwadi / Govt School Mid-Day Meal Redirect: {inspectorDemandSummary.totalAnganwadiRedirectKg} kg
                            </Text>
                          )}
                          {(inspectorDemandSummary.redirectCenters || []).map((c: any, idx: number) => (
                            <Text key={idx} style={{ fontSize: 11, color: '#334155' }}>
                              • {c.center}: {c.totalKg} kg ({c.contributorCount} households)
                            </Text>
                          ))}
                        </View>
                      )}

                      <View style={styles.chipRow}>
                        <TouchableOpacity
                          style={[styles.typeChip, challanMode === 'RICE_AND_RAGI' && styles.typeChipActive]}
                          onPress={() => setChallanMode('RICE_AND_RAGI')}
                        >
                          <Text style={[styles.typeChipText, challanMode === 'RICE_AND_RAGI' && { color: '#fff' }]}>
                            {t.riceAndRagiLabel}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.typeChip, challanMode === 'RICE_ONLY' && styles.typeChipActive]}
                          onPress={() => setChallanMode('RICE_ONLY')}
                        >
                          <Text style={[styles.typeChipText, challanMode === 'RICE_ONLY' && { color: '#fff' }]}>
                            {t.riceOnlyLabel}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          placeholder="Rice Dispatch kg"
                          value={challanRiceInput}
                          onChangeText={setChallanRiceInput}
                          keyboardType="numeric"
                        />
                        {challanMode === 'RICE_AND_RAGI' && (
                          <TextInput
                            style={[styles.input, { flex: 1 }]}
                            placeholder="Ragi Dispatch kg"
                            value={challanRagiInput}
                            onChangeText={setChallanRagiInput}
                            keyboardType="numeric"
                          />
                        )}
                      </View>

                      <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: '#1e40af' }]}
                        onPress={createGodownChallan}
                      >
                        <Ionicons name="qr-code-outline" size={18} color="#fff" />
                        <Text style={styles.btnText}>{t.generateChallanBtn}</Text>
                      </TouchableOpacity>

                      {generatedChallan?.challanQrString && (
                        <View style={styles.qrBox}>
                          <QRCode value={generatedChallan.challanQrString} size={170} />
                          <Text style={styles.qrHint}>
                            Challan {generatedChallan.challan.challan_id} • {generatedChallan.challan.shop_id} ({generatedChallan.challan.lorry_number})
                          </Text>
                          <Text style={styles.meta}>
                            Dispatched: {generatedChallan.challan.rice_kg} kg Rice | {generatedChallan.challan.ragi_kg} kg Ragi
                          </Text>
                          {Platform.OS === 'web' && (
                            <TouchableOpacity
                              style={styles.smallOutlineBtn}
                              onPress={() => {
                                if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.clipboard) {
                                  navigator.clipboard.writeText(generatedChallan.challanQrString);
                                  notify('success', 'Signed Godown Challan QR copied to clipboard.');
                                }
                              }}
                            >
                              <Ionicons name="copy-outline" size={14} color="#1b5e20" />
                              <Text style={styles.smallOutlineText}>Copy Challan QR</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      )}
                    </View>
                  )}
                </View>

                {/* Top 4 Taluk KPI Summary Cards */}
                <View style={styles.kpiGrid}>
                  <View style={styles.kpiCard}>
                    <Ionicons name="storefront-outline" size={22} color="#1e40af" />
                    <Text style={styles.kpiVal}>{inspectorOverview.kpis.totalShops}</Text>
                    <Text style={styles.kpiLabel}>Active FPS Shops</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Ionicons name="finger-print-outline" size={22} color="#1b5e20" />
                    <Text style={[styles.kpiVal, { color: '#1b5e20' }]}>
                      {inspectorOverview.kpis.shiftsVerifiedToday} / {inspectorOverview.kpis.totalShops}
                    </Text>
                    <Text style={styles.kpiLabel}>Biometric Shifts Verified Today</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Ionicons name="cube-outline" size={22} color="#0277bd" />
                    <Text style={[styles.kpiVal, { color: '#0277bd' }]}>
                      {inspectorOverview.kpis.totalDispensed} / {inspectorOverview.kpis.totalBooked}
                    </Text>
                    <Text style={styles.kpiLabel}>
                      Rations Dispensed ({Math.round(inspectorOverview.kpis.totalRiceDispensedKg)} kg Rice, {Math.round(inspectorOverview.kpis.totalRagiDispensedKg)} kg Ragi)
                    </Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Ionicons
                      name={inspectorOverview.kpis.totalAlerts > 0 ? 'warning-outline' : 'shield-checkmark-outline'}
                      size={22}
                      color={inspectorOverview.kpis.totalAlerts > 0 ? '#c62828' : '#1b5e20'}
                    />
                    <Text
                      style={[
                        styles.kpiVal,
                        { color: inspectorOverview.kpis.overallTransparencyPercent >= 90 ? '#1b5e20' : '#c62828' }
                      ]}
                    >
                      {inspectorOverview.kpis.overallTransparencyPercent}%
                    </Text>
                    <Text style={styles.kpiLabel}>
                      Taluk Transparency • {inspectorOverview.kpis.totalAlerts} Alert(s)
                    </Text>
                  </View>
                </View>

                {/* Live Shop Monitoring List */}
                <View style={styles.card}>
                  <View style={styles.cardHeaderRow}>
                    <Ionicons name="list-circle-outline" size={22} color="#1e40af" />
                    <Text style={styles.cardTitle}>Live Fair Price Shop Monitoring ({inspectorOverview.shops.length})</Text>
                  </View>

                  {inspectorOverview.shops.map((s: any) => {
                    const riceTot = Number(s.rice_stock_total_kg || 500);
                    const riceRem = Math.max(0, Number(s.rice_stock_remaining_kg ?? riceTot));
                    const ricePct = riceTot > 0 ? Math.min(100, Math.round((riceRem / riceTot) * 100)) : 0;
                    const riceColor = getStockColor(riceRem, riceTot);

                    const ragiTot = Number(s.ragi_stock_total_kg || 0);
                    const ragiRem = Math.max(0, Number(s.ragi_stock_remaining_kg ?? ragiTot));
                    const ragiPct = ragiTot > 0 ? Math.min(100, Math.round((ragiRem / ragiTot) * 100)) : 0;
                    const ragiColor = getStockColor(ragiRem, ragiTot);

                    return (
                      <View key={s.shop_id} style={styles.inspectorShopCard}>
                        <View style={[styles.rowBetween, { flexWrap: 'wrap', marginBottom: 6 }]}>
                          <View style={{ flex: 1, minWidth: 200 }}>
                            <Text style={styles.inspectorShopName}>{s.shop_name}</Text>
                            <Text style={styles.meta}>
                              {s.shop_id} • {s.village_name} ({s.taluk_name})
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                            <View style={styles.modeTag}>
                              <Text style={styles.modeTagText}>
                                {s.commodity_mode === 'RICE_ONLY' ? t.riceOnlyLabel : t.riceAndRagiLabel}
                              </Text>
                            </View>
                            <View style={styles.transparencyBadge}>
                              <Text style={styles.transparencyBadgeText}>
                                Transparency: {s.transparency?.scorePercent ?? 100}%
                              </Text>
                            </View>
                            <View style={[styles.liveBadge, { backgroundColor: s.status === 'OPEN' ? '#1b5e20' : '#64748b' }]}>
                              <Text style={styles.liveBadgeText}>{s.status}</Text>
                            </View>
                          </View>
                        </View>

                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 8, alignItems: 'center' }}>
                          <Text style={styles.alertMeta}>
                            Biometric Shift: {s.shift_verified_at ? `Verified (${new Date(s.shift_verified_at).toLocaleTimeString()})` : 'Not Verified Yet'}
                          </Text>
                          <Text style={styles.alertMeta}>
                            Served: {s.dispensedCount} / {s.bookedCount} Booked
                          </Text>
                          <Text style={styles.alertMeta}>
                            ONORC Guests: {s.portabilityCount || 0}
                          </Text>
                          <View
                            style={[
                              styles.geoStatusPill,
                              s.shift_geo_status === 'ON_SITE'
                                ? styles.geoOnSite
                                : s.shift_geo_status === 'OFF_SITE'
                                  ? styles.geoOffSite
                                  : styles.geoUnverified
                            ]}
                          >
                            <Text style={{ fontSize: 10, fontWeight: 'bold', color: s.shift_geo_status === 'ON_SITE' ? '#1b5e20' : s.shift_geo_status === 'OFF_SITE' ? '#b71c1c' : '#475569' }}>
                              GPS: {s.shift_geo_status || 'UNVERIFIED'}
                            </Text>
                          </View>
                          {Number(s.stock_verified_by_godown || 0) === 1 && (
                            <View style={styles.trustPillGreen}>
                              <Ionicons name="checkmark-done" size={12} color="#1b5e20" />
                              <Text style={styles.trustPillGreenText}>Godown Verified</Text>
                            </View>
                          )}
                          {Number(s.local_ragi_sourced_kg || 0) > 0 && (
                            <View style={styles.localRagiPill}>
                              <Ionicons name="leaf-outline" size={12} color="#1b5e20" />
                              <Text style={styles.localRagiPillText}>
                                {t.localTalukRagiBadge}: {Math.round(Number(s.local_ragi_sourced_kg))} kg
                              </Text>
                            </View>
                          )}
                          {Number(s.emergency_mode || 0) === 1 && (
                            <View style={styles.emergencyKitBadge}>
                              <Text style={styles.emergencyKitBadgeText}>
                                {t.emergencyActiveTitle} ({s.emergency_kits_remaining ?? 0} Kits)
                              </Text>
                            </View>
                          )}
                          <View
                            style={[
                              styles.trustPillGreen,
                              !s.reconciled && { backgroundColor: '#fee2e2', borderColor: '#f87171' }
                            ]}
                          >
                            <Text style={[styles.trustPillGreenText, !s.reconciled && { color: '#b71c1c' }]}>
                              Closing Balance: {s.reconciled ? 'Reconciled' : 'Mismatch'} ({s.recordedRemainingRice} kg)
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.trustPillGreen,
                              (s.witnessDisputedCount || 0) > 0 && { backgroundColor: '#fee2e2', borderColor: '#f87171' }
                            ]}
                          >
                            <Ionicons
                              name={(s.witnessDisputedCount || 0) > 0 ? 'flag' : 'people-circle-outline'}
                              size={12}
                              color={(s.witnessDisputedCount || 0) > 0 ? '#b71c1c' : '#1b5e20'}
                            />
                            <Text style={[styles.trustPillGreenText, (s.witnessDisputedCount || 0) > 0 && { color: '#b71c1c' }]}>
                              Peer-Witnessed: {s.witnessCoveragePercent || 0}%
                              {(s.witnessDisputedCount || 0) > 0 ? ` (${s.witnessDisputedCount} Disputed)` : ''}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.stockRow}>
                          <View style={{ flex: 1 }}>
                            <View style={styles.rowBetween}>
                              <Text style={styles.stockItemLabel}>Rice Stock</Text>
                              <Text style={[styles.stockItemVal, { color: riceColor }]}>
                                {Math.round(riceRem)} / {Math.round(riceTot)} kg ({ricePct}%)
                              </Text>
                            </View>
                            <View style={styles.stockBarTrack}>
                              <View style={[styles.stockBarFill, { width: `${ricePct}%`, backgroundColor: riceColor }]} />
                            </View>
                          </View>
                          <View style={{ flex: 1 }}>
                            {s.commodity_mode === 'RICE_AND_RAGI' && ragiTot > 0 ? (
                              <>
                                <View style={styles.rowBetween}>
                                  <Text style={styles.stockItemLabel}>Ragi Stock</Text>
                                  <Text style={[styles.stockItemVal, { color: ragiColor }]}>
                                    {Math.round(ragiRem)} / {Math.round(ragiTot)} kg ({ragiPct}%)
                                  </Text>
                                </View>
                                <View style={styles.stockBarTrack}>
                                  <View style={[styles.stockBarFill, { width: `${ragiPct}%`, backgroundColor: ragiColor }]} />
                                </View>
                              </>
                            ) : (
                              <View style={styles.ragiOffPill}>
                                <Ionicons name="information-circle-outline" size={14} color="#64748b" />
                                <Text style={styles.ragiOffText}>Ragi: 0 kg ({t.riceOnlyLabel})</Text>
                              </View>
                            )}
                          </View>
                        </View>

                        {Array.isArray(s.anomalies) && s.anomalies.length > 0 && (
                          <View style={styles.anomalyRow}>
                            {s.anomalies.map((flag: string, idx: number) => (
                              <View key={idx} style={styles.anomalyBadge}>
                                <Ionicons name="warning" size={13} color="#b71c1c" />
                                <Text style={styles.anomalyBadgeText}>{flag}</Text>
                              </View>
                            ))}
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>

                {/* Active Hamlet Last-Mile Deliveries Monitoring */}
                <View style={styles.card}>
                  <View style={styles.cardHeaderRow}>
                    <MaterialCommunityIcons name="truck-fast-outline" size={22} color="#1e40af" />
                    <Text style={styles.cardTitle}>
                      {t.hamletTransitTitle} ({inspectorOverview.hamletBundles?.length || 0})
                    </Text>
                  </View>
                  {!inspectorOverview.hamletBundles || inspectorOverview.hamletBundles.length === 0 ? (
                    <Text style={styles.meta}>No active Grama-Mitra hamlet pickup bundles this month.</Text>
                  ) : (
                    inspectorOverview.hamletBundles.map((hb: any) => (
                      <View key={hb.bundle_id} style={styles.grievanceInboxCard}>
                        <View style={[styles.rowBetween, { flexWrap: 'wrap' }]}>
                          <Text style={{ fontWeight: 'bold', color: '#111', fontSize: 13 }}>
                            {hb.hamlet_name} ({hb.join_code}) • {hb.shop_name || hb.shop_id}
                          </Text>
                          <View
                            style={[
                              styles.grievanceStatusPill,
                              { backgroundColor: hb.status === 'COMPLETED' ? '#dcfce7' : hb.status === 'IN_TRANSIT' ? '#dbeafe' : '#fef3c7' }
                            ]}
                          >
                            <Text style={styles.grievanceStatusText}>{hb.status}</Text>
                          </View>
                        </View>
                        <Text style={styles.meta}>
                          Carrier: {hb.carrier_name} • Bulk: {hb.totalRiceKg} kg Rice, {hb.totalRagiKg} kg Ragi
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                          <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#0277bd' }}>
                            IN_TRANSIT: {hb.inTransitCount || 0}
                          </Text>
                          <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#1b5e20' }}>
                            DOORSTEP_DELIVERED: {hb.deliveredCount || 0} / {hb.householdCount || 0}
                          </Text>
                        </View>
                      </View>
                    ))
                  )}
                </View>

                {/* Actionable Grievance Ticket Queue */}
                <View style={styles.card}>
                  <View style={styles.cardHeaderRow}>
                    <Ionicons name="alert-circle-outline" size={22} color="#b71c1c" />
                    <Text style={styles.cardTitle}>
                      {t.grievanceQueueTitle} ({inspectorOverview.grievances?.length || 0})
                    </Text>
                  </View>

                  {!inspectorOverview.grievances || inspectorOverview.grievances.length === 0 ? (
                    <Text style={styles.meta}>No open weight or fair-pricing grievance tickets across Taluk shops.</Text>
                  ) : (
                    inspectorOverview.grievances.map((g: any) => (
                      <View key={g.ticket_id} style={styles.grievanceInboxCard}>
                        <View style={[styles.rowBetween, { flexWrap: 'wrap' }]}>
                          <Text style={{ fontWeight: 'bold', color: '#111', fontSize: 13 }}>
                            {g.ticket_id} • {g.shop_name || g.shop_id} • {g.issue_type}
                          </Text>
                          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                            {g.status !== 'RESOLVED' && (
                              <View style={styles.slaPill}>
                                <Ionicons name="time-outline" size={12} color="#b45309" />
                                <Text style={{ fontSize: 10, fontWeight: 'bold', color: '#b45309' }}>
                                  SLA: {g.slaHoursRemaining}h left
                                </Text>
                              </View>
                            )}
                            <View
                              style={[
                                styles.grievanceStatusPill,
                                { backgroundColor: g.status === 'RESOLVED' ? '#dcfce7' : g.status === 'DEALER_RESPONDED' ? '#dbeafe' : '#fef3c7' }
                              ]}
                            >
                              <Text style={styles.grievanceStatusText}>{g.status}</Text>
                            </View>
                          </View>
                        </View>
                        <Text style={styles.meta}>Ration Card: {g.ration_card_no} • Shop: {g.shop_id}</Text>
                        {g.citizen_note ? <Text style={{ fontSize: 12, color: '#334155', marginBottom: 4 }}>Citizen Note: {g.citizen_note}</Text> : null}
                        {g.dealer_response ? (
                          <Text style={styles.grievanceReplyLine}>Dealer Response: {g.dealer_response}</Text>
                        ) : (
                          <Text style={styles.meta}>Dealer Response: Pending</Text>
                        )}
                        {g.inspector_resolution ? (
                          <Text style={[styles.grievanceReplyLine, { color: '#1b5e20' }]}>
                            Inspector Resolution: {g.inspector_resolution}
                          </Text>
                        ) : null}

                        {g.status !== 'RESOLVED' && (
                          <View style={{ marginTop: 6 }}>
                            <TextInput
                              style={styles.input}
                              placeholder="Enter Inspector inspection finding & resolution note"
                              value={inspectorResolveMap[g.ticket_id] || ''}
                              onChangeText={val => setInspectorResolveMap(prev => ({ ...prev, [g.ticket_id]: val }))}
                            />
                            <TouchableOpacity
                              style={[styles.primaryBtn, { backgroundColor: '#1e40af' }]}
                              onPress={() => resolveInspectorGrievance(g.ticket_id)}
                            >
                              <Ionicons name="checkmark-done-outline" size={16} color="#fff" />
                              <Text style={styles.btnText}>{t.markResolvedBtn}</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    ))
                  )}
                </View>

                {/* Phase 7 #2: Silent Hunger Welfare Radar Card */}
                <View style={styles.card}>
                  <View style={[styles.rowBetween, { flexWrap: 'wrap', marginBottom: 6 }]}>
                    <View style={styles.cardHeaderRow}>
                      <Ionicons name="shield-half-outline" size={22} color="#b45309" />
                      <Text style={styles.cardTitle}>
                        {t.welfareRadarTitle} ({inspectorOverview.vulnerablePendingCount ?? 0} Pending)
                      </Text>
                    </View>
                    <View style={styles.slaPill}>
                      <Ionicons name="heart-outline" size={13} color="#92400e" />
                      <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#92400e' }}>
                        Protect Cards — Never Auto-Cancel
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.meta}>
                    Vulnerable senior, bedridden, or missed-cycle households flagged across the taluk for protective doorstep outreach.
                  </Text>

                  {!inspectorOverview.welfareAlerts || inspectorOverview.welfareAlerts.length === 0 ? (
                    <Text style={styles.meta}>No open Silent Hunger welfare alerts across Taluk shops.</Text>
                  ) : (
                    inspectorOverview.welfareAlerts.map((w: any) => (
                      <View key={w.alert_id} style={styles.grievanceInboxCard}>
                        <View style={[styles.rowBetween, { flexWrap: 'wrap' }]}>
                          <Text style={{ fontWeight: 'bold', color: '#111', fontSize: 13 }}>
                            {w.head_name} ({w.card_type}) • {w.shop_name || w.shop_id}
                          </Text>
                          <View
                            style={[
                              styles.grievanceStatusPill,
                              {
                                backgroundColor:
                                  w.status === 'ASSISTED'
                                    ? '#dcfce7'
                                    : w.status === 'VISIT_ASSIGNED'
                                      ? '#dbeafe'
                                      : '#fef3c7'
                              }
                            ]}
                          >
                            <Text style={styles.grievanceStatusText}>{w.status}</Text>
                          </View>
                        </View>
                        <Text style={styles.meta}>
                          Alert {w.alert_id} • Card: {w.ration_card_no} • Reason: {w.reason} • Missed: {w.missed_months} mo • Flagged by: {w.reported_by || 'System'}
                        </Text>
                        {w.volunteer_note ? (
                          <Text style={styles.grievanceReplyLine}>Outreach Note: {w.volunteer_note}</Text>
                        ) : null}

                        {w.status !== 'ASSISTED' && (
                          <View style={{ marginTop: 6 }}>
                            <TextInput
                              style={styles.input}
                              placeholder="Assign volunteer / Grama-Mitra doorstep note"
                              value={welfareNoteMap[w.alert_id] || ''}
                              onChangeText={val => setWelfareNoteMap(prev => ({ ...prev, [w.alert_id]: val }))}
                            />
                            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                              {w.status === 'OPEN' && (
                                <TouchableOpacity
                                  style={[styles.secondaryBtn, { flex: 1, marginBottom: 0 }]}
                                  onPress={() => updateWelfareAlert(w.alert_id, 'VISIT_ASSIGNED', 'INSPECTOR')}
                                >
                                  <Ionicons name="walk-outline" size={16} color="#1b5e20" />
                                  <Text style={styles.secondaryBtnText}>{t.welfareAssignBtn}</Text>
                                </TouchableOpacity>
                              )}
                              <TouchableOpacity
                                style={[styles.primaryBtn, { flex: 1, marginTop: 0, backgroundColor: '#1b5e20' }]}
                                onPress={() => updateWelfareAlert(w.alert_id, 'ASSISTED', 'INSPECTOR')}
                              >
                                <Ionicons name="checkmark-done-outline" size={16} color="#fff" />
                                <Text style={styles.btnText}>{t.welfareAssistedBtn}</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        )}
                      </View>
                    ))
                  )}
                </View>

                {/* Phase 7 #4: Hyperlocal Farmer-to-FPS Millet Bridge Card */}
                <View style={styles.card}>
                  <View style={styles.cardHeaderRow}>
                    <Ionicons name="leaf-outline" size={22} color="#1b5e20" />
                    <Text style={styles.cardTitle}>
                      {t.farmerBridgeTitle} ({inspectorOverview.farmerOffers?.length || 0})
                    </Text>
                  </View>
                  <Text style={styles.meta}>
                    Route locally grown village Ragi & Jowar directly from taluk farmers at MSP into village FPS stock, eliminating long-haul transport waste.
                  </Text>

                  {inspectorDemandSummary && (
                    <View style={styles.demandSummaryBox}>
                      <Text style={{ fontWeight: 'bold', color: '#1b5e20', fontSize: 12 }}>
                        Pre-Dispatch Village Ragi Demand ({inspectorDemandSummary.shopId}): {inspectorDemandSummary.totalRecommendedRagiKg} kg
                      </Text>
                    </View>
                  )}

                  {!inspectorOverview.farmerOffers || inspectorOverview.farmerOffers.length === 0 ? (
                    <Text style={styles.meta}>No local farmer millet harvest offers submitted for {BILLING_MONTH}.</Text>
                  ) : (
                    inspectorOverview.farmerOffers.map((fo: any) => (
                      <View key={fo.offer_id} style={styles.grievanceInboxCard}>
                        <View style={[styles.rowBetween, { flexWrap: 'wrap' }]}>
                          <Text style={{ fontWeight: 'bold', color: '#111', fontSize: 13 }}>
                            {fo.farmer_name} • {fo.village_name} ({fo.shop_name || fo.shop_id})
                          </Text>
                          <View
                            style={[
                              styles.grievanceStatusPill,
                              { backgroundColor: fo.status === 'PROCURED_TO_FPS' ? '#dcfce7' : '#fef3c7' }
                            ]}
                          >
                            <Text style={styles.grievanceStatusText}>{fo.status}</Text>
                          </View>
                        </View>
                        <Text style={styles.meta}>
                          Offer {fo.offer_id} • {fo.quantity_kg} kg {fo.crop_type} @ Rs {fo.msp_rate_per_kg}/kg MSP (Est. Payout: Rs {Math.round(Number(fo.quantity_kg) * Number(fo.msp_rate_per_kg))})
                        </Text>
                        {fo.status === 'OFFERED' && (
                          <TouchableOpacity
                            style={[styles.primaryBtn, { marginTop: 6 }]}
                            onPress={() => procureLocalFarmerMillet(fo.offer_id)}
                          >
                            <Ionicons name="leaf-outline" size={16} color="#fff" />
                            <Text style={styles.btnText}>{t.farmerProcureBtn}</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    ))
                  )}
                </View>
              </View>
            )}
          </View>
        ) : (
          /* PAGE 4: PUBLIC GRAMA SABHA CIVIC TRANSPARENCY WALL (#/public — Zero Login, Strictly Privacy-Safe) */
          <View>
            <View style={styles.publicPrivacyBanner}>
              <Ionicons name="shield-checkmark" size={22} color="#1b5e20" />
              <View style={{ flex: 1 }}>
                <Text style={styles.publicPrivacyTitle}>{t.publicPrivacyBanner}</Text>
                <Text style={[styles.meta, { marginBottom: 0 }]}>
                  Auto-refreshes every 15s • Billing Cycle: {publicWallData?.billingMonth || BILLING_MONTH}
                  {publicWallData?.generatedAt ? ` • Updated: ${new Date(publicWallData.generatedAt).toLocaleTimeString()}` : ''}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.smallOutlineBtn}
                onPress={() => fetchPublicTransparencyWall(false)}
              >
                <Ionicons name="refresh-outline" size={14} color="#1b5e20" />
                <Text style={styles.smallOutlineText}>Refresh</Text>
              </TouchableOpacity>
            </View>

            {publicWallLoading && !publicWallData ? (
              <View style={styles.card}>
                <ActivityIndicator size="large" color="#1b5e20" />
                <Text style={[styles.meta, { textAlign: 'center', marginTop: 8 }]}>
                  Loading live Grama Sabha Public Transparency Wall...
                </Text>
              </View>
            ) : publicWallData ? (
              <View>
                {/* Top 4 Aggregate Civic KPI Cards */}
                <View style={styles.kpiGrid}>
                  <View style={styles.kpiCard}>
                    <Ionicons name="cube-outline" size={22} color="#1b5e20" />
                    <Text style={[styles.kpiVal, { color: '#1b5e20' }]}>
                      {publicWallData.totals.totalDispensed}
                    </Text>
                    <Text style={styles.kpiLabel}>
                      Total Rations Dispensed ({Math.round(publicWallData.totals.totalRiceDispensedKg)} kg Rice, {Math.round(publicWallData.totals.totalRagiDispensedKg)} kg Ragi)
                    </Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Ionicons name="shield-checkmark-outline" size={22} color="#0277bd" />
                    <Text style={[styles.kpiVal, { color: '#0277bd' }]}>
                      {publicWallData.totals.avgTransparencyPercent}%
                    </Text>
                    <Text style={styles.kpiLabel}>Civic Transparency Score</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Ionicons name="people-circle-outline" size={22} color="#1e40af" />
                    <Text style={[styles.kpiVal, { color: '#1e40af' }]}>
                      {publicWallData.totals.avgWitnessCoveragePercent}%
                    </Text>
                    <Text style={styles.kpiLabel}>Peer-Witnessed Deliveries</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Ionicons name="leaf-outline" size={22} color="#15803d" />
                    <Text style={[styles.kpiVal, { color: '#15803d' }]}>
                      {Math.round(publicWallData.totals.totalLocalRagiSourcedKg)} kg
                    </Text>
                    <Text style={styles.kpiLabel}>Local Taluk Ragi Sourced</Text>
                  </View>
                </View>

                {/* Civic Audit Strip */}
                <View style={styles.card}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                    <View style={styles.trustPillGreen}>
                      <Ionicons name="finger-print-outline" size={13} color="#1b5e20" />
                      <Text style={styles.trustPillGreenText}>
                        Verified Shifts Today: {publicWallData.totals.verifiedShifts} / {publicWallData.totals.totalShops}
                      </Text>
                    </View>
                    <View style={styles.trustPillGreen}>
                      <Ionicons name="checkmark-done-outline" size={13} color="#1b5e20" />
                      <Text style={styles.trustPillGreenText}>
                        Grievances Resolved: {publicWallData.totals.grievancesResolved} / {publicWallData.totals.grievancesTotal}
                      </Text>
                    </View>
                    <View style={styles.hashProofPill}>
                      <Ionicons name="link-outline" size={13} color="#1b5e20" />
                      <Text style={styles.hashProofText}>
                        SHA-256 Chain ({publicWallData.totals.ledgerEntriesCount} entries) • Head: {publicWallData.totals.latestLedgerHashShort}
                      </Text>
                    </View>
                    {publicWallData.totals.emergencyActiveShops > 0 && (
                      <View style={styles.emergencyKitBadge}>
                        <Text style={styles.emergencyKitBadgeText}>
                          Emergency Relief Active: {publicWallData.totals.emergencyActiveShops} Shop(s)
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                {/* Per-Shop Civic Scorecards */}
                <View style={styles.card}>
                  <View style={styles.cardHeaderRow}>
                    <Ionicons name="globe-outline" size={22} color="#1b5e20" />
                    <Text style={styles.cardTitle}>
                      Fair Price Shop Public Civic Scorecards ({publicWallData.shops.length})
                    </Text>
                  </View>
                  <Text style={styles.meta}>
                    Real-time aggregate village audit for Grama Sabha display boards. Zero personal citizen records exposed.
                  </Text>

                  {publicWallData.shops.map((ps: any) => {
                    const riceTot = Number(ps.riceStockTotalKg || 0);
                    const riceRem = Math.max(0, Number(ps.riceStockRemainingKg || 0));
                    const ricePct = riceTot > 0 ? Math.min(100, Math.round((riceRem / riceTot) * 100)) : 0;
                    const riceColor = getStockColor(riceRem, riceTot);

                    const ragiTot = Number(ps.ragiStockTotalKg || 0);
                    const ragiRem = Math.max(0, Number(ps.ragiStockRemainingKg || 0));
                    const ragiPct = ragiTot > 0 ? Math.min(100, Math.round((ragiRem / ragiTot) * 100)) : 0;
                    const ragiColor = getStockColor(ragiRem, ragiTot);

                    return (
                      <View key={ps.shopId} style={styles.inspectorShopCard}>
                        <View style={[styles.rowBetween, { flexWrap: 'wrap', marginBottom: 6 }]}>
                          <View style={{ flex: 1, minWidth: 200 }}>
                            <Text style={styles.inspectorShopName}>{ps.shopName}</Text>
                            <Text style={styles.meta}>
                              {ps.shopId} • {ps.villageName} ({ps.talukName})
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <View style={styles.transparencyBadge}>
                              <Ionicons name="shield-checkmark-outline" size={12} color="#1b5e20" />
                              <Text style={styles.transparencyBadgeText}>
                                Transparency: {ps.transparencyScorePercent}%
                              </Text>
                            </View>
                            <View style={[styles.liveBadge, { backgroundColor: ps.status === 'OPEN' ? '#1b5e20' : '#64748b' }]}>
                              <Text style={styles.liveBadgeText}>{ps.status}</Text>
                            </View>
                          </View>
                        </View>

                        {/* Civic Badges Row */}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8, alignItems: 'center' }}>
                          {ps.stockVerifiedByGodown && (
                            <View style={styles.trustPillGreen}>
                              <Ionicons name="checkmark-done-circle" size={12} color="#1b5e20" />
                              <Text style={styles.trustPillGreenText}>{t.godownVerifiedBadge}</Text>
                            </View>
                          )}
                          {Number(ps.localRagiSourcedKg || 0) > 0 && (
                            <View style={styles.localRagiPill}>
                              <Ionicons name="leaf-outline" size={12} color="#1b5e20" />
                              <Text style={styles.localRagiPillText}>
                                {t.localTalukRagiBadge}: {Math.round(Number(ps.localRagiSourcedKg))} kg
                              </Text>
                            </View>
                          )}
                          <View
                            style={[
                              styles.geoStatusPill,
                              ps.shiftGeoStatus === 'ON_SITE'
                                ? styles.geoOnSite
                                : ps.shiftGeoStatus === 'OFF_SITE'
                                  ? styles.geoOffSite
                                  : styles.geoUnverified
                            ]}
                          >
                            <Ionicons name="location-outline" size={12} color={ps.shiftGeoStatus === 'ON_SITE' ? '#1b5e20' : '#475569'} />
                            <Text style={{ fontSize: 10, fontWeight: 'bold', color: ps.shiftGeoStatus === 'ON_SITE' ? '#1b5e20' : ps.shiftGeoStatus === 'OFF_SITE' ? '#b71c1c' : '#475569' }}>
                              GPS Punctuality: {ps.shiftGeoStatus}
                            </Text>
                          </View>
                          <View style={styles.trustPillGreen}>
                            <Ionicons name="people-circle-outline" size={12} color="#1b5e20" />
                            <Text style={styles.trustPillGreenText}>
                              Peer-Witnessed: {ps.witnessCoveragePercent}%
                            </Text>
                          </View>
                          <View style={styles.catBadgeNeutral}>
                            <Ionicons name="chatbox-ellipses-outline" size={12} color="#374151" />
                            <Text style={styles.catBadgeNeutralText}>
                              Grievances Resolved: {ps.grievancesResolved} / {ps.grievancesTotal}
                            </Text>
                          </View>
                          <View style={styles.hashProofPill}>
                            <Ionicons name="link-outline" size={12} color="#1b5e20" />
                            <Text style={styles.hashProofText}>Chain Head: {ps.latestShopHashShort}</Text>
                          </View>
                        </View>

                        {/* Emergency Relief Active Banner Inside Public Scorecard */}
                        {ps.emergencyMode && (
                          <View style={[styles.emergencyBanner, { marginBottom: 8, padding: 10 }]}>
                            <View style={[styles.rowBetween, { flexWrap: 'wrap' }]}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                                <Ionicons name="alert-circle" size={18} color="#b71c1c" />
                                <Text style={[styles.emergencyBannerTitle, { fontSize: 13 }]}>
                                  {t.emergencyActiveTitle}: {ps.emergencyTitle || 'Disaster Relief'} ({ps.emergencyKitsRemaining} / {ps.emergencyKitsTotal} Kits Left)
                                </Text>
                              </View>
                              {ps.shopLat != null && ps.shopLng != null && (
                                <TouchableOpacity
                                  style={styles.directionsPill}
                                  onPress={() => {
                                    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${ps.shopLat},${ps.shopLng}`;
                                    openExternalUrl(mapUrl);
                                  }}
                                >
                                  <Ionicons name="navigate-outline" size={13} color="#01579b" />
                                  <Text style={styles.directionsPillText}>{t.getDirectionsBtn}</Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        )}

                        {/* Rice & Ragi Stock Meters */}
                        <View style={styles.stockRow}>
                          <View style={{ flex: 1 }}>
                            <View style={styles.rowBetween}>
                              <Text style={styles.stockItemLabel}>Rice Stock</Text>
                              <Text style={[styles.stockItemVal, { color: riceColor }]}>
                                {Math.round(riceRem)} / {Math.round(riceTot)} kg ({ricePct}%)
                              </Text>
                            </View>
                            <View style={styles.stockBarTrack}>
                              <View style={[styles.stockBarFill, { width: `${ricePct}%`, backgroundColor: riceColor }]} />
                            </View>
                          </View>

                          <View style={{ flex: 1 }}>
                            {ps.commodityMode === 'RICE_AND_RAGI' && ragiTot > 0 ? (
                              <>
                                <View style={styles.rowBetween}>
                                  <Text style={styles.stockItemLabel}>Ragi Stock</Text>
                                  <Text style={[styles.stockItemVal, { color: ragiColor }]}>
                                    {Math.round(ragiRem)} / {Math.round(ragiTot)} kg ({ragiPct}%)
                                  </Text>
                                </View>
                                <View style={styles.stockBarTrack}>
                                  <View style={[styles.stockBarFill, { width: `${ragiPct}%`, backgroundColor: ragiColor }]} />
                                </View>
                              </>
                            ) : (
                              <View style={styles.ragiOffPill}>
                                <Ionicons name="information-circle-outline" size={14} color="#64748b" />
                                <Text style={styles.ragiOffText}>Ragi: 0 kg ({t.riceOnlyLabel})</Text>
                              </View>
                            )}
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        )}
        </>
        )}
      </ScrollView>

      {/* Fixed Native-Style Bottom Navigation Bar (Smartphones width < 768) */}
      {!isDesktop && !showRoleSelector && (
        <View style={styles.bottomNavBar}>
          <TouchableOpacity
            style={styles.bottomNavItem}
            onPress={() => navigateTo('CITIZEN')}
            accessibilityLabel={t.citizenPortalLink}
          >
            <Ionicons
              name={page === 'CITIZEN' ? 'people' : 'people-outline'}
              size={22}
              color={page === 'CITIZEN' ? '#1b5e20' : '#64748b'}
            />
            <Text style={[styles.bottomNavLabel, page === 'CITIZEN' && styles.bottomNavLabelActive]}>
              {t.navCitizenShort}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bottomNavItem}
            onPress={() => navigateTo('OWNER')}
            accessibilityLabel={t.ownerPortalLink}
          >
            <Ionicons
              name={page === 'OWNER' ? 'storefront' : 'storefront-outline'}
              size={22}
              color={page === 'OWNER' ? '#1b5e20' : '#64748b'}
            />
            <Text style={[styles.bottomNavLabel, page === 'OWNER' && styles.bottomNavLabelActive]}>
              {t.navOwnerShort}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bottomNavItem}
            onPress={() => navigateTo('INSPECTOR')}
            accessibilityLabel={t.inspectorPortalLink}
          >
            <Ionicons
              name={page === 'INSPECTOR' ? 'analytics' : 'analytics-outline'}
              size={22}
              color={page === 'INSPECTOR' ? '#1b5e20' : '#64748b'}
            />
            <Text style={[styles.bottomNavLabel, page === 'INSPECTOR' && styles.bottomNavLabelActive]}>
              {t.navInspectorShort}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bottomNavItem}
            onPress={() => navigateTo('PUBLIC')}
            accessibilityLabel={t.publicWallLink}
          >
            <Ionicons
              name={page === 'PUBLIC' ? 'globe' : 'globe-outline'}
              size={22}
              color={page === 'PUBLIC' ? '#1b5e20' : '#64748b'}
            />
            <Text style={[styles.bottomNavLabel, page === 'PUBLIC' && styles.bottomNavLabelActive]}>
              {t.navPublicShort}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Floating Voice-First Kannada/English Assistant (Citizen Portal Only, Positioned Above Bottom Nav on Phones) */}
      {page === 'CITIZEN' && !showRoleSelector && (
        <View style={[styles.voiceFabContainer, { bottom: isDesktop ? 24 : 84 }]} pointerEvents="box-none">
          {voiceFeedbackMsg ? (
            <View style={styles.voiceToast}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="mic-outline" size={14} color="#1b5e20" />
                  <Text style={styles.voiceToastTitle}>{t.voiceAssistantTitle}</Text>
                </View>
                <TouchableOpacity onPress={() => setVoiceFeedbackMsg('')}>
                  <Ionicons name="close" size={16} color="#64748b" />
                </TouchableOpacity>
              </View>
              <Text style={styles.voiceToastText}>{voiceFeedbackMsg}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.voiceFab, voiceListening && styles.voiceFabActive]}
            onPress={toggleVoiceAssistant}
            accessibilityLabel={t.voiceAssistantTitle}
          >
            <Ionicons name={voiceListening ? 'mic-off' : 'mic'} size={26} color="#fff" />
          </TouchableOpacity>
        </View>
      )}

      {/* Fair Price Shop Selector Modal (Shared by Citizen Setup & Owner Login) */}
      <Modal
        visible={shopPickerTarget !== null}
        animationType="fade"
        transparent
        onRequestClose={() => setShopPickerTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{t.selectShopLabel}</Text>
              <TouchableOpacity onPress={() => setShopPickerTarget(null)}>
                <Ionicons name="close" size={22} color="#475569" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 340, marginTop: 10 }}>
              {shopsList.map(s => {
                const isSelected =
                  (shopPickerTarget === 'OWNER' ? ownerShopId : shopIdInput) === s.shop_id;
                return (
                  <TouchableOpacity
                    key={s.shop_id}
                    style={[styles.shopOptionRow, isSelected && styles.shopOptionRowSelected]}
                    onPress={() => {
                      if (shopPickerTarget === 'OWNER') {
                        setOwnerShopId(s.shop_id);
                        setOwnerFpsCode(s.shop_id);
                        setFpsCodeInput(s.shop_id);
                      } else {
                        setShopIdInput(s.shop_id);
                      }
                      setShopPickerTarget(null);
                    }}
                  >
                    <Ionicons
                      name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color="#1b5e20"
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: 'bold', color: '#111', fontSize: 14 }}>{s.shop_name}</Text>
                      <Text style={{ color: '#475569', fontSize: 12 }}>
                        {s.shop_id} • {s.village_name}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Citizen Face Liveness Modal */}
      <Modal
        visible={faceModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => {
          stopWebCameraStream();
          setFaceModalOpen(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.cardTitle}>{t.faceModalTitle}</Text>
            <Text style={styles.meta}>{t.faceModalHint}</Text>

            {/* Mandatory Quota Confirmation Box During Face Authentication */}
            <View style={styles.allotmentConfirmBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <MaterialCommunityIcons name="scale-balance" size={16} color="#1b5e20" />
                <Text style={styles.allotmentConfirmTitle}>{t.confirmAllotmentTitle}</Text>
              </View>
              <Text style={styles.allotmentCollectorLine}>
                {pendingFaceSplit
                  ? `${pendingFaceSplit.member_name} • ${t.memberSplitBadge} (${pendingFaceSplit.target_shop_id})`
                  : `${selectedMember?.name || profile?.headName || 'Beneficiary'}${isProxyMode && proxyNameInput.trim() ? `  •  Proxy: ${proxyNameInput.trim()}` : ''}`}
              </Text>
              <View style={styles.allotmentTileRow}>
                <View style={styles.allotmentTile}>
                  <Text style={styles.allotmentTileLabel}>
                    {pendingFaceSplit ? 'Rice (Member Share)' : 'Rice (This Trip)'}
                  </Text>
                  <Text style={styles.allotmentTileVal}>
                    {pendingFaceSplit ? pendingFaceSplit.rice_kg : todayTripQuota.rice} kg
                  </Text>
                  {!pendingFaceSplit && splitTripEnabled && todayTripQuota.rice < remainingRiceBalance && (
                    <Text style={styles.allotmentTileNote}>
                      Remaining after trip: {remainingRiceBalance - todayTripQuota.rice} kg
                    </Text>
                  )}
                </View>
                <View
                  style={[
                    styles.allotmentTile,
                    (pendingFaceSplit ? Number(pendingFaceSplit.ragi_kg || 0) : todayTripQuota.ragi) === 0 && styles.allotmentTileMuted
                  ]}
                >
                  <Text
                    style={[
                      styles.allotmentTileLabel,
                      (pendingFaceSplit ? Number(pendingFaceSplit.ragi_kg || 0) : todayTripQuota.ragi) === 0 && { color: '#64748b' }
                    ]}
                  >
                    {pendingFaceSplit ? 'Ragi (Member Share)' : 'Ragi (This Trip)'}
                  </Text>
                  <Text
                    style={[
                      styles.allotmentTileVal,
                      (pendingFaceSplit ? Number(pendingFaceSplit.ragi_kg || 0) : todayTripQuota.ragi) === 0 && { color: '#475569' }
                    ]}
                  >
                    {pendingFaceSplit ? pendingFaceSplit.ragi_kg : todayTripQuota.ragi} kg
                  </Text>
                  {(pendingFaceSplit ? Number(pendingFaceSplit.ragi_kg || 0) : todayTripQuota.ragi) === 0 ? (
                    <Text style={styles.allotmentTileNote}>
                      {!pendingFaceSplit && remainingRagiBalance > 0
                        ? `Remaining for next trip: ${remainingRagiBalance} kg`
                        : t.ragiNotAllotted}
                    </Text>
                  ) : !pendingFaceSplit && splitTripEnabled && todayTripQuota.ragi < remainingRagiBalance ? (
                    <Text style={styles.allotmentTileNote}>
                      Remaining after trip: {remainingRagiBalance - todayTripQuota.ragi} kg
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>

            <View style={styles.faceCamBox}>
              {Platform.OS === 'web' ? (
                <>
                  {React.createElement('video', {
                    ref: webVideoRef,
                    autoPlay: true,
                    playsInline: true,
                    muted: true,
                    style: {
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transform: 'scaleX(-1)',
                      display: webCamReady && !livenessErrorCode ? 'block' : 'none'
                    }
                  })}
                  {(!webCamReady || livenessErrorCode) && (
                    <View style={{ alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
                      <Ionicons
                        name={livenessErrorCode ? 'alert-circle-outline' : 'person-circle-outline'}
                        size={52}
                        color={livenessErrorCode ? '#dc2626' : '#93c5fd'}
                      />
                      <Text
                        style={[
                          styles.meta,
                          {
                            textAlign: 'center',
                            color: livenessErrorCode ? '#fecaca' : '#e2e8f0',
                            fontWeight: '600'
                          }
                        ]}
                      >
                        {livenessErrorCode === 'camera_denied'
                          ? t.livenessErrorCameraDenied
                          : livenessErrorCode === 'unsupported'
                          ? t.livenessErrorUnsupported
                          : livenessErrorCode === 'model_failed'
                          ? t.livenessErrorModelFailed
                          : t.livenessLoadingModel}
                      </Text>
                    </View>
                  )}
                </>
              ) : (
                <View style={{ alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
                  <Ionicons name="alert-circle-outline" size={52} color="#dc2626" />
                  <Text style={[styles.meta, { textAlign: 'center', color: '#fecaca', fontWeight: '600' }]}>
                    {t.livenessErrorUnsupported}
                  </Text>
                </View>
              )}
              <View
                style={[
                  styles.faceOval,
                  {
                    borderColor: livenessOvalColor,
                    borderWidth: livenessReady ? 4 : 3
                  }
                ]}
                pointerEvents="none"
              />
            </View>

            {/* Real On-Device MediaPipe Liveness Verification Status & Progress */}
            <View style={styles.livenessBox}>
              <View style={styles.livenessStatusRow}>
                <Ionicons
                  name={
                    livenessReady
                      ? 'checkmark-circle'
                      : livenessStatus === 'ERROR' || livenessStatus === 'NO_FACE'
                      ? 'alert-circle'
                      : livenessStatus === 'MULTI_FACE' || livenessStatus === 'ALIGN_FACE'
                      ? 'warning'
                      : 'scan-circle-outline'
                  }
                  size={18}
                  color={
                    livenessReady
                      ? '#16a34a'
                      : livenessStatus === 'ERROR' || livenessStatus === 'NO_FACE'
                      ? '#dc2626'
                      : livenessStatus === 'MULTI_FACE' || livenessStatus === 'ALIGN_FACE'
                      ? '#d97706'
                      : '#0277bd'
                  }
                />
                <Text
                  style={[
                    styles.livenessStatusText,
                    {
                      color: livenessReady
                        ? '#16a34a'
                        : livenessStatus === 'ERROR' || livenessStatus === 'NO_FACE'
                        ? '#dc2626'
                        : livenessStatus === 'MULTI_FACE' || livenessStatus === 'ALIGN_FACE'
                        ? '#b45309'
                        : '#0277bd'
                    }
                  ]}
                >
                  {livenessStatus === 'ERROR'
                    ? livenessErrorCode === 'camera_denied'
                      ? t.livenessErrorCameraDenied
                      : livenessErrorCode === 'unsupported'
                      ? t.livenessErrorUnsupported
                      : t.livenessErrorModelFailed
                    : livenessStatus === 'LOADING_MODEL'
                    ? t.livenessLoadingModel
                    : livenessStatus === 'NO_FACE'
                    ? t.livenessNoFace
                    : livenessStatus === 'MULTI_FACE'
                    ? t.livenessMultiFace
                    : livenessStatus === 'ALIGN_FACE'
                    ? t.livenessAlignFace
                    : livenessStatus === 'FACE_LOCKED'
                    ? t.livenessFaceLocked
                    : t.livenessReady}
                </Text>
                <Text style={styles.livenessPct}>{livenessProgress}%</Text>
              </View>
              <View style={styles.livenessTrack}>
                <View
                  style={[
                    styles.livenessFill,
                    {
                      width: `${livenessProgress}%`,
                      backgroundColor: livenessReady ? '#16a34a' : livenessOvalColor
                    }
                  ]}
                />
              </View>

              {livenessErrorCode && (
                <View style={styles.livenessErrorBox}>
                  <Text style={styles.livenessErrorText}>
                    {livenessErrorCode === 'camera_denied'
                      ? t.livenessErrorCameraDenied
                      : livenessErrorCode === 'unsupported'
                      ? t.livenessErrorUnsupported
                      : t.livenessErrorModelFailed}
                  </Text>
                  <TouchableOpacity style={styles.livenessRetryBtn} onPress={retryFaceVerification}>
                    <Ionicons name="refresh-outline" size={16} color="#fff" />
                    <Text style={styles.livenessRetryBtnText}>{t.retryVerificationBtn}</Text>
                  </TouchableOpacity>
                </View>
              )}

              {livenessReady && capturedLiveSelfie && (
                <View style={styles.liveSelfiePreviewBox}>
                  <Image source={{ uri: capturedLiveSelfie }} style={styles.liveSelfieThumb} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Ionicons name="shield-checkmark" size={15} color="#16a34a" />
                      <Text style={styles.liveSelfiePreviewTitle}>{t.livenessSelfieCaptured}</Text>
                    </View>
                    <Text style={styles.liveSelfiePreviewSub}>{t.biometricLivenessVerifiedBadge}</Text>
                  </View>
                  <TouchableOpacity style={styles.liveSelfieRetakeBtn} onPress={retryFaceVerification}>
                    <Ionicons name="refresh-outline" size={14} color="#1b5e20" />
                  </TouchableOpacity>
                </View>
              )}
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, (!livenessReady || !capturedLiveSelfie) && styles.btnDisabled]}
              disabled={!livenessReady || !capturedLiveSelfie}
              onPress={completeFaceAndIssueQR}
            >
              <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
              <Text style={styles.btnText}>
                {pendingFaceAction === 'AUDIO'
                  ? t.confirmFaceAudioBtn
                  : pendingFaceAction === 'HAMLET'
                  ? t.confirmFaceHamletBtn
                  : t.confirmFaceBtn}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{ padding: 10, alignItems: 'center' }}
              onPress={() => {
                stopWebCameraStream();
                setFaceModalOpen(false);
              }}
            >
              <Text style={{ color: '#444', fontWeight: '600' }}>{t.cancelBtn}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Owner Anti-Proxy Photo Verification Pop-Up Modal on QR Scan */}
      <Modal visible={scanVerifyModalOpen && !!lastScannedReceipt} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          {lastScannedReceipt && (
            <View style={styles.verifyModalCard}>
              <View style={styles.verifyModalBanner}>
                <Ionicons name="checkmark-circle" size={28} color="#fff" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.verifyModalBannerTitle}>{t.verifyModalTitle}</Text>
                  <Text style={styles.verifyModalBannerSub}>{lastScannedReceipt.mode}</Text>
                </View>
              </View>

              <ScrollView style={{ maxHeight: 540 }} contentContainerStyle={styles.verifyModalBody}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginBottom: 6 }}>
                  {lastScannedReceipt.isMemberSplit && (
                    <View style={styles.memberSplitVerifyBanner}>
                      <Ionicons name="git-branch" size={15} color="#6b21a8" />
                      <Text style={styles.memberSplitVerifyText}>
                        {t.memberSplitBadge}
                        {lastScannedReceipt.homeShopId ? ` (Home: ${lastScannedReceipt.homeShopId})` : ''}
                      </Text>
                    </View>
                  )}
                  {lastScannedReceipt.isProxy && (
                    <View style={styles.proxyVerifiedBanner}>
                      <Ionicons name="people" size={15} color="#92400e" />
                      <Text style={styles.proxyVerifiedBannerText}>{t.proxyBadgeTitle}</Text>
                    </View>
                  )}
                  {lastScannedReceipt.isPortability && (
                    <View style={styles.portabilityVerifyBanner}>
                      <Ionicons name="swap-horizontal" size={15} color="#01579b" />
                      <Text style={styles.portabilityVerifyText}>{t.portabilityGuestBadge}</Text>
                    </View>
                  )}
                  {lastScannedReceipt.isPartial && (
                    <View style={styles.partialVerifyBanner}>
                      <MaterialCommunityIcons name="scale-balance" size={15} color="#1e40af" />
                      <Text style={styles.partialVerifyText}>
                        PARTIAL TRIP (Remaining: {lastScannedReceipt.remainingRiceKg ?? 0} kg Rice, {lastScannedReceipt.remainingRagiKg ?? 0} kg Ragi)
                      </Text>
                    </View>
                  )}
                  {(lastScannedReceipt.liveSelfie || lastScannedReceipt.livenessMethod) && (
                    <View style={styles.biometricVerifiedBanner}>
                      <Ionicons name="shield-checkmark" size={15} color="#15803d" />
                      <Text style={styles.biometricVerifiedBannerText}>{t.biometricLivenessVerifiedBadge}</Text>
                    </View>
                  )}
                </View>

                <Text style={styles.verifyHintText}>{t.verifyModalHint}</Text>

                {lastScannedReceipt.isProxy ? (
                  <>
                    <View style={styles.dualPhotoRow}>
                      <View style={styles.dualPhotoCard}>
                        {lastScannedReceipt.beneficiaryPhoto || lastScannedReceipt.photo ? (
                          <Image
                            source={{ uri: lastScannedReceipt.beneficiaryPhoto || lastScannedReceipt.photo }}
                            style={styles.dualPhotoImg}
                          />
                        ) : (
                          <View style={styles.dualPhotoPlaceholder}>
                            <Ionicons name="person" size={44} color="#1b5e20" />
                          </View>
                        )}
                        <Text style={styles.dualPhotoRole}>{t.proxyBeneficiaryLabel}</Text>
                        <Text style={styles.dualPhotoName} numberOfLines={2}>
                          {lastScannedReceipt.beneficiaryName || lastScannedReceipt.headName || lastScannedReceipt.collectedBy}
                        </Text>
                      </View>

                      <View style={[styles.dualPhotoCard, styles.dualPhotoCardProxy]}>
                        {lastScannedReceipt.proxyPhoto ? (
                          <Image source={{ uri: lastScannedReceipt.proxyPhoto }} style={styles.dualPhotoImgProxy} />
                        ) : (
                          <View style={[styles.dualPhotoPlaceholder, { borderColor: '#f59e0b' }]}>
                            <Ionicons name="person" size={44} color="#b45309" />
                          </View>
                        )}
                        <Text style={[styles.dualPhotoRole, { color: '#92400e' }]}>{t.proxyHelperLabel}</Text>
                        <Text style={styles.dualPhotoName} numberOfLines={2}>
                          {lastScannedReceipt.proxyName || 'Authorized Helper'}
                        </Text>
                      </View>
                    </View>
                    {lastScannedReceipt.liveSelfie ? (
                      <View style={styles.liveSelfieVerifyStrip}>
                        <Image source={{ uri: lastScannedReceipt.liveSelfie }} style={styles.liveSelfieVerifyThumb} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.liveSelfieVerifyTitle}>{t.liveSelfieLabel}</Text>
                          <Text style={styles.liveSelfieVerifySub}>{t.biometricLivenessVerifiedBadge}</Text>
                        </View>
                        <Ionicons name="shield-checkmark" size={20} color="#15803d" />
                      </View>
                    ) : null}
                  </>
                ) : lastScannedReceipt.liveSelfie &&
                  (lastScannedReceipt.beneficiaryPhoto || lastScannedReceipt.photo) &&
                  lastScannedReceipt.liveSelfie !== (lastScannedReceipt.beneficiaryPhoto || lastScannedReceipt.photo) ? (
                  <View style={styles.dualPhotoRow}>
                    <View style={styles.dualPhotoCard}>
                      <Image
                        source={{ uri: lastScannedReceipt.beneficiaryPhoto || lastScannedReceipt.photo }}
                        style={styles.dualPhotoImg}
                      />
                      <Text style={styles.dualPhotoRole}>{t.registeredPhotoLabel}</Text>
                      <Text style={styles.dualPhotoName} numberOfLines={2}>
                        {lastScannedReceipt.beneficiaryName || lastScannedReceipt.headName || lastScannedReceipt.collectedBy}
                      </Text>
                    </View>

                    <View style={[styles.dualPhotoCard, styles.dualPhotoCardLive]}>
                      <Image source={{ uri: lastScannedReceipt.liveSelfie }} style={styles.dualPhotoImgLive} />
                      <Text style={[styles.dualPhotoRole, { color: '#15803d' }]}>{t.liveSelfieLabel}</Text>
                      <Text style={styles.dualPhotoName} numberOfLines={2}>
                        {t.biometricLivenessVerifiedBadge}
                      </Text>
                    </View>
                  </View>
                ) : lastScannedReceipt.liveSelfie ? (
                  <View style={{ alignItems: 'center', marginBottom: 10 }}>
                    <Image source={{ uri: lastScannedReceipt.liveSelfie }} style={[styles.verifyLargePhoto, { borderColor: '#16a34a' }]} />
                    <Text style={[styles.dualPhotoRole, { color: '#15803d', marginTop: -4 }]}>{t.liveSelfieLabel}</Text>
                  </View>
                ) : lastScannedReceipt.photo ? (
                  <Image source={{ uri: lastScannedReceipt.photo }} style={styles.verifyLargePhoto} />
                ) : (
                  <View style={styles.verifyLargePhotoPlaceholder}>
                    <Ionicons name="person" size={72} color="#1b5e20" />
                    <Text style={styles.meta}>No Profile Photo Uploaded</Text>
                  </View>
                )}

                <Text style={styles.verifyCollectorName}>{lastScannedReceipt.collectedBy}</Text>
                <Text style={styles.meta}>
                  Token #{lastScannedReceipt.tokenNumber} • {lastScannedReceipt.rationCardNo} ({lastScannedReceipt.cardType})
                </Text>

                <View style={styles.verifyQuotaBox}>
                  <Text style={styles.verifyQuotaLabel}>Approved Ration to Dispense</Text>
                  <View style={styles.verifyMetricRow}>
                    <View style={styles.verifyMetricTile}>
                      <Text style={styles.verifyMetricLabel}>Rice</Text>
                      <Text style={styles.verifyMetricValue}>{lastScannedReceipt.riceKg} kg</Text>
                    </View>
                    <View
                      style={[
                        styles.verifyMetricTile,
                        Number(lastScannedReceipt.ragiKg || 0) === 0 && styles.verifyMetricTileMuted
                      ]}
                    >
                      <Text
                        style={[
                          styles.verifyMetricLabel,
                          Number(lastScannedReceipt.ragiKg || 0) === 0 && { color: '#64748b' }
                        ]}
                      >
                        Ragi
                      </Text>
                      <Text
                        style={[
                          styles.verifyMetricValue,
                          Number(lastScannedReceipt.ragiKg || 0) === 0 && { color: '#475569' }
                        ]}
                      >
                        {lastScannedReceipt.ragiKg} kg
                      </Text>
                      {Number(lastScannedReceipt.ragiKg || 0) === 0 && (
                        <Text style={styles.verifyMetricNote}>{t.ragiNotAllotted}</Text>
                      )}
                    </View>
                  </View>
                </View>

                {lastScannedReceipt.txHashShort || lastScannedReceipt.txHash ? (
                  <View style={[styles.hashProofPill, { marginBottom: 8 }]}>
                    <Ionicons name="link-outline" size={14} color="#1b5e20" />
                    <Text style={styles.hashProofText}>
                      SHA-256 Proof: {lastScannedReceipt.txHashShort || String(lastScannedReceipt.txHash).slice(0, 12)}
                    </Text>
                  </View>
                ) : null}

                {/* Zero-Hardware Optical Scale Witness (Optional Camera + Manual Weight Fallback) */}
                <View style={styles.scaleVerifyBox}>
                  <View style={styles.rowBetween}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <MaterialCommunityIcons name="scale-balance" size={16} color="#1b5e20" />
                      <Text style={{ fontWeight: 'bold', fontSize: 12, color: '#1b5e20' }}>
                        Optical Scale Witness (Optional)
                      </Text>
                    </View>
                    {lastScannedReceipt.scaleVerified && (
                      <View style={styles.trustPillGreen}>
                        <Ionicons name="checkmark-circle" size={12} color="#1b5e20" />
                        <Text style={styles.trustPillGreenText}>
                          {t.scaleVerifiedTag}
                          {lastScannedReceipt.scaleDetectedKg != null ? `: ${lastScannedReceipt.scaleDetectedKg} kg` : ''}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'center' }}>
                    <TouchableOpacity
                      style={[styles.photoOutlineBtn, scaleOcrBusy && styles.btnDisabled]}
                      disabled={scaleOcrBusy}
                      onPress={captureOpticalScalePhoto}
                    >
                      <Ionicons name="camera-outline" size={15} color="#1b5e20" />
                      <Text style={styles.photoOutlineText}>
                        {scaleOcrBusy ? 'Reading Scale...' : t.verifyScaleBtn}
                      </Text>
                    </TouchableOpacity>
                    <TextInput
                      style={[styles.input, { flex: 1, marginBottom: 0, paddingVertical: 7 }]}
                      placeholder="kg (manual fallback)"
                      value={scaleManualKg}
                      onChangeText={setScaleManualKg}
                      keyboardType="decimal-pad"
                    />
                  </View>

                  {scalePhotoPreview && (
                    <Image source={{ uri: scalePhotoPreview }} style={styles.scaleModalPreview} />
                  )}

                  {scaleMatchMsg && (
                    <Text style={{ fontSize: 11, fontWeight: 'bold', color: scaleMatchMsg.ok ? '#1b5e20' : '#b45309', marginTop: 6 }}>
                      {scaleMatchMsg.text}
                    </Text>
                  )}

                  {(scalePhotoPreview || scaleManualKg.trim().length > 0) && (
                    <TouchableOpacity style={[styles.secondaryBtn, { marginTop: 8, marginBottom: 0 }]} onPress={attachScaleProofToReceipt}>
                      <Ionicons name="cloud-upload-outline" size={15} color="#1b5e20" />
                      <Text style={styles.secondaryBtnText}>{t.attachScaleBtn}</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Official Printable & Shareable Receipt Buttons inside Owner Verification Modal */}
                <View style={[styles.receiptActionRow, { width: '100%', marginBottom: 8 }]}>
                  {Platform.OS === 'web' && (
                    <TouchableOpacity
                      style={[styles.photoOutlineBtn, { flex: 1, justifyContent: 'center' }]}
                      onPress={() => {
                        const hashShort = lastScannedReceipt.txHashShort || (lastScannedReceipt.txHash ? String(lastScannedReceipt.txHash).slice(0, 12) : 'OFFLINE-ED25519');
                        const ok = printOfficialReceiptWeb(
                          `Counter Receipt - ${lastScannedReceipt.rationCardNo}`,
                          'FPS Counter Delivery Receipt',
                          [
                            { label: 'Fair Price Shop / ಅಂಗಡಿ', value: `${lastScannedReceipt.shopName || shopSession?.shop_name || ownerShopId} (${ownerShopId})` },
                            { label: 'Receipt ID', value: lastScannedReceipt.receiptId || 'VERIFIED' },
                            { label: 'Ration Card / ಪಡಿತರ ಚೀಟಿ', value: `${lastScannedReceipt.rationCardNo} (${lastScannedReceipt.cardType || 'PDS'})` },
                            { label: 'Collector / ಪಡೆದವರು', value: lastScannedReceipt.collectedBy },
                            { label: 'Rice / ಅಕ್ಕಿ', value: `${lastScannedReceipt.riceKg} kg` },
                            { label: 'Ragi / ರಾಗಿ', value: `${lastScannedReceipt.ragiKg} kg` },
                            { label: 'Date & Time / ದಿನಾಂಕ', value: lastScannedReceipt.dispensedAt ? new Date(lastScannedReceipt.dispensedAt).toLocaleString() : new Date().toLocaleString() }
                          ],
                          hashShort
                        );
                        if (!ok) notify('info', 'Allow popups to open the print dialog, or use Share Receipt.');
                      }}
                    >
                      <Ionicons name="print-outline" size={15} color="#1b5e20" />
                      <Text style={styles.photoOutlineText}>{t.printReceiptBtn}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={[styles.photoBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#0277bd' }]}
                    onPress={() => {
                      const text = buildOfficialReceiptText({
                        shopName: lastScannedReceipt.shopName || shopSession?.shop_name || 'Fair Price Shop',
                        fpsCode: ownerShopId,
                        receiptId: lastScannedReceipt.receiptId,
                        rationCardNo: lastScannedReceipt.rationCardNo,
                        cardType: lastScannedReceipt.cardType,
                        collectorName: lastScannedReceipt.collectedBy,
                        riceKg: Number(lastScannedReceipt.riceKg || 0),
                        ragiKg: Number(lastScannedReceipt.ragiKg || 0),
                        dispensedAt: lastScannedReceipt.dispensedAt,
                        txHashShort: lastScannedReceipt.txHashShort || (lastScannedReceipt.txHash ? String(lastScannedReceipt.txHash).slice(0, 12) : 'OFFLINE-ED25519')
                      });
                      shareOfficialReceipt(`Counter Receipt - ${lastScannedReceipt.rationCardNo}`, text, notify);
                    }}
                  >
                    <Ionicons name="share-social-outline" size={15} color="#fff" />
                    <Text style={styles.photoBtnText}>{t.shareReceiptBtn}</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity style={styles.primaryBtn} onPress={() => setScanVerifyModalOpen(false)}>
                  <Ionicons name="checkmark-done-outline" size={20} color="#fff" />
                  <Text style={styles.btnText}>{t.confirmHandoverBtn}</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}
        </View>
      </Modal>

      {/* Ration-Over-Sound: DTMF Audio Token Receiver Modal (Owner Portal) */}
      <Modal
        visible={dtmfModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => {
          stopDtmfListening();
          setDtmfModalOpen(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <Ionicons name="mic" size={20} color="#1e40af" />
                <Text style={styles.cardTitle}>{t.receiveAudioBtn}</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  stopDtmfListening();
                  setDtmfModalOpen(false);
                }}
              >
                <Ionicons name="close" size={22} color="#475569" />
              </TouchableOpacity>
            </View>
            <Text style={styles.meta}>
              Hold the elder's keypad phone speaker near the counter mic during a phone call, or enter the 10-digit Audio Code manually.
            </Text>

            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: dtmfListening ? '#c62828' : '#1e40af' }]}
              onPress={dtmfListening ? stopDtmfListening : startDtmfListening}
            >
              <Ionicons name={dtmfListening ? 'mic-off-outline' : 'mic-outline'} size={18} color="#fff" />
              <Text style={styles.btnText}>{dtmfListening ? t.stopMicBtn : t.startMicBtn}</Text>
            </TouchableOpacity>

            {dtmfStatusMsg ? (
              <Text style={{ fontSize: 12, color: '#1e40af', fontWeight: '600', marginTop: 8 }}>{dtmfStatusMsg}</Text>
            ) : null}

            <Text style={[styles.label, { marginTop: 12 }]}>Decoded / Manual 10-Digit Audio Code</Text>
            <TextInput
              style={[styles.input, { fontSize: 20, fontWeight: 'bold', letterSpacing: 2, textAlign: 'center' }]}
              placeholder="10-Digit DTMF Code"
              value={dtmfCodeInput}
              onChangeText={val => setDtmfCodeInput(val.replace(/\D/g, '').slice(0, 10))}
              keyboardType="numeric"
              maxLength={10}
            />

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { flex: 1, marginBottom: 0 }]}
                onPress={() => setDtmfCodeInput('')}
              >
                <Text style={styles.secondaryBtnText}>Clear</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { flex: 2, marginTop: 0 }]}
                onPress={redeemAudioTokenAtCounter}
              >
                <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
                <Text style={styles.btnText}>{t.redeemAudioBtn}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Grama-Mitra Hamlet Collective Pickup Verification Modal (Owner Portal) */}
      <Modal
        visible={bundleVerifyModalOpen && !!scannedBundleResult}
        animationType="fade"
        transparent
        onRequestClose={() => setBundleVerifyModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          {scannedBundleResult && (
            <View style={[styles.verifyModalCard, { maxWidth: 480 }]}>
              <View style={styles.verifyModalBanner}>
                <MaterialCommunityIcons name="truck-check" size={28} color="#fff" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.verifyModalBannerTitle}>{t.hamletModalTitle}</Text>
                  <Text style={styles.verifyModalBannerSub}>
                    {scannedBundleResult.bundle.hamlet_name} • {scannedBundleResult.bundle.join_code}
                  </Text>
                </View>
              </View>

              <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={styles.verifyModalBody}>
                <Text style={styles.verifyCollectorName}>
                  Carrier: {scannedBundleResult.bundle.carrier_name}
                </Text>
                <View style={styles.verifyQuotaBox}>
                  <Text style={styles.verifyQuotaLabel}>
                    Total Bulk Allotment ({scannedBundleResult.items.length} Households)
                  </Text>
                  <View style={styles.verifyMetricRow}>
                    <View style={styles.verifyMetricTile}>
                      <Text style={styles.verifyMetricLabel}>Bulk Rice</Text>
                      <Text style={styles.verifyMetricValue}>{scannedBundleResult.totalRiceKg} kg</Text>
                    </View>
                    <View style={styles.verifyMetricTile}>
                      <Text style={styles.verifyMetricLabel}>Bulk Ragi</Text>
                      <Text style={styles.verifyMetricValue}>{scannedBundleResult.totalRagiKg} kg</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.hamletGrid}>
                  {(scannedBundleResult.items || []).map((it: any) => (
                    <View key={it.ration_card_no} style={styles.hamletGridCard}>
                      {it.head_photo ? (
                        <Image source={{ uri: it.head_photo }} style={styles.hamletGridPhoto} />
                      ) : (
                        <View style={styles.hamletGridPlaceholder}>
                          <Ionicons name="person" size={24} color="#1b5e20" />
                        </View>
                      )}
                      <Text style={{ fontWeight: 'bold', fontSize: 12, color: '#111', textAlign: 'center' }} numberOfLines={1}>
                        {it.head_name}
                      </Text>
                      <Text style={{ fontSize: 10, color: '#475569' }}>{it.ration_card_no}</Text>
                      <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#1b5e20', marginTop: 2 }}>
                        {it.rice_kg} kg R / {it.ragi_kg} kg G
                      </Text>
                    </View>
                  ))}
                </View>

                <TouchableOpacity style={styles.primaryBtn} onPress={() => setBundleVerifyModalOpen(false)}>
                  <Ionicons name="checkmark-done-outline" size={20} color="#fff" />
                  <Text style={styles.btnText}>{t.confirmHandoverBtn}</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}
        </View>
      </Modal>

      {/* ONORC Cross-Shop Portability Picker Modal */}
      <Modal
        visible={portabilityPickerOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setPortabilityPickerOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{t.onorcSwitchBtn}</Text>
              <TouchableOpacity onPress={() => setPortabilityPickerOpen(false)}>
                <Ionicons name="close" size={22} color="#475569" />
              </TouchableOpacity>
            </View>
            <Text style={styles.meta}>
              Pick any open Fair Price Shop to book a portability slot (your home shop remains {profile?.shopId || DEFAULT_SHOP_ID}).
            </Text>
            <ScrollView style={{ maxHeight: 340 }}>
              {shopsList.map(s => {
                const isHome = s.shop_id === (profile?.shopId || DEFAULT_SHOP_ID);
                const isCurrent = s.shop_id === activeCitizenShopId;
                return (
                  <TouchableOpacity
                    key={s.shop_id}
                    style={[styles.shopOptionRow, isCurrent && styles.shopOptionRowSelected]}
                    onPress={() => switchPortabilityShop(s.shop_id)}
                  >
                    <Ionicons name={isHome ? 'home-outline' : 'storefront-outline'} size={18} color="#1b5e20" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: 'bold', color: '#111', fontSize: 13 }}>
                        {s.shop_name} {isHome ? '(Home Shop)' : ''}
                      </Text>
                      <Text style={{ color: '#475569', fontSize: 11 }}>
                        {s.shop_id} • Rice: {Math.round(Number(s.rice_stock_remaining_kg ?? 500))} kg • {s.status || 'OPEN'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#1b5e20" />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Full-Screen Shopfront Counter Display Mode (Owner Portal) */}
      <Modal
        visible={displayModeOpen}
        animationType="fade"
        onRequestClose={() => setDisplayModeOpen(false)}
      >
        <View style={styles.displayScreen}>
          <View style={styles.displayTopBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.displayShopName}>
                {shopSession?.shop_name || ownerShopId}
              </Text>
              <Text style={styles.displaySubText}>
                {ownerShopId} • ಕರ್ನಾಟಕ ಸ್ಮಾರ್ಟ್ ಪಡಿತರ / Karnataka Smart PDS
              </Text>
            </View>
            <TouchableOpacity style={styles.displayExitBtn} onPress={() => setDisplayModeOpen(false)}>
              <Ionicons name="close-circle-outline" size={20} color="#fff" />
              <Text style={styles.displayExitText}>{t.exitDisplayBtn}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.displayCenter}>
            <Text style={styles.displayNowLabel}>
              {t.nowServingBig} / ಪ್ರಸ್ತುತ ಸೇವೆಯ ಟೋಕನ್
            </Text>
            <Text style={styles.displayGiantToken}>
              #{shopSession?.current_serving_token || 0}
            </Text>
            <Text style={styles.displayNextText}>
              Next Token / ಮುಂದಿನ ಟೋಕನ್: #{Math.min(totalBooked, (shopSession?.current_serving_token || 0) + 1)} (Total Booked: {totalBooked})
            </Text>
          </View>

          <View style={styles.displayBottomRow}>
            <View style={styles.displayStockTile}>
              <Text style={styles.displayStockLabel}>REMAINING RICE / ಉಳಿದ ಅಕ್ಕಿ</Text>
              <Text style={styles.displayStockVal}>
                {Math.round(Number(shopSession?.rice_stock_remaining_kg ?? 0))} kg
              </Text>
            </View>
            <View style={styles.displayStockTile}>
              <Text style={styles.displayStockLabel}>REMAINING RAGI / ಉಳಿದ ರಾಗಿ</Text>
              <Text style={styles.displayStockVal}>
                {Math.round(Number(shopSession?.ragi_stock_remaining_kg ?? 0))} kg
              </Text>
            </View>
          </View>
        </View>
      </Modal>

      {/* Signed Month-End Carry-Forward Closing Certificate Modal */}
      <Modal
        visible={closingCertModalOpen && !!closingCertData}
        animationType="fade"
        transparent
        onRequestClose={() => setClosingCertModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          {closingCertData && (
            <View style={styles.modalCard}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Ionicons name="ribbon" size={22} color="#1b5e20" />
                  <Text style={styles.cardTitle}>{t.closingCertBtn}</Text>
                </View>
                <TouchableOpacity onPress={() => setClosingCertModalOpen(false)}>
                  <Ionicons name="close" size={22} color="#475569" />
                </TouchableOpacity>
              </View>
              <Text style={styles.meta}>
                {closingCertData.certificate.certificateId} • {closingCertData.certificate.shopName}
              </Text>

              <View style={styles.certSummaryBox}>
                <Text style={styles.certRow}>
                  Rice: {closingCertData.certificate.openingRiceKg} kg Opening − {closingCertData.certificate.dispensedRiceKg} kg Dispensed = {closingCertData.certificate.closingRiceKg} kg Closing
                </Text>
                <Text style={styles.certRow}>
                  Ragi: {closingCertData.certificate.openingRagiKg} kg Opening − {closingCertData.certificate.dispensedRagiKg} kg Dispensed = {closingCertData.certificate.closingRagiKg} kg Closing
                </Text>
                <Text style={styles.certRow}>
                  Transactions: {closingCertData.certificate.totalTransactions} (ONORC Portability: {closingCertData.certificate.portabilityTransactions})
                </Text>
                <Text style={styles.meta}>
                  Chain Head Hash: {String(closingCertData.certificate.latestChainHash || '').slice(0, 18)}...
                </Text>
                <Text style={styles.meta}>
                  Ed25519 Signature: {String(closingCertData.signature || '').slice(0, 22)}...
                </Text>
              </View>

              <View style={[styles.receiptActionRow, { marginBottom: 4 }]}>
                {Platform.OS === 'web' && (
                  <TouchableOpacity
                    style={[styles.photoOutlineBtn, { flex: 1, justifyContent: 'center' }]}
                    onPress={() => {
                      const c = closingCertData.certificate;
                      const ok = printOfficialReceiptWeb(
                        `Carry-Forward Certificate - ${c.shopId}`,
                        'Signed Month-End Audit Certificate',
                        [
                          { label: 'Certificate ID', value: c.certificateId },
                          { label: 'Fair Price Shop / ಅಂಗಡಿ', value: `${c.shopName} (${c.shopId})` },
                          { label: 'Billing Cycle / ತಿಂಗಳು', value: c.billingMonth },
                          { label: 'Rice Closing / ಉಳಿದ ಅಕ್ಕಿ', value: `${c.openingRiceKg} - ${c.dispensedRiceKg} = ${c.closingRiceKg} kg` },
                          { label: 'Ragi Closing / ಉಳಿದ ರಾಗಿ', value: `${c.openingRagiKg} - ${c.dispensedRagiKg} = ${c.closingRagiKg} kg` },
                          { label: 'Total Transactions', value: `${c.totalTransactions} (ONORC: ${c.portabilityTransactions})` },
                          { label: 'Generated At', value: new Date(c.generatedAt).toLocaleString() }
                        ],
                        String(c.latestChainHash || '').slice(0, 12)
                      );
                      if (!ok) notify('info', 'Allow popups to print, or use Share Receipt.');
                    }}
                  >
                    <Ionicons name="print-outline" size={15} color="#1b5e20" />
                    <Text style={styles.photoOutlineText}>{t.printReceiptBtn}</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.photoBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#0277bd' }]}
                  onPress={() => {
                    const c = closingCertData.certificate;
                    const text = [
                      'KARNATAKA SMART PDS / ಕರ್ನಾಟಕ ಸ್ಮಾರ್ಟ್ ಪಡಿತರ',
                      'Month-End Carry-Forward Audit Certificate',
                      '----------------------------------------',
                      `Certificate ID: ${c.certificateId}`,
                      `Shop / ಅಂಗಡಿ: ${c.shopName} (${c.shopId})`,
                      `Billing Month: ${c.billingMonth}`,
                      `Rice / ಅಕ್ಕಿ: ${c.openingRiceKg} Opening - ${c.dispensedRiceKg} Dispensed = ${c.closingRiceKg} kg Closing`,
                      `Ragi / ರಾಗಿ: ${c.openingRagiKg} Opening - ${c.dispensedRagiKg} Dispensed = ${c.closingRagiKg} kg Closing`,
                      `Transactions: ${c.totalTransactions} (ONORC Portability: ${c.portabilityTransactions})`,
                      `SHA-256 Chain Head: ${String(c.latestChainHash || '').slice(0, 12)}`,
                      `Generated: ${new Date(c.generatedAt).toLocaleString()}`
                    ].join('\n');
                    shareOfficialReceipt(`Closing Certificate - ${c.shopId}`, text, notify);
                  }}
                >
                  <Ionicons name="share-social-outline" size={15} color="#fff" />
                  <Text style={styles.photoBtnText}>{t.shareReceiptBtn}</Text>
                </TouchableOpacity>
              </View>

              {Platform.OS === 'web' && (
                <TouchableOpacity style={styles.primaryBtn} onPress={downloadClosingCertificate}>
                  <Ionicons name="download-outline" size={18} color="#fff" />
                  <Text style={styles.btnText}>{t.downloadCertBtn}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f2f5f3' },
  header: { backgroundColor: '#1b5e20', paddingVertical: 14, paddingHorizontal: 16 },
  headerCompact: { paddingVertical: 10, paddingHorizontal: 12 },
  headerInner: { maxWidth: 1180, width: '100%', alignSelf: 'center', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { color: '#fff', fontSize: 19, fontWeight: 'bold' },
  subtitle: { color: '#c8e6c9', fontSize: 12 },
  navPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18 },
  navPillText: { color: '#fff', fontWeight: 'bold', fontSize: 12 },
  langBtn: { backgroundColor: '#fff', paddingHorizontal: 11, paddingVertical: 6, borderRadius: 16 },
  langText: { color: '#1b5e20', fontWeight: 'bold', fontSize: 12 },
  body: { padding: 14, paddingBottom: 92, maxWidth: 1180, width: '100%', alignSelf: 'center' },
  gridTwoCol: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  colMain: { flex: 3 },
  colSide: { flex: 2 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 8, marginBottom: 12 },
  bannerErr: { backgroundColor: '#ffebee', borderWidth: 1, borderColor: '#c62828' },
  bannerOk: { backgroundColor: '#e8f5e9', borderWidth: 1, borderColor: '#2e7d32' },
  bannerInfo: { backgroundColor: '#e3f2fd', borderWidth: 1, borderColor: '#0277bd' },
  bannerText: { color: '#111', fontWeight: '600', fontSize: 13, flex: 1 },
  alertCard: { backgroundColor: '#fff8e1', borderWidth: 1, borderColor: '#ffb300', padding: 14, borderRadius: 12, marginBottom: 14 },
  alertTitle: { fontWeight: 'bold', color: '#e65100', fontSize: 14 },
  liveBadge: { backgroundColor: '#1b5e20', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  liveBadgeText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },
  alertBody: { color: '#222', marginTop: 6, fontSize: 14, lineHeight: 20 },
  alertMeta: { color: '#555', fontSize: 12, fontWeight: '600' },
  card: { backgroundColor: '#fff', padding: 16, borderRadius: 12, marginBottom: 14, elevation: 2 },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#111' },
  meta: { color: '#555', fontSize: 12, marginBottom: 8 },
  label: { fontWeight: '600', marginTop: 6, marginBottom: 4, color: '#222' },
  input: { backgroundColor: '#fafafa', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#ccc', marginBottom: 8 },

  // Photo Setup Styles
  photoSetupRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12, backgroundColor: '#f8fafc', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  photoPreview: { width: 84, height: 84, borderRadius: 12, borderWidth: 2, borderColor: '#1b5e20' },
  photoPlaceholder: { width: 84, height: 84, borderRadius: 12, backgroundColor: '#e5e7eb', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#cbd5e1' },
  photoBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#1b5e20', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  photoBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 12 },
  photoOutlineBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#1b5e20', backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  photoOutlineText: { color: '#1b5e20', fontWeight: 'bold', fontSize: 12 },
  photoRemoveBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: '#fca5a5', backgroundColor: '#fef2f2', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  photoRemoveText: { color: '#b71c1c', fontWeight: 'bold', fontSize: 12 },

  // Color-Coded Digital Smart Ration Card Styles
  smartCard: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 2, overflow: 'hidden', marginBottom: 14, elevation: 3 },
  smartCardBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10 },
  smartCardBannerTitle: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  smartCardEditBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  smartCardEditText: { color: '#fff', fontWeight: 'bold', fontSize: 11 },
  smartCardBody: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  smartCardPhoto: { width: 88, height: 88, borderRadius: 12, borderWidth: 2 },
  smartCardPhotoPlaceholder: { width: 88, height: 88, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', backgroundColor: '#f8fafc', alignItems: 'center', justifyContent: 'center' },
  smartCardName: { fontSize: 19, fontWeight: 'bold', color: '#111', marginBottom: 2 },
  smartCardNo: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: 8 },
  smartCardBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  catBadgeText: { fontWeight: 'bold', fontSize: 12 },
  catBadgeNeutral: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#f3f4f6', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  catBadgeNeutralText: { fontSize: 12, fontWeight: '600', color: '#374151' },
  smartCardQuotaBar: { paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  downloadCardBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  downloadCardBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 12 },

  // Member Photo Setup & Photo-First Selector
  memberPhotoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10, backgroundColor: '#f8fafc', padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0' },
  memberPhotoPreview: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: '#1b5e20' },
  memberPhotoPlaceholder: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#e5e7eb', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#cbd5e1' },
  savedMemberThumb: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: '#1b5e20' },
  memberPillIconBtn: { padding: 6, borderRadius: 6, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0' },
  memberTileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  memberTile: { width: 112, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1.5, borderColor: '#e2e8f0', backgroundColor: '#fafafa' },
  memberTileSelected: { backgroundColor: '#e3f2fd', borderColor: '#0277bd', borderWidth: 2 },
  memberTileAvatarWrap: { position: 'relative', marginBottom: 8 },
  memberTileAvatar: { width: 68, height: 68, borderRadius: 34, borderWidth: 2, borderColor: '#cbd5e1' },
  memberTilePlaceholder: { width: 68, height: 68, borderRadius: 34, backgroundColor: '#e2e8f0', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#cbd5e1' },
  memberTileAvatarSelected: { borderColor: '#0277bd', borderWidth: 3 },
  memberTileCheckBadge: { position: 'absolute', right: -2, bottom: -2, backgroundColor: '#fff', borderRadius: 12 },
  memberTileName: { fontWeight: 'bold', fontSize: 13, color: '#111', textAlign: 'center' },
  memberTileHint: { fontSize: 10, color: '#64748b', marginTop: 2, textAlign: 'center' },

  chipRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  typeChip: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#1b5e20', alignItems: 'center' },
  typeChipActive: { backgroundColor: '#1b5e20' },
  typeChipText: { fontWeight: 'bold', color: '#1b5e20' },
  savedMemberPill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#f1f8e9', padding: 10, borderRadius: 8, marginBottom: 6, borderWidth: 1, borderColor: '#c5e1a5' },
  primaryBtn: { flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: '#1b5e20', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  secondaryBtn: { flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: '#e8f5e9', borderWidth: 1, borderColor: '#1b5e20', padding: 11, borderRadius: 8, alignItems: 'center', marginBottom: 10 },
  secondaryBtnText: { color: '#1b5e20', fontWeight: 'bold' },
  accentBtn: { flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: '#0277bd', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  syncBtn: { flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: '#e65100', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  waBtn: { flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: '#128C7E', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  driveBtn: { flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: '#f5f5f5', borderWidth: 1, borderColor: '#bbb', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 10 },
  driveBtnText: { color: '#333', fontWeight: 'bold' },
  btnText: { color: '#fff', fontWeight: 'bold', textAlign: 'center' },
  smallOutlineBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: '#1b5e20', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, marginTop: 4 },
  smallOutlineText: { color: '#1b5e20', fontWeight: 'bold', fontSize: 12 },
  quotaTitle: { fontSize: 12, fontWeight: 'bold' },
  quotaVal: { fontSize: 16, fontWeight: 'bold' },
  slotConfirmedBox: { backgroundColor: '#e3f2fd', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#90caf9' },
  slotConfirmedTitle: { fontSize: 15, fontWeight: 'bold', color: '#01579b' },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderRadius: 8, borderWidth: 1, borderColor: '#ddd', marginBottom: 6 },
  memberSelected: { backgroundColor: '#e3f2fd', borderColor: '#0277bd' },
  qrBox: { alignItems: 'center', marginTop: 14, padding: 16, backgroundColor: '#fafafa', borderRadius: 10, borderWidth: 1, borderColor: '#e0e0e0' },
  qrHint: { marginTop: 10, fontWeight: 'bold', color: '#111', textAlign: 'center' },
  receiptBox: { backgroundColor: '#e8f5e9', borderWidth: 2, borderColor: '#2e7d32', padding: 14, borderRadius: 10, marginTop: 12 },
  receiptThumb: { width: 56, height: 56, borderRadius: 10, borderWidth: 2, borderColor: '#1b5e20' },
  receiptThumbPlaceholder: { width: 56, height: 56, borderRadius: 10, backgroundColor: '#c8e6c9', alignItems: 'center', justifyContent: 'center' },
  receiptHeader: { fontWeight: 'bold', color: '#1b5e20', fontSize: 13 },
  receiptLine: { color: '#111', fontWeight: '600', marginBottom: 2, fontSize: 13 },
  cameraBox: { height: 280, borderRadius: 12, overflow: 'hidden', marginBottom: 12 },
  queueRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#eee', gap: 8 },
  queueThumb: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: '#cbd5e1' },
  queueThumbPlaceholder: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#e5e7eb', alignItems: 'center', justifyContent: 'center' },

  // Modals
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 20, maxWidth: 420, width: '100%', alignSelf: 'center' },
  faceCamBox: { height: 210, borderRadius: 12, overflow: 'hidden', marginVertical: 10, backgroundColor: '#111827', justifyContent: 'center', alignItems: 'center', position: 'relative' },
  faceOval: { position: 'absolute', width: 140, height: 176, borderRadius: 88, borderWidth: 3, borderColor: '#00e676' },
  faceOvalReady: { borderColor: '#00e676', borderWidth: 4 },
  livenessBox: { marginBottom: 8 },
  livenessStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  livenessStatusText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#0277bd' },
  livenessPct: { fontSize: 12, fontWeight: 'bold', color: '#334155' },
  livenessTrack: { height: 8, backgroundColor: '#e2e8f0', borderRadius: 4, overflow: 'hidden' },
  livenessFill: { height: '100%', borderRadius: 4 },
  livenessErrorBox: { marginTop: 8, backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fca5a5', borderRadius: 10, padding: 10, gap: 8 },
  livenessErrorText: { fontSize: 12, fontWeight: '600', color: '#b91c1c', textAlign: 'center' },
  livenessRetryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#dc2626', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8 },
  livenessRetryBtnText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  liveSelfiePreviewBox: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, backgroundColor: '#f0fdf4', borderWidth: 1.5, borderColor: '#86efac', borderRadius: 10, padding: 8 },
  liveSelfieThumb: { width: 48, height: 48, borderRadius: 10, borderWidth: 2, borderColor: '#16a34a' },
  liveSelfiePreviewTitle: { fontSize: 12, fontWeight: 'bold', color: '#15803d' },
  liveSelfiePreviewSub: { fontSize: 11, color: '#166534', marginTop: 1 },
  liveSelfieRetakeBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#dcfce7', borderWidth: 1, borderColor: '#86efac', alignItems: 'center', justifyContent: 'center' },
  biometricVerifiedBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#dcfce7', borderWidth: 1.5, borderColor: '#16a34a', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 16 },
  biometricVerifiedBannerText: { color: '#15803d', fontWeight: 'bold', fontSize: 12 },
  dualPhotoCardLive: { backgroundColor: '#f0fdf4', borderColor: '#16a34a' },
  dualPhotoImgLive: { width: 104, height: 104, borderRadius: 12, borderWidth: 2, borderColor: '#16a34a', marginBottom: 6 },
  liveSelfieVerifyStrip: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%', backgroundColor: '#f0fdf4', borderWidth: 1.5, borderColor: '#16a34a', borderRadius: 12, padding: 8, marginBottom: 10 },
  liveSelfieVerifyThumb: { width: 52, height: 52, borderRadius: 10, borderWidth: 2, borderColor: '#16a34a' },
  liveSelfieVerifyTitle: { fontSize: 12, fontWeight: 'bold', color: '#15803d' },
  liveSelfieVerifySub: { fontSize: 11, color: '#166534' },
  btnDisabled: { opacity: 0.48 },

  // Owner Anti-Proxy Photo Verification Pop-Up
  verifyModalCard: { backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', maxWidth: 420, width: '100%', alignSelf: 'center', elevation: 6 },
  verifyModalBanner: { backgroundColor: '#1b5e20', padding: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  verifyModalBannerTitle: { color: '#fff', fontSize: 17, fontWeight: 'bold' },
  verifyModalBannerSub: { color: '#c8e6c9', fontSize: 12, fontWeight: '600' },
  verifyModalBody: { padding: 20, alignItems: 'center' },
  verifyHintText: { color: '#374151', fontSize: 12, textAlign: 'center', marginBottom: 14 },
  verifyLargePhoto: { width: 156, height: 156, borderRadius: 16, borderWidth: 3, borderColor: '#1b5e20', marginBottom: 12 },
  verifyLargePhotoPlaceholder: { width: 156, height: 156, borderRadius: 16, borderWidth: 2, borderColor: '#cbd5e1', backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  verifyCollectorName: { fontSize: 20, fontWeight: 'bold', color: '#111', marginBottom: 2, textAlign: 'center' },
  verifyQuotaBox: { width: '100%', backgroundColor: '#e8f5e9', borderRadius: 10, padding: 12, alignItems: 'center', marginVertical: 10, borderWidth: 1, borderColor: '#a5d6a7' },
  verifyQuotaLabel: { fontSize: 11, fontWeight: 'bold', color: '#2e7d32', textTransform: 'uppercase', marginBottom: 8 },
  verifyQuotaValue: { fontSize: 18, fontWeight: 'bold', color: '#1b5e20', marginTop: 2 },
  verifyMetricRow: { flexDirection: 'row', gap: 10, width: '100%' },
  verifyMetricTile: { flex: 1, backgroundColor: '#fff', borderRadius: 8, padding: 10, alignItems: 'center', borderWidth: 1.5, borderColor: '#2e7d32' },
  verifyMetricTileMuted: { backgroundColor: '#f8fafc', borderColor: '#cbd5e1' },
  verifyMetricLabel: { fontSize: 11, fontWeight: 'bold', color: '#2e7d32', textTransform: 'uppercase' },
  verifyMetricValue: { fontSize: 20, fontWeight: 'bold', color: '#1b5e20', marginTop: 2 },
  verifyMetricNote: { fontSize: 10, color: '#64748b', textAlign: 'center', marginTop: 2 },

  // Phase 3: Live Stock Meter, Transparency Badge, Wait ETA, Push Back, Proxy, Passbook, Voice FAB
  transparencyBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#e8f5e9', borderWidth: 1, borderColor: '#81c784', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12 },
  transparencyBadgeText: { color: '#1b5e20', fontSize: 11, fontWeight: 'bold' },
  stockMeterCard: { marginTop: 10, backgroundColor: '#fff', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#ffe082' },
  stockMeterHeading: { fontSize: 12, fontWeight: 'bold', color: '#334155' },
  modeTag: { backgroundColor: '#e8f5e9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  modeTagText: { fontSize: 11, fontWeight: 'bold', color: '#1b5e20' },
  stockRow: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  stockItemLabel: { fontSize: 12, fontWeight: 'bold', color: '#1e293b' },
  stockItemVal: { fontSize: 11, fontWeight: 'bold' },
  stockBarTrack: { height: 7, backgroundColor: '#e2e8f0', borderRadius: 4, overflow: 'hidden', marginTop: 4 },
  stockBarFill: { height: '100%', borderRadius: 4 },
  ragiOffPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#f1f5f9', padding: 8, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1' },
  ragiOffText: { fontSize: 11, color: '#475569', fontWeight: '600', flex: 1 },

  waitEtaBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', padding: 9, borderRadius: 8, borderWidth: 1, borderColor: '#90caf9', marginTop: 6 },
  waitEtaText: { fontSize: 12, fontWeight: 'bold', color: '#01579b', flex: 1 },
  pushBackBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1.5, borderColor: '#0277bd', backgroundColor: '#fff', paddingVertical: 9, paddingHorizontal: 12, borderRadius: 8, marginTop: 8 },
  pushBackBtnText: { color: '#01579b', fontWeight: 'bold', fontSize: 12 },

  proxyToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc', marginTop: 6, marginBottom: 8 },
  proxyToggleActive: { backgroundColor: '#fffbeb', borderColor: '#f59e0b' },
  proxyToggleText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  proxyBox: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fcd34d', borderRadius: 10, padding: 12, marginBottom: 8 },
  proxyVerifiedBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fef3c7', borderWidth: 1.5, borderColor: '#f59e0b', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, marginBottom: 10 },
  proxyVerifiedBannerText: { color: '#92400e', fontWeight: 'bold', fontSize: 12 },
  dualPhotoRow: { flexDirection: 'row', gap: 10, width: '100%', marginBottom: 12 },
  dualPhotoCard: { flex: 1, alignItems: 'center', backgroundColor: '#f8fafc', borderRadius: 12, padding: 10, borderWidth: 1.5, borderColor: '#2e7d32' },
  dualPhotoCardProxy: { backgroundColor: '#fffbeb', borderColor: '#f59e0b' },
  dualPhotoImg: { width: 104, height: 104, borderRadius: 12, borderWidth: 2, borderColor: '#1b5e20', marginBottom: 6 },
  dualPhotoImgProxy: { width: 104, height: 104, borderRadius: 12, borderWidth: 2, borderColor: '#d97706', marginBottom: 6 },
  dualPhotoPlaceholder: { width: 104, height: 104, borderRadius: 12, borderWidth: 2, borderColor: '#cbd5e1', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  dualPhotoRole: { fontSize: 10, fontWeight: 'bold', color: '#1b5e20', textTransform: 'uppercase', textAlign: 'center' },
  dualPhotoName: { fontSize: 13, fontWeight: 'bold', color: '#111', textAlign: 'center', marginTop: 2 },

  allotmentConfirmBox: { backgroundColor: '#e8f5e9', borderWidth: 1.5, borderColor: '#2e7d32', borderRadius: 10, padding: 10, marginTop: 4 },
  allotmentConfirmTitle: { fontSize: 12, fontWeight: 'bold', color: '#1b5e20', textTransform: 'uppercase' },
  allotmentCollectorLine: { fontSize: 13, fontWeight: 'bold', color: '#111', marginBottom: 8 },
  allotmentTileRow: { flexDirection: 'row', gap: 8 },
  allotmentTile: { flex: 1, backgroundColor: '#fff', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: '#81c784', alignItems: 'center' },
  allotmentTileMuted: { backgroundColor: '#f8fafc', borderColor: '#cbd5e1' },
  allotmentTileLabel: { fontSize: 11, fontWeight: 'bold', color: '#2e7d32', textTransform: 'uppercase' },
  allotmentTileVal: { fontSize: 18, fontWeight: 'bold', color: '#1b5e20' },
  allotmentTileNote: { fontSize: 10, color: '#64748b', textAlign: 'center', marginTop: 2 },

  auditSection: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#a5d6a7' },
  auditHeading: { fontSize: 13, fontWeight: 'bold', color: '#1b5e20' },
  auditBtnStack: { gap: 6 },
  auditBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1.5, backgroundColor: '#fff' },
  auditBtnOk: { borderColor: '#2e7d32', backgroundColor: '#f1f8e9' },
  auditBtnWarn: { borderColor: '#d97706', backgroundColor: '#fffbeb' },
  auditBtnErr: { borderColor: '#c62828', backgroundColor: '#fef2f2' },
  auditBtnText: { fontSize: 12, fontWeight: 'bold' },
  auditDoneBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#81c784' },
  auditDoneText: { fontSize: 12, fontWeight: 'bold', color: '#1b5e20' },

  ownerAuditGrid: { flexDirection: 'row', gap: 6, marginTop: 4 },
  ownerAuditTile: { flex: 1, borderRadius: 8, padding: 8, borderWidth: 1, alignItems: 'center' },
  ownerAuditVal: { fontSize: 18, fontWeight: 'bold' },
  ownerAuditLabel: { fontSize: 10, fontWeight: '600', color: '#334155', textAlign: 'center', marginTop: 2 },

  receiptWeightRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  receiptWeightPill: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#81c784', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  receiptWeightPillMuted: { backgroundColor: '#f8fafc', borderColor: '#cbd5e1' },
  receiptWeightText: { fontSize: 12, fontWeight: 'bold', color: '#1b5e20' },

  formulaBox: { backgroundColor: '#f1f8e9', borderWidth: 1, borderColor: '#c5e1a5', borderRadius: 8, padding: 10 },
  formulaLabel: { fontSize: 11, fontWeight: 'bold', color: '#1b5e20', textTransform: 'uppercase', marginBottom: 2 },
  formulaVal: { fontSize: 13, fontWeight: '600', color: '#1e293b' },
  passbookRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  passbookMonth: { fontSize: 13, fontWeight: 'bold', color: '#1b5e20' },
  passbookDate: { fontSize: 11, color: '#64748b' },
  passbookCollector: { fontSize: 12, color: '#334155', marginTop: 2 },
  passbookWeights: { fontSize: 12, fontWeight: 'bold', color: '#111', marginTop: 2 },

  voiceFabContainer: { position: 'absolute', right: 20, bottom: 24, alignItems: 'flex-end', zIndex: 50 },
  voiceToast: { backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 10, maxWidth: 290, borderWidth: 1.5, borderColor: '#1b5e20', elevation: 5 },
  voiceToastTitle: { fontSize: 12, fontWeight: 'bold', color: '#1b5e20' },
  voiceToastText: { fontSize: 12, color: '#1e293b', marginTop: 4, lineHeight: 17 },
  voiceFab: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#1b5e20', alignItems: 'center', justifyContent: 'center', elevation: 6 },
  voiceFabActive: { backgroundColor: '#c62828' },

  // Multi-Shop, Inspector Portal & OCR Styles
  navPillActive: { backgroundColor: '#fff' },
  ocrBox: { marginBottom: 12 },
  ocrBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#e3f2fd', borderWidth: 1.5, borderColor: '#0277bd', paddingVertical: 11, paddingHorizontal: 12, borderRadius: 8 },
  ocrBtnText: { color: '#01579b', fontWeight: 'bold', fontSize: 13 },
  shopSelectBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#f1f8e9', borderWidth: 1.5, borderColor: '#1b5e20', borderRadius: 8, padding: 11, marginBottom: 10 },
  shopSelectCode: { fontSize: 12, fontWeight: 'bold', color: '#1b5e20' },
  shopSelectName: { fontSize: 14, fontWeight: '600', color: '#111' },
  shopOptionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 8 },
  shopOptionRowSelected: { backgroundColor: '#e8f5e9', borderColor: '#1b5e20' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  kpiCard: { flex: 1, minWidth: 170, backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#e2e8f0', elevation: 2 },
  kpiVal: { fontSize: 24, fontWeight: 'bold', color: '#111', marginTop: 6 },
  kpiLabel: { fontSize: 12, color: '#475569', fontWeight: '600', marginTop: 2 },
  inspectorShopCard: { backgroundColor: '#f8fafc', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#e2e8f0', marginTop: 10 },
  inspectorShopName: { fontSize: 15, fontWeight: 'bold', color: '#0f172a' },
  anomalyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  anomalyBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fee2e2', borderWidth: 1, borderColor: '#f87171', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  anomalyBadgeText: { fontSize: 11, fontWeight: 'bold', color: '#b71c1c' },

  // Phase 5 Closed-Loop Innovation Styles
  trustPillGreen: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#dcfce7', borderWidth: 1, borderColor: '#86efac', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  trustPillGreenText: { fontSize: 11, fontWeight: 'bold', color: '#1b5e20' },
  directionsPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#e0f2fe', borderWidth: 1, borderColor: '#7dd3fc', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12 },
  directionsPillText: { fontSize: 11, fontWeight: 'bold', color: '#01579b' },
  monthEndBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fef3c7', borderWidth: 1.5, borderColor: '#f59e0b', padding: 11, borderRadius: 10, marginBottom: 12 },
  monthEndBannerText: { flex: 1, fontSize: 12, fontWeight: 'bold', color: '#92400e' },
  portabilityActiveBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: '#e0f2fe', borderWidth: 1, borderColor: '#7dd3fc', padding: 10, borderRadius: 8, marginBottom: 8 },
  portabilityActiveText: { fontSize: 12, fontWeight: 'bold', color: '#01579b' },
  onorcBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#f0f9ff', borderWidth: 1.5, borderColor: '#0284c7', paddingVertical: 9, paddingHorizontal: 12, borderRadius: 8, marginBottom: 8 },
  onorcBtnText: { fontSize: 12, fontWeight: 'bold', color: '#01579b' },
  portabilityTag: { backgroundColor: '#0284c7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  portabilityTagText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
  splitToggleActive: { backgroundColor: '#e8f5e9', borderColor: '#2e7d32' },
  splitBox: { backgroundColor: '#f1f8e9', borderWidth: 1, borderColor: '#a5d6a7', borderRadius: 10, padding: 12, marginBottom: 8 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  stepperLabel: { fontSize: 13, fontWeight: 'bold', color: '#1b5e20' },
  stepperControls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepperBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#fff', borderWidth: 1.5, borderColor: '#1b5e20', alignItems: 'center', justifyContent: 'center' },
  stepperVal: { fontSize: 15, fontWeight: 'bold', color: '#111', minWidth: 46, textAlign: 'center' },
  hashProofPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fff', borderWidth: 1, borderColor: '#81c784', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, alignSelf: 'flex-start', marginVertical: 4 },
  hashProofText: { fontSize: 11, fontWeight: 'bold', color: '#1b5e20' },
  grievanceTrackCard: { marginTop: 10, backgroundColor: '#fff', borderRadius: 8, padding: 10, borderWidth: 1, borderColor: '#cbd5e1' },
  grievanceTrackTitle: { fontSize: 12, fontWeight: 'bold', color: '#1e293b' },
  grievanceStatusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  grievanceStatusText: { fontSize: 10, fontWeight: 'bold', color: '#1e293b' },
  grievanceReplyLine: { fontSize: 12, fontWeight: '600', color: '#01579b', marginTop: 4 },
  grievanceInboxCard: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, padding: 12, marginTop: 8 },
  slaPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#fef3c7', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8 },
  geoStatusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, borderWidth: 1 },
  geoOnSite: { backgroundColor: '#dcfce7', borderColor: '#86efac' },
  geoOffSite: { backgroundColor: '#fee2e2', borderColor: '#f87171' },
  geoUnverified: { backgroundColor: '#f1f5f9', borderColor: '#cbd5e1' },
  geoStatusText: { fontSize: 11, fontWeight: 'bold' },
  displayLaunchBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#0f172a', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  challanAcceptBox: { backgroundColor: '#f1f8e9', borderWidth: 1, borderColor: '#a5d6a7', borderRadius: 10, padding: 11, marginBottom: 10 },
  ledgerVerifyBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 8, marginTop: 10, borderWidth: 1.5 },
  ledgerIntact: { backgroundColor: '#dcfce7', borderColor: '#2e7d32' },
  ledgerBroken: { backgroundColor: '#fee2e2', borderColor: '#c62828' },
  reallocationBanner: { backgroundColor: '#fef3c7', borderWidth: 1.5, borderColor: '#f59e0b', borderRadius: 12, padding: 14, marginBottom: 14 },
  portabilityVerifyBanner: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#e0f2fe', borderWidth: 1.5, borderColor: '#0284c7', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  portabilityVerifyText: { color: '#01579b', fontWeight: 'bold', fontSize: 11 },
  partialVerifyBanner: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#dbeafe', borderWidth: 1.5, borderColor: '#1e40af', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  partialVerifyText: { color: '#1e40af', fontWeight: 'bold', fontSize: 11 },
  certSummaryBox: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 12, marginVertical: 10, gap: 6 },
  certRow: { fontSize: 13, fontWeight: '600', color: '#0f172a' },

  // Full-Screen Shopfront Counter Display Mode
  displayScreen: { flex: 1, backgroundColor: '#062c14', padding: 24, justifyContent: 'space-between' },
  displayTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.2)', paddingBottom: 16 },
  displayShopName: { color: '#fff', fontSize: 28, fontWeight: 'bold' },
  displaySubText: { color: '#a7f3d0', fontSize: 15, marginTop: 4 },
  displayExitBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  displayExitText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  displayCenter: { alignItems: 'center', justifyContent: 'center', paddingVertical: 20 },
  displayNowLabel: { color: '#86efac', fontSize: 24, fontWeight: 'bold', letterSpacing: 1.5, textAlign: 'center' },
  displayGiantToken: { color: '#ffffff', fontSize: 136, fontWeight: 'bold', lineHeight: 156, marginVertical: 8 },
  displayNextText: { color: '#e2e8f0', fontSize: 22, fontWeight: '600', textAlign: 'center' },
  displayBottomRow: { flexDirection: 'row', gap: 16 },
  displayStockTile: { flex: 1, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1.5, borderColor: '#34d399', borderRadius: 16, padding: 20, alignItems: 'center' },
  displayStockLabel: { color: '#a7f3d0', fontSize: 15, fontWeight: 'bold', textAlign: 'center' },
  displayStockVal: { color: '#ffffff', fontSize: 42, fontWeight: 'bold', marginTop: 6 },

  // Phase 6 Social-Impact Styles
  witnessCard: { backgroundColor: '#e0f2fe', borderWidth: 1.5, borderColor: '#0284c7', borderRadius: 12, padding: 14, marginBottom: 14 },
  witnessTitle: { fontSize: 14, fontWeight: 'bold', color: '#01579b' },
  witnessBody: { fontSize: 13, color: '#0f172a', lineHeight: 19 },
  audioGenBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#eff6ff', borderWidth: 1.5, borderColor: '#1e40af', padding: 12, borderRadius: 8, marginTop: 8 },
  audioGenBtnText: { color: '#1e40af', fontWeight: 'bold', fontSize: 13 },
  audioTokenBox: { backgroundColor: '#eff6ff', borderWidth: 1.5, borderColor: '#93c5fd', borderRadius: 10, padding: 12, marginTop: 10 },
  audioCodeDisplay: { fontSize: 24, fontWeight: 'bold', color: '#1e3a8a', letterSpacing: 2, textAlign: 'center', marginVertical: 6 },
  audioRecvBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#1e40af', padding: 14, borderRadius: 8, marginTop: 8 },
  scaleVerifyBox: { width: '100%', backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 10, marginBottom: 10 },
  scaleModalPreview: { width: '100%', height: 110, borderRadius: 8, marginTop: 8, borderWidth: 1, borderColor: '#81c784' },
  scaleReceiptBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: '#81c784', borderRadius: 8, padding: 8, marginVertical: 6 },
  scaleReceiptThumb: { width: 68, height: 52, borderRadius: 6, borderWidth: 1, borderColor: '#1b5e20' },
  scaleReceiptIcon: { width: 52, height: 52, borderRadius: 8, backgroundColor: '#e8f5e9', alignItems: 'center', justifyContent: 'center' },
  doorstepPinCard: { backgroundColor: '#fef3c7', borderWidth: 1.5, borderColor: '#f59e0b', borderRadius: 10, padding: 12, marginTop: 10, alignItems: 'center' },
  doorstepPinValue: { fontSize: 30, fontWeight: 'bold', color: '#92400e', letterSpacing: 6, marginVertical: 4 },
  hamletStatusBox: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  hamletItemRow: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, padding: 10, marginTop: 8 },
  hamletGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%', justifyContent: 'center', marginVertical: 8 },
  hamletGridCard: { width: 124, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 8, alignItems: 'center' },
  hamletGridPhoto: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: '#1b5e20', marginBottom: 4 },
  hamletGridPlaceholder: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#dcfce7', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  nutritionCertCard: { backgroundColor: '#e8f5e9', borderWidth: 1.5, borderColor: '#2e7d32', borderRadius: 10, padding: 12, marginTop: 10 },
  demandSummaryBox: { backgroundColor: '#f1f8e9', borderWidth: 1, borderColor: '#a5d6a7', borderRadius: 8, padding: 10, marginBottom: 10 },

  // Phase 7: Simplified 3-Tab Rural Citizen UI & 5 Societal Impact Upgrade Styles
  citizenTabBar: { flexDirection: 'row', backgroundColor: '#fff', borderRadius: 12, padding: 5, marginBottom: 14, borderWidth: 1.5, borderColor: '#c8e6c9', gap: 6, elevation: 2 },
  citizenTabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, paddingHorizontal: 8, borderRadius: 9, backgroundColor: '#f1f8e9' },
  citizenTabBtnActive: { backgroundColor: '#1b5e20' },
  citizenTabText: { fontWeight: 'bold', fontSize: 13, color: '#1b5e20' },
  citizenTabTextActive: { color: '#fff' },
  emergencyBanner: { backgroundColor: '#fef2f2', borderWidth: 2, borderColor: '#dc2626', borderRadius: 12, padding: 14, marginBottom: 14 },
  emergencyOwnerCard: { backgroundColor: '#fef2f2', borderWidth: 2, borderColor: '#dc2626', borderRadius: 12, padding: 16, marginBottom: 14, elevation: 3 },
  emergencyBannerTitle: { fontSize: 15, fontWeight: 'bold', color: '#991b1b', flex: 1 },
  emergencyBannerBody: { fontSize: 13, color: '#7f1d1d', lineHeight: 19, fontWeight: '500' },
  emergencyKitBadge: { backgroundColor: '#b71c1c', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  emergencyKitBadgeText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },
  localRagiPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#dcfce7', borderWidth: 1, borderColor: '#16a34a', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 },
  localRagiPillText: { fontSize: 11, fontWeight: 'bold', color: '#166534' },
  splitShareCard: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 10, marginTop: 8 },
  memberSplitVerifyBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#f3e8ff', borderWidth: 1.5, borderColor: '#7e22ce', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  memberSplitVerifyText: { color: '#6b21a8', fontWeight: 'bold', fontSize: 11 },
  publicPrivacyBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#e8f5e9', borderWidth: 1.5, borderColor: '#2e7d32', borderRadius: 12, padding: 14, marginBottom: 14, flexWrap: 'wrap' },
  publicPrivacyTitle: { fontSize: 14, fontWeight: 'bold', color: '#1b5e20' },

  // Production v1.0: Adaptive Nav, Connectivity, Lite Mode, Install Banner, Role Selector & Printable Receipts
  connPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 14 },
  connOnline: { backgroundColor: 'rgba(255,255,255,0.16)' },
  connOffline: { backgroundColor: '#92400e' },
  connDot: { width: 8, height: 8, borderRadius: 4 },
  connPillText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },
  litePill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.16)', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 14 },
  litePillActive: { backgroundColor: '#dcfce7' },
  litePillText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },
  installBanner: { backgroundColor: '#e8f5e9', borderBottomWidth: 1, borderBottomColor: '#a5d6a7', paddingVertical: 8, paddingHorizontal: 12 },
  installBannerInner: { maxWidth: 1180, width: '100%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8 },
  installBannerText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#1b5e20' },
  installActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#1b5e20', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  installActionText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  roleSelectorWrap: { maxWidth: 680, width: '100%', alignSelf: 'center', paddingVertical: 10 },
  roleHeroBox: { alignItems: 'center', marginBottom: 18, paddingHorizontal: 10 },
  roleHeroTitle: { fontSize: 22, fontWeight: 'bold', color: '#0f172a', marginTop: 8, textAlign: 'center' },
  roleHeroSub: { fontSize: 13, color: '#475569', textAlign: 'center', marginTop: 4, lineHeight: 19 },
  roleGrid: { gap: 12 },
  roleCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#fff', padding: 16, borderRadius: 14, borderWidth: 1.5, elevation: 2 },
  roleIconCircle: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  roleCardTitle: { fontSize: 16, fontWeight: 'bold', color: '#0f172a', marginBottom: 2 },
  roleCardDesc: { fontSize: 12, color: '#475569', lineHeight: 17 },
  offlineNoticeBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fef3c7', borderWidth: 1.5, borderColor: '#f59e0b', borderRadius: 12, padding: 12, marginBottom: 14 },
  offlineNoticeText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#92400e', lineHeight: 18 },
  bottomNavBar: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#cbd5e1',
    paddingTop: 6,
    paddingBottom: Platform.OS === 'ios' ? 20 : 10,
    paddingHorizontal: 6,
    elevation: 10
  },
  bottomNavItem: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 10 },
  bottomNavLabel: { fontSize: 11, fontWeight: '600', color: '#64748b' },
  bottomNavLabelActive: { color: '#1b5e20', fontWeight: 'bold' },
  receiptActionRow: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }
});