/**
 * Seed data demo Pertemuan-9 KHUSUS Firebase Emulator (Auth + Firestore).
 * Script ini menolak berjalan jika FIRESTORE_EMULATOR_HOST atau FIREBASE_AUTH_EMULATOR_HOST
 * tidak diset, sehingga TIDAK PERNAH menyentuh project Cloud zerovaapp.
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
    const existing = await auth.getUserByEmail(email);
    return existing;
  } catch {
    return auth.createUser({ email, password, displayName });
  }
}

async function seed() {
  const now = Date.now();
  const isoNow = new Date(now).toISOString();

  // Password khusus emulator lokal — BUKAN kredensial Cloud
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

  // Course & 2 Laboratories (contoh demo — bukan kebijakan resmi kampus)
  const courseId = 'course_ppk_s4';
  batch.set(p9Root.collection('courses').doc(courseId), {
    id: courseId,
    code: 'PPK-S4',
    name: 'Praktikum Pengembangan Perangkat Lunak (Demo)',
    ownerAslabId: aslabUser.uid,
    createdAt: isoNow,
    updatedAt: isoNow,
  });

  const labAId = 'lab_ppk_a';
  const labBId = 'lab_ppk_b';
  batch.set(p9Root.collection('laboratories').doc(labAId), {
    id: labAId,
    labCode: 'LAB-PPK-A',
    courseId,
    courseName: 'Praktikum Pengembangan Perangkat Lunak (Demo)',
    name: 'Lab PPK A (Contoh Demo)',
    locationName: 'Ruang Lab Contoh A (Sesuaikan via Lokasi Saya)',
    latitude: -7.0518,
    longitude: 110.4402,
    radiusMeters: 75,
    maxAccuracyMeters: 50,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    ownerAslabId: aslabUser.uid,
    isActive: true,
    createdAt: isoNow,
    updatedAt: isoNow,
  });
  batch.set(p9Root.collection('laboratories').doc(labBId), {
    id: labBId,
    labCode: 'LAB-PPK-B',
    courseId,
    courseName: 'Praktikum Pengembangan Perangkat Lunak (Demo)',
    name: 'Lab PPK B (Contoh Demo)',
    locationName: 'Ruang Lab Contoh B (Sesuaikan via Lokasi Saya)',
    latitude: -7.0522,
    longitude: 110.4408,
    radiusMeters: 75,
    maxAccuracyMeters: 50,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    ownerAslabId: aslabUser.uid,
    isActive: true,
    createdAt: isoNow,
    updatedAt: isoNow,
  });

  // Memberships
  batch.set(p9Root.collection('labMemberships').doc(`${labAId}__${asprakUser.uid}`), {
    id: `${labAId}__${asprakUser.uid}`,
    labId: labAId,
    courseId,
    userId: asprakUser.uid,
    email: asprakUser.email,
    name: asprakUser.displayName,
    roleInLab: 'asprak',
    status: 'active',
    assignedByAslabId: aslabUser.uid,
    createdAt: isoNow,
    updatedAt: isoNow,
  });
  batch.set(p9Root.collection('labMemberships').doc(`${labAId}__${praktikanUser.uid}`), {
    id: `${labAId}__${praktikanUser.uid}`,
    labId: labAId,
    courseId,
    userId: praktikanUser.uid,
    email: praktikanUser.email,
    name: praktikanUser.displayName,
    nim: '24060123120099',
    roleInLab: 'praktikan',
    status: 'active',
    assignedByAslabId: aslabUser.uid,
    createdAt: isoNow,
    updatedAt: isoNow,
  });

  // Demo Session A (Tepat Waktu: dimulai sekarang, grace 10 menit -> deadline +10 menit)
  const sessionOnTimeId = 'sess_demo_ontime';
  const onTimeStart = new Date(now).toISOString();
  const onTimeEnd = new Date(now + 90 * 60 * 1000).toISOString();
  batch.set(p9Root.collection('sessions').doc(sessionOnTimeId), {
    id: sessionOnTimeId,
    courseId,
    courseName: 'Praktikum Pengembangan Perangkat Lunak (Demo)',
    labId: labAId,
    labName: 'Lab PPK A (Contoh Demo)',
    title: 'Demo A — Sesi Tepat Waktu (Tanpa Denda)',
    meetingNumber: 1,
    date: onTimeStart.slice(0, 10),
    scheduledStartAt: onTimeStart,
    scheduledEndAt: onTimeEnd,
    status: 'open',
    openedBy: asprakUser.uid,
    openedAt: isoNow,
    policySnapshot: {
      locationName: 'Ruang Lab Contoh A (Sesuaikan via Lokasi Saya)',
      latitude: -7.0518,
      longitude: 110.4402,
      radiusMeters: 75,
      maxAccuracyMeters: 50,
      gracePeriodMinutes: 10,
      lateFineAmount: 5000,
    },
    createdAt: isoNow,
  });

  // Demo Session B (Terlambat Realistis: scheduledStartAt 15 menit lalu, grace 10 menit -> sudah lewat batas!)
  const sessionLateId = 'sess_demo_late';
  const lateStart = new Date(now - 15 * 60 * 1000).toISOString();
  const lateEnd = new Date(now + 75 * 60 * 1000).toISOString();
  batch.set(p9Root.collection('sessions').doc(sessionLateId), {
    id: sessionLateId,
    courseId,
    courseName: 'Praktikum Pengembangan Perangkat Lunak (Demo)',
    labId: labAId,
    labName: 'Lab PPK A (Contoh Demo)',
    title: 'Demo B — Sesi Terlambat (Otomatis Tagihan Denda Rp5.000)',
    meetingNumber: 2,
    date: lateStart.slice(0, 10),
    scheduledStartAt: lateStart,
    scheduledEndAt: lateEnd,
    status: 'open',
    openedBy: asprakUser.uid,
    openedAt: isoNow,
    policySnapshot: {
      locationName: 'Ruang Lab Contoh A (Sesuaikan via Lokasi Saya)',
      latitude: -7.0518,
      longitude: 110.4402,
      radiusMeters: 75,
      maxAccuracyMeters: 50,
      gracePeriodMinutes: 10,
      lateFineAmount: 5000,
    },
    createdAt: isoNow,
  });

  await batch.commit();

  console.log('[seed-p9-emulator] Seed Emulator Pertemuan-9 selesai.');
  console.log('  Aslab     :', aslabUser.email);
  console.log('  Asprak    :', asprakUser.email);
  console.log('  Praktikan :', praktikanUser.email);
  console.log('  Sesi Open :', sessionOnTimeId, '&', sessionLateId);
}

seed().catch((err) => {
  console.error('[seed-p9-emulator] Gagal:', err);
  process.exit(1);
});
