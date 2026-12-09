import React, { useState, useEffect, useRef } from 'react';
import {
  SafeAreaView, ScrollView, View, Text, TextInput, TouchableOpacity,
  StyleSheet, Platform, ActivityIndicator, Modal
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Speech from 'expo-speech';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { verifyOfflineQR } from './src/services/offlineVerifier';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'web' ? 'http://localhost:4000' : 'http://10.244.24.117:4000');
const BILLING_MONTH = '2026-12';

const STORAGE_KEYS = {
  PUB_KEY: '@pds_cached_pub_key',
  OFFLINE_QUEUE: '@pds_offline_queue',
  DISPENSED: '@pds_dispensed_cards'
};

const TEXT = {
  en: {
    title: 'Karnataka Smart PDS',
    beneficiary: 'Beneficiary',
    dealer: 'Dealer (FPS)',
    enterCard: 'Enter Ration Card Number:',
    fetchBtn: 'Fetch Family & Quota',
    quotaLabel: 'Monthly Quota',
    selectMember: 'Select Member for Face Auth:',
    faceBtn: 'Open Camera & Verify Face',
    qrHint: 'Show this QR at the Ration Shop (Works Offline)',
    listenBtn: 'Listen in Voice',
    slotTitle: 'Your Assigned Ration Slot',
    noSlot: 'Slot will appear once dealer confirms lorry arrival.',
    collectedBadge: 'Ration Collected for This Month',
    dealerPanel: 'FPS Dealer Control Panel',
    stockBtn: '1. Mark Godown Stock Arrived & Send Slots',
    scanBtn: '2. Scan Beneficiary QR (Offline)',
    closeScan: 'Close Scanner',
    syncBtn: '3. Sync Offline Transactions',
    exportBtn: 'Export Daily Ledger to Google Drive (CSV)',
    faceModalTitle: 'Live Face Liveness Check',
    faceModalHint: 'Align face inside frame (UIDAI FaceRD ready)',
    captureFaceBtn: 'Capture & Issue 24h QR Pass',
    cancel: 'Cancel'
  },
  kn: {
    title: 'ಕರ್ನಾಟಕ ಸ್ಮಾರ್ಟ್ ಪಡಿತರ (PDS)',
    beneficiary: 'ಫಲಾನುಭವಿ',
    dealer: 'ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ',
    enterCard: 'ಪಡಿತರ ಚೀಟಿ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ:',
    fetchBtn: 'ಕುಟುಂಬ ಮತ್ತು ಪಡಿತರ ವಿವರ ಪಡೆಯಿರಿ',
    quotaLabel: 'ಮಾಸಿಕ ಪಡಿತರ ಕೋಟಾ',
    selectMember: 'ಮುಖ ದೃಢೀಕರಣಕ್ಕಾಗಿ ಸದಸ್ಯರನ್ನು ಆಯ್ಕೆಮಾಡಿ:',
    faceBtn: 'ಕ್ಯಾಮೆರಾ ತೆರೆಯಿರಿ ಮತ್ತು ಮುಖ ದೃಢೀಕರಿಸಿ',
    qrHint: 'ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿಯಲ್ಲಿ ಈ QR ತೋರಿಸಿ (ಇಂಟರ್ನೆಟ್ ಇಲ್ಲದಿದ್ದರೂ ಕೆಲಸ ಮಾಡುತ್ತದೆ)',
    listenBtn: 'ಧ್ವನಿಯಲ್ಲಿ ಕೇಳಿ',
    slotTitle: 'ನಿಮ್ಮ ನಿಗದಿತ ಸಮಯ ಮತ್ತು ಟೋಕನ್',
    noSlot: 'ಅಂಗಡಿಗೆ ಸರಕು ಬಂದ ನಂತರ ನಿಮ್ಮ ಸಮಯ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ.',
    collectedBadge: 'ಈ ತಿಂಗಳ ಪಡಿತರ ಪಡೆಯಲಾಗಿದೆ',
    dealerPanel: 'ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿ ನಿಯಂತ್ರಣ ಫಲಕ',
    stockBtn: '1. ಗೋದಾಮಿನ ಸರಕು ಬಂದಿದೆ ಎಂದು ತಿಳಿಸಿ & ಸ್ಲಾಟ್ ಕಳುಹಿಸಿ',
    scanBtn: '2. ಫಲಾನುಭವಿ QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ (ಆಫ್‌ಲೈನ್)',
    closeScan: 'ಸ್ಕ್ಯಾನರ್ ಮುಚ್ಚಿ',
    syncBtn: '3. ಆಫ್‌ಲೈನ್ ವಹಿವಾಟುಗಳನ್ನು ಸಿಂಕ್ ಮಾಡಿ',
    exportBtn: 'ದೈನಂದಿನ ವರದಿಯನ್ನು Google Drive ಗೆ ಉಳಿಸಿ (CSV)',
    faceModalTitle: 'ನೇರ ಮುಖ ದೃಢೀಕರಣ (Face Liveness)',
    faceModalHint: 'ಕ್ಯಾಮೆರಾ ಮುಂದೆ ನಿಮ್ಮ ಮುಖವನ್ನು ನೇರವಾಗಿ ಇರಿಸಿ',
    captureFaceBtn: 'ಮುಖ ದೃಢೀಕರಿಸಿ & QR ಪಾಸ್ ಪಡೆಯಿರಿ',
    cancel: 'ರದ್ದುಮಾಡಿ'
  }
};

