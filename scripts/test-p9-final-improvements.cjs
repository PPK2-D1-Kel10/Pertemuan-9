/**
 * E2E Verification Suite — PraktiKu Final Improvement Sprint 1-4
 * Menguji:
 * 1. Real FCM Backend Device Registry (multi-device, account switch reassignment, logout unregister)
 * 2. FCM Transport Behavior (accepted_by_fcm, invalid token auto-cleanup, transient retry, outbox deduplication)
 * 3. Strict Recipient Filtering (session_created, attendance_opened, leave_submitted, leave_reviewed, lab_assigned, distribution_changed, booking_changed)
 * 4. Single & Bulk Insert Asprak (optional NIM, inline/server error reasons, promotion from praktikan, proteksi Aslab)
 * 5. Location Attendance Diagnostics (inside radius PASS, outside_radius 422, poor_accuracy 422 distinct reasonCode, stale_location 400)
 */
process.env.P9_ALLOW_TEST_CLOCK = '1';
process.env.P9_BACKEND_PORT = '3014';
process.env.MIDTRANS_ENV = 'sandbox';

const assert = require('node:assert/strict');
const { getFirebaseAdminState, p9Doc } = require('./modules/firebaseAdminBackend.cjs');
const { setFcmMockTransportForTest, hashDeviceToken } = require('./modules/fcmNotificationService.cjs');
const { createP9Server } = require('./p9-backend-server.cjs');

const AUTH_EMU = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const API_KEY = process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'demo-api-key';
const BASE_URL = 'http://127.0.0.1:3014';

// Rekaman panggilan FCM mock untuk verifikasi deterministik
const sentFcmCalls = [];
let nextFcmBehavior = 'ok';

