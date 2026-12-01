const { computeLateFine } = require('./labPolicy.cjs');
const { doc, runTransaction, serverTimestamp } = require('firebase/firestore');
const { verifyFirebaseIdToken, getTrustedFirestoreClient } = require('./firebaseBackendAuth.cjs');

const EARTH_RADIUS_METERS = 6371000;
const DEFAULT_RADIUS_METERS = 100;
const DEFAULT_MAX_ACCURACY_METERS = 50;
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

function createCheckInError(statusCode, message, extra = {}) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.extraPayload = extra;
  return err;
}

/**
 * Menangani POST /api/attendance/check-in dengan validasi penuh & transaksi ACID Firestore (`runTransaction`).
 * Mengabaikan distance/isWithinRadius/role/uid yang dikirim klien.
 */
async function handleLocationAttendanceCheckIn(req, res, { rawBody, corsOrigin, sendJson, isRateLimited }) {
  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    sendJson(res, 401, { error: 'Authorization Bearer Firebase ID token wajib disertakan.' }, corsOrigin);
    return;
  }

  let parsedBody;
  try {
    parsedBody = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  // 1. Verifikasi ID token & ambil UID resmi dari token terverifikasi (abaikan UID dari body!)
  const { uid: callerUid, email: tokenEmail } = await verifyFirebaseIdToken(idToken);
  const clientIp = req.socket?.remoteAddress || '127.0.0.1';
  if (isRateLimited(`att:${clientIp}:${callerUid}`)) {
    sendJson(res, 429, { error: 'Terlalu banyak permintaan presensi. Coba lagi sebentar.' }, corsOrigin);
    return;
  }

  const sessionId = typeof parsedBody.sessionId === 'string' ? parsedBody.sessionId.trim() : '';
  if (!sessionId || !/^[a-zA-Z0-9_-]{3,140}$/.test(sessionId)) {
    sendJson(res, 400, { error: 'Identitas sesi tidak valid.' }, corsOrigin);
    return;
  }

  const userLat = Number(parsedBody.latitude);
  const userLon = Number(parsedBody.longitude);
  const accuracyMeters = Number(parsedBody.accuracyMeters);
  const timestampMs = Number(parsedBody.timestampMs);

  if (!isValidCoordinate(userLat, userLon)) {
    sendJson(
      res,
      400,
      { error: 'Lokasi perangkat belum dapat ditemukan. Pastikan layanan lokasi aktif dan coba kembali.' },
      corsOrigin
    );
    return;
  }
  if (!Number.isFinite(timestampMs) || timestampMs <= 0 || Date.now() - timestampMs > MAX_LOCATION_AGE_MS) {
    sendJson(
      res,
      400,
      { error: 'Data lokasi sudah kedaluwarsa. Tekan Perbarui Lokasi untuk mengambil posisi terbaru.' },
      corsOrigin
    );
    return;
  }
  if (!Number.isFinite(accuracyMeters) || accuracyMeters <= 0) {
    sendJson(
      res,
      400,
      { error: 'Akurasi lokasi belum mencukupi. Coba periksa lokasi kembali.' },
      corsOrigin
    );
    return;
  }

  const { db } = await getTrustedFirestoreClient();

  try {
    const savedAttendance = await runTransaction(
      db,
      async (tx) => {
        const userRef = doc(db, 'pertemuan8Data/app/users', callerUid);
        const sessionRef = doc(db, 'pertemuan8Data/app/sessions', sessionId);
        const attendanceDocId = `${sessionId}_${callerUid}`;
        const attendanceRef = doc(db, 'pertemuan8Data/app/attendance', attendanceDocId);
        const leaveRef = doc(db, 'pertemuan8Data/app/leaveRequests', attendanceDocId);

        // Baca user, session, attendance, dan leaveRequests dalam satu transaksi ACID
        const [userSnap, sessionSnap, attSnap, leaveSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(sessionRef),
          tx.get(attendanceRef),
          tx.get(leaveRef),
        ]);

        if (!userSnap.exists()) {
          throw createCheckInError(403, 'Profil pengguna Pertemuan-8 tidak ditemukan.');
        }
        const userData = userSnap.data() || {};
        const userRole = String(userData.role || '');
        if (userRole !== 'praktikan' && userRole !== 'Praktikan') {
          throw createCheckInError(403, 'Presensi hanya tersedia untuk akun Praktikan.');
        }

        if (!sessionSnap.exists()) {
          throw createCheckInError(404, 'Sesi praktikum tidak ditemukan.');
        }
        const sessionData = sessionSnap.data() || {};
        const sessionStatus = String(sessionData.status || '');
        if (sessionStatus === 'closed' || sessionStatus === 'Selesai') {
          throw createCheckInError(400, 'Sesi presensi sudah ditutup oleh Asisten.');
        }
        if (sessionStatus !== 'open' && sessionStatus !== 'Berlangsung') {
          throw createCheckInError(400, 'Sesi presensi belum dibuka oleh Asisten.');
        }

        const classId = String(sessionData.classId || '');
        const memberSnap = await tx.get(doc(db, 'pertemuan8Data/app/labMembers', `${classId}_${callerUid}`));
        let assignedLab = null;
        let labId = '';
        if (memberSnap.exists()) {
          labId = memberSnap.data().labId;
          const labSnap = await tx.get(doc(db, 'pertemuan8Data/app/laboratories', labId));
          if (!labSnap.exists()) throw createCheckInError(400, 'Laboratorium distribusi tidak ditemukan.');
          assignedLab = labSnap.data();
        }
        const locationConfig = assignedLab ? { ...sessionData, labLatitude: assignedLab.latitude, labLongitude: assignedLab.longitude, radiusMeters: assignedLab.radiusMeters } : sessionData;
        const labLat = locationConfig.labLatitude;
        const labLon = locationConfig.labLongitude;
        const radiusMeters =
          typeof locationConfig.radiusMeters === 'number' && Number.isFinite(locationConfig.radiusMeters)
            ? locationConfig.radiusMeters
            : DEFAULT_RADIUS_METERS;
        const maxAccuracyMeters =
          typeof sessionData.maxAccuracyMeters === 'number' && Number.isFinite(sessionData.maxAccuracyMeters)
            ? sessionData.maxAccuracyMeters
            : DEFAULT_MAX_ACCURACY_METERS;

        if (!isValidCoordinate(labLat, labLon)) {
          throw createCheckInError(400, 'Lokasi laboratorium untuk sesi ini belum dikonfigurasi oleh Asisten.');
        }

        // Cek membership / enrollment di dalam transaksi yang sama
        const enrollmentRef = doc(db, 'pertemuan8Data/app/enrollments', `${classId}_${callerUid}`);
        const enrollmentSnap = await tx.get(enrollmentRef);
        if (!enrollmentSnap.exists()) {
          throw createCheckInError(403, 'Anda tidak terdaftar sebagai peserta pada kelas praktikum ini.');
        }

        // Cek duplikasi dan konflik izin yang sudah disetujui
        if (attSnap.exists()) {
          throw createCheckInError(409, 'Kehadiran Anda sudah tercatat pada sesi ini.');
        }
        if (leaveSnap.exists() && leaveSnap.data()?.status === 'approved') {
          throw createCheckInError(
            409,
            'Presensi ditolak karena Anda telah memiliki izin yang disetujui pada sesi ini.'
          );
        }

        // Hitung ulang jarak Haversine & validasi akurasi/radius di server
        const distanceMeters = calculateHaversineDistanceMeters(labLat, labLon, userLat, userLon);
        if (accuracyMeters > maxAccuracyMeters) {
          throw createCheckInError(422, 'Akurasi lokasi belum mencukupi. Coba periksa lokasi kembali.', {
            distanceMeters,
            accuracyMeters,
          });
        }
        if (distanceMeters > radiusMeters) {
          throw createCheckInError(
            422,
            'Anda berada di luar radius laboratorium. Silakan mendekat ke lokasi praktikum.',
            { distanceMeters, radiusMeters }
          );
        }
        if (
          distanceMeters >= radiusMeters * 0.9 &&
          distanceMeters + accuracyMeters > radiusMeters &&
          accuracyMeters > 15
        ) {
          throw createCheckInError(
            422,
            'Akurasi lokasi belum mencukupi di batas radius. Coba periksa lokasi kembali.',
            { distanceMeters, radiusMeters }
          );
        }

        const now = new Date();
        const checkedInAtIso = now.toISOString();
        const attendanceTimeWib = `${formatWibTime(now)} WIB`;
        const studentName = userData.name || tokenEmail.split('@')[0] || 'Praktikan';
        const studentEmail = String(userData.email || tokenEmail || '').toLowerCase();
        const studentNim = userData.nim || studentEmail.split('@')[0] || callerUid;
        const cleanAcc = Number(accuracyMeters.toFixed(1));

        const fine = assignedLab ? computeLateFine(sessionData, assignedLab, now.getTime()) : { lateMinutes: 0, amount: 0 };
        if (fine.amount > 0) tx.set(doc(db, 'pertemuan8Data/app/fines', attendanceDocId), {
          labId, sessionId, studentUid: callerUid, studentName, amount: fine.amount,
          lateMinutes: fine.lateMinutes, createdAt: checkedInAtIso,
        });
        tx.set(attendanceRef, {
          labId, lateMinutes: fine.lateMinutes, fineAmount: fine.amount,
          sessionId,
          studentUid: callerUid,
          studentName,
          studentEmail,
          studentId: studentNim,
          attendanceTime: attendanceTimeWib,
          status: 'hadir',
          checkedInAt: checkedInAtIso,
          distanceMeters,
          locationAccuracyMeters: cleanAcc,
          locationValidated: true,
          radiusMeters,
          timestamp: serverTimestamp(),
        });

        return {
          id: attendanceDocId,
          sessionId,
          studentUid: callerUid,
          studentName,
          studentEmail,
          studentId: studentNim,
          status: 'hadir',
          checkedInAt: checkedInAtIso,
          attendanceTime: attendanceTimeWib,
          distanceMeters,
          locationAccuracyMeters: cleanAcc,
          locationValidated: true,
          radiusMeters,
        };
      },
      { maxAttempts: 3 }
    );

    sendJson(res, 201, savedAttendance, corsOrigin);
  } catch (err) {
    if (err?.statusCode) {
      sendJson(res, err.statusCode, { error: err.message, ...(err.extraPayload || {}) }, corsOrigin);
      return;
    }
    const rawCode = String(err?.code || '');
    if (rawCode.includes('already-exists')) {
      sendJson(res, 409, { error: 'Kehadiran Anda sudah tercatat pada sesi ini.' }, corsOrigin);
      return;
    }
    if (rawCode.includes('aborted') || rawCode.includes('failed-precondition')) {
      sendJson(
        res,
        409,
        { error: 'Status sesi atau presensi berubah bersamaan. Silakan perbarui lalu coba lagi.' },
        corsOrigin
      );
      return;
    }
    if (rawCode.includes('permission-denied')) {
      sendJson(res, 403, { error: err.message || 'Akses ditolak oleh Firestore Security Rules.' }, corsOrigin);
      return;
    }
    sendJson(res, 502, { error: err?.message || 'Gagal menyimpan presensi ke Firestore.' }, corsOrigin);
  }
}

module.exports = {
  calculateHaversineDistanceMeters,
  handleLocationAttendanceCheckIn,
};
