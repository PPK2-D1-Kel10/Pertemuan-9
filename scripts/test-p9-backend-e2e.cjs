process.env.P9_ALLOW_TEST_CLOCK = '1';
process.env.P9_BACKEND_PORT = '3013';
process.env.MIDTRANS_ENV = 'sandbox';

const assert = require('node:assert/strict');
const {
  getFirebaseAdminState,
  p9Doc,
  p9Col,
} = require('./modules/firebaseAdminBackend.cjs');
const {
  computeMidtransSignature,
  setMidtransMockTransportForTest,
} = require('./modules/midtransPaymentService.cjs');
const { createP9Server } = require('./p9-backend-server.cjs');

const AUTH_EMU = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const API_KEY = process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'demo-api-key';
const BASE_URL = 'http://127.0.0.1:3013';
const MOCK_SERVER_KEY = 'SB-Mid-server-UNITTEST-MOCK-KEY';

// Isolated payment gateway mock (for testing without real Midtrans Sandbox credentials)
const mockOrderStatuses = new Map();
setMidtransMockTransportForTest({
  serverKey: MOCK_SERVER_KEY,
  async createSnap({ orderId, grossAmount }) {
    mockOrderStatuses.set(orderId, {
      order_id: orderId,
      status_code: '201',
      gross_amount: `${grossAmount}.00`,
      transaction_status: 'pending',
      fraud_status: 'accept',
      payment_type: 'qris',
      transaction_id: `tx_${orderId}`,
    });
    return {
      snapToken: `snap_tok_${orderId}`,
      redirectUrl: `https://app.sandbox.midtrans.com/snap/v4/redirection/snap_tok_${orderId}`,
    };
  },
  async getStatus(orderId) {
    return (
      mockOrderStatuses.get(orderId) || {
        order_id: orderId,
        status_code: '404',
        transaction_status: 'pending',
        notFoundYet: true,
      }
    );
  },
});

