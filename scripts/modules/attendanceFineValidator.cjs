const {
  FieldValue,
  p9Doc,
  authenticateRequest,
  buildAuditLogPayload,
  p9Col,
  isEmulatorMode,
} = require('./firebaseAdminBackend.cjs');
const { dispatchBusinessNotification } = require('./fcmNotificationService.cjs');

const EARTH_RADIUS_METERS = 6371000;
const DEFAULT_RADIUS_METERS = 100;
const DEFAULT_MAX_ACCURACY_METERS = 100;
const DEFAULT_GRACE_PERIOD_MINUTES = 10;
const MAX_LOCATION_AGE_MS = 120000;

function isValidCoordinate(lat, lon) {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

function calculateHaversineDistanceMeters(lat1, lon1, lat2, lon2) {
  if (!isValidCoordinate(lat1, lon1) || !isValidCoordinate(lat2, lon2)) {
    throw new Error('Koordinat tidak valid.');
  }
  if (lat1 === lat2 && lon1 === lon2) return 0;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_METERS * c).toFixed(2));
}

function formatWibTime(date) {
  return date
    .toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    .replaceAll('.', ':');
}

function formatRupiah(amount) {
  const safe = Math.trunc(Number(amount) || 0);
  return `Rp${Math.abs(safe).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

function parseScheduledStartMs(sessionData) {
  if (typeof sessionData.scheduledStartAt === 'string' && sessionData.scheduledStartAt.trim()) {
    const ms = Date.parse(sessionData.scheduledStartAt.trim());
    if (Number.isFinite(ms)) return ms;
  }
  const dateStr = String(sessionData.date || '').trim();
  const timeStr = String(sessionData.startTime || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr) && /^\d{2}:\d{2}(:\d{2})?$/.test(timeStr)) {
    const normalized = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
    const ms = Date.parse(`${dateStr}T${normalized}+07:00`);
    if (Number.isFinite(ms)) return ms;
  }
  return Date.now();
}

function createHttpError(statusCode, message, extra = {}) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.extraPayload = extra;
  return err;
}

/**
 * Evaluasi keterlambatan menggunakan timestamp server:
 *   deadline = scheduledStartAt + gracePeriodMinutes
 *   checkedInAt <= deadline => on_time (denda 0)
 *   checkedInAt >  deadline => late    (denda snapshot sesi)
 */
function evaluateServerPunctuality({ scheduledStartAtMs, checkedInAtMs, gracePeriodMinutes, lateFineAmount }) {
  const grace =
    Number.isInteger(gracePeriodMinutes) && gracePeriodMinutes >= 0
      ? gracePeriodMinutes
      : DEFAULT_GRACE_PERIOD_MINUTES;
  const fine = Number.isInteger(lateFineAmount) && lateFineAmount >= 0 ? lateFineAmount : 0;
  const deadlineMs = scheduledStartAtMs + grace * 60 * 1000;

  if (checkedInAtMs <= deadlineMs) {
    return {
      deadlineMs,
      punctualityStatus: 'on_time',
      lateDurationSeconds: 0,
      gracePeriodMinutes: grace,
      fineAmountSnapshot: 0,
      shouldCreateBill: false,
    };
  }
  const lateDurationSeconds = Math.max(1, Math.ceil((checkedInAtMs - deadlineMs) / 1000));
  return {
    deadlineMs,
    punctualityStatus: 'late',
    lateDurationSeconds,
    gracePeriodMinutes: grace,
    fineAmountSnapshot: fine,
    shouldCreateBill: fine > 0,
  };
}

/**
 * POST /api/attendance/check-in
 * Validasi lokasi + keterlambatan + pembuatan tagihan denda + notifikasi secara atomik dalam 1 transaksi Firestore.
 */
async function handleP9AttendanceCheckIn(req, res, { rawBody, corsOrigin, sendJson, isRateLimited }) {
  const caller = await authenticateRequest(req);
  if (caller.role !== 'praktikan') {
    sendJson(res, 403, { error: 'Presensi mandiri hanya tersedia untuk akun Praktikan.' }, corsOrigin);
    return;
  }

  const clientIp = req.socket?.remoteAddress || '127.0.0.1';
  if (isRateLimited(`att:${clientIp}:${caller.uid}`)) {
    sendJson(res, 429, { error: 'Terlalu banyak permintaan presensi. Coba lagi sebentar.' }, corsOrigin);
    return;
  }

  let parsedBody;
  try {
    parsedBody = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  const sessionId = typeof parsedBody.sessionId === 'string' ? parsedBody.sessionId.trim() : '';
  if (!sessionId || !/^[a-zA-Z0-9_-]{3,140}$/.test(sessionId)) {
    sendJson(res, 400, { error: 'Identitas sesi tidak valid.' }, corsOrigin);
    return;
  }

  const rawLat = parsedBody.latitude;
  const rawLon = parsedBody.longitude;
  const rawAcc = parsedBody.accuracyMeters;
  const rawTs = parsedBody.timestampMs;
  const userLat = rawLat === null || rawLat === undefined || rawLat === '' ? null : Number(rawLat);
  const userLon = rawLon === null || rawLon === undefined || rawLon === '' ? null : Number(rawLon);
  const accuracyMeters = rawAcc === null || rawAcc === undefined || rawAcc === '' ? null : Number(rawAcc);
  const timestampMs = rawTs === null || rawTs === undefined || rawTs === '' ? null : Number(rawTs);

  // Server time resmi (hanya mengizinkan test clock override saat mode Emulator + flag khusus test!)
  const allowTestClock = isEmulatorMode() && process.env.P9_ALLOW_TEST_CLOCK === '1';
  const serverNowMs =
    allowTestClock && Number.isFinite(Number(req.headers['x-test-now-ms']))
      ? Number(req.headers['x-test-now-ms'])
      : Date.now();

  const db = caller.db;

  try {
    const result = await db.runTransaction(async (tx) => {
      const sessionRef = p9Doc(db, 'sessions', sessionId);
      const attendanceId = `${sessionId}_${caller.uid}`;
      const attendanceRef = p9Doc(db, 'attendance', attendanceId);
      const leaveRef = p9Doc(db, 'leaveRequests', attendanceId);
      const billId = `bill_${attendanceId}`;
      const billRef = p9Doc(db, 'bills', billId);

      const [sessionSnap, attSnap, leaveSnap, billSnap] = await Promise.all([
        tx.get(sessionRef),
        tx.get(attendanceRef),
        tx.get(leaveRef),
        tx.get(billRef),
      ]);

      if (!sessionSnap.exists) {
        throw createHttpError(404, 'Sesi praktikum tidak ditemukan.');
      }

      const sessionData = sessionSnap.data() || {};
      const status = String(sessionData.status || '');
      if (status === 'closed' || status === 'Selesai') {
        throw createHttpError(400, 'Sesi presensi sudah ditutup oleh Asprak.', { reasonCode: 'session_closed' });
      }
      if (status !== 'open' && status !== 'Berlangsung') {
        throw createHttpError(400, 'Sesi presensi belum dibuka oleh Asprak.', { reasonCode: 'session_not_open' });
      }

      // Ambil konfigurasi dari policySnapshot sesi (dibekukan saat sesi dibuka)
      const snapPolicy = sessionData.policySnapshot || {};
      const labId = String(snapPolicy.labId || sessionData.labId || '');
      const courseId = String(sessionData.courseId || '');
      const classId = String(sessionData.classId || '');
      const labName = String(snapPolicy.labName || sessionData.labName || 'Laboratorium');
      const labLat =
        typeof snapPolicy.labLatitude === 'number' ? snapPolicy.labLatitude : sessionData.labLatitude;
      const labLon =
        typeof snapPolicy.labLongitude === 'number' ? snapPolicy.labLongitude : sessionData.labLongitude;
      const radiusMeters =
        typeof snapPolicy.radiusMeters === 'number'
          ? snapPolicy.radiusMeters
          : typeof sessionData.radiusMeters === 'number'
            ? sessionData.radiusMeters
            : DEFAULT_RADIUS_METERS;
      const maxAccuracyMeters =
        typeof snapPolicy.maxAccuracyMeters === 'number'
          ? snapPolicy.maxAccuracyMeters
          : typeof sessionData.maxAccuracyMeters === 'number'
            ? sessionData.maxAccuracyMeters
            : DEFAULT_MAX_ACCURACY_METERS;
      const gracePeriodMinutes = Number.isInteger(snapPolicy.gracePeriodMinutes)
        ? snapPolicy.gracePeriodMinutes
        : Number.isInteger(sessionData.gracePeriodMinutes)
          ? sessionData.gracePeriodMinutes
          : DEFAULT_GRACE_PERIOD_MINUTES;
      const lateFineAmount = Number.isInteger(snapPolicy.lateFineAmount)
        ? snapPolicy.lateFineAmount
        : Number.isInteger(sessionData.lateFineAmount)
          ? sessionData.lateFineAmount
          : 0;

      // Ambil konfigurasi laboratorium langsung dari Firestore (otoritatif sisi server; tidak dapat dimanipulasi klien).
      // Tipe DEMO bersifat IMMUTABLE sejak sesi dibuat/dibuka: mengubah tipe lab kemudian TIDAK dapat mengubah sesi reguler berjalan menjadi DEMO.
      const labSnap = labId ? await tx.get(p9Doc(db, 'laboratories', labId)) : null;
      const labDocData = labSnap && labSnap.exists ? labSnap.data() || {} : {};
      const sessionExplicitDemo =
        typeof snapPolicy.isDemo === 'boolean'
          ? snapPolicy.isDemo === true
          : sessionData.isDemo === true || sessionData.labType === 'demo';
      const labIsDemo = labDocData.isDemo === true || labDocData.labType === 'demo';
      const isDemoSession = Boolean(sessionExplicitDemo && labIsDemo);

      if (!isDemoSession && !isValidCoordinate(labLat, labLon)) {
        throw createHttpError(400, 'Konfigurasi koordinat laboratorium sesi ini belum lengkap.');
      }

      // Validasi membership Praktikan pada lab atau kelas sesi ini
      // Untuk sesi DEMO, wajib terdaftar aktif di membership khusus laboratorium DEMO (tidak bisa lewat enrollment reguler)
      let isMember = false;
      if (labId) {
        const memSnap = await tx.get(p9Doc(db, 'labMemberships', `${labId}_${caller.uid}`));
        if (memSnap.exists && memSnap.data()?.status === 'active' && memSnap.data()?.role === 'praktikan') {
          isMember = true;
        }
      }
      if (!isMember && !isDemoSession && classId) {
        const enrollSnap = await tx.get(p9Doc(db, 'enrollments', `${classId}_${caller.uid}`));
        if (enrollSnap.exists) {
          isMember = true;
        }
      }
      if (!isMember) {
        throw createHttpError(
          403,
          isDemoSession
            ? 'Anda tidak memiliki otorisasi membership pada Laboratorium Demo ini.'
            : 'Anda tidak terdaftar sebagai Praktikan aktif pada laboratorium/kelas sesi ini.'
        );
      }

      // Cek konflik izin disetujui (excused_absence) & duplikasi presensi
      if (leaveSnap.exists && leaveSnap.data()?.status === 'approved') {
        throw createHttpError(
          409,
          'Presensi ditolak karena izin Anda telah disetujui (excused absence) pada sesi ini.'
        );
      }
      if (attSnap.exists) {
        const existingAtt = attSnap.data() || {};
        if (existingAtt.attendanceStatus === 'excused_absence') {
          throw createHttpError(409, 'Status Anda pada sesi ini tercatat izin disetujui (excused absence).');
        }
        throw createHttpError(409, 'Kehadiran Anda sudah tercatat pada sesi ini.');
      }

      // Validasi lokasi ketat untuk sesi REGULER; pada sesi DEMO (ditentukan server-side), radius lokasi tidak diwajibkan
      let distanceMeters = null;
      let cleanAcc = null;
      if (!isDemoSession) {
        if (!isValidCoordinate(userLat, userLon)) {
          throw createHttpError(
            400,
            'Lokasi perangkat belum dapat ditemukan. Pastikan layanan lokasi aktif dan coba kembali.',
            { reasonCode: 'invalid_coordinates' }
          );
        }
        if (!Number.isFinite(timestampMs) || timestampMs <= 0 || serverNowMs - timestampMs > MAX_LOCATION_AGE_MS) {
          throw createHttpError(
            400,
            'Data lokasi sudah kedaluwarsa. Tekan Perbarui Lokasi untuk mengambil posisi terbaru.',
            { reasonCode: 'stale_location' }
          );
        }
        if (!Number.isFinite(accuracyMeters) || accuracyMeters <= 0) {
          throw createHttpError(400, 'Akurasi lokasi belum mencukupi. Coba periksa lokasi kembali.', {
            reasonCode: 'poor_accuracy',
          });
        }

        distanceMeters = calculateHaversineDistanceMeters(labLat, labLon, userLat, userLon);
        cleanAcc = Number(accuracyMeters.toFixed(1));

        if (accuracyMeters > maxAccuracyMeters) {
          throw createHttpError(
            422,
            `Akurasi lokasi perangkat (±${Math.round(accuracyMeters)} m) melebihi batas maksimum (${maxAccuracyMeters} m). Pindah ke area dengan sinyal GPS lebih baik lalu perbarui lokasi.`,
            {
              reasonCode: 'poor_accuracy',
              distanceMeters,
              radiusMeters,
              accuracyMeters,
              maxAccuracyMeters,
            }
          );
        }
        if (distanceMeters > radiusMeters) {
          throw createHttpError(
            422,
            `Anda berada di luar radius laboratorium (${Math.round(distanceMeters)} m dari batas ${radiusMeters} m). Silakan mendekat ke lokasi praktikum.`,
            {
              reasonCode: 'outside_radius',
              distanceMeters,
              radiusMeters,
              accuracyMeters,
              maxAccuracyMeters,
            }
          );
        }
        if (
          distanceMeters >= radiusMeters * 0.9 &&
          distanceMeters + accuracyMeters > radiusMeters &&
          accuracyMeters > 15
        ) {
          throw createHttpError(
            422,
            `Akurasi lokasi (±${Math.round(accuracyMeters)} m) belum mencukupi di batas radius (${Math.round(distanceMeters)}/${radiusMeters} m). Coba periksa lokasi kembali.`,
            {
              reasonCode: 'poor_accuracy',
              distanceMeters,
              radiusMeters,
              accuracyMeters,
              maxAccuracyMeters,
            }
          );
        }
      } else {
        // Sesi DEMO: jika pengguna kebetulan mengirim koordinat valid, hitung jarak untuk info saja (tidak memblokir)
        if (isValidCoordinate(labLat, labLon) && isValidCoordinate(userLat, userLon)) {
          distanceMeters = calculateHaversineDistanceMeters(labLat, labLon, userLat, userLon);
        }
        if (Number.isFinite(accuracyMeters) && accuracyMeters > 0) {
          cleanAcc = Number(accuracyMeters.toFixed(1));
        }
      }

      // Evaluasi keterlambatan berdasarkan waktu mulai terjadwal & timestamp server
      const scheduledStartAtMs = parseScheduledStartMs(sessionData);
      const punctuality = evaluateServerPunctuality({
        scheduledStartAtMs,
        checkedInAtMs: serverNowMs,
        gracePeriodMinutes,
        lateFineAmount,
      });

      const checkedInDate = new Date(serverNowMs);
      const checkedInAtIso = checkedInDate.toISOString();
      const attendanceTimeWib = `${formatWibTime(checkedInDate)} WIB`;
      const studentNim = caller.nim || caller.email.split('@')[0] || caller.uid;

      const attendancePayload = {
        sessionId,
        courseId,
        labId,
        studentUid: caller.uid,
        studentName: caller.name,
        studentEmail: caller.email,
        studentId: studentNim,
        attendanceTime: attendanceTimeWib,
        status: 'hadir',
        attendanceStatus: 'present',
        punctualityStatus: punctuality.punctualityStatus,
        lateDurationSeconds: punctuality.lateDurationSeconds,
        gracePeriodMinutes: punctuality.gracePeriodMinutes,
        fineAmountSnapshot: punctuality.fineAmountSnapshot,
        checkedInAt: checkedInAtIso,
        distanceMeters,
        locationAccuracyMeters: cleanAcc,
        locationValidated: !isDemoSession,
        locationBypassReason: isDemoSession ? 'demo_anywhere' : null,
        isDemo: isDemoSession,
        labType: isDemoSession ? 'demo' : 'regular',
        radiusMeters,
        timestamp: FieldValue.serverTimestamp(),
      };

      tx.set(attendanceRef, attendancePayload);

      let createdBill = null;
      if (punctuality.shouldCreateBill && !billSnap.exists) {
        createdBill = {
          studentUid: caller.uid,
          studentName: caller.name,
          studentEmail: caller.email,
          studentNim,
          sessionId,
          attendanceId,
          courseId,
          labId,
          practicumName: String(sessionData.practicumName || sessionData.className || 'Praktikum'),
          labName,
          sessionDate: String(sessionData.date || ''),
          lateDurationSeconds: punctuality.lateDurationSeconds,
          gracePeriodMinutes: punctuality.gracePeriodMinutes,
          amount: punctuality.fineAmountSnapshot,
          status: 'unpaid',
          isDemo: isDemoSession,
          labType: isDemoSession ? 'demo' : 'regular',
          activeOrderId: null,
          paidAt: null,
          paidOrderId: null,
          createdAt: checkedInAtIso,
          updatedAt: checkedInAtIso,
          serverTimestamp: FieldValue.serverTimestamp(),
        };
        tx.set(billRef, createdBill);

        // Deduplikasi notifikasi tagihan baru berbasis deterministic event ID
        const notifId = `notif_bill_${billId}`;
        const notifRef = p9Doc(db, 'notifications', notifId);
        tx.set(notifRef, {
          recipientUid: caller.uid,
          type: 'bill_created',
          title: 'Tagihan Denda Keterlambatan',
          message: `Anda tercatat terlambat ${punctuality.lateDurationSeconds} detik pada ${createdBill.practicumName} (${labName}). Tagihan denda sebesar ${formatRupiah(createdBill.amount)} telah dibuat.`,
          billId,
          paymentId: null,
          isRead: false,
          readAt: null,
          createdAt: checkedInAtIso,
          serverTimestamp: FieldValue.serverTimestamp(),
        });
      }

      const auditRef = p9Col(db, 'auditLogs').doc();
      tx.set(
        auditRef,
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: 'praktikan',
          action: punctuality.punctualityStatus === 'late' ? 'attendance_checkin_late' : 'attendance_checkin_on_time',
          targetType: 'attendance',
          targetId: attendanceId,
          details: {
            sessionId,
            labId,
            distanceMeters,
            punctualityStatus: punctuality.punctualityStatus,
            lateDurationSeconds: punctuality.lateDurationSeconds,
            billCreated: Boolean(createdBill),
            billId: createdBill ? billId : null,
            fineAmount: punctuality.fineAmountSnapshot,
          },
        })
      );

      return {
        attendance: {
          id: attendanceId,
          ...attendancePayload,
          timestamp: checkedInAtIso,
        },
        bill: createdBill ? { id: billId, ...createdBill, serverTimestamp: undefined } : null,
      };
    });

    if (result.bill) {
      await dispatchBusinessNotification(db, {
        eventKey: `bill_${result.bill.id}`,
        type: 'bill_created',
        title: 'Tagihan Denda Keterlambatan',
        message: `Anda tercatat terlambat ${result.bill.lateDurationSeconds} detik pada ${result.bill.practicumName} (${result.bill.labName}). Tagihan denda ${formatRupiah(result.bill.amount)} telah dibuat.`,
        link: `/bills/${result.bill.id}`,
        recipientUids: [caller.uid],
        billId: result.bill.id,
        sessionId,
        labId: result.bill.labId || null,
        skipInAppWrite: true,
      }).catch(() => {});
    }

    sendJson(
      res,
      201,
      {
        ...result.attendance,
        bill: result.bill,
      },
      corsOrigin
    );
  } catch (err) {
    if (err?.statusCode) {
      sendJson(res, err.statusCode, { error: err.message, ...(err.extraPayload || {}) }, corsOrigin);
      return;
    }
    const code = String(err?.code || '');
    if (code.includes('already-exists') || code.includes('aborted')) {
      sendJson(res, 409, { error: 'Kehadiran atau status sesi berubah bersamaan. Silakan periksa kembali.' }, corsOrigin);
      return;
    }
    sendJson(res, 502, { error: err?.message || 'Gagal memproses presensi.' }, corsOrigin);
  }
}

module.exports = {
  calculateHaversineDistanceMeters,
  evaluateServerPunctuality,
  handleP9AttendanceCheckIn,
};
