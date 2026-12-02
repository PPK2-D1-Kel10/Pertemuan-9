/**
 * Seed data Pertemuan-9 KHUSUS Firebase Cloud (zerovaapp) menggunakan Firebase Admin SDK.
 * - Hanya menulis ke namespace /pertemuan9Data/app (TIDAK menyentuh /mahasiswa, /users, /sprint2Data/app, /pertemuan8Data/app).
 * - Tidak mengubah password akun Cloud yang sudah ada.
 * - Membutuhkan GOOGLE_APPLICATION_CREDENTIALS, FIREBASE_SERVICE_ACCOUNT_JSON, atau ADC yang sah.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  ROOT_DIR,
  isEmulatorMode,
  requireFirebaseAdmin,
  p9Doc,
} = require('./modules/firebaseAdminBackend.cjs');

if (isEmulatorMode()) {
  console.error('[seed-p9-cloud] DITOLAK: FIRESTORE_EMULATOR_HOST aktif. Gunakan scripts/seed-p9-emulator.cjs untuk Emulator.');
  process.exit(1);
}

function formatWibClock(ms) {
  const d = new Date(ms + 7 * 60 * 60 * 1000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function formatWibDate(ms) {
  return new Date(ms + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function ensureCloudUser(auth, { email, password, displayName }) {
  try {
    return await auth.getUserByEmail(email);
  } catch {
    if (!password || password.length < 8) {
      throw new Error(
        `Akun ${email} belum ada di Firebase Auth Cloud dan password awal tidak tersedia di env (P9_CLOUD_ASLAB_PASSWORD / .demo-credentials.local).`
      );
    }
    return auth.createUser({ email, password, displayName });
  }
}

async function seedCloud() {
  const { auth, db, mode, projectId } = requireFirebaseAdmin();
  console.log(`[seed-p9-cloud] Terhubung ke Firebase Cloud (${projectId}) via ${mode}.`);

  const credsPath = path.join(ROOT_DIR, '.demo-credentials.local');
  const localCreds = fs.existsSync(credsPath) ? JSON.parse(fs.readFileSync(credsPath, 'utf8')) : {};

  const aslabEmail = (process.env.P9_CLOUD_ASLAB_EMAIL || 'aslab.demo@praktiku.undip.ac.id').trim().toLowerCase();
  const asprakEmail = (
    process.env.P9_CLOUD_ASPRAK_EMAIL ||
    localCreds?.asisten?.email ||
    'asisten.demo@praktiku.undip.ac.id'
  )
    .trim()
    .toLowerCase();
  const praktikanEmail = (
    process.env.P9_CLOUD_PRAKTIKAN_EMAIL ||
    localCreds?.praktikan?.email ||
    'praktikan.demo@praktiku.undip.ac.id'
  )
    .trim()
    .toLowerCase();

  const aslabUser = await ensureCloudUser(auth, {
    email: aslabEmail,
    password: process.env.P9_CLOUD_ASLAB_PASSWORD || localCreds?.aslab?.password || '',
    displayName: 'Aslab Demo PPK',
  });
  const asprakUser = await ensureCloudUser(auth, {
    email: asprakEmail,
    password: process.env.P9_CLOUD_ASPRAK_PASSWORD || localCreds?.asisten?.password || '',
    displayName: 'Asprak Demo PPK',
  });
  const praktikanUser = await ensureCloudUser(auth, {
    email: praktikanEmail,
    password: process.env.P9_CLOUD_PRAKTIKAN_PASSWORD || localCreds?.praktikan?.password || '',
    displayName: 'Praktikan Demo PPK',
  });

  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  const todayWib = formatWibDate(now);
  const batch = db.batch();

  batch.set(
    p9Doc(db, 'users', aslabUser.uid),
    { uid: aslabUser.uid, email: aslabEmail, name: 'Aslab Demo PPK', role: 'aslab', nim: '', updatedAt: isoNow },
    { merge: true }
  );
  batch.set(
    p9Doc(db, 'users', asprakUser.uid),
    { uid: asprakUser.uid, email: asprakEmail, name: 'Asprak Demo PPK', role: 'asprak', nim: '', updatedAt: isoNow },
    { merge: true }
  );
  batch.set(
    p9Doc(db, 'users', praktikanUser.uid),
    {
      uid: praktikanUser.uid,
      email: praktikanEmail,
      name: 'Praktikan Demo PPK',
      role: 'praktikan',
      nim: '24060123120099',
      updatedAt: isoNow,
    },
    { merge: true }
  );

  const courseId = 'course_ppk_s4_cloud';
  const courseName = 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)';
  batch.set(
    p9Doc(db, 'courses', courseId),
    {
      id: courseId,
      code: 'PPK-S4',
      name: courseName,
      semester: 'Ganjil 2026/2027',
      aslabUid: aslabUser.uid,
      aslabName: 'Aslab Demo PPK',
      isActive: true,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    { merge: true }
  );

  const labAId = 'lab_ppk_cloud_a';
  const labBId = 'lab_ppk_cloud_b';
  batch.set(
    p9Doc(db, 'laboratories', labAId),
    {
      id: labAId,
      labCode: 'LAB-PPK-A',
      courseId,
      courseName,
      name: 'Lab Komputer A FSM',
      locationName: 'Lab A (Kalibrasi via Gunakan Lokasi Saya)',
      latitude: -6.2,
      longitude: 106.8,
      radiusMeters: 100,
      maxAccuracyMeters: 75,
      gracePeriodMinutes: 10,
      lateFineAmount: 5000,
      aslabUid: aslabUser.uid,
      isActive: true,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    { merge: true }
  );
  batch.set(
    p9Doc(db, 'laboratories', labBId),
    {
      id: labBId,
      labCode: 'LAB-PPK-B',
      courseId,
      courseName,
      name: 'Lab Komputer B FSM',
      locationName: 'Lab B (Kalibrasi via Gunakan Lokasi Saya)',
      latitude: -6.2005,
      longitude: 106.8005,
      radiusMeters: 100,
      maxAccuracyMeters: 75,
      gracePeriodMinutes: 10,
      lateFineAmount: 5000,
      aslabUid: aslabUser.uid,
      isActive: true,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    { merge: true }
  );

  for (const m of [
    { labId: labAId, labName: 'Lab Komputer A FSM', u: asprakUser, email: asprakEmail, role: 'asprak', nim: '' },
    { labId: labBId, labName: 'Lab Komputer B FSM', u: asprakUser, email: asprakEmail, role: 'asprak', nim: '' },
    { labId: labAId, labName: 'Lab Komputer A FSM', u: praktikanUser, email: praktikanEmail, role: 'praktikan', nim: '24060123120099' },
  ]) {
    const mid = `${m.labId}_${m.u.uid}`;
    batch.set(
      p9Doc(db, 'labMemberships', mid),
      {
        id: mid,
        labId: m.labId,
        labName: m.labName,
        courseId,
        courseName,
        userUid: m.u.uid,
        userName: m.u.displayName || m.email,
        userEmail: m.email,
        nim: m.nim,
        role: m.role,
        status: 'active',
        assignedBy: aslabUser.uid,
        assignedAt: isoNow,
        updatedAt: isoNow,
      },
      { merge: true }
    );
  }

  // 1 Tagihan Cadangan Rp5.000 Unpaid + Notifikasi untuk uji Midtrans Sandbox Cloud
  const demoSessionId = 'sess_cloud_demo_fine_01';
  const demoBillId = `bill_${demoSessionId}_${praktikanUser.uid}`;
  batch.set(
    p9Doc(db, 'sessions', demoSessionId),
    {
      id: demoSessionId,
      classId: labAId,
      className: 'Lab Komputer A FSM',
      practicumName: 'Demo Cloud — Sesi Keterlambatan & Pembayaran Midtrans',
      courseId,
      labId: labAId,
      labName: 'Lab Komputer A FSM',
      locationName: 'Lab A (Kalibrasi via Gunakan Lokasi Saya)',
      assistantUid: asprakUser.uid,
      assistantName: 'Asprak Demo PPK',
      date: todayWib,
      startTime: formatWibClock(now - 30 * 60 * 1000),
      endTime: formatWibClock(now + 60 * 60 * 1000),
      scheduledStartAt: new Date(now - 30 * 60 * 1000).toISOString(),
      status: 'open',
      labLatitude: -6.2,
      labLongitude: 106.8,
      radiusMeters: 100,
      maxAccuracyMeters: 75,
      gracePeriodMinutes: 10,
      lateFineAmount: 5000,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    { merge: true }
  );

  batch.set(
    p9Doc(db, 'bills', demoBillId),
    {
      id: demoBillId,
      studentUid: praktikanUser.uid,
      studentName: 'Praktikan Demo PPK',
      studentEmail: praktikanEmail,
      studentNim: '24060123120099',
      sessionId: demoSessionId,
      attendanceId: `${demoSessionId}_${praktikanUser.uid}`,
      courseId,
      labId: labAId,
      practicumName: 'Demo Cloud — Sesi Keterlambatan & Pembayaran Midtrans',
      labName: 'Lab Komputer A FSM',
      sessionDate: todayWib,
      lateDurationSeconds: 240,
      gracePeriodMinutes: 10,
      amount: 5000,
      status: 'unpaid',
      activeOrderId: null,
      paidAt: null,
      paidOrderId: null,
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    { merge: true }
  );

  batch.set(
    p9Doc(db, 'notifications', `notif_bill_${demoBillId}`),
    {
      id: `notif_bill_${demoBillId}`,
      recipientUid: praktikanUser.uid,
      type: 'bill_created',
      title: 'Tagihan Denda Keterlambatan (DEMO Cloud)',
      message: 'Tagihan denda Rp5.000 (contoh demo) siap dibayar via Midtrans Sandbox.',
      billId: demoBillId,
      paymentId: null,
      isRead: false,
      readAt: null,
      createdAt: isoNow,
    },
    { merge: true }
  );

  await batch.commit();
  console.log('[seed-p9-cloud] Seed Cloud /pertemuan9Data/app SELESAI (namespace lama tidak tersentuh).');
  console.log('  Aslab     :', aslabEmail);
  console.log('  Asprak    :', asprakEmail);
  console.log('  Praktikan :', praktikanEmail);
  console.log('  Demo Bill :', demoBillId);
}

seedCloud().catch((err) => {
  console.error('[seed-p9-cloud] Gagal:', err.message || err);
  process.exit(1);
});
