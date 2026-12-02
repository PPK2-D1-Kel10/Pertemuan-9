const {
  FieldValue,
  p9Col,
  p9Doc,
  authenticateRequest,
  buildAuditLogPayload,
} = require('./firebaseAdminBackend.cjs');
const { dispatchBusinessNotification } = require('./fcmNotificationService.cjs');

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * POST /api/leaves/review
 * Hanya Asprak (yang ditugaskan pada sesi/lab) atau Aslab (pengelola lab/mata kuliah)
 * yang dapat menyetujui/menolak izin.
 * - Jika disetujui: mencatat attendanceStatus = 'excused_absence' tanpa denda.
 * - Jika sudah ada presensi atau tagihan: menolak dengan 409 Conflict agar riwayat tidak dihapus sembarangan.
 */
async function handleReviewLeave(req, res, { rawBody, corsOrigin, sendJson }) {
  const caller = await authenticateRequest(req);
  if (caller.role !== 'asprak' && caller.role !== 'aslab') {
    sendJson(res, 403, { error: 'Hanya Asprak atau Aslab yang berhak memeriksa pengajuan izin.' }, corsOrigin);
    return;
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  const leaveId = typeof body.leaveId === 'string' ? body.leaveId.trim() : '';
  const decision = body.decision === 'approved' || body.decision === 'rejected' ? body.decision : '';
  const reviewNotes = typeof body.reviewNotes === 'string' ? body.reviewNotes.trim().slice(0, 500) : '';

  if (!leaveId || !decision) {
    sendJson(res, 400, { error: 'leaveId dan decision (approved/rejected) wajib diisi.' }, corsOrigin);
    return;
  }

  const db = caller.db;

  try {
    const result = await db.runTransaction(async (tx) => {
      const leaveRef = p9Doc(db, 'leaveRequests', leaveId);
      const leaveSnap = await tx.get(leaveRef);
      if (!leaveSnap.exists) {
        throw createHttpError(404, 'Pengajuan izin tidak ditemukan.');
      }

      const leaveData = leaveSnap.data() || {};
      if (leaveData.status !== 'pending') {
        throw createHttpError(409, `Pengajuan izin ini sudah diputuskan sebelumnya (${leaveData.status}).`);
      }

      const sessionId = String(leaveData.sessionId || '');
      const studentUid = String(leaveData.studentUid || '');
      const sessionRef = p9Doc(db, 'sessions', sessionId);
      const attendanceId = `${sessionId}_${studentUid}`;
      const attendanceRef = p9Doc(db, 'attendance', attendanceId);
      const billRef = p9Doc(db, 'bills', `bill_${attendanceId}`);

      const [sessionSnap, attSnap, billSnap] = await Promise.all([
        tx.get(sessionRef),
        tx.get(attendanceRef),
        tx.get(billRef),
      ]);

      const sessionData = sessionSnap.exists ? sessionSnap.data() || {} : {};
      const labId = String(sessionData.labId || leaveData.labId || '');
      const courseId = String(sessionData.courseId || leaveData.courseId || '');

      // Otorisasi scope tugas Asprak / Aslab
      if (caller.role === 'asprak') {
        let allowed = sessionData.assistantUid === caller.uid;
        if (!allowed && labId) {
          const memSnap = await tx.get(p9Doc(db, 'labMemberships', `${labId}_${caller.uid}`));
          if (memSnap.exists && memSnap.data()?.status === 'active' && memSnap.data()?.role === 'asprak') {
            allowed = true;
          }
        }
        if (!allowed) {
          throw createHttpError(403, 'Anda tidak ditugaskan pada sesi atau laboratorium pengajuan izin ini.');
        }
      } else if (caller.role === 'aslab' && labId) {
        const labSnap = await tx.get(p9Doc(db, 'laboratories', labId));
        if (labSnap.exists && labSnap.data()?.aslabUid !== caller.uid) {
          throw createHttpError(403, 'Laboratorium ini berada di luar tanggung jawab Aslab Anda.');
        }
      }

      // Resolusi konflik: jangan timpa/hapus presensi atau tagihan yang sudah ada
      if (decision === 'approved') {
        if (attSnap.exists) {
          throw createHttpError(
            409,
            'Konflik data: Praktikan sudah memiliki catatan presensi pada sesi ini. Persetujuan izin ditolak untuk menjaga integritas riwayat presensi.'
          );
        }
        if (billSnap.exists) {
          throw createHttpError(
            409,
            'Konflik data: Praktikan sudah memiliki tagihan denda pada sesi ini. Persetujuan izin ditolak sampai konflik ditangani melalui prosedur koreksi resmi.'
          );
        }
      }

      const nowIso = new Date().toISOString();
      tx.update(leaveRef, {
        status: decision,
        reviewedBy: caller.uid,
        reviewedByName: caller.name,
        reviewNotes,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      });

      if (decision === 'approved') {
        // Catat sebagai excused_absence tanpa denda
        tx.set(attendanceRef, {
          sessionId,
          courseId,
          labId,
          studentUid,
          studentName: String(leaveData.studentName || 'Praktikan'),
          studentEmail: String(leaveData.studentEmail || ''),
          studentId: String(leaveData.studentEmail || studentUid).split('@')[0],
          attendanceTime: '-',
          status: 'excused_absence',
          attendanceStatus: 'excused_absence',
          punctualityStatus: 'excused',
          lateDurationSeconds: 0,
          gracePeriodMinutes: 0,
          fineAmountSnapshot: 0,
          checkedInAt: nowIso,
          locationValidated: false,
          timestamp: FieldValue.serverTimestamp(),
        });
      }

      const auditRef = p9Col(db, 'auditLogs').doc();
      tx.set(
        auditRef,
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: caller.role,
          action: decision === 'approved' ? 'leave_approved_excused_absence' : 'leave_rejected',
          targetType: 'leaveRequest',
          targetId: leaveId,
          details: { sessionId, studentUid, labId, decision, reviewNotes },
        })
      );

      return {
        leaveId,
        status: decision,
        attendanceStatus: decision === 'approved' ? 'excused_absence' : null,
        fineCreated: false,
        studentUid,
        sessionId,
        labId,
        practicumName: String(sessionData.practicumName || leaveData.practicumName || 'Praktikum'),
      };
    });

    if (result.studentUid) {
      await dispatchBusinessNotification(db, {
        eventKey: `leave_reviewed_${result.leaveId}_${result.status}`,
        type: 'leave_reviewed',
        title: result.status === 'approved' ? 'Pengajuan Izin Disetujui' : 'Pengajuan Izin Ditolak',
        message:
          result.status === 'approved'
            ? `Izin Anda untuk ${result.practicumName} disetujui (excused absence, tanpa denda).`
            : `Izin Anda untuk ${result.practicumName} ditolak oleh ${caller.name}.${reviewNotes ? ` Catatan: ${reviewNotes}` : ''}`,
        link: '/leave',
        recipientUids: [result.studentUid],
        sessionId: result.sessionId || null,
        labId: result.labId || null,
      }).catch(() => {});
    }

    sendJson(
      res,
      200,
      {
        leaveId: result.leaveId,
        status: result.status,
        attendanceStatus: result.attendanceStatus,
        fineCreated: result.fineCreated,
      },
      corsOrigin
    );
  } catch (err) {
    if (err?.statusCode) {
      sendJson(res, err.statusCode, { error: err.message }, corsOrigin);
      return;
    }
    sendJson(res, 502, { error: err?.message || 'Gagal memproses pemeriksaan izin.' }, corsOrigin);
  }
}

module.exports = {
  handleReviewLeave,
};
