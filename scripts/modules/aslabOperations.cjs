const {
  FieldValue,
  p9Col,
  p9Doc,
  authenticateRequest,
  buildAuditLogPayload,
  normalizeRole,
} = require('./firebaseAdminBackend.cjs');
const { dispatchBusinessNotification } = require('./fcmNotificationService.cjs');

const MAX_BULK_ROWS = 500;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function isValidCoord(lat, lon) {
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

function normalizeEmailKey(email) {
  return String(email || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_');
}

async function verifyAslabOwnsCourse(db, aslabUid, courseId) {
  const snap = await p9Doc(db, 'courses', courseId).get();
  if (!snap.exists) {
    throw createHttpError(404, 'Mata kuliah tidak ditemukan.');
  }
  const data = snap.data() || {};
  if (data.aslabUid === aslabUid) return data;

  const assignSnap = await p9Doc(db, 'courseAssignments', `${courseId}_${aslabUid}`).get();
  if (assignSnap.exists) return data;

  throw createHttpError(403, 'Anda tidak memiliki wewenang atas mata kuliah ini.');
}

async function verifyAslabOwnsLab(db, aslabUid, labId) {
  const snap = await p9Doc(db, 'laboratories', labId).get();
  if (!snap.exists) {
    throw createHttpError(404, 'Laboratorium tidak ditemukan.');
  }
  const data = snap.data() || {};
  if (data.aslabUid === aslabUid) return { id: snap.id, ...data };
  if (data.courseId) {
    await verifyAslabOwnsCourse(db, aslabUid, data.courseId);
    return { id: snap.id, ...data };
  }
  throw createHttpError(403, 'Anda tidak memiliki wewenang atas laboratorium ini.');
}

/**
 * BULK INSERT 1 — Laboratorium berdasarkan satu mata kuliah
 * POST /api/aslab/bulk-import/laboratories
 */
async function handleBulkImportLaboratories(req, res, { rawBody, corsOrigin, sendJson }) {
  const caller = await authenticateRequest(req);
  if (caller.role !== 'aslab') {
    sendJson(res, 403, { error: 'Hanya Aslab yang dapat melakukan bulk import laboratorium.' }, corsOrigin);
    return;
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  const courseId = typeof body.courseId === 'string' ? body.courseId.trim() : '';
  const rows = Array.isArray(body.rows) ? body.rows : [];
  if (!courseId) {
    sendJson(res, 400, { error: 'courseId wajib dipilih.' }, corsOrigin);
    return;
  }
  if (!rows.length || rows.length > MAX_BULK_ROWS) {
    sendJson(res, 400, { error: `Jumlah baris import harus antara 1 hingga ${MAX_BULK_ROWS}.` }, corsOrigin);
    return;
  }

  const db = caller.db;
  try {
    const courseData = await verifyAslabOwnsCourse(db, caller.uid, courseId);
    const nowIso = new Date().toISOString();
    const created = [];
    const skipped = [];
    const seenCodes = new Set();

    for (const row of rows) {
      const labCode = String(row.lab_code || row.labCode || '').trim().toUpperCase();
      const labName = String(row.lab_name || row.name || '').trim();
      const locationName = String(row.location_name || row.locationName || '').trim();
      const latitude = Number(row.latitude);
      const longitude = Number(row.longitude);
      const radiusMeters = Number(row.radius_meters ?? row.radiusMeters ?? 100);
      const maxAccuracyMeters = Number(row.max_accuracy_meters ?? row.maxAccuracyMeters ?? 100);
      const gracePeriodMinutes = Number(row.grace_period_minutes ?? row.gracePeriodMinutes ?? 10);
      const lateFineAmount = Number(row.late_fine_amount ?? row.lateFineAmount ?? 5000);

      if (
        !labCode ||
        !/^[A-Z0-9_-]{2,32}$/.test(labCode) ||
        !labName ||
        !locationName ||
        !isValidCoord(latitude, longitude) ||
        !Number.isFinite(radiusMeters) ||
        radiusMeters < 10 ||
        radiusMeters > 5000 ||
        !Number.isInteger(gracePeriodMinutes) ||
        gracePeriodMinutes < 0 ||
        gracePeriodMinutes > 180 ||
        !Number.isInteger(lateFineAmount) ||
        lateFineAmount < 0 ||
        lateFineAmount > 1_000_000
      ) {
        skipped.push({ labCode: labCode || '(kosong)', reason: 'Data baris tidak valid.' });
        continue;
      }

      if (seenCodes.has(labCode)) {
        skipped.push({ labCode, reason: 'Duplikat dalam batch import.' });
        continue;
      }
      seenCodes.add(labCode);

      const labId = `lab_${courseId}_${labCode.toLowerCase()}`;
      const labRef = p9Doc(db, 'laboratories', labId);
      const existing = await labRef.get();
      if (existing.exists) {
        skipped.push({ labCode, reason: 'Laboratorium dengan kode ini sudah terdaftar.' });
        continue;
      }

      const docData = {
        labCode,
        courseId,
        courseName: courseData.name || courseId,
        name: labName,
        locationName,
        latitude,
        longitude,
        radiusMeters,
        maxAccuracyMeters:
          Number.isFinite(maxAccuracyMeters) && maxAccuracyMeters >= 5 && maxAccuracyMeters <= 500
            ? maxAccuracyMeters
            : 100,
        gracePeriodMinutes,
        lateFineAmount,
        isActive: true,
        aslabUid: caller.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
        serverTimestamp: FieldValue.serverTimestamp(),
      };

      await labRef.set(docData);
      created.push({ id: labId, labCode, name: labName });
    }

    await p9Col(db, 'auditLogs')
      .doc()
      .set(
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: 'aslab',
          action: 'bulk_import_laboratories',
          targetType: 'course',
          targetId: courseId,
          details: { createdCount: created.length, skippedCount: skipped.length },
        })
      );

    sendJson(
      res,
      201,
      {
        kind: 'laboratories',
        courseId,
        importedCount: created.length,
        skippedCount: skipped.length,
        created,
        skipped,
      },
      corsOrigin
    );
  } catch (err) {
    if (err?.statusCode) {
      sendJson(res, err.statusCode, { error: err.message }, corsOrigin);
      return;
    }
    sendJson(res, 502, { error: err?.message || 'Gagal melakukan bulk import laboratorium.' }, corsOrigin);
  }
}

/**
 * Helper terpisah untuk Bulk Insert 2 (Praktikan) dan Bulk Insert 3 (Asprak)
 */
async function processLabMemberBulkImport(req, res, targetRole, { rawBody, corsOrigin, sendJson }) {
  const caller = await authenticateRequest(req);
  if (caller.role !== 'aslab') {
    sendJson(res, 403, { error: `Hanya Aslab yang dapat melakukan bulk import ${targetRole}.` }, corsOrigin);
    return;
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  const labId = typeof body.labId === 'string' ? body.labId.trim() : '';
  const rows = Array.isArray(body.rows) ? body.rows : [];
  if (!labId) {
    sendJson(res, 400, { error: 'labId wajib dipilih sebelum import.' }, corsOrigin);
    return;
  }
  if (!rows.length || rows.length > MAX_BULK_ROWS) {
    sendJson(res, 400, { error: `Jumlah baris import harus antara 1 hingga ${MAX_BULK_ROWS}.` }, corsOrigin);
    return;
  }

  const db = caller.db;
  try {
    const labData = await verifyAslabOwnsLab(db, caller.uid, labId);
    const nowIso = new Date().toISOString();
    const linkedExisting = [];
    const createdInvitations = [];
    const skipped = [];
    const seenEmails = new Set();

    for (const row of rows) {
      const nim = String(row.nim || '').trim();
      const nama = String(row.nama || row.name || '').trim();
      const email = String(row.email || '').trim().toLowerCase();

      if (!EMAIL_REGEX.test(email)) {
        skipped.push({ email: email || '(kosong)', reason: 'Format email tidak valid.' });
        continue;
      }
      if (!nama || nama.length < 2) {
        skipped.push({ email, reason: 'Nama minimal 2 karakter.' });
        continue;
      }
      // NIM wajib untuk Praktikan; opsional untuk Asprak (jika diisi minimal 4 karakter)
      if (targetRole === 'praktikan' && (!nim || nim.length < 4)) {
        skipped.push({ email, reason: 'NIM Praktikan wajib diisi (minimal 4 karakter).' });
        continue;
      }
      if (targetRole === 'asprak' && nim && nim.length < 4) {
        skipped.push({ email, reason: 'Jika diisi, NIM Asprak minimal 4 karakter.' });
        continue;
      }
      if (seenEmails.has(email)) {
        skipped.push({ email, reason: 'Duplikat email dalam batch import.' });
        continue;
      }
      seenEmails.add(email);

      // Cari user yang sudah terdaftar di pertemuan9Data/app/users berdasarkan email
      const userQuery = await p9Col(db, 'users').where('email', '==', email).limit(1).get();
      let matchedUserDoc = userQuery.empty ? null : userQuery.docs[0];

      // Jika belum ada di P9 users tetapi sudah terdaftar di Firebase Auth, kaitkan UID secara aman
      if (!matchedUserDoc) {
        try {
          const authRec = await caller.auth.getUserByEmail(email);
          if (authRec?.uid) {
            const p9UserRef = p9Doc(db, 'users', authRec.uid);
            await p9UserRef.set(
              {
                uid: authRec.uid,
                name: nama,
                email,
                nim,
                role: targetRole,
                createdAt: nowIso,
                updatedAt: nowIso,
              },
              { merge: true }
            );
            matchedUserDoc = await p9UserRef.get();
          }
        } catch {
          // Email belum terdaftar di Firebase Auth -> buat pending invitation (tanpa password bersama)
        }
      }

      if (matchedUserDoc) {
        const userUid = matchedUserDoc.id;
        const userData = matchedUserDoc.data() || {};
        if (normalizeRole(userData.role) === 'aslab') {
          skipped.push({
            email,
            reason: `Akun ini berstatus Aslab sehingga tidak dapat ditambahkan sebagai ${targetRole}.`,
          });
          continue;
        }
        const memId = `${labId}_${userUid}`;
        const memRef = p9Doc(db, 'labMemberships', memId);
        const existingMem = await memRef.get();

        if (existingMem.exists && existingMem.data()?.status === 'active' && existingMem.data()?.role === targetRole) {
          skipped.push({ email, reason: `Sudah terdaftar aktif sebagai ${targetRole} di laboratorium ini.` });
          continue;
        }

        await db.runTransaction(async (tx) => {
          // Jika bulk import Asprak, promosikan role pengguna non-aslab ke asprak secara aman
          if (targetRole === 'asprak' && normalizeRole(userData.role) !== 'aslab') {
            tx.set(
              p9Doc(db, 'users', userUid),
              { role: 'asprak', nim: userData.nim || nim, updatedAt: nowIso },
              { merge: true }
            );
          } else if (nim && !userData.nim) {
            tx.set(p9Doc(db, 'users', userUid), { nim, updatedAt: nowIso }, { merge: true });
          }

          tx.set(memRef, {
            labId,
            labName: labData.name,
            courseId: labData.courseId || '',
            courseName: labData.courseName || '',
            userUid,
            userName: userData.name || nama,
            userEmail: email,
            nim: userData.nim || nim,
            role: targetRole,
            status: 'active',
            assignedBy: caller.uid,
            assignedAt: nowIso,
            updatedAt: nowIso,
          });
        });

        linkedExisting.push({ uid: userUid, email, name: userData.name || nama });
      } else {
        // Email baru -> mekanisme pending invitation yang diverifikasi saat registrasi
        const invId = `${labId}_${targetRole}_${normalizeEmailKey(email)}`;
        const invRef = p9Doc(db, 'invitations', invId);
        const existingInv = await invRef.get();
        if (existingInv.exists && existingInv.data()?.status === 'pending') {
          skipped.push({ email, reason: 'Undangan pending untuk email ini sudah tercatat di laboratorium ini.' });
          continue;
        }

        await invRef.set({
          email,
          nim,
          name: nama,
          role: targetRole,
          labId,
          labName: labData.name,
          courseId: labData.courseId || '',
          status: 'pending',
          invitedBy: caller.uid,
          createdAt: nowIso,
          serverTimestamp: FieldValue.serverTimestamp(),
        });
        createdInvitations.push({ id: invId, email, name: nama });
      }
    }

    await p9Col(db, 'auditLogs')
      .doc()
      .set(
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: 'aslab',
          action: `bulk_import_${targetRole}`,
          targetType: 'laboratory',
          targetId: labId,
          details: {
            linkedCount: linkedExisting.length,
            invitedCount: createdInvitations.length,
            skippedCount: skipped.length,
          },
        })
      );

    if (linkedExisting.length > 0) {
      await dispatchBusinessNotification(db, {
        eventKey: `lab_assigned_${labId}_${targetRole}_${Date.now()}`,
        type: 'lab_assigned',
        title: targetRole === 'asprak' ? 'Penugasan Laboratorium Asprak' : 'Penempatan Laboratorium Praktikan',
        message: `Anda telah ditugaskan sebagai ${targetRole === 'asprak' ? 'Asisten Praktikum' : 'Praktikan'} pada ${labData.name}.`,
        link: '/schedule',
        recipientUids: linkedExisting.map((u) => u.uid),
        labId,
      }).catch(() => {});
    }

    sendJson(
      res,
      201,
      {
        kind: targetRole,
        labId,
        importedCount: linkedExisting.length + createdInvitations.length,
        linkedExistingCount: linkedExisting.length,
        invitedCount: createdInvitations.length,
        skippedCount: skipped.length,
        linkedExisting,
        createdInvitations,
        skipped,
      },
      corsOrigin
    );
  } catch (err) {
    if (err?.statusCode) {
      sendJson(res, err.statusCode, { error: err.message }, corsOrigin);
      return;
    }
    sendJson(res, 502, { error: err?.message || `Gagal melakukan bulk import ${targetRole}.` }, corsOrigin);
  }
}

