/**
 * Real Firebase Cloud Messaging (FCM) Service & Persistent Notification Outbox
 * Pertemuan-9 / Sprint 4 — Server-side dispatch via Firebase Admin SDK.
 *
 * Fitur:
 * - Registrasi & pencabutan token perangkat per UID (multi-device per user, reassign aman saat ganti akun)
 * - Deduplication & idempotency berbasis eventKey deterministik (zero duplikat saat retry)
 * - Persistent outbox (/pertemuan9Data/app/notificationOutbox) + bounded retry untuk error transien
 * - Automatic cleanup token invalid / unregistered
 * - Strict recipient filtering (tidak pernah broadcast ke seluruh pengguna project)
 * - Jujur terhadap status pengiriman ('accepted_by_fcm' != jaminan diterima perangkat)
 */
'use strict';

const crypto = require('node:crypto');
const {
  FieldValue,
  getFirebaseAdminState,
  p9Col,
  p9Doc,
  authenticateRequest,
  buildAuditLogPayload,
} = require('./firebaseAdminBackend.cjs');

let mockFcmTransport = null;

function setFcmMockTransportForTest(transport) {
  mockFcmTransport = transport;
}

function hashDeviceToken(token) {
  return crypto.createHash('sha256').update(String(token || '').trim()).digest('hex').slice(0, 40);
}

function sanitizeKeySegment(val) {
  return String(val || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 72);
}

const VALID_PLATFORMS = new Set(['web', 'android', 'ios']);

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

const TRANSIENT_FCM_CODES = new Set([
  'messaging/server-unavailable',
  'messaging/internal-error',
  'messaging/unknown-error',
]);

/**
 * POST /api/devices/register
 * Mendaftarkan token FCM perangkat untuk UID yang terautentikasi.
 * Jika token sebelumnya terdaftar pada akun lain (ganti akun tanpa logout),
 * token langsung dipindahkan ke UID baru agar akun lama tidak menerima notifikasi lagi.
 */
