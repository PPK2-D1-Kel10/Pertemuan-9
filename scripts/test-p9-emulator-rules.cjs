const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, deleteApp } = require('firebase/app');
const {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
} = require('firebase/auth');
const {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  updateDoc,
  getDoc,
  deleteDoc,
} = require('firebase/firestore');

const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnv(path.join(ROOT_DIR, '.env'));

const AUTH_EMU = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS_EMU = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const PROJECT_ID = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'zerovaapp';
const API_KEY = process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'demo-api-key';

const [authHost, authPortStr] = AUTH_EMU.split(':');
const [fsHost, fsPortStr] = FS_EMU.split(':');

async function seedOwnerDoc(docPath, fields) {
  const url = `http://${FS_EMU}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${docPath}`;
  const resp = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields }),
  });
  if (!resp.ok) {
    throw new Error(`Owner seed failed ${docPath}: ${resp.status} ${await resp.text()}`);
  }
}

async function expectDenied(promise, label) {
  let denied = false;
  try {
    await promise;
  } catch (err) {
    const msg = String(err?.code || err?.message || '');
    if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED')) {
      denied = true;
    } else {
      throw new Error(`${label} gagal bukan karena permission-denied: ${msg}`);
    }
  }
  assert.equal(denied, true, `${label} seharusnya ditolak Firestore Security Rules`);
}

function makeClient(name) {
  const app = initializeApp(
    { apiKey: API_KEY, authDomain: `${PROJECT_ID}.firebaseapp.com`, projectId: PROJECT_ID },
    name
  );
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${authHost}:${Number(authPortStr)}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, fsHost, Number(fsPortStr));
  return { app, auth, db };
}

async function ensureAuthUser(auth, email, password) {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    return cred.user;
  } catch {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return cred.user;
  }
}