async function handleBulkImportPraktikan(req, res, ctx) {
  return processLabMemberBulkImport(req, res, 'praktikan', ctx);
}

async function handleBulkImportAsprak(req, res, ctx) {
  return processLabMemberBulkImport(req, res, 'asprak', ctx);
}

/**
 * POST /api/aslab/memberships/transfer
 * Transaksi atomik untuk:
 * - Memindahkan Praktikan antar laboratorium yang dikelola Aslab
 * - Memindahkan / mengubah / menghapus assignment Asprak secara aman
 * Riwayat presensi, tagihan, dan jadwal sesi lama tetap utuh.
 */
async function handleMembershipTransfer(req, res, { rawBody, corsOrigin, sendJson }) {
  const caller = await authenticateRequest(req);
  if (caller.role !== 'aslab') {
    sendJson(res, 403, { error: 'Hanya Aslab yang dapat mengubah distribusi atau memindahkan pengguna.' }, corsOrigin);
    return;
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  const action = body.action === 'remove' ? 'remove' : 'transfer';
  const userUid = typeof body.userUid === 'string' ? body.userUid.trim() : '';
  const fromLabId = typeof body.fromLabId === 'string' ? body.fromLabId.trim() : '';
  const toLabId = typeof body.toLabId === 'string' ? body.toLabId.trim() : '';
  const targetRole = body.role === 'asprak' ? 'asprak' : 'praktikan';

  if (!userUid || !fromLabId) {
    sendJson(res, 400, { error: 'userUid dan fromLabId wajib diisi.' }, corsOrigin);
    return;
  }
  if (action === 'transfer' && (!toLabId || toLabId === fromLabId)) {
    sendJson(res, 400, { error: 'toLabId tujuan wajib berbeda dari laboratorium asal.' }, corsOrigin);
    return;
  }

  const db = caller.db;
  try {
    const fromLab = await verifyAslabOwnsLab(db, caller.uid, fromLabId);
    const toLab = action === 'transfer' ? await verifyAslabOwnsLab(db, caller.uid, toLabId) : null;

    if (toLab && fromLab.courseId && toLab.courseId && fromLab.courseId !== toLab.courseId) {
      throw createHttpError(400, 'Perpindahan hanya diizinkan antar laboratorium dalam mata kuliah yang sama.');
    }

    const nowIso = new Date().toISOString();
    await db.runTransaction(async (tx) => {
      const fromMemRef = p9Doc(db, 'labMemberships', `${fromLabId}_${userUid}`);
      const fromMemSnap = await tx.get(fromMemRef);
      if (!fromMemSnap.exists || fromMemSnap.data()?.status !== 'active') {
        throw createHttpError(404, 'Keanggotaan aktif pengguna pada laboratorium asal tidak ditemukan.');
      }

      const memberData = fromMemSnap.data() || {};
      if (memberData.role !== targetRole) {
        throw createHttpError(400, `Peran keanggotaan tidak sesuai (${memberData.role}).`);
      }

      // Jangan pernah memindahkan hak Aslab
      const userSnap = await tx.get(p9Doc(db, 'users', userUid));
      if (userSnap.exists && normalizeRole(userSnap.data()?.role) === 'aslab') {
        throw createHttpError(403, 'Hak akses Aslab tidak dapat dialihkan melalui menu distribusi.');
      }

      if (action === 'remove') {
        tx.update(fromMemRef, {
          status: 'removed',
          removedBy: caller.uid,
          updatedAt: nowIso,
        });
      } else {
        const fromIsDemo = Boolean(fromLab.isDemo === true || fromLab.labType === 'demo');
        const toIsDemo = Boolean(toLab.isDemo === true || toLab.labType === 'demo');
        if (fromIsDemo !== toIsDemo) {
          throw Object.assign(
            new Error(
              'Perpindahan keanggotaan antara laboratorium Reguler dan Lab Demo tidak diizinkan agar isolasi data dan keanggotaan demo tetap terjaga.'
            ),
            { statusCode: 400 }
          );
        }

        tx.update(fromMemRef, {
          status: 'transferred',
          transferredToLabId: toLabId,
          updatedAt: nowIso,
        });

        const toMemRef = p9Doc(db, 'labMemberships', `${toLabId}_${userUid}`);
        tx.set(toMemRef, {
          labId: toLabId,
          labName: toLab.name,
          courseId: toLab.courseId || fromLab.courseId || '',
          courseName: toLab.courseName || fromLab.courseName || '',
          userUid,
          userName: memberData.userName || '',
          userEmail: memberData.userEmail || '',
          nim: memberData.nim || '',
          role: targetRole,
          status: 'active',
          assignedBy: caller.uid,
          assignedAt: nowIso,
          updatedAt: nowIso,
        });
      }

      tx.set(
        p9Col(db, 'auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: 'aslab',
          action: action === 'remove' ? `membership_remove_${targetRole}` : `membership_transfer_${targetRole}`,
          targetType: 'labMembership',
          targetId: `${fromLabId}_${userUid}`,
          details: { userUid, fromLabId, toLabId: toLabId || null, targetRole },
        })
      );
    });

    await dispatchBusinessNotification(db, {
      eventKey: `dist_${action}_${fromLabId}_${toLabId || 'none'}_${userUid}_${Date.now()}`,
      type: 'distribution_changed',
      title: action === 'remove' ? 'Penugasan Laboratorium Dicabut' : 'Pemindahan Laboratorium',
      message:
        action === 'remove'
          ? `Keanggotaan ${targetRole} Anda pada ${fromLab.name} telah dinonaktifkan oleh Aslab.`
          : `Penempatan ${targetRole} Anda dipindahkan dari ${fromLab.name} ke ${toLab.name}.`,
      link: '/schedule',
      recipientUids: [userUid],
      labId: toLabId || fromLabId,
    }).catch(() => {});

    sendJson(
      res,
      200,
      {
        status: 'ok',
        action,
        userUid,
        fromLabId,
        toLabId: toLabId || null,
        role: targetRole,
      },
      corsOrigin
    );
  } catch (err) {
    if (err?.statusCode) {
      sendJson(res, err.statusCode, { error: err.message }, corsOrigin);
      return;
    }
    sendJson(res, 502, { error: err?.message || 'Gagal memproses perpindahan anggota laboratorium.' }, corsOrigin);
  }
}