async function handleRegisterDeviceToken(req, res, { rawBody, corsOrigin, sendJson, isRateLimited }) {
  const caller = await authenticateRequest(req);
  if (isRateLimited && isRateLimited(`dev-reg:${caller.uid}`)) {
    sendJson(res, 429, { error: 'Terlalu banyak permintaan registrasi perangkat. Coba lagi sebentar.' }, corsOrigin);
    return;
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const platform = typeof body.platform === 'string' ? body.platform.trim().toLowerCase() : 'web';
  const deviceLabel =
    typeof body.deviceLabel === 'string' ? body.deviceLabel.trim().slice(0, 120) : `${platform}-device`;

  if (!token || token.length < 16 || token.length > 4096) {
    sendJson(res, 400, { error: 'Token FCM perangkat tidak valid.' }, corsOrigin);
    return;
  }
  if (!VALID_PLATFORMS.has(platform)) {
    sendJson(res, 400, { error: 'Platform perangkat harus web, android, atau ios.' }, corsOrigin);
    return;
  }

  const tokenHash = hashDeviceToken(token);
  const nowIso = new Date().toISOString();
  const tokenRef = p9Doc(caller.db, 'deviceTokens', tokenHash);

  try {
    const existing = await tokenRef.get();
    const reassignedFromOtherUid = existing.exists && existing.data()?.uid !== caller.uid;

    await tokenRef.set({
      tokenHash,
      token,
      uid: caller.uid,
      role: caller.role,
      platform,
      deviceLabel,
      active: true,
      lastSeenAt: nowIso,
      updatedAt: nowIso,
      createdAt: existing.exists ? existing.data()?.createdAt || nowIso : nowIso,
      serverTimestamp: FieldValue.serverTimestamp(),
    });

    sendJson(
      res,
      200,
      {
        registered: true,
        tokenId: tokenHash,
        platform,
        reassignedFromOtherUid,
      },
      corsOrigin
    );
  } catch (err) {
    sendJson(res, 502, { error: err?.message || 'Gagal mendaftarkan token perangkat.' }, corsOrigin);
  }
}

/**
 * POST /api/devices/unregister
 * Menonaktifkan token perangkat saat logout / pergantian akun / izin dicabut.
 */
async function handleUnregisterDeviceToken(req, res, { rawBody, corsOrigin, sendJson, isRateLimited }) {
  const caller = await authenticateRequest(req, { requireProfile: false });
  if (isRateLimited && isRateLimited(`dev-unreg:${caller.uid}`)) {
    sendJson(res, 429, { error: 'Terlalu banyak permintaan pencabutan perangkat. Coba lagi sebentar.' }, corsOrigin);
    return;
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const nowIso = new Date().toISOString();

  try {
    if (token) {
      const tokenHash = hashDeviceToken(token);
      const tokenRef = p9Doc(caller.db, 'deviceTokens', tokenHash);
      const snap = await tokenRef.get();
      if (snap.exists && snap.data()?.uid === caller.uid) {
        await tokenRef.update({
          active: false,
          unregisteredAt: nowIso,
          updatedAt: nowIso,
        });
      }
      sendJson(res, 200, { unregistered: true, scope: 'single_device' }, corsOrigin);
      return;
    }

    // Fallback: jika token tidak dikirim, nonaktifkan seluruh token aktif milik UID ini saat logout
    const activeSnaps = await p9Col(caller.db, 'deviceTokens')
      .where('uid', '==', caller.uid)
      .where('active', '==', true)
      .get();

    const batch = caller.db.batch();
    for (const docSnap of activeSnaps.docs) {
      batch.update(docSnap.ref, {
        active: false,
        unregisteredAt: nowIso,
        updatedAt: nowIso,
      });
    }
    if (!activeSnaps.empty) {
      await batch.commit();
    }

    sendJson(
      res,
      200,
      { unregistered: true, scope: 'all_user_devices', count: activeSnaps.size },
      corsOrigin
    );
  } catch (err) {
    sendJson(res, 502, { error: err?.message || 'Gagal mencabut token perangkat.' }, corsOrigin);
  }
}

/**
 * Mengirim push FCM ke daftar token dengan retry terbatas (maks 2 kali untuk error transien)
 * dan pembersihan otomatis token invalid/unregistered.
 */
async function sendMulticastWithRetry(db, tokens, tokenDocIds, payload) {
  const adminState = getFirebaseAdminState();
  const sender = mockFcmTransport || adminState.messaging;
  if (!sender || !tokens.length) {
    return {
      status: tokens.length === 0 ? 'no_active_devices' : 'fcm_unavailable_in_emulator',
      acceptedCount: 0,
      failedCount: 0,
      invalidTokensCleaned: 0,
      attempts: 0,
      lastError: tokens.length === 0 ? null : 'FCM Admin SDK tidak aktif pada mode Emulator.',
    };
  }

  let pendingTokens = [...tokens];
  let pendingIds = [...tokenDocIds];
  let acceptedCount = 0;
  let failedCount = 0;
  let invalidTokensCleaned = 0;
  let attempts = 0;
  let lastError = null;
  let iamDenied = false;

  const MAX_ATTEMPTS = 2;
  while (pendingTokens.length > 0 && attempts < MAX_ATTEMPTS) {
    attempts += 1;
    try {
      const multicastMessage = {
        tokens: pendingTokens,
        notification: {
          title: payload.title,
          body: payload.message,
        },
        data: {
          type: String(payload.type || 'general'),
          link: String(payload.link || '/notifications'),
          eventKey: String(payload.eventKey || ''),
          ...(payload.billId ? { billId: String(payload.billId) } : {}),
          ...(payload.sessionId ? { sessionId: String(payload.sessionId) } : {}),
          ...(payload.labId ? { labId: String(payload.labId) } : {}),
        },
        webpush: {
          notification: {
            title: payload.title,
            body: payload.message,
          },
          fcmOptions: {
            link: String(payload.link || '/notifications'),
          },
        },
        android: {
          priority: 'high',
          notification: {
            channelId: 'praktiku-default',
            title: payload.title,
            body: payload.message,
          },
        },
      };

      const resp = await sender.sendEachForMulticast(multicastMessage);
      const nextTokens = [];
      const nextIds = [];
      const invalidIdsToDeactivate = [];

      resp.responses.forEach((r, idx) => {
        if (r.success) {
          acceptedCount += 1;
          return;
        }
        const errCode = r.error?.code || '';
        const errMsg = r.error?.message || 'FCM send error';
        lastError = `${errCode}: ${errMsg}`.slice(0, 240);

        if (
          errCode === 'messaging/mismatched-credential' ||
          errCode === 'messaging/authentication-error' ||
          /cloudmessaging\.messages\.create/i.test(errMsg)
        ) {
          iamDenied = true;
          failedCount += 1;
          return;
        }
        if (INVALID_TOKEN_CODES.has(errCode)) {
          invalidIdsToDeactivate.push(pendingIds[idx]);
          failedCount += 1;
          return;
        }
        if (TRANSIENT_FCM_CODES.has(errCode) && attempts < MAX_ATTEMPTS) {
          nextTokens.push(pendingTokens[idx]);
          nextIds.push(pendingIds[idx]);
          return;
        }
        failedCount += 1;
      });

      if (invalidIdsToDeactivate.length > 0) {
        const nowIso = new Date().toISOString();
        const batch = db.batch();
        for (const tid of invalidIdsToDeactivate) {
          batch.update(p9Doc(db, 'deviceTokens', tid), {
            active: false,
            invalidatedAt: nowIso,
            invalidReason: 'fcm_token_invalid_or_unregistered',
          });
        }
        await batch.commit().catch(() => {});
        invalidTokensCleaned += invalidIdsToDeactivate.length;
      }

      pendingTokens = nextTokens;
      pendingIds = nextIds;
    } catch (err) {
      const errCode = err?.code || '';
      const errMsg = err?.message || 'FCM API error';
      lastError = `${errCode}: ${errMsg}`.slice(0, 240);
      if (/cloudmessaging\.messages\.create/i.test(errMsg) || errCode === 'messaging/mismatched-credential') {
        iamDenied = true;
        failedCount += pendingTokens.length;
        break;
      }
      if (attempts >= MAX_ATTEMPTS) {
        failedCount += pendingTokens.length;
      }
    }
  }

  let status = 'failed';
  if (iamDenied) status = 'iam_denied';
  else if (acceptedCount > 0) status = 'accepted_by_fcm';

  return {
    status,
    acceptedCount,
    failedCount,
    invalidTokensCleaned,
    attempts,
    lastError,
  };
}

/**
 * Dispatcher bisnis utama:
 * 1. Menulis notifikasi persisten ke /pertemuan9Data/app/notifications secara idempoten (skip jika eventKey sudah ada)
 * 2. Menulis outbox persisten ke /pertemuan9Data/app/notificationOutbox
 * 3. Mengirim push FCM ke seluruh perangkat aktif milik masing-masing penerima yang berhak
 */
async function dispatchBusinessNotification(
  db,
  {
    eventKey,
    type,
    title,
    message,
    link = '/notifications',
    recipientUids = [],
    billId = null,
    paymentId = null,
    sessionId = null,
    labId = null,
    skipInAppWrite = false,
  }
) {
  const uniqueRecipients = Array.from(new Set(recipientUids.filter((u) => typeof u === 'string' && u.trim())));
  if (!uniqueRecipients.length) {
    return { recipientCount: 0, dispatches: [] };
  }

  const cleanEventKey = sanitizeKeySegment(eventKey || `${type}_${Date.now()}`);
  const nowIso = new Date().toISOString();
  const dispatches = [];

  for (const uid of uniqueRecipients) {
    const outboxId = `outbox_${cleanEventKey}_${sanitizeKeySegment(uid)}`;
    const outboxRef = p9Doc(db, 'notificationOutbox', outboxId);
    const notifId = `notif_${cleanEventKey}_${sanitizeKeySegment(uid)}`;
    const notifRef = p9Doc(db, 'notifications', notifId);

    // Idempotency guard: jika outbox untuk event+recipient ini sudah diproses, jangan kirim ulang
    const alreadyExists = await db.runTransaction(async (tx) => {
      const existingOutbox = await tx.get(outboxRef);
      if (existingOutbox.exists) {
        return true;
      }
      if (!skipInAppWrite) {
        const existingNotif = await tx.get(notifRef);
        if (!existingNotif.exists) {
          tx.set(notifRef, {
            recipientUid: uid,
            type,
            title,
            message,
            link,
            billId: billId || null,
            paymentId: paymentId || null,
            sessionId: sessionId || null,
            labId: labId || null,
            isRead: false,
            readAt: null,
            createdAt: nowIso,
            serverTimestamp: FieldValue.serverTimestamp(),
          });
        }
      }
      tx.set(outboxRef, {
        eventKey: cleanEventKey,
        recipientUid: uid,
        type,
        title,
        message,
        link,
        status: 'queued',
        attempts: 0,
        acceptedCount: 0,
        failedCount: 0,
        invalidTokensCleaned: 0,
        lastError: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        serverTimestamp: FieldValue.serverTimestamp(),
      });
      return false;
    });

    if (alreadyExists) {
      dispatches.push({ uid, deduplicated: true, status: 'deduplicated' });
      continue;
    }

    // Cek apakah akun masih ada & aktif sebelum dispatch FCM
    const userSnap = await p9Doc(db, 'users', uid).get();
    if (!userSnap.exists || userSnap.data()?.disabled === true) {
      await outboxRef.update({
        status: 'recipient_inactive',
        updatedAt: new Date().toISOString(),
      });
      dispatches.push({ uid, deduplicated: false, status: 'recipient_inactive' });
      continue;
    }

    const tokenSnaps = await p9Col(db, 'deviceTokens')
      .where('uid', '==', uid)
      .where('active', '==', true)
      .get();

    const tokens = [];
    const tokenIds = [];
    for (const d of tokenSnaps.docs) {
      const td = d.data() || {};
      if (td.token && td.uid === uid) {
        tokens.push(td.token);
        tokenIds.push(d.id);
      }
    }

    const fcmResult = await sendMulticastWithRetry(db, tokens, tokenIds, {
      eventKey: cleanEventKey,
      type,
      title,
      message,
      link,
      billId,
      sessionId,
      labId,
    });

    await outboxRef.update({
      status: fcmResult.status,
      attempts: fcmResult.attempts,
      acceptedCount: fcmResult.acceptedCount,
      failedCount: fcmResult.failedCount,
      invalidTokensCleaned: fcmResult.invalidTokensCleaned,
      lastError: fcmResult.lastError,
      updatedAt: new Date().toISOString(),
    });

    dispatches.push({ uid, deduplicated: false, ...fcmResult });
  }

  return { recipientCount: uniqueRecipients.length, dispatches };
}

/**
 * Helper penerima berdasarkan membership laboratorium & kepemilikan Aslab
 */
async function resolveLabRecipients(db, labId, { includePraktikan = false, includeAsprak = false, includeAslab = false, excludeUid = null } = {}) {
  const recipients = new Set();
  if (!labId) return [];

  if (includeAslab) {
    const labSnap = await p9Doc(db, 'laboratories', labId).get();
    const aslabUid = labSnap.exists ? labSnap.data()?.aslabUid : null;
    if (aslabUid) recipients.add(aslabUid);
  }

  if (includePraktikan || includeAsprak) {
    const memSnaps = await p9Col(db, 'labMemberships')
      .where('labId', '==', labId)
      .where('status', '==', 'active')
      .get();
    for (const d of memSnaps.docs) {
      const m = d.data() || {};
      if (includePraktikan && m.role === 'praktikan' && m.userUid) recipients.add(m.userUid);
      if (includeAsprak && m.role === 'asprak' && m.userUid) recipients.add(m.userUid);
    }
  }

  if (excludeUid) recipients.delete(excludeUid);
  return Array.from(recipients);
}

/**
 * POST /api/notifications/event
 * Endpoint tepercaya untuk memicu notifikasi FCM + in-app dari event sesi, izin, dan booking ruangan.
 * Otorisasi & daftar penerima 100% dihitung ulang di sisi server dari Firestore (tidak mempercayai recipient dari client).
 */
async function handleBusinessNotificationEvent(req, res, { rawBody, corsOrigin, sendJson, isRateLimited }) {
  const caller = await authenticateRequest(req);
  if (isRateLimited && isRateLimited(`fcm-evt:${caller.uid}`)) {
    sendJson(res, 429, { error: 'Terlalu banyak permintaan notifikasi dalam 1 menit. Coba lagi sebentar.' }, corsOrigin);
    return;
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  const eventType = String(body.eventType || '').trim();
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  const labIdInput = typeof body.labId === 'string' ? body.labId.trim() : '';
  const leaveId = typeof body.leaveId === 'string' ? body.leaveId.trim() : '';
  const customNonce = typeof body.eventKey === 'string' ? body.eventKey.trim() : '';

  const db = caller.db;

  try {
    if (
      eventType === 'session_created' ||
      eventType === 'session_updated' ||
      eventType === 'session_cancelled' ||
      eventType === 'attendance_opened' ||
      eventType === 'attendance_closed' ||
      eventType === 'booking_changed'
    ) {
      if (caller.role !== 'asprak' && caller.role !== 'aslab') {
        sendJson(res, 403, { error: 'Hanya Asprak atau Aslab yang dapat memicu notifikasi sesi/booking.' }, corsOrigin);
        return;
      }

      let sessionData = null;
      if (sessionId) {
        const sSnap = await p9Doc(db, 'sessions', sessionId).get();
        if (sSnap.exists) sessionData = sSnap.data() || {};
      }
      const labId = String(sessionData?.labId || labIdInput || '');
      if (!labId) {
        sendJson(res, 400, { error: 'labId atau sessionId valid diperlukan.' }, corsOrigin);
        return;
      }

      // Verifikasi bahwa pemanggil berhak atas lab ini
      if (caller.role === 'aslab') {
        const labSnap = await p9Doc(db, 'laboratories', labId).get();
        if (!labSnap.exists || labSnap.data()?.aslabUid !== caller.uid) {
          sendJson(res, 403, { error: 'Anda bukan Aslab pemilik laboratorium ini.' }, corsOrigin);
          return;
        }
      } else {
        const memSnap = await p9Doc(db, 'labMemberships', `${labId}_${caller.uid}`).get();
        if (!memSnap.exists || memSnap.data()?.status !== 'active' || memSnap.data()?.role !== 'asprak') {
          sendJson(res, 403, { error: 'Anda bukan Asprak aktif pada laboratorium ini.' }, corsOrigin);
          return;
        }
      }

      const sessionName = String(sessionData?.practicumName || body.practicumName || 'Sesi Praktikum');
      const labName = String(sessionData?.labName || body.labName || 'Laboratorium');
      const dateStr = String(sessionData?.date || body.date || '');
      const timeStr = sessionData?.startTime && sessionData?.endTime
        ? `${sessionData.startTime}-${sessionData.endTime} WIB`
        : '';

      const eventMetaMap = {
        session_created: {
          title: 'Sesi Praktikum Baru Dijadwalkan',
          message: `${sessionName} di ${labName}${dateStr ? ` (${dateStr} ${timeStr})` : ''}.`,
          link: sessionId ? `/detail?id=${encodeURIComponent(sessionId)}` : '/schedule',
          opts: { includePraktikan: true, includeAslab: true, excludeUid: caller.uid },
        },
        session_updated: {
          title: 'Perubahan Jadwal Sesi Praktikum',
          message: `Jadwal ${sessionName} di ${labName} diperbarui${dateStr ? ` menjadi ${dateStr} ${timeStr}` : ''}.`,
          link: sessionId ? `/detail?id=${encodeURIComponent(sessionId)}` : '/schedule',
          opts: { includePraktikan: true, includeAslab: true, excludeUid: caller.uid },
        },
        session_cancelled: {
          title: 'Sesi Praktikum Dibatalkan',
          message: `Sesi ${sessionName} di ${labName} telah dibatalkan/dihapus.`,
          link: '/schedule',
          opts: { includePraktikan: true, includeAslab: true, excludeUid: caller.uid },
        },
        attendance_opened: {
          title: 'Presensi Praktikum Dibuka',
          message: `Presensi untuk ${sessionName} (${labName}) kini dibuka. Silakan hadir sesuai radius lab.`,
          link: sessionId ? `/attendance/${encodeURIComponent(sessionId)}` : '/schedule',
          opts: { includePraktikan: true, includeAslab: false, excludeUid: caller.uid },
        },
        attendance_closed: {
          title: 'Presensi Praktikum Ditutup',
          message: `Presensi untuk ${sessionName} (${labName}) telah ditutup.`,
          link: sessionId ? `/detail?id=${encodeURIComponent(sessionId)}` : '/history',
          opts: { includePraktikan: true, includeAslab: true, excludeUid: caller.uid },
        },
        booking_changed: {
          title: 'Perubahan Booking Ruangan Lab',
          message: `Booking ruangan ${labName} untuk ${sessionName}${dateStr ? ` (${dateStr} ${timeStr})` : ''} telah diperbarui.`,
          link: '/schedule',
          opts: { includePraktikan: false, includeAsprak: true, includeAslab: true, excludeUid: caller.uid },
        },
      };

      const meta = eventMetaMap[eventType];
      const recipientUids = await resolveLabRecipients(db, labId, meta.opts);
      const eventKey = customNonce || `${eventType}_${sessionId || labId}_${Math.floor(Date.now() / 5000)}`;

      const result = await dispatchBusinessNotification(db, {
        eventKey,
        type: eventType,
        title: meta.title,
        message: meta.message,
        link: meta.link,
        recipientUids,
        sessionId: sessionId || null,
        labId,
      });

      await p9Col(db, 'auditLogs')
        .doc()
        .set(
          buildAuditLogPayload({
            actorUid: caller.uid,
            actorRole: caller.role,
            action: `notify_${eventType}`,
            targetType: sessionId ? 'session' : 'laboratory',
            targetId: sessionId || labId,
            details: { recipientCount: result.recipientCount },
          })
        );

      sendJson(res, 200, { ok: true, eventType, ...result }, corsOrigin);
      return;
    }

    if (eventType === 'leave_submitted') {
      if (caller.role !== 'praktikan') {
        sendJson(res, 403, { error: 'Hanya Praktikan yang dapat memicu notifikasi pengajuan izin.' }, corsOrigin);
        return;
      }
      if (!leaveId) {
        sendJson(res, 400, { error: 'leaveId wajib diisi.' }, corsOrigin);
        return;
      }
      const leaveSnap = await p9Doc(db, 'leaveRequests', leaveId).get();
      if (!leaveSnap.exists || leaveSnap.data()?.studentUid !== caller.uid) {
        sendJson(res, 403, { error: 'Pengajuan izin tidak valid atau bukan milik Anda.' }, corsOrigin);
        return;
      }
      const leaveData = leaveSnap.data() || {};
      const labId = String(leaveData.labId || '');
      const recipientUids = labId
        ? await resolveLabRecipients(db, labId, { includeAsprak: true, includeAslab: true, excludeUid: caller.uid })
        : leaveData.assistantUid
          ? [leaveData.assistantUid]
          : [];

      const result = await dispatchBusinessNotification(db, {
        eventKey: customNonce || `leave_submitted_${leaveId}`,
        type: 'leave_submitted',
        title: 'Pengajuan Izin Praktikan Baru',
        message: `${caller.name} mengajukan izin pada sesi ${leaveData.practicumName || leaveData.sessionId}.`,
        link: '/leave',
        recipientUids,
        sessionId: leaveData.sessionId || null,
        labId: labId || null,
      });

      sendJson(res, 200, { ok: true, eventType, ...result }, corsOrigin);
      return;
    }

    sendJson(res, 400, { error: `eventType "${eventType}" tidak dikenali.` }, corsOrigin);
  } catch (err) {
    sendJson(res, err?.statusCode || 502, { error: err?.message || 'Gagal memproses notifikasi bisnis.' }, corsOrigin);
  }
}

module.exports = {
  setFcmMockTransportForTest,
  hashDeviceToken,
  handleRegisterDeviceToken,
  handleUnregisterDeviceToken,
  handleBusinessNotificationEvent,
  dispatchBusinessNotification,
  resolveLabRecipients,
};
