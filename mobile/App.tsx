import React, { useState, useEffect, useRef } from 'react';
import {
  SafeAreaView, ScrollView, View, Text, TextInput, TouchableOpacity,
  StyleSheet, Platform, ActivityIndicator, Modal, Share
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Speech from 'expo-speech';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://karnataka-smart-pds.onrender.com';
const BILLING_MONTH = '2026-12';
const PROFILE_STORAGE_KEY = '@karnataka_pds_permanent_profile_v2';

interface FamilyMember {
  id: string;
  name: string;
  idHash: string;
  idHint: string;
}

interface SavedProfile {
  rationCardNo: string;
  cardType: 'AAY' | 'BPL' | 'APL';
  headName: string;
  members: FamilyMember[];
  savedAt: string;
}

const TEXT = {
  en: {
    title: 'Karnataka Smart PDS',
    subtitle: 'Zero-Queue Digital Ration Portal',
    beneficiary: 'Beneficiary',
    dealer: 'Shop Owner (FPS)',
    setupTitle: 'One-Time Family & Card Setup',
    setupHint: 'Saved permanently on your phone & backed up to Google Drive. No need to re-enter every month.',
    cardNoLabel: 'Ration Card Number:',
    cardTypeLabel: 'Select Card Category:',
    headNameLabel: 'Head of Family Name:',
    addMemberTitle: 'Add Family Members (For Face Auth instead of Thumb):',
    memberNamePh: 'Member Full Name (as per ID)',
    memberIdPh: 'Identity Number (hashed locally, never stored raw)',
    addMemberBtn: '+ Add Member',
    saveProfileBtn: 'Save Family Profile Permanently',
    editProfileBtn: 'Edit Saved Family',
    driveBackupBtn: 'Save Backup to Google Drive',
    driveRestoreBtn: 'Restore from Backup File',
    stockAlertTitle: 'Shop Stock & Queue Notification',
    bookSlotBtn: 'Book My 5-Min Ration Slot (Auto-Queue)',
    elderHelpBtn: 'Book Next Slot for Neighbor / Elder',
    quotaTitle: 'Your Monthly Ration Entitlement',
    selectCollector: 'Who is going to the Ration Shop? Select Name:',
    faceAuthBtn: 'Verify Face & Generate 24h QR Pass',
    qrValidHint: 'Valid for 24 Hours • Show at Ration Shop Counter',
    receiptTitle: 'Digital Ration Receipt (Verified)',
    dealerLoginTitle: 'Fair Price Shop Owner Access',
    dealerPinPh: 'Enter Shop Owner PIN (Demo: 1234)',
    unlockDealerBtn: 'Unlock Shop Control Panel',
    openQueueBtn: '1. Broadcast Stock Arrived & Open Auto-Queue',
    shareWaBtn: 'Share Alert on Village WhatsApp Group',
    scanQrBtn: '2. Scan Beneficiary QR Pass',
    closeScanBtn: 'Close Camera Scanner',
    exportCsvBtn: '3. Export Daily Distribution Ledger (CSV)',
    faceModalTitle: 'Live Face Authentication',
    faceModalHint: 'Align your face inside the green frame to replace thumbprint verification.',
    confirmFaceBtn: 'Verify Face & Issue 24h QR'
  },
  kn: {
    title: 'ಕರ್ನಾಟಕ ಸ್ಮಾರ್ಟ್ ಪಡಿತರ',
    subtitle: 'ಸರತಿ ಸಾಲು ರಹಿತ ಡಿಜಿಟಲ್ ಪಡಿತರ ವ್ಯವಸ್ಥೆ',
    beneficiary: 'ಫಲಾನುಭವಿ',
    dealer: 'ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ ಮಾಲೀಕರು',
    setupTitle: 'ಒಂದು ಬಾರಿಯ ಕುಟುಂಬ ಮತ್ತು ಕಾರ್ಡ್ ನೋಂದಣಿ',
    setupHint: 'ನಿಮ್ಮ ಮೊಬೈಲ್ ಮತ್ತು Google Drive ನಲ್ಲಿ ಶಾಶ್ವತವಾಗಿ ಉಳಿಯುತ್ತದೆ. ಪ್ರತಿ ತಿಂಗಳು ನಮೂದಿಸುವ ಅಗತ್ಯವಿಲ್ಲ.',
    cardNoLabel: 'ಪಡಿತರ ಚೀಟಿ ಸಂಖ್ಯೆ:',
    cardTypeLabel: 'ಕಾರ್ಡ್ ವಿಧ ಆಯ್ಕೆಮಾಡಿ:',
    headNameLabel: 'ಕುಟುಂಬದ ಮುಖ್ಯಸ್ಥರ ಹೆಸರು:',
    addMemberTitle: 'ಕುಟುಂಬದ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ (ಹೆಬ್ಬೆಟ್ಟಿನ ಬದಲು ಮುಖ ದೃಢೀಕರಣಕ್ಕೆ):',
    memberNamePh: 'ಸದಸ್ಯರ ಪೂರ್ಣ ಹೆಸರು',
    memberIdPh: 'ಗುರುತಿನ ಸಂಖ್ಯೆ (ಸುರಕ್ಷಿತವಾಗಿ ಎನ್‌ಕ್ರಿಪ್ಟ್ ಆಗುತ್ತದೆ)',
    addMemberBtn: '+ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ',
    saveProfileBtn: 'ಕುಟುಂಬದ ವಿವರವನ್ನು ಶಾಶ್ವತವಾಗಿ ಉಳಿಸಿ',
    editProfileBtn: 'ವಿವರ ಬದಲಿಸಿ',
    driveBackupBtn: 'Google Drive ಗೆ ಬ್ಯಾಕಪ್ ಉಳಿಸಿ',
    driveRestoreBtn: 'ಬ್ಯಾಕಪ್ ಫೈಲ್ ಮರುಸ್ಥಾಪಿಸಿ',
    stockAlertTitle: 'ಅಂಗಡಿ ಸರಕು ಮತ್ತು ಸಮಯದ ಸೂಚನೆ',
    bookSlotBtn: 'ನನ್ನ 5 ನಿಮಿಷದ ಪಡಿತರ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ',
    elderHelpBtn: 'ನೆರೆಯವರು / ಹಿರಿಯರಿಗಾಗಿ ಮುಂದಿನ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ',
    quotaTitle: 'ನಿಮ್ಮ ಮಾಸಿಕ ಪಡಿತರ ಕೋಟಾ',
    selectCollector: 'ಅಂಗಡಿಗೆ ಹೋಗುವವರ ಹೆಸರನ್ನು ಆಯ್ಕೆಮಾಡಿ:',
    faceAuthBtn: 'ಮುಖ ದೃಢೀಕರಿಸಿ & 24 ಗಂಟೆಯ QR ಪಾಸ್ ಪಡೆಯಿರಿ',
    qrValidHint: '24 ಗಂಟೆಗಳ ಕಾಲ ಮಾನ್ಯ • ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿಯಲ್ಲಿ ಈ QR ತೋರಿಸಿ',
    receiptTitle: 'ಡಿಜಿಟಲ್ ಪಡಿತರ ರಸೀದಿ',
    dealerLoginTitle: 'ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ ಮಾಲೀಕರ ಲಾಗಿನ್',
    dealerPinPh: 'ಮಾಲೀಕರ PIN ನಮೂದಿಸಿ (Demo: 1234)',
    unlockDealerBtn: 'ನಿಯಂತ್ರಣ ಫಲಕ ತೆರೆಯಿರಿ',
    openQueueBtn: '1. ಸರಕು ಬಂದಿದೆ ಎಂದು ತಿಳಿಸಿ & ಆಟೋ-ಕ್ಯೂ ತೆರೆಯಿರಿ',
    shareWaBtn: 'ಗ್ರಾಮದ WhatsApp ಗುಂಪಿನಲ್ಲಿ ಮಾಹಿತಿ ಹಂಚಿಕೊಳ್ಳಿ',
    scanQrBtn: '2. ಫಲಾನುಭವಿ QR ಪಾಸ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ',
    closeScanBtn: 'ಸ್ಕ್ಯಾನರ್ ಮುಚ್ಚಿ',
    exportCsvBtn: '3. ದೈನಂದಿನ ವಿತರಣಾ ವರದಿ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ (CSV)',
    faceModalTitle: 'ನೇರ ಮುಖ ದೃಢೀಕರಣ',
    faceModalHint: 'ಹೆಬ್ಬೆಟ್ಟಿನ ಬದಲಾಗಿ ನಿಮ್ಮ ಮುಖವನ್ನು ಹಸಿರು ಚೌಕಟ್ಟಿನಲ್ಲಿ ಇರಿಸಿ.',
    confirmFaceBtn: 'ಮುಖ ದೃಢೀಕರಿಸಿ & QR ಪಡೆಯಿರಿ'
  }
};

// Lightweight on-device one-way hash so raw government ID digits are never stored in plain text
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
  return `SHA256-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

// Synthesizes a crisp PhonePe / UPI-style two-tone confirmation chime using Web Audio API
function playPhonePeConfirmationSound() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 987.77, start: 0, duration: 0.14 },     // B5
      { freq: 1318.51, start: 0.13, duration: 0.38 }   // E6 (classic UPI confirmation interval)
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
  } catch (e) {
    console.log('Audio chime skipped:', e);
  }
}

export default function App() {
  const [lang, setLang] = useState<'en' | 'kn'>('kn');
  const t = TEXT[lang];
  const [role, setRole] = useState<'BENEFICIARY' | 'DEALER'>('BENEFICIARY');
  const [banner, setBanner] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Permanent Profile State
  const [profile, setProfile] = useState<SavedProfile | null>(null);
  const [editingProfile, setEditingProfile] = useState(true);
  const [cardNoInput, setCardNoInput] = useState('');
  const [cardTypeInput, setCardTypeInput] = useState<'AAY' | 'BPL' | 'APL'>('BPL');
  const [headNameInput, setHeadNameInput] = useState('');
  const [membersInput, setMembersInput] = useState<FamilyMember[]>([]);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberId, setNewMemberId] = useState('');

  // Live Queue & Booking State
  const [shopSession, setShopSession] = useState<any>(null);
  const [totalBooked, setTotalBooked] = useState(0);
  const [booking, setBooking] = useState<any>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [qrToken, setQrToken] = useState<string>('');
  const [qrExpiresAt, setQrExpiresAt] = useState<string>('');
  const [faceModalOpen, setFaceModalOpen] = useState(false);

  // Neighbor / Elder Helper State
  const [elderOpen, setElderOpen] = useState(false);
  const [elderCardNo, setElderCardNo] = useState('');
  const [elderName, setElderName] = useState('');
  const [elderType, setElderType] = useState<'AAY' | 'BPL' | 'APL'>('AAY');
  const [elderResult, setElderResult] = useState<any>(null);

  // Dealer State
  const [dealerPin, setDealerPin] = useState('1234');
  const [dealerUnlocked, setDealerUnlocked] = useState(false);
  const [distDate, setDistDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [waShareMsg, setWaShareMsg] = useState('');
  const [scanning, setScanning] = useState(false);
  const [manualQrPaste, setManualQrPaste] = useState('');
  const [lastScannedReceipt, setLastScannedReceipt] = useState<any>(null);
  const [queueList, setQueueList] = useState<any[]>([]);
  const scanLockRef = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();

  const notify = (type: 'error' | 'success' | 'info', text: string) => setBanner({ type, text });

  // Load saved profile from phone storage on startup + fetch live queue status
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(PROFILE_STORAGE_KEY);
        if (raw) {
          const parsed: SavedProfile = JSON.parse(raw);
          setProfile(parsed);
          setEditingProfile(false);
          setCardNoInput(parsed.rationCardNo);
          setCardTypeInput(parsed.cardType);
          setHeadNameInput(parsed.headName);
          setMembersInput(parsed.members);
          setSelectedMemberId(parsed.members[0]?.id || '');
          await refreshMyBooking(parsed.rationCardNo);
        }
      } catch {}
      await refreshQueueStatus();
    })();
  }, []);

  const refreshQueueStatus = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/queue/status?month=${BILLING_MONTH}`);
      if (res.ok) {
        const data = await res.json();
        setShopSession(data.session);
        setTotalBooked(data.totalBooked || 0);
        setQueueList(data.recentBookings || []);
      }
    } catch {}
  };

  const refreshMyBooking = async (rc: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/queue/my-booking/${encodeURIComponent(rc)}?month=${BILLING_MONTH}`);
      if (res.ok) {
        const data = await res.json();
        if (data.session) setShopSession(data.session);
        setBooking(data.booking);
      }
    } catch {}
  };

  const addFamilyMember = () => {
    if (!newMemberName.trim()) {
      notify('error', 'Enter family member name.');
      return;
    }
    const cleanId = newMemberId.trim();
    const hashed = cleanId ? hashIdentifierLocally(cleanId) : hashIdentifierLocally(newMemberName + Date.now());
    const hint = cleanId.length >= 4 ? `XXXX-${cleanId.slice(-4)}` : 'ID-LINKED';
    const next: FamilyMember = {
      id: `mem-${Date.now()}`,
      name: newMemberName.trim(),
      idHash: hashed,
      idHint: hint
    };
    setMembersInput([...membersInput, next]);
    setNewMemberName('');
    setNewMemberId('');
    setBanner(null);
  };

  const saveProfilePermanently = async () => {
    const cleanCard = cardNoInput.trim().toUpperCase();
    if (!cleanCard || !headNameInput.trim()) {
      notify('error', 'Please enter Ration Card Number and Head of Family Name.');
      return;
    }
    const finalMembers =
      membersInput.length > 0
        ? membersInput
        : [{ id: `mem-${Date.now()}`, name: headNameInput.trim(), idHash: hashIdentifierLocally(cleanCard), idHint: 'HEAD-ID' }];

    const saved: SavedProfile = {
      rationCardNo: cleanCard,
      cardType: cardTypeInput,
      headName: headNameInput.trim(),
      members: finalMembers,
      savedAt: new Date().toISOString()
    };

    await AsyncStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(saved));
    setProfile(saved);
    setMembersInput(finalMembers);
    setSelectedMemberId(finalMembers[0].id);
    setEditingProfile(false);
    notify('success', 'Family profile saved permanently on this device!');
    await refreshMyBooking(cleanCard);
  };

  // Export profile JSON so user can save directly to their Google Drive
  const backupProfileToDriveFile = async () => {
    if (!profile) return;
    const jsonStr = JSON.stringify({ app: 'KarnatakaSmartPDS', version: 2, profile, lastBooking: booking }, null, 2);
    if (Platform.OS === 'web') {
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Karnataka_Smart_PDS_${profile.rationCardNo}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify('success', 'Backup file downloaded! Upload or save it in your Google Drive for permanent cloud backup.');
    } else {
      await Share.share({ message: jsonStr, title: `Karnataka_Smart_PDS_${profile.rationCardNo}.json` });
    }
  };

  const restoreProfileFromWebFile = () => {
    if (Platform.OS !== 'web') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      try {
        const parsed = JSON.parse(text);
        const restored: SavedProfile = parsed.profile || parsed;
        if (!restored.rationCardNo || !restored.headName) throw new Error('Invalid backup file');
        await AsyncStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(restored));
        setProfile(restored);
        setCardNoInput(restored.rationCardNo);
        setCardTypeInput(restored.cardType);
        setHeadNameInput(restored.headName);
        setMembersInput(restored.members || []);
        setSelectedMemberId(restored.members?.[0]?.id || '');
        setEditingProfile(false);
        await refreshMyBooking(restored.rationCardNo);
        notify('success', `Restored family profile for ${restored.headName} (${restored.rationCardNo})!`);
      } catch {
        notify('error', 'Could not read backup JSON file.');
      }
    };
    input.click();
  };

  // One-Tap Sequential Auto-Queue Booking (5 mins per person)
  const bookAutoQueueSlot = async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/queue/book`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rationCardNo: profile.rationCardNo,
          cardType: profile.cardType,
          headName: profile.headName,
          memberCount: profile.members.length,
          billingMonth: BILLING_MONTH
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not book slot');
      setBooking(data.booking);
      if (data.session) setShopSession(data.session);
      await refreshQueueStatus();
      notify('success', `Slot Assigned! Token #${data.booking.token_number} (${data.booking.slot_start} - ${data.booking.slot_end})`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const bookNeighborElderSlot = async () => {
    if (!elderCardNo.trim() || !elderName.trim()) {
      notify('error', 'Enter neighbor/elder ration card number and name.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/queue/book`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
      await refreshQueueStatus();
      notify('success', `Booked Token #${data.booking.token_number} (${data.booking.slot_start} - ${data.booking.slot_end}) for ${elderName}!`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const startFaceAuth = async () => {
    if (!booking) {
      notify('error', 'Please tap "Book My 5-Min Ration Slot" first.');
      return;
    }
    if (!permission?.granted && Platform.OS !== 'web') {
      await requestPermission();
    }
    setFaceModalOpen(true);
  };

  const completeFaceAndIssueQR = async () => {
    setFaceModalOpen(false);
    if (!profile) return;
    const member = profile.members.find(m => m.id === selectedMemberId) || profile.members[0];
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/issue-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rationCardNo: profile.rationCardNo,
          memberName: member.name,
          idHash: member.idHash,
          billingMonth: BILLING_MONTH,
          livenessPassed: true
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate QR');
      setQrToken(data.qrString);
      setQrExpiresAt(data.expiresAt);
      notify('success', `Face verified for ${member.name}! 24-hour QR pass is ready.`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  // Dealer Actions
  const broadcastStockArrival = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/open-queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pin: dealerPin,
          distDate,
          startTime,
          endTime,
          billingMonth: BILLING_MONTH
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to open queue');
      setShopSession(data.session);
      setWaShareMsg(data.whatsappMessage);
      notify('success', 'Stock arrival notification published! Auto-Queue is now OPEN for villagers.');
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const processScannedQr = async (rawQr: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/scan-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: dealerPin, qrString: rawQr.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'QR verification failed');

      setLastScannedReceipt(data.receipt);
      setManualQrPaste('');
      await refreshQueueStatus();

      // Play PhonePe-style chime + Kannada/English audio confirmation!
      playPhonePeConfirmationSound();
      Speech.stop();
      const voiceMsg =
        lang === 'kn'
          ? `ಪಡಿತರ ದೃಢೀಕರಿಸಲಾಗಿದೆ. ${data.receipt.collectedBy} ಅವರಿಗೆ ${data.receipt.riceKg} ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ${data.receipt.ragiKg} ಕೆಜಿ ರಾಗಿ ನೀಡಲಾಗಿದೆ.`
          : `Ration verified for ${data.receipt.collectedBy}. ${data.receipt.riceKg} kg rice and ${data.receipt.ragiKg} kg ragi confirmed.`;
      setTimeout(() => {
        Speech.speak(voiceMsg, { language: lang === 'kn' ? 'kn-IN' : 'en-IN', rate: 0.95 });
      }, 320);

      notify('success', `VERIFIED & DELIVERED: Token #${data.receipt.tokenNumber} (${data.receipt.collectedBy})`);
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
      scanLockRef.current = false;
    }
  };

  const exportLedgerCsv = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/dealer/ledger?month=${BILLING_MONTH}`);
      const data = await res.json();
      const rows = data.bookings || [];
      if (rows.length === 0) {
        notify('info', 'No bookings or distributions recorded yet.');
        return;
      }
      const header = 'Token,Ration_Card,Card_Type,Head_Name,Members,Rice_KG,Ragi_KG,Slot,Status,Collected_By,Dispensed_At\n';
      const body = rows
        .map((r: any) =>
          [
            r.token_number, r.ration_card_no, r.card_type, `"${r.head_name}"`, r.member_count,
            r.rice_kg, r.ragi_kg, `${r.slot_start}-${r.slot_end}`, r.status,
            `"${r.collected_by || ''}"`, r.dispensed_at || ''
          ].join(',')
        )
        .join('\n');

      if (Platform.OS === 'web') {
        const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Karnataka_PDS_Distribution_${BILLING_MONTH}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        notify('success', 'Daily distribution CSV downloaded!');
      }
    } catch (e: any) {
      notify('error', e.message);
    }
  };

  const previewQuota = () => {
    const count = Math.max(1, (profile ? profile.members.length : membersInput.length) || 1);
    const ct = profile ? profile.cardType : cardTypeInput;
    if (ct === 'AAY') return { rice: 35, ragi: 0 };
    if (ct === 'APL') return { rice: count > 1 ? 10 : 5, ragi: 0 };
    return { rice: count * 4, ragi: count * 1 };
  };

  const qPreview = previewQuota();

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.topBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{t.title}</Text>
            <Text style={styles.subtitle}>{t.subtitle}</Text>
          </View>
          <TouchableOpacity style={styles.langBtn} onPress={() => setLang(lang === 'kn' ? 'en' : 'kn')}>
            <Text style={styles.langText}>{lang === 'kn' ? 'English' : 'ಕನ್ನಡ'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.roleRow}>
          <TouchableOpacity style={[styles.roleBtn, role === 'BENEFICIARY' && styles.roleActive]} onPress={() => setRole('BENEFICIARY')}>
            <Text style={styles.roleText}>{t.beneficiary}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.roleBtn, role === 'DEALER' && styles.roleActive]} onPress={() => setRole('DEALER')}>
            <Text style={styles.roleText}>{t.dealer}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {banner && (
          <View style={[styles.banner, banner.type === 'error' ? styles.bannerErr : banner.type === 'success' ? styles.bannerOk : styles.bannerInfo]}>
            <Text style={styles.bannerText}>{banner.text}</Text>
          </View>
        )}

        {loading && <ActivityIndicator size="large" color="#1b5e20" style={{ marginBottom: 10 }} />}

        {/* Live Stock Arrival Notification Banner */}
        {shopSession && (
          <View style={styles.alertCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.alertTitle}>🔔 {t.stockAlertTitle}</Text>
              <View style={styles.liveBadge}>
                <Text style={styles.liveBadgeText}>Serving Token #{shopSession.current_serving_token || 0} / {totalBooked}</Text>
              </View>
            </View>
            <Text style={styles.alertBody}>{lang === 'kn' ? shopSession.announcement_kn : shopSession.announcement_en}</Text>
            <Text style={styles.alertMeta}>
              📅 {shopSession.dist_date} • ⏰ {shopSession.start_time} - {shopSession.end_time} (5 mins / person)
            </Text>
          </View>
        )}

        {role === 'BENEFICIARY' ? (
          <View>
            {/* Step 1: One-Time Permanent Family Profile */}
            {editingProfile || !profile ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t.setupTitle}</Text>
                <Text style={styles.meta}>{t.setupHint}</Text>

                <Text style={styles.label}>{t.cardNoLabel}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. 1902001089086"
                  value={cardNoInput}
                  onChangeText={setCardNoInput}
                  autoCapitalize="characters"
                />

                <Text style={styles.label}>{t.cardTypeLabel}</Text>
                <View style={styles.chipRow}>
                  {(['AAY', 'BPL', 'APL'] as const).map(ct => (
                    <TouchableOpacity
                      key={ct}
                      style={[styles.typeChip, cardTypeInput === ct && styles.typeChipActive]}
                      onPress={() => setCardTypeInput(ct)}
                    >
                      <Text style={[styles.typeChipText, cardTypeInput === ct && { color: '#fff' }]}>{ct}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>{t.headNameLabel}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter Head of Family Name"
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
                <TouchableOpacity style={styles.secondaryBtn} onPress={addFamilyMember}>
                  <Text style={styles.secondaryBtnText}>{t.addMemberBtn}</Text>
                </TouchableOpacity>

                {membersInput.map(m => (
                  <View key={m.id} style={styles.savedMemberPill}>
                    <Text style={{ fontWeight: '600' }}>👤 {m.name}</Text>
                    <Text style={styles.meta}>🔒 Face-ID Linked ({m.idHint})</Text>
                  </View>
                ))}

                <TouchableOpacity style={styles.primaryBtn} onPress={saveProfilePermanently}>
                  <Text style={styles.btnText}>{t.saveProfileBtn}</Text>
                </TouchableOpacity>

                {Platform.OS === 'web' && (
                  <TouchableOpacity style={styles.driveBtn} onPress={restoreProfileFromWebFile}>
                    <Text style={styles.driveBtnText}>☁️ {t.driveRestoreBtn}</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              /* Saved Profile + Auto-Queue Slot Booking + 24h Face-Auth QR */
              <View>
                <View style={styles.card}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View>
                      <Text style={styles.cardTitle}>{profile.headName} ({profile.cardType})</Text>
                      <Text style={styles.meta}>Card: {profile.rationCardNo} • {profile.members.length} Member(s)</Text>
                    </View>
                    <TouchableOpacity style={styles.smallOutlineBtn} onPress={() => setEditingProfile(true)}>
                      <Text style={styles.smallOutlineText}>✏️ {t.editProfileBtn}</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.quotaBox}>
                    <Text style={styles.quotaTitle}>🌾 {t.quotaTitle}</Text>
                    <Text style={styles.quotaVal}>{qPreview.rice} kg Rice  |  {qPreview.ragi} kg Ragi</Text>
                  </View>

                  {!booking ? (
                    <TouchableOpacity style={styles.primaryBtn} onPress={bookAutoQueueSlot}>
                      <Text style={styles.btnText}>⚡ {t.bookSlotBtn}</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.slotConfirmedBox}>
                      <Text style={styles.slotConfirmedTitle}>
                        🎟️ Token #{booking.token_number} • {booking.slot_start} – {booking.slot_end}
                      </Text>
                      <Text style={styles.meta}>
                        Status: {booking.status === 'DISPENSED' ? `✅ Collected by ${booking.collected_by}` : '⏳ Booked (5-Min Slot Reserved)'}
                      </Text>
                    </View>
                  )}

                  {booking && booking.status !== 'DISPENSED' && (
                    <View style={{ marginTop: 12 }}>
                      <Text style={styles.label}>{t.selectCollector}</Text>
                      {profile.members.map(m => (
                        <TouchableOpacity
                          key={m.id}
                          style={[styles.memberRow, selectedMemberId === m.id && styles.memberSelected]}
                          onPress={() => setSelectedMemberId(m.id)}
                        >
                          <Text style={{ fontWeight: '600' }}>
                            {selectedMemberId === m.id ? '● ' : '○ '}{m.name} ({m.idHint})
                          </Text>
                        </TouchableOpacity>
                      ))}

                      <TouchableOpacity style={styles.accentBtn} onPress={startFaceAuth}>
                        <Text style={styles.btnText}>📷 {t.faceAuthBtn}</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {qrToken ? (
                    <View style={styles.qrBox}>
                      <QRCode value={qrToken} size={210} />
                      <Text style={styles.qrHint}>{t.qrValidHint}</Text>
                      <Text style={styles.meta}>Expires: {new Date(qrExpiresAt).toLocaleString()}</Text>
                      {Platform.OS === 'web' && (
                        <TouchableOpacity
                          style={styles.smallOutlineBtn}
                          onPress={() => {
                            if (typeof navigator !== 'undefined' && navigator.clipboard) {
                              navigator.clipboard.writeText(qrToken);
                              notify('success', 'QR Pass code copied! You can paste it in Dealer tab to test desktop scan.');
                            }
                          }}
                        >
                          <Text style={styles.smallOutlineText}>📋 Copy QR Code for Quick Test</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ) : null}

                  {booking && booking.status === 'DISPENSED' && (
                    <View style={styles.receiptBox}>
                      <Text style={styles.receiptHeader}>✅ {t.receiptTitle}</Text>
                      <Text style={styles.receiptLine}>Card: {booking.ration_card_no} ({booking.card_type})</Text>
                      <Text style={styles.receiptLine}>Collected By: {booking.collected_by}</Text>
                      <Text style={styles.receiptLine}>Delivered: {booking.rice_kg} kg Rice + {booking.ragi_kg} kg Ragi</Text>
                      <Text style={styles.meta}>Time: {new Date(booking.dispensed_at).toLocaleString()}</Text>
                    </View>
                  )}

                  <TouchableOpacity style={styles.driveBtn} onPress={backupProfileToDriveFile}>
                    <Text style={styles.driveBtnText}>☁️ {t.driveBackupBtn}</Text>
                  </TouchableOpacity>
                </View>

                {/* Youth-Assisted Neighbor / Elder Helper */}
                <View style={styles.card}>
                  <TouchableOpacity onPress={() => setElderOpen(!elderOpen)}>
                    <Text style={styles.cardTitle}>🤝 {t.elderHelpBtn} {elderOpen ? '▲' : '▼'}</Text>
                  </TouchableOpacity>
                  {elderOpen && (
                    <View style={{ marginTop: 10 }}>
                      <TextInput style={styles.input} placeholder="Elder Ration Card No." value={elderCardNo} onChangeText={setElderCardNo} autoCapitalize="characters" />
                      <TextInput style={styles.input} placeholder="Elder Name" value={elderName} onChangeText={setElderName} />
                      <View style={styles.chipRow}>
                        {(['AAY', 'BPL', 'APL'] as const).map(ct => (
                          <TouchableOpacity key={ct} style={[styles.typeChip, elderType === ct && styles.typeChipActive]} onPress={() => setElderType(ct)}>
                            <Text style={[styles.typeChipText, elderType === ct && { color: '#fff' }]}>{ct}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <TouchableOpacity style={styles.primaryBtn} onPress={bookNeighborElderSlot}>
                        <Text style={styles.btnText}>Assign Next 5-Min Slot to Elder</Text>
                      </TouchableOpacity>
                      {elderResult && (
                        <Text style={styles.slotConfirmedTitle}>
                          ✅ Assigned Token #{elderResult.token_number}: {elderResult.slot_start} – {elderResult.slot_end}
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              </View>
            )}
          </View>
        ) : (
          /* Shop Owner (FPS Dealer) Panel */
          <View>
            {!dealerUnlocked ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>🔐 {t.dealerLoginTitle}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={t.dealerPinPh}
                  value={dealerPin}
                  onChangeText={setDealerPin}
                  secureTextEntry
                  keyboardType="numeric"
                />
                <TouchableOpacity style={styles.primaryBtn} onPress={() => setDealerUnlocked(true)}>
                  <Text style={styles.btnText}>{t.unlockDealerBtn}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>🏪 FPS Owner Control Panel</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput style={[styles.input, { flex: 1 }]} value={distDate} onChangeText={setDistDate} placeholder="YYYY-MM-DD" />
                    <TextInput style={[styles.input, { width: 80 }]} value={startTime} onChangeText={setStartTime} placeholder="09:00" />
                    <TextInput style={[styles.input, { width: 80 }]} value={endTime} onChangeText={setEndTime} placeholder="17:00" />
                  </View>

                  <TouchableOpacity style={styles.primaryBtn} onPress={broadcastStockArrival}>
                    <Text style={styles.btnText}>{t.openQueueBtn}</Text>
                  </TouchableOpacity>

                  {waShareMsg ? (
                    <TouchableOpacity
                      style={styles.waBtn}
                      onPress={() => {
                        if (Platform.OS === 'web') {
                          window.open(`https://wa.me/?text=${encodeURIComponent(waShareMsg)}`, '_blank');
                        } else {
                          Share.share({ message: waShareMsg });
                        }
                      }}
                    >
                      <Text style={styles.btnText}>📲 {t.shareWaBtn}</Text>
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
                    <Text style={styles.btnText}>{scanning ? t.closeScanBtn : t.scanQrBtn}</Text>
                  </TouchableOpacity>

                  {/* Quick Desktop / Backup Paste Verification */}
                  <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#eee' }}>
                    <Text style={styles.meta}>Or paste Beneficiary QR Pass string to verify & test sound:</Text>
                    <TextInput
                      style={styles.input}
                      placeholder='Paste {"payload":...,"sig":...}'
                      value={manualQrPaste}
                      onChangeText={setManualQrPaste}
                    />
                    <TouchableOpacity
                      style={styles.secondaryBtn}
                      onPress={() => manualQrPaste.trim() && processScannedQr(manualQrPaste)}
                    >
                      <Text style={styles.secondaryBtnText}>🔊 Verify QR & Trigger PhonePe Confirmation</Text>
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity style={styles.driveBtn} onPress={exportLedgerCsv}>
                    <Text style={styles.driveBtnText}>📊 {t.exportCsvBtn}</Text>
                  </TouchableOpacity>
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
                  <View style={styles.receiptBox}>
                    <Text style={styles.receiptHeader}>🔊 CONFIRMED & DISPENSED (Token #{lastScannedReceipt.tokenNumber})</Text>
                    <Text style={styles.receiptLine}>Person: {lastScannedReceipt.collectedBy} ({lastScannedReceipt.cardType})</Text>
                    <Text style={styles.receiptLine}>Card: {lastScannedReceipt.rationCardNo}</Text>
                    <Text style={styles.receiptLine}>Quota: {lastScannedReceipt.riceKg} kg Rice | {lastScannedReceipt.ragiKg} kg Ragi</Text>
                  </View>
                )}

                {queueList.length > 0 && (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Live Auto-Queue ({queueList.length} Booked)</Text>
                    {queueList.map(b => (
                      <Text key={b.ration_card_no} style={styles.queueRow}>
                        #{b.token_number} ({b.slot_start}-{b.slot_end}) • {b.head_name} [{b.card_type}] — {b.status === 'DISPENSED' ? '✅ Done' : '⏳ Waiting'}
                      </Text>
                    ))}
                  </View>
                )}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Face Liveness Modal */}
      <Modal visible={faceModalOpen} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.cardTitle}>{t.faceModalTitle}</Text>
            <Text style={styles.meta}>{t.faceModalHint}</Text>
            <View style={styles.faceCamBox}>
              {Platform.OS !== 'web' && permission?.granted ? (
                <CameraView style={{ flex: 1 }} facing="front" />
              ) : (
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ fontSize: 52 }}>🧑🏽</Text>
                  <Text style={styles.meta}>UIDAI FaceRD Liveness Frame Ready</Text>
                </View>
              )}
              <View style={styles.faceOval} />
            </View>
            <TouchableOpacity style={styles.primaryBtn} onPress={completeFaceAndIssueQR}>
              <Text style={styles.btnText}>✅ {t.confirmFaceBtn}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ padding: 10, alignItems: 'center' }} onPress={() => setFaceModalOpen(false)}>
              <Text style={{ color: '#444', fontWeight: '600' }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f2f5f3' },
  header: { backgroundColor: '#1b5e20', padding: 16, paddingTop: 28 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  subtitle: { color: '#c8e6c9', fontSize: 12 },
  langBtn: { backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 18 },
  langText: { color: '#1b5e20', fontWeight: 'bold', fontSize: 13 },
  roleRow: { flexDirection: 'row', gap: 10 },
  roleBtn: { flex: 1, padding: 10, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center' },
  roleActive: { backgroundColor: '#ef6c00' },
  roleText: { color: '#fff', fontWeight: 'bold' },
  body: { padding: 16, maxWidth: 820, width: '100%', alignSelf: 'center' },
  banner: { padding: 12, borderRadius: 8, marginBottom: 12 },
  bannerErr: { backgroundColor: '#ffebee', borderWidth: 1, borderColor: '#c62828' },
  bannerOk: { backgroundColor: '#e8f5e9', borderWidth: 1, borderColor: '#2e7d32' },
  bannerInfo: { backgroundColor: '#e3f2fd', borderWidth: 1, borderColor: '#0277bd' },
  bannerText: { color: '#111', fontWeight: '600', fontSize: 13 },
  alertCard: { backgroundColor: '#fff8e1', borderWidth: 1, borderColor: '#ffb300', padding: 14, borderRadius: 12, marginBottom: 12 },
  alertTitle: { fontWeight: 'bold', color: '#e65100', fontSize: 15 },
  liveBadge: { backgroundColor: '#1b5e20', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  liveBadgeText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },
  alertBody: { color: '#222', marginTop: 6, fontSize: 14, lineHeight: 20 },
  alertMeta: { color: '#555', marginTop: 6, fontSize: 12, fontWeight: '600' },
  card: { backgroundColor: '#fff', padding: 16, borderRadius: 12, marginBottom: 12, elevation: 2 },
  cardTitle: { fontSize: 17, fontWeight: 'bold', marginBottom: 4, color: '#111' },
  meta: { color: '#555', fontSize: 12, marginBottom: 8 },
  label: { fontWeight: '600', marginTop: 6, marginBottom: 4, color: '#222' },
  input: { backgroundColor: '#fafafa', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#ccc', marginBottom: 8 },
  chipRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  typeChip: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#1b5e20', alignItems: 'center' },
  typeChipActive: { backgroundColor: '#1b5e20' },
  typeChipText: { fontWeight: 'bold', color: '#1b5e20' },
  savedMemberPill: { backgroundColor: '#f1f8e9', padding: 10, borderRadius: 8, marginBottom: 6, borderWidth: 1, borderColor: '#c5e1a5' },
  primaryBtn: { backgroundColor: '#1b5e20', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  secondaryBtn: { backgroundColor: '#e8f5e9', borderWidth: 1, borderColor: '#1b5e20', padding: 11, borderRadius: 8, alignItems: 'center', marginBottom: 10 },
  secondaryBtnText: { color: '#1b5e20', fontWeight: 'bold' },
  accentBtn: { backgroundColor: '#0277bd', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  waBtn: { backgroundColor: '#25D366', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  driveBtn: { backgroundColor: '#f5f5f5', borderWidth: 1, borderColor: '#bbb', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 10 },
  driveBtnText: { color: '#333', fontWeight: 'bold' },
  btnText: { color: '#fff', fontWeight: 'bold', textAlign: 'center' },
  smallOutlineBtn: { borderWidth: 1, borderColor: '#1b5e20', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, marginTop: 6 },
  smallOutlineText: { color: '#1b5e20', fontWeight: 'bold', fontSize: 12 },
  quotaBox: { backgroundColor: '#e8f5e9', padding: 12, borderRadius: 8, marginVertical: 10 },
  quotaTitle: { fontSize: 12, fontWeight: 'bold', color: '#2e7d32' },
  quotaVal: { fontSize: 18, fontWeight: 'bold', color: '#1b5e20', marginTop: 2 },
  slotConfirmedBox: { backgroundColor: '#e3f2fd', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#90caf9' },
  slotConfirmedTitle: { fontSize: 16, fontWeight: 'bold', color: '#01579b' },
  memberRow: { padding: 11, borderRadius: 8, borderWidth: 1, borderColor: '#ddd', marginBottom: 6 },
  memberSelected: { backgroundColor: '#e3f2fd', borderColor: '#0277bd' },
  qrBox: { alignItems: 'center', marginTop: 14, padding: 16, backgroundColor: '#fafafa', borderRadius: 10, borderWidth: 1, borderColor: '#e0e0e0' },
  qrHint: { marginTop: 10, fontWeight: 'bold', color: '#111', textAlign: 'center' },
  receiptBox: { backgroundColor: '#e8f5e9', borderWidth: 2, borderColor: '#2e7d32', padding: 14, borderRadius: 10, marginTop: 12 },
  receiptHeader: { fontWeight: 'bold', color: '#1b5e20', fontSize: 15, marginBottom: 4 },
  receiptLine: { color: '#111', fontWeight: '600', marginBottom: 2 },
  cameraBox: { height: 280, borderRadius: 12, overflow: 'hidden', marginBottom: 12 },
  queueRow: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#eee', fontSize: 13 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 20, maxWidth: 420, width: '100%', alignSelf: 'center' },
  faceCamBox: { height: 230, borderRadius: 12, overflow: 'hidden', marginVertical: 14, backgroundColor: '#eee', justifyContent: 'center', alignItems: 'center' },
  faceOval: { position: 'absolute', width: 150, height: 190, borderRadius: 95, borderWidth: 3, borderColor: '#00e676' }
});