async function run() {
  console.log('=== EMULATOR SECURITY RULES TEST PERTEMUAN-9 (3 ROLE & ISOLASI NAMESPACE) ===\n');

  const aslab1 = makeClient('p9-aslab1');
  const aslab2 = makeClient('p9-aslab2');
  const asprak = makeClient('p9-asprak');
  const praktikan1 = makeClient('p9-prak1');
  const praktikan2 = makeClient('p9-prak2');
  const publicReg = makeClient('p9-pubreg');

  const uAslab1 = await ensureAuthUser(aslab1.auth, 'aslab1.p9@test.ac.id', 'TestPass123!');
  const uAslab2 = await ensureAuthUser(aslab2.auth, 'aslab2.p9@test.ac.id', 'TestPass123!');
  const uAsprak = await ensureAuthUser(asprak.auth, 'asprak.p9@test.ac.id', 'TestPass123!');
  const uPrak1 = await ensureAuthUser(praktikan1.auth, 'prak1.p9@test.ac.id', 'TestPass123!');
  const uPrak2 = await ensureAuthUser(praktikan2.auth, 'prak2.p9@test.ac.id', 'TestPass123!');
  const uPub = await ensureAuthUser(publicReg.auth, 'public.p9@test.ac.id', 'TestPass123!');

  await seedOwnerDoc(`pertemuan9Data/app/users/${uAslab1.uid}`, {
    uid: { stringValue: uAslab1.uid },
    role: { stringValue: 'aslab' },
    name: { stringValue: 'Aslab 1' },
    email: { stringValue: 'aslab1.p9@test.ac.id' },
  });
  await seedOwnerDoc(`pertemuan9Data/app/users/${uAslab2.uid}`, {
    uid: { stringValue: uAslab2.uid },
    role: { stringValue: 'aslab' },
    name: { stringValue: 'Aslab 2' },
    email: { stringValue: 'aslab2.p9@test.ac.id' },
  });
  await seedOwnerDoc(`pertemuan9Data/app/users/${uAsprak.uid}`, {
    uid: { stringValue: uAsprak.uid },
    role: { stringValue: 'asprak' },
    name: { stringValue: 'Asprak 1' },
    email: { stringValue: 'asprak.p9@test.ac.id' },
  });
  await seedOwnerDoc(`pertemuan9Data/app/users/${uPrak1.uid}`, {
    uid: { stringValue: uPrak1.uid },
    role: { stringValue: 'praktikan' },
    name: { stringValue: 'Praktikan 1' },
    email: { stringValue: 'prak1.p9@test.ac.id' },
  });
  await seedOwnerDoc(`pertemuan9Data/app/users/${uPrak2.uid}`, {
    uid: { stringValue: uPrak2.uid },
    role: { stringValue: 'praktikan' },
    name: { stringValue: 'Praktikan 2' },
    email: { stringValue: 'prak2.p9@test.ac.id' },
  });

  // Seed legacy & P7/P8 docs to prove zero regression
  await seedOwnerDoc('mahasiswa/mhs-p9-check', { nama: { stringValue: 'Legacy' } });
  await seedOwnerDoc('sprint2Data/app/sessions/s2-p9-check', { status: { stringValue: 'open' } });
  await seedOwnerDoc('pertemuan8Data/app/sessions/p8-p9-check', { status: { stringValue: 'open' } });

  const results = [];
  async function check(id, name, fn) {
    try {
      await fn();
      results.push({ id, status: 'PASS' });
      console.log(`[PASS] ${id}: ${name}`);
    } catch (err) {
      results.push({ id, status: 'FAIL', error: err.message });
      console.error(`[FAIL] ${id}: ${name} -> ${err.message}`);
    }
  }

  await check('P9-R01', 'Registrasi publik dilarang memberikan role aslab atau asprak (hanya praktikan)', async () => {
    await expectDenied(
      setDoc(doc(publicReg.db, 'pertemuan9Data/app/users', uPub.uid), {
        uid: uPub.uid,
        role: 'aslab',
        name: 'Fake Aslab',
        email: 'public.p9@test.ac.id',
      }),
      'Public register as aslab'
    );
    await expectDenied(
      setDoc(doc(publicReg.db, 'pertemuan9Data/app/users', uPub.uid), {
        uid: uPub.uid,
        role: 'asprak',
        name: 'Fake Asprak',
        email: 'public.p9@test.ac.id',
      }),
      'Public register as asprak'
    );
    await setDoc(doc(publicReg.db, 'pertemuan9Data/app/users', uPub.uid), {
      uid: uPub.uid,
      role: 'praktikan',
      name: 'Valid Public Praktikan',
      email: 'public.p9@test.ac.id',
    });
    await expectDenied(
      updateDoc(doc(publicReg.db, 'pertemuan9Data/app/users', uPub.uid), { role: 'aslab' }),
      'Praktikan self escalate to aslab'
    );
  });

  await check('P9-R02', 'Aslab 1 mengelola mata kuliah & lab miliknya; Aslab 2 dan Asprak diblokir mengubah lab tersebut', async () => {
    await setDoc(doc(aslab1.db, 'pertemuan9Data/app/courses', 'crs-1'), {
      code: 'PPK',
      name: 'Pemrograman Perangkat Khusus',
      aslabUid: uAslab1.uid,
      isActive: true,
    });
    await setDoc(doc(aslab1.db, 'pertemuan9Data/app/laboratories', 'lab-1'), {
      labCode: 'LAB1',
      courseId: 'crs-1',
      name: 'Lab RPL',
      locationName: 'Gedung E Lt. 2',
      latitude: -6.2,
      longitude: 106.8,
      radiusMeters: 100,
      maxAccuracyMeters: 50,
      gracePeriodMinutes: 10,
      lateFineAmount: 5000,
      isActive: true,
      aslabUid: uAslab1.uid,
    });

    await expectDenied(
      updateDoc(doc(aslab2.db, 'pertemuan9Data/app/laboratories', 'lab-1'), { lateFineAmount: 99000 }),
      'Aslab 2 edit lab Aslab 1'
    );
    await expectDenied(
      updateDoc(doc(asprak.db, 'pertemuan9Data/app/laboratories', 'lab-1'), { radiusMeters: 500 }),
      'Asprak edit konfigurasi lab'
    );
    await expectDenied(
      setDoc(doc(asprak.db, 'pertemuan9Data/app/labMemberships', `lab-1_${uPrak1.uid}`), {
        labId: 'lab-1',
        userUid: uPrak1.uid,
        role: 'praktikan',
        status: 'active',
      }),
      'Asprak ubah distribusi praktikan'
    );
  });

  await check('P9-R03', 'Client (Praktikan & Asprak) diblokir menulis presensi, tagihan, pembayaran, atau auditLogs langsung', async () => {
    await seedOwnerDoc(`pertemuan9Data/app/bills/bill_s1_${uPrak1.uid}`, {
      studentUid: { stringValue: uPrak1.uid },
      labId: { stringValue: 'lab-1' },
      amount: { integerValue: '5000' },
      status: { stringValue: 'unpaid' },
    });
    await seedOwnerDoc('pertemuan9Data/app/payments/PK9-ORDER-1', {
      studentUid: { stringValue: uPrak1.uid },
      labId: { stringValue: 'lab-1' },
      amount: { integerValue: '5000' },
      status: { stringValue: 'pending' },
    });

    await expectDenied(
      setDoc(doc(praktikan1.db, 'pertemuan9Data/app/attendance', `s1_${uPrak1.uid}`), {
        studentUid: uPrak1.uid,
        status: 'hadir',
      }),
      'Direct attendance write'
    );
    await expectDenied(
      updateDoc(doc(praktikan1.db, 'pertemuan9Data/app/bills', `bill_s1_${uPrak1.uid}`), {
        status: 'paid',
        amount: 0,
      }),
      'Praktikan mark bill paid'
    );
    await expectDenied(
      updateDoc(doc(asprak.db, 'pertemuan9Data/app/payments', 'PK9-ORDER-1'), { status: 'success' }),
      'Asprak mark payment success'
    );
    await expectDenied(
      getDoc(doc(praktikan2.db, 'pertemuan9Data/app/bills', `bill_s1_${uPrak1.uid}`)),
      'Praktikan 2 baca tagihan Praktikan 1'
    );
    await expectDenied(
      getDoc(doc(aslab2.db, 'pertemuan9Data/app/bills', `bill_s1_${uPrak1.uid}`)),
      'Aslab 2 baca tagihan lab milik Aslab 1'
    );

    // Praktikan 1 & Aslab 1 BOLEH membaca tagihan miliknya / labnya
    const ownBill = await getDoc(doc(praktikan1.db, 'pertemuan9Data/app/bills', `bill_s1_${uPrak1.uid}`));
    assert.equal(ownBill.exists(), true);
    const aslabBill = await getDoc(doc(aslab1.db, 'pertemuan9Data/app/bills', `bill_s1_${uPrak1.uid}`));
    assert.equal(aslabBill.exists(), true);
  });

  await check('P9-R04', 'Notifikasi hanya dapat dibaca & ditandai isRead oleh penerima; auditLogs tidak dapat dihapus', async () => {
    await seedOwnerDoc('pertemuan9Data/app/notifications/notif-1', {
      recipientUid: { stringValue: uPrak1.uid },
      type: { stringValue: 'bill_created' },
      title: { stringValue: 'Tagihan' },
      isRead: { booleanValue: false },
    });
    await seedOwnerDoc('pertemuan9Data/app/auditLogs/audit-1', {
      actorUid: { stringValue: uAslab1.uid },
      action: { stringValue: 'test' },
    });

    await updateDoc(doc(praktikan1.db, 'pertemuan9Data/app/notifications', 'notif-1'), {
      isRead: true,
      readAt: new Date().toISOString(),
    });
    await expectDenied(
      getDoc(doc(praktikan2.db, 'pertemuan9Data/app/notifications', 'notif-1')),
      'Praktikan 2 baca notifikasi Praktikan 1'
    );
    await expectDenied(
      deleteDoc(doc(aslab1.db, 'pertemuan9Data/app/auditLogs', 'audit-1')),
      'Aslab hapus auditLog'
    );
  });

  await check('P9-R05', 'Namespace lama (/mahasiswa, /sprint2Data/app, /pertemuan8Data/app) tetap utuh', async () => {
    const m = await getDoc(doc(praktikan1.db, 'mahasiswa', 'mhs-p9-check'));
    const s2 = await getDoc(doc(praktikan1.db, 'sprint2Data/app/sessions', 's2-p9-check'));
    const p8 = await getDoc(doc(praktikan1.db, 'pertemuan8Data/app/sessions', 'p8-p9-check'));
    assert.equal(m.exists(), true);
    assert.equal(s2.exists(), true);
    assert.equal(p8.exists(), true);
  });

  await check('P9-R06', 'deviceTokens & notificationOutbox diblokir untuk tulis klien & terisolasi antar UID', async () => {
    await seedOwnerDoc('pertemuan9Data/app/deviceTokens/tok-prak1', {
      uid: { stringValue: uPrak1.uid },
      token: { stringValue: 'fcm-token-demo-1234567890' },
      platform: { stringValue: 'web' },
      active: { booleanValue: true },
    });
    await seedOwnerDoc('pertemuan9Data/app/notificationOutbox/outbox-1', {
      recipientUid: { stringValue: uPrak1.uid },
      status: { stringValue: 'accepted_by_fcm' },
    });

    // Praktikan 1 boleh baca token miliknya sendiri, tapi TIDAK boleh menulis/mengubahnya langsung dari klien
    const ownTok = await getDoc(doc(praktikan1.db, 'pertemuan9Data/app/deviceTokens', 'tok-prak1'));
    assert.equal(ownTok.exists(), true);

    await expectDenied(
      setDoc(doc(praktikan1.db, 'pertemuan9Data/app/deviceTokens', 'tok-client-write'), {
        uid: uPrak1.uid,
        token: 'fake-client-write',
        active: true,
      }),
      'Client direct write to deviceTokens'
    );
    await expectDenied(
      getDoc(doc(praktikan2.db, 'pertemuan9Data/app/deviceTokens', 'tok-prak1')),
      'Praktikan 2 baca deviceToken Praktikan 1'
    );
    await expectDenied(
      getDoc(doc(praktikan1.db, 'pertemuan9Data/app/notificationOutbox', 'outbox-1')),
      'Client baca notificationOutbox'
    );
    await expectDenied(
      setDoc(doc(aslab1.db, 'pertemuan9Data/app/notificationOutbox', 'outbox-fake'), {
        status: 'sent',
      }),
      'Aslab tulis notificationOutbox langsung'
    );
  });

  await Promise.all([
    deleteApp(aslab1.app),
    deleteApp(aslab2.app),
    deleteApp(asprak.app),
    deleteApp(praktikan1.app),
    deleteApp(praktikan2.app),
    deleteApp(publicReg.app),
  ]);

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nRingkasan Emulator Rules P9: ${passed} PASS, ${failed} FAIL (Total ${results.length})`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal test-p9-emulator-rules error:', err);
  process.exit(1);
});