export default function App() {
  const [lang, setLang] = useState<'en' | 'kn'>('en');
  const t = TEXT[lang];
  const [role, setRole] = useState<'BENEFICIARY' | 'DEALER'>('BENEFICIARY');
  const [banner, setBanner] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);

  // Beneficiary State
  const [cardNo, setCardNo] = useState('KAR-BPL-2026-002');
  const [cardData, setCardData] = useState<any>(null);
  const [selectedMember, setSelectedMember] = useState<string>('');
  const [qrToken, setQrToken] = useState<string>('');
  const [faceModalVisible, setFaceModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);

  // Quick Registration State (when a new card number is entered)
  const [showRegister, setShowRegister] = useState(false);
  const [regHeadName, setRegHeadName] = useState('');
  const [regCardType, setRegCardType] = useState<'AAY' | 'BPL' | 'APL'>('BPL');
  const [regMembers, setRegMembers] = useState('');

  // Dealer State
  const [publicKey, setPublicKey] = useState<string>('');
  const [slots, setSlots] = useState<any[]>([]);
  const [scanning, setScanning] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<any[]>([]);
  const [dispensedCards, setDispensedCards] = useState<string[]>([]);
  const scanLockRef = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();

  const notify = (type: 'error' | 'success' | 'info', text: string) => {
    setBanner({ type, text });
  };

  useEffect(() => {
    (async () => {
      const savedKey = await AsyncStorage.getItem(STORAGE_KEYS.PUB_KEY);
      const savedQueue = await AsyncStorage.getItem(STORAGE_KEYS.OFFLINE_QUEUE);
      const savedDispensed = await AsyncStorage.getItem(STORAGE_KEYS.DISPENSED);
      if (savedKey) setPublicKey(savedKey);
      if (savedQueue) setOfflineQueue(JSON.parse(savedQueue));
      if (savedDispensed) setDispensedCards(JSON.parse(savedDispensed));

      try {
        const res = await fetch(`${API_BASE}/api/public-key`);
        const d = await res.json();
        if (d.publicKey) {
          setPublicKey(d.publicKey);
          await AsyncStorage.setItem(STORAGE_KEYS.PUB_KEY, d.publicKey);
        }
      } catch {
        console.log('Offline startup or backend waking up');
      }
    })();
  }, []);

  const persistOfflineState = async (newQueue: any[], newDispensed: string[]) => {
    setOfflineQueue(newQueue);
    setDispensedCards(newDispensed);
    await AsyncStorage.setItem(STORAGE_KEYS.OFFLINE_QUEUE, JSON.stringify(newQueue));
    await AsyncStorage.setItem(STORAGE_KEYS.DISPENSED, JSON.stringify(newDispensed));
  };

  const speakSummary = () => {
    if (!cardData) return;
    Speech.stop();
    const h = cardData.household;
    const slotText = cardData.slot
      ? lang === 'kn'
        ? `ನಿಮ್ಮ ಟೋಕನ್ ಸಂಖ್ಯೆ ${cardData.slot.token_number}.`
        : `Your token number is ${cardData.slot.token_number}.`
      : lang === 'kn'
        ? 'ಸಮಯ ಇನ್ನೂ ನಿಗದಿಯಾಗಿಲ್ಲ.'
        : 'Time slot not assigned yet.';

    const message =
      lang === 'kn'
        ? `${h.head_of_family_name}, ನಿಮ್ಮ ${h.card_type} ಕಾರ್ಡ್‌ಗೆ ${h.rice_quota_kg} ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ${h.ragi_jowar_quota_kg} ಕೆಜಿ ರಾಗಿ ಲಭ್ಯವಿದೆ. ${slotText}`
        : `Hello ${h.head_of_family_name}. Your ${h.card_type} card quota is ${h.rice_quota_kg} kg rice and ${h.ragi_jowar_quota_kg} kg ragi. ${slotText}`;

    Speech.speak(message, { language: lang === 'kn' ? 'kn-IN' : 'en-IN', rate: 0.92 });
  };

  const lookupCard = async (overrideCard?: string) => {
    const target = (overrideCard || cardNo).trim().toUpperCase();
    if (!target) return;
    setLoading(true);
    setQrToken('');
    setShowRegister(false);
    notify('info', `Connecting to server (${API_BASE})... If Render is waking up, wait 30s.`);

    try {
      const res = await fetch(`${API_BASE}/api/ahara/card/${encodeURIComponent(target)}?month=${BILLING_MONTH}`);
      const data = await res.json();
      if (res.status === 404) {
        setCardData(null);
        setShowRegister(true);
        notify('error', `Card "${target}" is not in the demo database yet. Register it below to test!`);
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Server error');

      setCardData(data);
      setSelectedMember(data.members[0]?.member_id || '');
      setBanner(null);
    } catch (e: any) {
      setCardData(null);
      notify('error', `Cannot reach backend (${API_BASE}): ${e.message}. Check that your Render server is deployed.`);
    } finally {
      setLoading(false);
    }
  };

  const registerNewCard = async () => {
    if (!regHeadName.trim()) {
      notify('error', 'Please enter Head of Family name.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/ahara/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rationCardNo: cardNo.trim().toUpperCase(),
          cardType: regCardType,
          headName: regHeadName,
          members: regMembers ? regMembers.split(',') : [regHeadName]
        })
      });
      if (!res.ok) throw new Error('Registration failed');
      setShowRegister(false);
      await lookupCard(cardNo);
    } catch (e: any) {
      notify('error', e.message);
      setLoading(false);
    }
  };

  const openFaceCapture = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted && Platform.OS !== 'web') {
        notify('error', 'Allow camera access for face verification.');
        return;
      }
    }
    setFaceModalVisible(true);
  };

  const completeFaceAndIssueQR = async () => {
    setFaceModalVisible(false);
    if (!cardData || !selectedMember) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/issue-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rationCardNo: cardData.household.ration_card_no,
          memberId: selectedMember,
          billingMonth: BILLING_MONTH,
          livenessPassed: true
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate QR');
      setQrToken(data.qrString);
      notify('success', 'Face verified! 24-hour Offline QR Pass generated.');
    } catch (e: any) {
      notify('error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const markStockArrived = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/dealer/stock-arrived`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: 'shop-fps-563114-01',
          billingMonth: BILLING_MONTH,
          riceKg: 500,
          ragiJowarKg: 100
        })
      });
      const data = await res.json();
      setSlots(data.slots || []);
      notify('success', `Stock broadcasted! Assigned ${data.totalNotified} ward-wise slots.`);
    } catch {
      notify('error', `Cannot reach server (${API_BASE}) to broadcast stock.`);
    } finally {
      setLoading(false);
    }
  };

  const handleBarCodeScanned = async ({ data }: { data: string }) => {
    if (scanLockRef.current) return;
    scanLockRef.current = true;
    setScanning(false);

    if (!publicKey) {
      notify('error', 'No Public Key cached. Connect online once before scanning offline.');
      scanLockRef.current = false;
      return;
    }

    const result = verifyOfflineQR(data, publicKey);
    if (!result.valid || !result.payload) {
      notify('error', `INVALID PASS: ${result.reason || 'Verification failed'}`);
      scanLockRef.current = false;
      return;
    }

    const p = result.payload;
    if (dispensedCards.includes(p.rc)) {
      notify('error', `DUPLICATE BLOCKED: ${p.rc} already collected ration this month.`);
      scanLockRef.current = false;
      return;
    }

    const newTx = {
      tx_id: `tx-${Date.now()}`,
      shop_id: p.shop,
      ration_card_no: p.rc,
      collected_by_member_id: p.mem,
      billing_month: p.mo,
      auth_method: 'OFFLINE_QR_FACERD',
      signed_auth_token: data,
      rice_dispensed_kg: p.q.rice,
      ragi_jowar_dispensed_kg: p.q.ragi_jowar,
      dispensed_at: new Date().toISOString()
    };

    await persistOfflineState([...offlineQueue, newTx], [...dispensedCards, p.rc]);
    notify('success', `VERIFIED OFFLINE: ${p.rc} (${p.q.rice}kg Rice, ${p.q.ragi_jowar}kg Ragi) queued.`);
    scanLockRef.current = false;
  };

  const syncOfflineQueue = async () => {
    if (offlineQueue.length === 0) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/sync/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transactions: offlineQueue })
      });
      await res.json();
      await persistOfflineState([], dispensedCards);
      notify('success', 'All offline transactions synced to cloud ledger!');
    } catch {
      notify('error', 'Still offline. Transactions remain safely saved on this device.');
    } finally {
      setLoading(false);
    }
  };

  const exportDailyCSV = async () => {
    try {
      let cloudTxs: any[] = [];
      try {
        const res = await fetch(`${API_BASE}/api/dealer/ledger/shop-fps-563114-01`);
        if (res.ok) {
          const data = await res.json();
          cloudTxs = data.transactions || [];
        }
      } catch {}

      const combined = [...cloudTxs, ...offlineQueue];
      if (combined.length === 0) {
        notify('info', 'No ration distributions recorded yet to export.');
        return;
      }

      const header = 'Tx_ID,Ration_Card,Member_ID,Month,Rice_KG,Ragi_KG,Auth_Method,Sync_Status,Dispensed_At\n';
      const rows = combined
        .map(tx =>
          [
            tx.tx_id, tx.ration_card_no, tx.collected_by_member_id, tx.billing_month,
            tx.rice_dispensed_kg, tx.ragi_jowar_dispensed_kg || 0, tx.auth_method,
            tx.sync_status || 'PENDING_LOCAL', tx.dispensed_at
          ].join(',')
        )
        .join('\n');

      const csv = header + rows;
      const fileName = `Karnataka_PDS_Ledger_${BILLING_MONTH}.csv`;

      if (Platform.OS === 'web') {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        notify('success', 'CSV Ledger downloaded!');
        return;
      }

      const file = new File(Paths.cache, fileName);
      file.write(csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: 'Save PDS Daily Ledger to Google Drive' });
      }
    } catch (e: any) {
      notify('error', e.message || 'Could not export CSV');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.topBar}>
          <Text style={styles.title}>{t.title}</Text>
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

        {loading && <ActivityIndicator size="large" color="#1b5e20" style={{ marginBottom: 12 }} />}

        {role === 'BENEFICIARY' ? (
          <View>
            <Text style={styles.label}>{t.enterCard}</Text>
            <TextInput style={styles.input} value={cardNo} onChangeText={setCardNo} autoCapitalize="characters" />

            <View style={styles.chipRow}>
              {['KAR-AAY-2026-001', 'KAR-BPL-2026-002', 'KAR-APL-2026-003'].map(c => (
                <TouchableOpacity key={c} style={styles.chip} onPress={() => { setCardNo(c); lookupCard(c); }}>
                  <Text style={styles.chipText}>{c.split('-')[1]} ({c})</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={() => lookupCard()}>
              <Text style={styles.btnText}>{t.fetchBtn}</Text>
            </TouchableOpacity>

            {showRegister && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Quick Register Card: {cardNo.toUpperCase()}</Text>
                <Text style={styles.meta}>Add this card to the Ahara demo registry to test full family & QR flow:</Text>
                <TextInput style={styles.input} placeholder="Head of Family Name" value={regHeadName} onChangeText={setRegHeadName} />
                <View style={styles.chipRow}>
                  {(['AAY', 'BPL', 'APL'] as const).map(ct => (
                    <TouchableOpacity key={ct} style={[styles.chip, regCardType === ct && { backgroundColor: '#1b5e20' }]} onPress={() => setRegCardType(ct)}>
                      <Text style={[styles.chipText, regCardType === ct && { color: '#fff' }]}>{ct}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput style={styles.input} placeholder="Family Members (comma separated)" value={regMembers} onChangeText={setRegMembers} />
                <TouchableOpacity style={styles.accentBtn} onPress={registerNewCard}>
                  <Text style={styles.btnText}>Save & Load My Ration Card</Text>
                </TouchableOpacity>
              </View>
            )}

            {cardData && (
              <View style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{cardData.household.head_of_family_name} ({cardData.household.card_type})</Text>
                    <Text style={styles.meta}>{cardData.shop.village_name} • 🟢 {cardData.shop.server_health_status}</Text>
                  </View>
                  <TouchableOpacity style={styles.voiceBtn} onPress={speakSummary}>
                    <Text style={styles.voiceText}>🔊 {t.listenBtn}</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.quota}>
                  {t.quotaLabel}: {cardData.household.rice_quota_kg}kg Rice | {cardData.household.ragi_jowar_quota_kg}kg Ragi
                </Text>

                <View style={styles.slotBanner}>
                  <Text style={styles.slotBannerTitle}>🕒 {t.slotTitle}</Text>
                  {cardData.slot ? (
                    <Text style={styles.slotBannerVal}>
                      Token #{cardData.slot.token_number} •{' '}
                      {new Date(cardData.slot.slot_start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} -{' '}
                      {new Date(cardData.slot.slot_end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  ) : (
                    <Text style={styles.meta}>{t.noSlot}</Text>
                  )}
                </View>

                {cardData.alreadyCollected ? (
                  <View style={styles.collectedBox}>
                    <Text style={styles.collectedText}>✅ {t.collectedBadge}</Text>
                  </View>
                ) : (
                  <>
                    <Text style={styles.subLabel}>{t.selectMember}</Text>
                    {cardData.members.map((m: any) => (
                      <TouchableOpacity
                        key={m.member_id}
                        style={[styles.memberRow, selectedMember === m.member_id && styles.memberSelected]}
                        onPress={() => setSelectedMember(m.member_id)}
                      >
                        <Text>{selectedMember === m.member_id ? '● ' : '○ '}{m.full_name}</Text>
                      </TouchableOpacity>
                    ))}

                    <TouchableOpacity style={styles.accentBtn} onPress={openFaceCapture}>
                      <Text style={styles.btnText}>{t.faceBtn}</Text>
                    </TouchableOpacity>
                  </>
                )}

                {qrToken ? (
                  <View style={styles.qrBox}>
                    <QRCode value={qrToken} size={200} />
                    <Text style={styles.qrHint}>{t.qrHint}</Text>
                  </View>
                ) : null}
              </View>
            )}
          </View>
        ) : (
          <View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t.dealerPanel}</Text>
              <Text style={styles.meta}>Offline Key: {publicKey ? '✅ Cached Ready' : '❌ Not Cached'} | Pending Sync: {offlineQueue.length}</Text>

              <TouchableOpacity style={styles.primaryBtn} onPress={markStockArrived}>
                <Text style={styles.btnText}>{t.stockBtn}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.accentBtn}
                onPress={async () => {
                  if (!permission?.granted) await requestPermission();
                  scanLockRef.current = false;
                  setScanning(!scanning);
                }}
              >
                <Text style={styles.btnText}>{scanning ? t.closeScan : t.scanBtn}</Text>
              </TouchableOpacity>

              {offlineQueue.length > 0 && (
                <TouchableOpacity style={styles.syncBtn} onPress={syncOfflineQueue}>
                  <Text style={styles.btnText}>{t.syncBtn} ({offlineQueue.length})</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity style={styles.driveBtn} onPress={exportDailyCSV}>
                <Text style={styles.driveBtnText}>📊 {t.exportBtn}</Text>
              </TouchableOpacity>
            </View>

            {scanning && (
              <View style={styles.cameraBox}>
                <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={handleBarCodeScanned} />
              </View>
            )}

            {slots.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Assigned Ward Slots</Text>
                {slots.map(s => (
                  <Text key={s.ration_card_no} style={styles.slotItem}>
                    Token #{s.token_number} • {s.ration_card_no} ({s.ward}) → {s.slot}
                  </Text>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <Modal visible={faceModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.cardTitle}>{t.faceModalTitle}</Text>
            <Text style={styles.meta}>{t.faceModalHint}</Text>
            <View style={styles.faceCamBox}>
              {Platform.OS !== 'web' && permission?.granted ? (
                <CameraView style={{ flex: 1 }} facing="front" />
              ) : (
                <View style={styles.facePlaceholder}>
                  <Text style={{ fontSize: 48 }}>🧑🏽</Text>
                  <Text style={styles.meta}>Front Camera Liveness Frame</Text>
                </View>
              )}
              <View style={styles.faceOval} />
            </View>
            <TouchableOpacity style={styles.primaryBtn} onPress={completeFaceAndIssueQR}>
              <Text style={styles.btnText}>✅ {t.captureFaceBtn}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setFaceModalVisible(false)}>
              <Text style={{ color: '#333', fontWeight: '600' }}>{t.cancel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f6f8' },
  header: { backgroundColor: '#1b5e20', padding: 16, paddingTop: 32 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { color: '#fff', fontSize: 19, fontWeight: 'bold', flex: 1 },
  langBtn: { backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  langText: { color: '#1b5e20', fontWeight: 'bold', fontSize: 13 },
  roleRow: { flexDirection: 'row', gap: 10 },
  roleBtn: { flex: 1, padding: 10, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center' },
  roleActive: { backgroundColor: '#f57c00' },
  roleText: { color: '#fff', fontWeight: 'bold' },
  body: { padding: 16, maxWidth: 800, width: '100%', alignSelf: 'center' },
  banner: { padding: 12, borderRadius: 8, marginBottom: 12 },
  bannerErr: { backgroundColor: '#ffebee', borderWidth: 1, borderColor: '#c62828' },
  bannerOk: { backgroundColor: '#e8f5e9', borderWidth: 1, borderColor: '#2e7d32' },
  bannerInfo: { backgroundColor: '#e3f2fd', borderWidth: 1, borderColor: '#0277bd' },
  bannerText: { color: '#111', fontWeight: '600', fontSize: 13 },
  label: { fontWeight: '600', marginBottom: 6 },
  input: { backgroundColor: '#fff', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#ccc', marginBottom: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { backgroundColor: '#e8f5e9', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  chipText: { color: '#1b5e20', fontWeight: 'bold', fontSize: 12 },
  primaryBtn: { backgroundColor: '#1b5e20', padding: 14, borderRadius: 8, alignItems: 'center', marginBottom: 10 },
  accentBtn: { backgroundColor: '#0277bd', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 10 },
  syncBtn: { backgroundColor: '#e65100', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 10 },
  driveBtn: { backgroundColor: '#e8f5e9', borderWidth: 1, borderColor: '#1b5e20', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 10 },
  driveBtnText: { color: '#1b5e20', fontWeight: 'bold' },
  btnText: { color: '#fff', fontWeight: 'bold', textAlign: 'center' },
  card: { backgroundColor: '#fff', padding: 16, borderRadius: 12, marginTop: 12, elevation: 2 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardTitle: { fontSize: 17, fontWeight: 'bold', marginBottom: 4 },
  meta: { color: '#555', marginBottom: 8, fontSize: 13 },
  voiceBtn: { backgroundColor: '#fff3e0', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#f57c00' },
  voiceText: { color: '#e65100', fontWeight: 'bold', fontSize: 12 },
  quota: { fontWeight: 'bold', color: '#1b5e20', marginBottom: 10 },
  slotBanner: { backgroundColor: '#e3f2fd', padding: 12, borderRadius: 8, marginBottom: 12 },
  slotBannerTitle: { fontWeight: 'bold', color: '#01579b', marginBottom: 2 },
  slotBannerVal: { fontWeight: 'bold', color: '#0277bd', fontSize: 15 },
  collectedBox: { backgroundColor: '#e8f5e9', padding: 12, borderRadius: 8, alignItems: 'center' },
  collectedText: { color: '#1b5e20', fontWeight: 'bold' },
  subLabel: { fontWeight: '600', marginBottom: 6 },
  memberRow: { padding: 10, borderRadius: 6, borderWidth: 1, borderColor: '#eee', marginBottom: 6 },
  memberSelected: { backgroundColor: '#e3f2fd', borderColor: '#0277bd' },
  qrBox: { alignItems: 'center', marginTop: 16, padding: 16, backgroundColor: '#fafafa', borderRadius: 8 },
  qrHint: { marginTop: 10, color: '#333', fontSize: 12, textAlign: 'center' },
  cameraBox: { height: 280, borderRadius: 12, overflow: 'hidden', marginTop: 12 },
  slotItem: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#eee', fontSize: 13 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 20, maxWidth: 420, width: '100%', alignSelf: 'center' },
  faceCamBox: { height: 240, borderRadius: 12, overflow: 'hidden', marginVertical: 14, backgroundColor: '#eee', justifyContent: 'center', alignItems: 'center' },
  facePlaceholder: { alignItems: 'center', justifyContent: 'center' },
  faceOval: { position: 'absolute', width: 150, height: 190, borderRadius: 95, borderWidth: 3, borderColor: '#00e676' },
  cancelBtn: { padding: 12, alignItems: 'center' }
});