/**
 * POST /api/auth/claim-invitations
 * Mengaitkan undangan pending secara aman setelah pengguna baru melakukan registrasi Firebase Auth.
 */
async function handleClaimInvitations(req, res, { corsOrigin, sendJson }) {
  const caller = await authenticateRequest(req, { requireProfile: false });
  const db = caller.db;

  try {
    const invSnap = await p9Col(db, 'invitations')
      .where('email', '==', caller.email)
      .where('status', '==', 'pending')
      .get();

    if (invSnap.empty) {
      sendJson(res, 200, { claimedCount: 0, role: caller.role }, corsOrigin);
      return;
    }

    const nowIso = new Date().toISOString();
    let finalRole = caller.role;
    let claimedCount = 0;

    for (const invDoc of invSnap.docs) {
      const inv = invDoc.data() || {};
      const invRole = inv.role === 'asprak' ? 'asprak' : 'praktikan';
      if (invRole === 'asprak' && finalRole !== 'aslab') {
        finalRole = 'asprak';
      }

      await db.runTransaction(async (tx) => {
        const freshInv = await tx.get(invDoc.ref);
        if (!freshInv.exists || freshInv.data()?.status !== 'pending') return;

        const memRef = p9Doc(db, 'labMemberships', `${inv.labId}_${caller.uid}`);
        tx.set(memRef, {
          labId: inv.labId,
          labName: inv.labName || '',
          courseId: inv.courseId || '',
          userUid: caller.uid,
          userName: caller.name || inv.name || '',
          userEmail: caller.email,
          nim: caller.nim || inv.nim || '',
          role: invRole,
          status: 'active',
          assignedBy: inv.invitedBy || 'invitation',
          assignedAt: nowIso,
          updatedAt: nowIso,
        });

        tx.update(invDoc.ref, {
          status: 'claimed',
          claimedAt: nowIso,
          claimedByUid: caller.uid,
        });

        tx.set(
          p9Doc(db, 'users', caller.uid),
          {
            uid: caller.uid,
            email: caller.email,
            name: caller.name || inv.name || caller.email.split('@')[0],
            nim: caller.nim || inv.nim || '',
            role: finalRole,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      });
      claimedCount += 1;
    }

    if (claimedCount > 0) {
      await dispatchBusinessNotification(db, {
        eventKey: `claim_inv_${caller.uid}_${Date.now()}`,
        type: 'lab_assigned',
        title: 'Undangan Laboratorium Aktif',
        message: `${claimedCount} keanggotaan laboratorium Anda (${finalRole}) telah aktif.`,
        link: '/schedule',
        recipientUids: [caller.uid],
      }).catch(() => {});
    }

    sendJson(res, 200, { claimedCount, role: finalRole }, corsOrigin);
  } catch (err) {
    sendJson(res, 502, { error: err?.message || 'Gagal mengklaim undangan laboratorium.' }, corsOrigin);
  }
}

module.exports = {
  handleBulkImportLaboratories,
  handleBulkImportPraktikan,
  handleBulkImportAsprak,
  handleMembershipTransfer,
  handleClaimInvitations,
};