async function ensureAuthUser(email, password) {
  const signup = await fetch(
    `http://${AUTH_EMU}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  );
  const d1 = await signup.json().catch(() => ({}));
  if (signup.ok) return { uid: d1.localId, idToken: d1.idToken, email };

  const signin = await fetch(
    `http://${AUTH_EMU}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  );
  const d2 = await signin.json().catch(() => ({}));
  if (!signin.ok) throw new Error(`Auth emulator error for ${email}: ${JSON.stringify(d2)}`);
  return { uid: d2.localId, idToken: d2.idToken, email };
}

async function apiPost(endpoint, idToken, body, extraHeaders = {}) {
  const resp = await fetch(`${BASE_URL}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      Origin: 'http://localhost:8083',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}

async function apiGet(endpoint, idToken) {
  const resp = await fetch(`${BASE_URL}${endpoint}`, {
    method: 'GET',
    headers: {
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      Origin: 'http://localhost:8083',
    },
  });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}

async function run() {
  console.log('=== E2E BACKEND TEST PERTEMUAN-9 (BULK CSV, TRANSFER, DENDA, EXCUSED, MIDTRANS MOCK, WEBHOOK, NOTIF) ===\n');

  const server = createP9Server();
  await new Promise((resolve) => server.listen(3013, '127.0.0.1', resolve));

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

  try {
    const adminState = getFirebaseAdminState();
    assert.equal(adminState.ready, true, `Admin SDK harus siap di emulator: ${adminState.error}`);
    const db = adminState.db;

    const aslab = await ensureAuthUser('aslab.e2e@praktiku.test', 'TestPass123!');
    const asprak = await ensureAuthUser('asprak.e2e@praktiku.test', 'TestPass123!');
    const prakOnTime = await ensureAuthUser('prak.ontime@praktiku.test', 'TestPass123!');
    const prakLate = await ensureAuthUser('prak.late@praktiku.test', 'TestPass123!');
    const prakOther = await ensureAuthUser('prak.other@praktiku.test', 'TestPass123!');
    const prakLeave = await ensureAuthUser('prak.leave@praktiku.test', 'TestPass123!');

    const nowIso = new Date().toISOString();
    await p9Doc(db, 'users', aslab.uid).set({ uid: aslab.uid, name: 'Aslab E2E', email: aslab.email, role: 'aslab', createdAt: nowIso });
    await p9Doc(db, 'users', asprak.uid).set({ uid: asprak.uid, name: 'Asprak E2E', email: asprak.email, role: 'praktikan', createdAt: nowIso });
    for (const [label, u] of [
      ['Prak Tepat', prakOnTime],
      ['Prak Telat', prakLate],
      ['Prak Lain', prakOther],
      ['Prak Izin', prakLeave],
    ]) {
      await p9Doc(db, 'users', u.uid).set({
        uid: u.uid,
        name: label,
        email: u.email,
        nim: '24060122140001',
        role: 'praktikan',
        createdAt: nowIso,
      });
    }

    const courseId = 'crs-e2e-1';
    await p9Doc(db, 'courses', courseId).set({
      code: 'PPK',
      name: 'Praktikum PPK',
      aslabUid: aslab.uid,
      isActive: true,
      createdAt: nowIso,
    });

    const labLat = -6.200000;
    const labLon = 106.800000;
    const labAId = `lab_${courseId}_lab-a`;
    const labBId = `lab_${courseId}_lab-b`;

    await check('P9-E01', 'Health endpoint aktif & tidak membocorkan secret', async () => {
      const h = await apiGet('/health');
      assert.equal(h.status, 200);
      assert.equal(h.data.firebaseReady, true);
      assert.equal(h.data.midtransConnected, true);
      const raw = JSON.stringify(h.data);
      assert.ok(!raw.includes(MOCK_SERVER_KEY));
    });

    await check('P9-E02', 'Bulk Insert 1 (Laboratorium): buat 2 lab valid, tolak import ulang duplikat, blokir non-Aslab', async () => {
      const deniedAsprak = await apiPost('/api/aslab/bulk-import/laboratories', asprak.idToken, {
        courseId,
        rows: [{ lab_code: 'LAB-X', lab_name: 'X', location_name: 'R1', latitude: labLat, longitude: labLon, radius_meters: 100, grace_period_minutes: 10, late_fine_amount: 5000 }],
      });
      assert.equal(deniedAsprak.status, 403);

      const ok = await apiPost('/api/aslab/bulk-import/laboratories', aslab.idToken, {
        courseId,
        rows: [
          { lab_code: 'LAB-A', lab_name: 'Lab RPL A', location_name: 'Gedung E Lt. 2', latitude: labLat, longitude: labLon, radius_meters: 100, grace_period_minutes: 10, late_fine_amount: 5000 },
          { lab_code: 'LAB-B', lab_name: 'Lab Jarkom B', location_name: 'Gedung E Lt. 3', latitude: labLat, longitude: labLon, radius_meters: 100, grace_period_minutes: 10, late_fine_amount: 5000 },
        ],
      });
      assert.equal(ok.status, 201, JSON.stringify(ok.data));
      assert.equal(ok.data.importedCount, 2);

      // Re-import harus dilewati (anti duplikat)
      const reimport = await apiPost('/api/aslab/bulk-import/laboratories', aslab.idToken, {
        courseId,
        rows: [{ lab_code: 'LAB-A', lab_name: 'Lab RPL A', location_name: 'Gedung E Lt. 2', latitude: labLat, longitude: labLon, radius_meters: 100, grace_period_minutes: 10, late_fine_amount: 5000 }],
      });
      assert.equal(reimport.data.importedCount, 0);
      assert.equal(reimport.data.skippedCount, 1);
    });

    await check('P9-E03', 'Bulk Insert 2 (Praktikan) & Bulk Insert 3 (Asprak) terpisah + claim invitation aman', async () => {
      const bPrak = await apiPost('/api/aslab/bulk-import/praktikan', aslab.idToken, {
        labId: labAId,
        rows: [
          { nim: '24060122140001', nama: 'Prak Tepat', email: prakOnTime.email },
          { nim: '24060122140002', nama: 'Prak Telat', email: prakLate.email },
          { nim: '24060122140003', nama: 'Prak Izin', email: prakLeave.email },
          { nim: '24060122140099', nama: 'Prak Baru Undangan', email: 'invited.new@praktiku.test' },
        ],
      });
      assert.equal(bPrak.status, 201, JSON.stringify(bPrak.data));
      assert.equal(bPrak.data.linkedExistingCount, 3);
      assert.equal(bPrak.data.invitedCount, 1);

      const bAsprak = await apiPost('/api/aslab/bulk-import/asprak', aslab.idToken, {
        labId: labAId,
        rows: [{ nim: '24060121130001', nama: 'Asprak E2E', email: asprak.email }],
      });
      assert.equal(bAsprak.status, 201, JSON.stringify(bAsprak.data));
      assert.equal(bAsprak.data.linkedExistingCount, 1);

      // Registrasi user yang diundang lalu klaim invitation
      const newlyReg = await ensureAuthUser('invited.new@praktiku.test', 'NewUser123!');
      const claim = await apiPost('/api/auth/claim-invitations', newlyReg.idToken, {});
      assert.equal(claim.status, 200, JSON.stringify(claim.data));
      assert.equal(claim.data.claimedCount, 1);
    });

    // Buat sesi terjadwal 08:00 WIB dengan snapshot grace 10 menit & denda Rp5.000
    const sessionId = 'ses-e2e-grace-1';
    const startMs = Date.parse('2026-12-01T08:00:00+07:00');
    await p9Doc(db, 'sessions', sessionId).set({
      classId: labAId,
      className: 'Lab RPL A',
      practicumName: 'Modul 4 Midtrans',
      courseId,
      labId: labAId,
      assistantUid: asprak.uid,
      date: '2026-12-01',
      startTime: '08:00',
      endTime: '10:00',
      scheduledStartAt: '2026-12-01T08:00:00+07:00',
      status: 'open',
      policySnapshot: {
        labId: labAId,
        labName: 'Lab RPL A',
        labLatitude: labLat,
        labLongitude: labLon,
        radiusMeters: 100,
        maxAccuracyMeters: 50,
        gracePeriodMinutes: 10,
        lateFineAmount: 5000,
        capturedAt: nowIso,
      },
    });

    await check('P9-E04', 'Presensi tepat pada batas grace (08:10:00 WIB) -> on_time tanpa tagihan denda', async () => {
      const exactDeadlineMs = startMs + 10 * 60 * 1000; // 08:10:00.000 WIB
      const res = await apiPost(
        '/api/attendance/check-in',
        prakOnTime.idToken,
        { sessionId, latitude: labLat, longitude: labLon, accuracyMeters: 10, timestampMs: exactDeadlineMs },
        { 'x-test-now-ms': String(exactDeadlineMs) }
      );
      assert.equal(res.status, 201, JSON.stringify(res.data));
      assert.equal(res.data.punctualityStatus, 'on_time');
      assert.equal(res.data.bill, null);
      const billSnap = await p9Doc(db, 'bills', `bill_${sessionId}_${prakOnTime.uid}`).get();
      assert.equal(billSnap.exists, false);
    });

    let createdBillId = '';
    await check('P9-E05', 'Terlambat 1 detik (08:10:01 WIB) + request bersamaan -> tepat 1 presensi, 1 tagihan Rp5.000, 1 notifikasi', async () => {
      const late1SecMs = startMs + 10 * 60 * 1000 + 1000; // 08:10:01.000 WIB
      const [r1, r2] = await Promise.all([
        apiPost(
          '/api/attendance/check-in',
          prakLate.idToken,
          { sessionId, latitude: labLat, longitude: labLon, accuracyMeters: 10, timestampMs: late1SecMs },
          { 'x-test-now-ms': String(late1SecMs) }
        ),
        apiPost(
          '/api/attendance/check-in',
          prakLate.idToken,
          { sessionId, latitude: labLat, longitude: labLon, accuracyMeters: 10, timestampMs: late1SecMs },
          { 'x-test-now-ms': String(late1SecMs) }
        ),
      ]);
      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [201, 409]);

      const winner = r1.status === 201 ? r1.data : r2.data;
      assert.equal(winner.punctualityStatus, 'late');
      assert.equal(winner.lateDurationSeconds, 1);
      assert.equal(winner.bill.amount, 5000);
      assert.equal(winner.bill.status, 'unpaid');
      createdBillId = winner.bill.id;

      // Pastikan tepat 1 tagihan & 1 notifikasi tagihan baru
      const billsSnap = await p9Col(db, 'bills').where('studentUid', '==', prakLate.uid).get();
      assert.equal(billsSnap.size, 1);
      const notifSnap = await p9Doc(db, 'notifications', `notif_bill_${createdBillId}`).get();
      assert.equal(notifSnap.exists, true);
      assert.equal(notifSnap.data().type, 'bill_created');
    });

    await check('P9-E06', 'Izin disetujui -> excused_absence tanpa denda; konflik izin jika sudah presensi ditolak 409', async () => {
      const leaveOkId = `${sessionId}_${prakLeave.uid}`;
      await p9Doc(db, 'leaveRequests', leaveOkId).set({
        sessionId,
        classId: labAId,
        courseId,
        labId: labAId,
        studentUid: prakLeave.uid,
        studentName: 'Prak Izin',
        studentEmail: prakLeave.email,
        reason: 'Sakit demam',
        status: 'pending',
        submittedAt: nowIso,
      });

      const approved = await apiPost('/api/leaves/review', asprak.idToken, {
        leaveId: leaveOkId,
        decision: 'approved',
        reviewNotes: 'Disetujui dengan surat dokter',
      });
      assert.equal(approved.status, 200, JSON.stringify(approved.data));
      assert.equal(approved.data.attendanceStatus, 'excused_absence');
      assert.equal(approved.data.fineCreated, false);

      // Tidak boleh ada denda untuk excused_absence
      const noBill = await p9Doc(db, 'bills', `bill_${leaveOkId}`).get();
      assert.equal(noBill.exists, false);

      // Check-in setelah izin disetujui harus ditolak 409
      const blockedCheckIn = await apiPost(
        '/api/attendance/check-in',
        prakLeave.idToken,
        { sessionId, latitude: labLat, longitude: labLon, accuracyMeters: 10, timestampMs: startMs },
        { 'x-test-now-ms': String(startMs) }
      );
      assert.equal(blockedCheckIn.status, 409);

      // Konflik: persetujuan izin untuk prakLate (yang sudah presensi & punya tagihan) harus ditolak 409
      const conflictLeaveId = `${sessionId}_${prakLate.uid}`;
      await p9Doc(db, 'leaveRequests', conflictLeaveId).set({
        sessionId,
        classId: labAId,
        courseId,
        labId: labAId,
        studentUid: prakLate.uid,
        studentName: 'Prak Telat',
        studentEmail: prakLate.email,
        reason: 'Terlambat lalu mengajukan izin',
        status: 'pending',
        submittedAt: nowIso,
      });
      const conflictRes = await apiPost('/api/leaves/review', asprak.idToken, {
        leaveId: conflictLeaveId,
        decision: 'approved',
      });
      assert.equal(conflictRes.status, 409);
    });

    await check('P9-E07', 'Perpindahan Praktikan transaksional ke Lab B menjaga riwayat presensi & tagihan lama tetap utuh', async () => {
      const tr = await apiPost('/api/aslab/memberships/transfer', aslab.idToken, {
        action: 'transfer',
        userUid: prakLate.uid,
        fromLabId: labAId,
        toLabId: labBId,
        role: 'praktikan',
      });
      assert.equal(tr.status, 200, JSON.stringify(tr.data));

      const oldMem = await p9Doc(db, 'labMemberships', `${labAId}_${prakLate.uid}`).get();
      const newMem = await p9Doc(db, 'labMemberships', `${labBId}_${prakLate.uid}`).get();
      assert.equal(oldMem.data().status, 'transferred');
      assert.equal(newMem.data().status, 'active');

      // Tagihan dan presensi lama tetap ada!
      const oldBill = await p9Doc(db, 'bills', createdBillId).get();
      const oldAtt = await p9Doc(db, 'attendance', `${sessionId}_${prakLate.uid}`).get();
      assert.equal(oldBill.exists, true);
      assert.equal(oldAtt.exists, true);
    });

    let firstOrderId = '';
    await check('P9-E08', 'Midtrans Mock Create Snap idempotent, menolak manipulasi nominal (400) & tagihan orang lain (403)', async () => {
      const tamper = await apiPost('/api/payments/create', prakLate.idToken, {
        billId: createdBillId,
        amount: 100, // manipulasi nominal!
      });
      assert.equal(tamper.status, 400);

      const otherUser = await apiPost('/api/payments/create', prakOther.idToken, {
        billId: createdBillId,
      });
      assert.equal(otherUser.status, 403);

      const create1 = await apiPost('/api/payments/create', prakLate.idToken, { billId: createdBillId });
      assert.equal(create1.status, 201, JSON.stringify(create1.data));
      assert.equal(create1.data.payment.amount, 5000);
      assert.equal(create1.data.payment.status, 'pending');
      firstOrderId = create1.data.payment.orderId;

      // Panggilan kedua harus memakai ulang transaksi pending aktif (idempotent)
      const create2 = await apiPost('/api/payments/create', prakLate.idToken, { billId: createdBillId });
      assert.equal(create2.status, 200);
      assert.equal(create2.data.reused, true);
      assert.equal(create2.data.payment.orderId, firstOrderId);
    });

    await check('P9-E09', 'Webhook Midtrans: invalid signature ditolak (401), expire -> failed + retry -> settlement -> success + notif tanpa ubah presensi', async () => {
      // 1. Invalid signature -> 401
      const badSig = await apiPost('/api/payments/midtrans/webhook', null, {
        order_id: firstOrderId,
        status_code: '200',
        gross_amount: '5000.00',
        transaction_status: 'settlement',
        signature_key: 'invalid_signature_hash',
      });
      assert.equal(badSig.status, 401);

      // 2. Simulasikan transaksi pertama expire -> status failed + notif payment_failed
      mockOrderStatuses.set(firstOrderId, {
        order_id: firstOrderId,
        status_code: '202',
        gross_amount: '5000.00',
        transaction_status: 'expire',
        fraud_status: 'accept',
        payment_type: 'qris',
      });
      const expSig = computeMidtransSignature({
        orderId: firstOrderId,
        statusCode: '202',
        grossAmount: '5000.00',
        serverKey: MOCK_SERVER_KEY,
      });
      const expHook = await apiPost('/api/payments/midtrans/webhook', null, {
        order_id: firstOrderId,
        status_code: '202',
        gross_amount: '5000.00',
        transaction_status: 'expire',
        signature_key: expSig,
      });
      assert.equal(expHook.status, 200, JSON.stringify(expHook.data));
      assert.equal(expHook.data.status, 'failed');
      const failNotif = await p9Doc(db, 'notifications', `notif_pay_fail_${firstOrderId}`).get();
      assert.equal(failNotif.exists, true);

      // 3. Retry pembayaran -> orderId baru -> settlement verified via Get Status
      const retryCreate = await apiPost('/api/payments/create', prakLate.idToken, { billId: createdBillId });
      assert.equal(retryCreate.status, 201);
      const secondOrderId = retryCreate.data.payment.orderId;
      assert.notEqual(secondOrderId, firstOrderId);

      mockOrderStatuses.set(secondOrderId, {
        order_id: secondOrderId,
        status_code: '200',
        gross_amount: '5000.00',
        transaction_status: 'settlement',
        fraud_status: 'accept',
        payment_type: 'gopay',
        settlement_time: new Date().toISOString(),
      });
      const okSig = computeMidtransSignature({
        orderId: secondOrderId,
        statusCode: '200',
        grossAmount: '5000.00',
        serverKey: MOCK_SERVER_KEY,
      });
      const okHook = await apiPost('/api/payments/midtrans/webhook', null, {
        order_id: secondOrderId,
        status_code: '200',
        gross_amount: '5000.00',
        transaction_status: 'settlement',
        signature_key: okSig,
      });
      assert.equal(okHook.status, 200, JSON.stringify(okHook.data));
      assert.equal(okHook.data.status, 'success');
      assert.equal(okHook.data.billStatus, 'paid');

      // 4. Duplicate & out-of-order pending webhook tidak menurunkan status sukses!
      const dupHook = await apiPost('/api/payments/midtrans/webhook', null, {
        order_id: secondOrderId,
        status_code: '200',
        gross_amount: '5000.00',
        transaction_status: 'settlement',
        signature_key: okSig,
      });
      assert.equal(dupHook.status, 200);
      assert.equal(dupHook.data.applied, false);

      mockOrderStatuses.set(secondOrderId, {
        order_id: secondOrderId,
        status_code: '201',
        gross_amount: '5000.00',
        transaction_status: 'pending',
      });
      const staleSig = computeMidtransSignature({
        orderId: secondOrderId,
        statusCode: '201',
        grossAmount: '5000.00',
        serverKey: MOCK_SERVER_KEY,
      });
      const outOfOrderHook = await apiPost('/api/payments/midtrans/webhook', null, {
        order_id: secondOrderId,
        status_code: '201',
        gross_amount: '5000.00',
        transaction_status: 'pending',
        signature_key: staleSig,
      });
      assert.equal(outOfOrderHook.status, 200);
      assert.equal(outOfOrderHook.data.status, 'success');

      // 5. Pembayaran TIDAK mengubah status keterlambatan pada attendance!
      const attAfterPay = await p9Doc(db, 'attendance', `${sessionId}_${prakLate.uid}`).get();
      assert.equal(attAfterPay.data().punctualityStatus, 'late');
      assert.equal(attAfterPay.data().attendanceStatus, 'present');

      // 6. Notifikasi payment_success dibuat & Asprak dilarang cek status pembayaran (403)
      const okNotif = await p9Doc(db, 'notifications', `notif_pay_ok_${secondOrderId}`).get();
      assert.equal(okNotif.exists, true);
      const asprakPoll = await apiGet(`/api/payments/${secondOrderId}/status`, asprak.idToken);
      assert.equal(asprakPoll.status, 403);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nRingkasan Backend E2E P9: ${passed} PASS, ${failed} FAIL (Total ${results.length})`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal test-p9-backend-e2e error:', err);
  process.exit(1);
});