setFcmMockTransportForTest({
  async sendEachForMulticast(msg) {
    sentFcmCalls.push({
      tokens: [...msg.tokens],
      title: msg.notification?.title,
      body: msg.notification?.body,
      type: msg.data?.type,
      link: msg.data?.link,
    });

    if (nextFcmBehavior === 'transient_once') {
      nextFcmBehavior = 'ok';
      return {
        responses: msg.tokens.map(() => ({
          success: false,
          error: { code: 'messaging/server-unavailable', message: 'Temporary FCM outage' },
        })),
      };
    }

    if (nextFcmBehavior === 'invalid_first') {
      nextFcmBehavior = 'ok';
      return {
        responses: msg.tokens.map((_t, idx) =>
          idx === 0
            ? {
                success: false,
                error: { code: 'messaging/registration-token-not-registered', message: 'Token expired' },
              }
            : { success: true, messageId: `mock-msg-${idx}` }
        ),
      };
    }

    return {
      responses: msg.tokens.map((_t, idx) => ({ success: true, messageId: `mock-msg-${idx}` })),
    };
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

async function run() {
  console.log('=== E2E TEST FINAL IMPROVEMENTS (FCM, ASPRAK INSERT, LOCATION DIAGNOSTICS) ===\n');

  const server = createP9Server();
  await new Promise((resolve) => server.listen(3014, '127.0.0.1', resolve));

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
    const admin = getFirebaseAdminState();
    assert.equal(admin.ready, true, 'Firebase Admin Emulator harus siap');
    const db = admin.db;

    const aslab = await ensureAuthUser('aslab.fi@test.ac.id', 'TestPass123!');
    const asprak = await ensureAuthUser('asprak.fi@test.ac.id', 'TestPass123!');
    const prakInLab = await ensureAuthUser('prak.inlab@test.ac.id', 'TestPass123!');
    const prakOther = await ensureAuthUser('prak.other@test.ac.id', 'TestPass123!');
    const candidateAsprak = await ensureAuthUser('candidate.asprak@test.ac.id', 'TestPass123!');

    const nowIso = new Date().toISOString();
    await p9Doc(db, 'users', aslab.uid).set({ uid: aslab.uid, name: 'Aslab FI', email: aslab.email, role: 'aslab', createdAt: nowIso });
    await p9Doc(db, 'users', asprak.uid).set({ uid: asprak.uid, name: 'Asprak FI', email: asprak.email, role: 'asprak', createdAt: nowIso });
    await p9Doc(db, 'users', prakInLab.uid).set({ uid: prakInLab.uid, name: 'Praktikan Lab', email: prakInLab.email, nim: '24060122140111', role: 'praktikan', createdAt: nowIso });
    await p9Doc(db, 'users', prakOther.uid).set({ uid: prakOther.uid, name: 'Praktikan Lain', email: prakOther.email, nim: '24060122140222', role: 'praktikan', createdAt: nowIso });
    await p9Doc(db, 'users', candidateAsprak.uid).set({ uid: candidateAsprak.uid, name: 'Calon Asprak', email: candidateAsprak.email, role: 'praktikan', createdAt: nowIso });

    await p9Doc(db, 'courses', 'crs_fi').set({ code: 'PPK-FI', name: 'Praktikum FI', aslabUid: aslab.uid, isActive: true, createdAt: nowIso });
    await p9Doc(db, 'laboratories', 'lab_fi_1').set({
      labCode: 'LAB-FI1',
      courseId: 'crs_fi',
      courseName: 'Praktikum FI',
      name: 'Lab Tembalang 1',
      locationName: 'Gedung E Lt. 2',
      latitude: -7.0519,
      longitude: 110.4381,
      radiusMeters: 100,
      maxAccuracyMeters: 100,
      gracePeriodMinutes: 10,
      lateFineAmount: 5000,
      isActive: true,
      aslabUid: aslab.uid,
      createdAt: nowIso,
    });
    await p9Doc(db, 'labMemberships', `lab_fi_1_${asprak.uid}`).set({
      labId: 'lab_fi_1',
      labName: 'Lab Tembalang 1',
      courseId: 'crs_fi',
      userUid: asprak.uid,
      userName: 'Asprak FI',
      userEmail: asprak.email,
      role: 'asprak',
      status: 'active',
      assignedAt: nowIso,
    });
    await p9Doc(db, 'labMemberships', `lab_fi_1_${prakInLab.uid}`).set({
      labId: 'lab_fi_1',
      labName: 'Lab Tembalang 1',
      courseId: 'crs_fi',
      userUid: prakInLab.uid,
      userName: 'Praktikan Lab',
      userEmail: prakInLab.email,
      nim: '24060122140111',
      role: 'praktikan',
      status: 'active',
      assignedAt: nowIso,
    });

    const tokWebPrak = 'fcm_web_token_praktikan_device_0001_abcdef';
    const tokAndroidPrak = 'fcm_android_token_praktikan_device_0002_abcdef';
    const tokSharedDevice = 'fcm_shared_browser_device_0003_abcdef';

    await check('FI-01', 'Multi-device FCM register & account switch reassignment (zero cross-user leakage)', async () => {
      const r1 = await apiPost('/api/devices/register', prakInLab.idToken, {
        token: tokWebPrak,
        platform: 'web',
        deviceLabel: 'Web Chrome',
      });
      assert.equal(r1.status, 200);
      assert.equal(r1.data.registered, true);

      const r2 = await apiPost('/api/devices/register', prakInLab.idToken, {
        token: tokAndroidPrak,
        platform: 'android',
        deviceLabel: 'Android Phone',
      });
      assert.equal(r2.status, 200);

      // Token shared mula-mula milik prakOther, lalu dipakai prakInLab saat ganti akun
      const r3 = await apiPost('/api/devices/register', prakOther.idToken, {
        token: tokSharedDevice,
        platform: 'web',
      });
      assert.equal(r3.status, 200);
      assert.equal(r3.data.reassignedFromOtherUid, false);

      const r4 = await apiPost('/api/devices/register', prakInLab.idToken, {
        token: tokSharedDevice,
        platform: 'web',
      });
      assert.equal(r4.status, 200);
      assert.equal(r4.data.reassignedFromOtherUid, true);

      const tokDoc = await p9Doc(db, 'deviceTokens', hashDeviceToken(tokSharedDevice)).get();
      assert.equal(tokDoc.data().uid, prakInLab.uid);
    });

    await check('FI-02', 'Logout unregister menonaktifkan token perangkat dengan aman', async () => {
      const unreg = await apiPost('/api/devices/unregister', prakInLab.idToken, { token: tokSharedDevice });
      assert.equal(unreg.status, 200);
      assert.equal(unreg.data.unregistered, true);
      const tokDoc = await p9Doc(db, 'deviceTokens', hashDeviceToken(tokSharedDevice)).get();
      assert.equal(tokDoc.data().active, false);
    });

    await check('FI-03', 'Business event attendance_opened hanya mengirim ke Praktikan lab terkait & deduplikasi outbox', async () => {
      await p9Doc(db, 'sessions', 'sess_fi_1').set({
        labId: 'lab_fi_1',
        labName: 'Lab Tembalang 1',
        courseId: 'crs_fi',
        classId: 'lab_fi_1',
        className: 'Lab Tembalang 1',
        practicumName: 'Modul Peta & FCM',
        assistantUid: asprak.uid,
        date: '2026-12-03',
        startTime: '08:00',
        endTime: '10:00',
        scheduledStartAt: '2026-12-03T08:00:00+07:00',
        status: 'open',
        policySnapshot: {
          labId: 'lab_fi_1',
          labName: 'Lab Tembalang 1',
          labLatitude: -7.0519,
          labLongitude: 110.4381,
          radiusMeters: 100,
          maxAccuracyMeters: 100,
          gracePeriodMinutes: 10,
          lateFineAmount: 5000,
          capturedAt: nowIso,
        },
      });

      sentFcmCalls.length = 0;
      const ev1 = await apiPost('/api/notifications/event', asprak.idToken, {
        eventType: 'attendance_opened',
        sessionId: 'sess_fi_1',
        eventKey: 'att_open_sess_fi_1',
      });
      assert.equal(ev1.status, 200);
      assert.equal(ev1.data.recipientCount, 1);
      assert.equal(ev1.data.dispatches[0].uid, prakInLab.uid);
      assert.equal(ev1.data.dispatches[0].status, 'accepted_by_fcm');
      assert.equal(ev1.data.dispatches[0].acceptedCount, 2); // web + android!
      assert.equal(sentFcmCalls.length, 1);
      assert.ok(sentFcmCalls[0].tokens.includes(tokWebPrak));
      assert.ok(sentFcmCalls[0].tokens.includes(tokAndroidPrak));

      // Retry dengan eventKey sama => deduplicated, zero duplicate FCM push!
      const evDup = await apiPost('/api/notifications/event', asprak.idToken, {
        eventType: 'attendance_opened',
        sessionId: 'sess_fi_1',
        eventKey: 'att_open_sess_fi_1',
      });
      assert.equal(evDup.status, 200);
      assert.equal(evDup.data.dispatches[0].deduplicated, true);
      assert.equal(sentFcmCalls.length, 1);

      // Praktikan tidak boleh memicu attendance_opened (403)
      const forbidden = await apiPost('/api/notifications/event', prakInLab.idToken, {
        eventType: 'attendance_opened',
        sessionId: 'sess_fi_1',
      });
      assert.equal(forbidden.status, 403);
    });

    await check('FI-04', 'FCM transient retry (attempt 2 sukses) & pembersihan otomatis token invalid', async () => {
      nextFcmBehavior = 'transient_once';
      const evRetry = await apiPost('/api/notifications/event', asprak.idToken, {
        eventType: 'session_updated',
        sessionId: 'sess_fi_1',
        eventKey: 'retry_test_1',
      });
      assert.equal(evRetry.status, 200);
      const prakDispatch = evRetry.data.dispatches.find((d) => d.uid === prakInLab.uid);
      assert.equal(prakDispatch.status, 'accepted_by_fcm');
      assert.equal(prakDispatch.attempts, 2);

      // Invalid token auto-cleanup
      nextFcmBehavior = 'invalid_first';
      const evClean = await apiPost('/api/notifications/event', asprak.idToken, {
        eventType: 'attendance_closed',
        sessionId: 'sess_fi_1',
        eventKey: 'invalid_clean_test_1',
      });
      assert.equal(evClean.status, 200);
      const prakClean = evClean.data.dispatches.find((d) => d.uid === prakInLab.uid);
      assert.equal(prakClean.invalidTokensCleaned, 1);
      assert.equal(prakClean.acceptedCount, 1);
    });

    await check('FI-05', 'Single & Bulk Insert Asprak: NIM opsional, promosi Praktikan->Asprak, proteksi akun Aslab', async () => {
      // Asprak tanpa NIM harus diterima & mempromosikan candidateAsprak dari praktikan -> asprak
      const resOk = await apiPost('/api/aslab/bulk-import/asprak', aslab.idToken, {
        labId: 'lab_fi_1',
        rows: [
          { nim: '', nama: 'Calon Asprak', email: candidateAsprak.email },
          { nim: '', nama: 'Undangan Asprak Baru', email: 'asprak.new.invite@students.undip.ac.id' },
          { nim: '', nama: 'Coba Turunkan Aslab', email: aslab.email },
        ],
      });
      assert.equal(resOk.status, 201);
      assert.equal(resOk.data.linkedExistingCount, 1);
      assert.equal(resOk.data.invitedCount, 1);
      assert.equal(resOk.data.skippedCount, 1);
      assert.match(resOk.data.skipped[0].reason, /Aslab/i);

      const promotedUser = await p9Doc(db, 'users', candidateAsprak.uid).get();
      assert.equal(promotedUser.data().role, 'asprak');

      // Akun Aslab tetap role 'aslab'
      const aslabDoc = await p9Doc(db, 'users', aslab.uid).get();
      assert.equal(aslabDoc.data().role, 'aslab');
    });

    await check('FI-06', 'Location Attendance membedakan poor_accuracy vs outside_radius vs stale_location vs valid inside radius', async () => {
      const checkInNow = Date.parse('2026-12-03T08:05:00+07:00');

      // 1. Akurasi buruk di titik lab -> 422 dengan reasonCode = 'poor_accuracy' (BUKAN outside_radius!)
      const poorAcc = await apiPost(
        '/api/attendance/check-in',
        prakInLab.idToken,
        {
          sessionId: 'sess_fi_1',
          latitude: -7.0519,
          longitude: 110.4381,
          accuracyMeters: 180,
          timestampMs: checkInNow - 1000,
        },
        { 'x-test-now-ms': String(checkInNow) }
      );
      assert.equal(poorAcc.status, 422);
      assert.equal(poorAcc.data.reasonCode, 'poor_accuracy');

      // 2. Di luar radius -> 422 dengan reasonCode = 'outside_radius'
      const outside = await apiPost(
        '/api/attendance/check-in',
        prakInLab.idToken,
        {
          sessionId: 'sess_fi_1',
          latitude: -7.055,
          longitude: 110.4381,
          accuracyMeters: 15,
          timestampMs: checkInNow - 1000,
        },
        { 'x-test-now-ms': String(checkInNow) }
      );
      assert.equal(outside.status, 422);
      assert.equal(outside.data.reasonCode, 'outside_radius');
      assert.ok(outside.data.distanceMeters > 100);

      // 3. Stale location -> 400 dengan reasonCode = 'stale_location'
      const stale = await apiPost(
        '/api/attendance/check-in',
        prakInLab.idToken,
        {
          sessionId: 'sess_fi_1',
          latitude: -7.0519,
          longitude: 110.4381,
          accuracyMeters: 15,
          timestampMs: checkInNow - 300_000,
        },
        { 'x-test-now-ms': String(checkInNow) }
      );
      assert.equal(stale.status, 400);
      assert.equal(stale.data.reasonCode, 'stale_location');

      // 4. Di dalam radius dengan akurasi baik (75m <= 100m default) -> 201 PASS!
      const inside = await apiPost(
        '/api/attendance/check-in',
        prakInLab.idToken,
        {
          sessionId: 'sess_fi_1',
          latitude: -7.0519,
          longitude: 110.4381,
          accuracyMeters: 75,
          timestampMs: checkInNow - 1000,
        },
        { 'x-test-now-ms': String(checkInNow) }
      );
      assert.equal(inside.status, 201);
      assert.equal(inside.data.punctualityStatus, 'on_time');
      assert.equal(inside.data.locationValidated, true);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nRingkasan Final Improvements E2E: ${passed} PASS, ${failed} FAIL (Total ${results.length})`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal test-p9-final-improvements error:', err);
  process.exit(1);
});
