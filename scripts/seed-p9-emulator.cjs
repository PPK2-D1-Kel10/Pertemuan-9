/**
 * Seed data demo Pertemuan-9 KHUSUS Firebase Emulator (Auth + Firestore).
 * Menolak berjalan jika FIRESTORE_EMULATOR_HOST atau FIREBASE_AUTH_EMULATOR_HOST tidak diset,
 * sehingga TIDAK PERNAH menyentuh project Cloud zerovaapp.
 */
'use strict';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error(
    '[seed-p9-emulator] DITOLAK: Script ini khusus Firebase Emulator. Set FIRESTORE_EMULATOR_HOST dan FIREBASE_AUTH_EMULATOR_HOST terlebih dahulu.'
  );
  process.exit(1);
}

const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'zerovaapp';
const app = getApps().length === 0 ? initializeApp({ projectId: PROJECT_ID }) : getApps()[0];

const auth = getAuth(app);
const db = getFirestore(app);
const p9Root = db.collection('pertemuan9Data').doc('app');

async function ensureEmulatorUser({ email, password, displayName }) {
  try {
    return await auth.getUserByEmail(email);
  } catch {
    return auth.createUser({ email, password, displayName });
  }
}

function formatWibClock(ms) {
  const d = new Date(ms + 7 * 60 * 60 * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatWibDate(ms) {
  const d = new Date(ms + 7 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

async function seed() {
  const now = Date.now();
  const isoNow = new Date(now).toISOString();

  // Password khusus emulator lokal (BUKAN kredensial Cloud)
  const demoPass = process.env.P9_EMULATOR_DEMO_PASSWORD || 'EmulatorDemo#2026';

  const aslabUser = await ensureEmulatorUser({
    email: 'aslab.demo@praktiku.local',
    password: demoPass,
    displayName: 'Aslab Demo (Emulator)',
  });
  const asprakUser = await ensureEmulatorUser({
    email: 'asprak.demo@praktiku.local',
    password: demoPass,
    displayName: 'Asprak Demo (Emulator)',
  });
  const praktikanUser = await ensureEmulatorUser({
    email: 'praktikan.demo@praktiku.local',
    password: demoPass,
    displayName: 'Praktikan Demo (Emulator)',
  });

  const batch = db.batch();

  batch.set(p9Root.collection('users').doc(aslabUser.uid), {
    uid: aslabUser.uid,
    email: aslabUser.email,
    name: aslabUser.displayName,
    role: 'aslab',
    nim: '',
    createdAt: isoNow,
  });
  batch.set(p9Root.collection('users').doc(asprakUser.uid), {
    uid: asprakUser.uid,
    email: asprakUser.email,
    name: asprakUser.displayName,
    role: 'asprak',
    nim: '',
    createdAt: isoNow,
  });
  batch.set(p9Root.collection('users').doc(praktikanUser.uid), {
    uid: praktikanUser.uid,
    email: praktikanUser.email,
    name: praktikanUser.displayName,
    role: 'praktikan',
    nim: '24060123120099',
    createdAt: isoNow,
  });

  const courseId = 'course_ppk_s4';
  const courseName = 'Praktikum Pengembangan Perangkat Lunak (Demo)';
  batch.set(p9Root.collection('courses').doc(courseId), {
    id: courseId,
    code: 'PPK-S4',
    name: courseName,
    semester: 'Ganjil 2026/2027',
    aslabUid: aslabUser.uid,
    aslabName: aslabUser.displayName,
    isActive: true,
    createdAt: isoNow,
    updatedAt: isoNow,
  });

  const labAId = 'lab_ppk_a';
  const labBId = 'lab_ppk_b';
  batch.set(p9Root.collection('laboratories').doc(labAId), {
    id: labAId,
    labCode: 'LAB-PPK-A',
    courseId,
    courseName,
    name: 'Lab PPK A (Contoh Demo)',
    locationName: 'Ruang Lab Contoh A (Sesuaikan via Lokasi Saya)',
    latitude: -7.0518,
    longitude: 110.4402,
    radiusMeters: 75,
    maxAccuracyMeters: 50,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    aslabUid: aslabUser.uid,
    isActive: true,
    createdAt: isoNow,
    updatedAt: isoNow,
  });
  batch.set(p9Root.collection('laboratories').doc(labBId), {
    id: labBId,
    labCode: 'LAB-PPK-B',
    courseId,
    courseName,
    name: 'Lab PPK B (Contoh Demo)',
    locationName: 'Ruang Lab Contoh B (Sesuaikan via Lokasi Saya)',
    latitude: -7.0522,
    longitude: 110.4408,
    radiusMeters: 75,
    maxAccuracyMeters: 50,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    aslabUid: aslabUser.uid,
    isActive: true,
    createdAt: isoNow,
    updatedAt: isoNow,
  });

  batch.set(p9Root.collection('labMemberships').doc(`${labAId}_${asprakUser.uid}`), {
    id: `${labAId}_${asprakUser.uid}`,
    labId: labAId,
    labName: 'Lab PPK A (Contoh Demo)',
    courseId,
    courseName,
    userUid: asprakUser.uid,
    userName: asprakUser.displayName,
    userEmail: asprakUser.email,
    nim: '',
    role: 'asprak',
    status: 'active',
    assignedBy: aslabUser.uid,
    assignedAt: isoNow,
    updatedAt: isoNow,
  });
  batch.set(p9Root.collection('labMemberships').doc(`${labAId}_${praktikanUser.uid}`), {
    id: `${labAId}_${praktikanUser.uid}`,
    labId: labAId,
    labName: 'Lab PPK A (Contoh Demo)',
    courseId,
    courseName,
    userUid: praktikanUser.uid,
    userName: praktikanUser.displayName,
    userEmail: praktikanUser.email,
    nim: '24060123120099',
    role: 'praktikan',
    status: 'active',
    assignedBy: aslabUser.uid,
    assignedAt: isoNow,
    updatedAt: isoNow,
  });

  const makePolicy = () => ({
    labId: labAId,
    labName: 'Lab PPK A (Contoh Demo)',
    locationName: 'Ruang Lab Contoh A (Sesuaikan via Lokasi Saya)',
    labLatitude: -7.0518,
    labLongitude: 110.4402,
    radiusMeters: 75,
    maxAccuracyMeters: 50,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    frozenAt: isoNow,
  });

  // Demo A: Sesi Tepat Waktu
  const sessionOnTimeId = 'sess_demo_ontime';
  batch.set(p9Root.collection('sessions').doc(sessionOnTimeId), {
    id: sessionOnTimeId,
    classId: labAId,
    className: 'Lab PPK A (Contoh Demo)',
    practicumName: 'Demo A — Sesi Tepat Waktu (Tanpa Denda)',
    courseId,
    labId: labAId,
    labName: 'Lab PPK A (Contoh Demo)',
    locationName: 'Ruang Lab Contoh A (Sesuaikan via Lokasi Saya)',
    assistantUid: asprakUser.uid,
    assistantName: asprakUser.displayName,
    date: formatWibDate(now),
    startTime: formatWibClock(now),
    endTime: formatWibClock(now + 90 * 60 * 1000),
    scheduledStartAt: new Date(now).toISOString(),
    status: 'open',
    labLatitude: -7.0518,
    labLongitude: 110.4402,
    radiusMeters: 75,
    maxAccuracyMeters: 50,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    policySnapshot: makePolicy(),
    createdAt: isoNow,
    updatedAt: isoNow,
  });

  // Demo B: Sesi Terlambat Realistis (scheduledStartAt 15 menit lalu -> lewat grace 10 menit)
  const sessionLateId = 'sess_demo_late';
  const lateStartMs = now - 15 * 60 * 1000;
  batch.set(p9Root.collection('sessions').doc(sessionLateId), {
    id: sessionLateId,
    classId: labAId,
    className: 'Lab PPK A (Contoh Demo)',
    practicumName: 'Demo B — Sesi Terlambat (Otomatis Denda Rp5.000)',
    courseId,
    labId: labAId,
    labName: 'Lab PPK A (Contoh Demo)',
    locationName: 'Ruang Lab Contoh A (Sesuaikan via Lokasi Saya)',
    assistantUid: asprakUser.uid,
    assistantName: asprakUser.displayName,
    date: formatWibDate(lateStartMs),
    startTime: formatWibClock(lateStartMs),
    endTime: formatWibClock(lateStartMs + 90 * 60 * 1000),
    scheduledStartAt: new Date(lateStartMs).toISOString(),
    status: 'open',
    labLatitude: -7.0518,
    labLongitude: 110.4402,
    radiusMeters: 75,
    maxAccuracyMeters: 50,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    policySnapshot: makePolicy(),
    createdAt: isoNow,
    updatedAt: isoNow,
  });

  // Demo C: Sesi dengan Presensi Terlambat + Tagihan Rp5.000 Unpaid + Notifikasi Siap Bayar Midtrans Sandbox
  const sessionBillDemoId = 'sess_demo_fine_ready';
  const billStartMs = now - 30 * 60 * 1000;
  const demoAttId = `${sessionBillDemoId}_${praktikanUser.uid}`;
  const demoBillId = `bill_${sessionBillDemoId}_${praktikanUser.uid}`;
  const demoNotifId = `notif_bill_${demoBillId}`;

  batch.set(p9Root.collection('sessions').doc(sessionBillDemoId), {
    id: sessionBillDemoId,
    classId: labAId,
    className: 'Lab PPK A (Contoh Demo)',
    practicumName: 'Demo C — Pembayaran Denda Midtrans Sandbox',
    courseId,
    labId: labAId,
    labName: 'Lab PPK A (Contoh Demo)',
    locationName: 'Ruang Lab Contoh A (Sesuaikan via Lokasi Saya)',
    assistantUid: asprakUser.uid,
    assistantName: asprakUser.displayName,
    date: formatWibDate(billStartMs),
    startTime: formatWibClock(billStartMs),
    endTime: formatWibClock(billStartMs + 90 * 60 * 1000),
    scheduledStartAt: new Date(billStartMs).toISOString(),
    status: 'open',
    labLatitude: -7.0518,
    labLongitude: 110.4402,
    radiusMeters: 75,
    maxAccuracyMeters: 50,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    policySnapshot: makePolicy(),
    createdAt: isoNow,
    updatedAt: isoNow,
  });

  batch.set(p9Root.collection('attendance').doc(demoAttId), {
    id: demoAttId,
    sessionId: sessionBillDemoId,
    courseId,
    labId: labAId,
    studentUid: praktikanUser.uid,
    studentId: '24060123120099',
    studentName: praktikanUser.displayName,
    studentEmail: praktikanUser.email,
    attendanceStatus: 'present',
    punctualityStatus: 'late',
    lateDurationSeconds: 300,
    fineBillId: demoBillId,
    attendanceTime: `${formatWibClock(billStartMs + 15 * 60 * 1000)}:00 WIB`,
    distanceMeters: 12,
    accuracyMeters: 15,
    createdAt: isoNow,
  });

  batch.set(p9Root.collection('bills').doc(demoBillId), {
    id: demoBillId,
    studentUid: praktikanUser.uid,
    studentName: praktikanUser.displayName,
    studentEmail: praktikanUser.email,
    studentNim: '24060123120099',
    sessionId: sessionBillDemoId,
    attendanceId: demoAttId,
    courseId,
    labId: labAId,
    practicumName: 'Demo C — Pembayaran Denda Midtrans Sandbox',
    labName: 'Lab PPK A (Contoh Demo)',
    sessionDate: formatWibDate(billStartMs),
    lateDurationSeconds: 300,
    gracePeriodMinutes: 10,
    amount: 5000,
    status: 'unpaid',
    activeOrderId: null,
    paidAt: null,
    paidOrderId: null,
    createdAt: isoNow,
    updatedAt: isoNow,
  });

  batch.set(p9Root.collection('notifications').doc(demoNotifId), {
    id: demoNotifId,
    recipientUid: praktikanUser.uid,
    type: 'bill_created',
    title: 'Tagihan Denda Keterlambatan Terbentuk',
    message: 'Presensi terlambat pada Demo C — Pembayaran Denda Midtrans Sandbox. Tagihan Rp5.000 (contoh demo).',
    billId: demoBillId,
    paymentId: null,
    isRead: false,
    readAt: null,
    createdAt: isoNow,
  });

  await batch.commit();

  console.log('[seed-p9-emulator] Seed Emulator Pertemuan-9 selesai.');
  console.log('  Aslab     :', aslabUser.email);
  console.log('  Asprak    :', asprakUser.email);
  console.log('  Praktikan :', praktikanUser.email);
  console.log('  Demo Bill :', demoBillId, '(Rp5.000, unpaid)');
}

seed().catch((err) => {
  console.error('[seed-p9-emulator] Gagal:', err);
  process.exit(1);
});
