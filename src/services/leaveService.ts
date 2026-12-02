import {
  getDoc,
  setDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth } from '@/config/firebase';
import { classifyLeaveReason, getBackendBaseUrl } from '@/services/aiService';
import { getP9Collection, getP9Doc } from '@/services/firestorePaths';
import { emitBusinessNotificationEvent } from '@/services/notificationService';
import type { LeaveRequest, LeaveStatus } from '@/types';

function mapLeaveDoc(id: string, d: any): LeaveRequest {
  return {
    id,
    sessionId: d.sessionId || '',
    classId: d.classId || '',
    courseId: d.courseId || '',
    labId: d.labId || '',
    practicumName: d.practicumName || '',
    className: d.className || '',
    sessionDate: d.sessionDate || '',
    studentUid: d.studentUid || '',
    studentName: d.studentName || '',
    studentEmail: d.studentEmail || '',
    reason: d.reason || '',
    status: (d.status as LeaveStatus) || 'pending',
    submittedAt: d.submittedAt?.toDate ? d.submittedAt.toDate().toISOString() : d.submittedAt || '',
    reviewedAt: d.reviewedAt?.toDate ? d.reviewedAt.toDate().toISOString() : d.reviewedAt,
    reviewedBy: d.reviewedBy,
    reviewNotes: d.reviewNotes,
    aiCategory: d.aiCategory,
    aiConfidence: typeof d.aiConfidence === 'number' ? d.aiConfidence : undefined,
    aiStatus: d.aiStatus,
    aiExplanation: d.aiExplanation,
  };
}

export async function submitLeaveRequest(params: {
  sessionId: string;
  classId: string;
  courseId?: string;
  labId?: string;
  practicumName: string;
  className: string;
  sessionDate: string;
  studentUid: string;
  studentName: string;
  studentEmail: string;
  reason: string;
}): Promise<LeaveRequest> {
  if (!params.reason.trim()) {
    throw new Error('Alasan izin wajib diisi.');
  }

  const leaveDocId = `${params.sessionId}_${params.studentUid}`;
  const leaveRef = getP9Doc('leaveRequests', leaveDocId);
  const attendanceRef = getP9Doc('attendance', leaveDocId);

  const attendanceSnap = await getDoc(attendanceRef);
  if (attendanceSnap.exists()) {
    throw new Error('Pengajuan izin ditolak: Anda sudah memiliki catatan kehadiran pada sesi ini.');
  }

  const existingLeaveSnap = await getDoc(leaveRef);
  if (existingLeaveSnap.exists()) {
    throw new Error('Anda sudah mengajukan izin untuk sesi praktikum ini.');
  }

  const nowIso = new Date().toISOString();
  const initialRequest: LeaveRequest = {
    id: leaveDocId,
    sessionId: params.sessionId,
    classId: params.classId,
    courseId: params.courseId || '',
    labId: params.labId || '',
    practicumName: params.practicumName,
    className: params.className,
    sessionDate: params.sessionDate,
    studentUid: params.studentUid,
    studentName: params.studentName.trim(),
    studentEmail: params.studentEmail.trim().toLowerCase(),
    reason: params.reason.trim(),
    status: 'pending',
    submittedAt: nowIso,
    aiStatus: 'pending',
  };

  await setDoc(leaveRef, {
    sessionId: params.sessionId,
    classId: params.classId,
    courseId: params.courseId || '',
    labId: params.labId || '',
    practicumName: params.practicumName,
    className: params.className,
    sessionDate: params.sessionDate,
    studentUid: params.studentUid,
    studentName: params.studentName.trim(),
    studentEmail: params.studentEmail.trim().toLowerCase(),
    reason: params.reason.trim(),
    status: 'pending' as LeaveStatus,
    submittedAt: serverTimestamp(),
    aiStatus: 'pending',
  });

  // Trigger klasifikasi Gemini AI & notifikasi FCM ke Asprak/Aslab secara asynchronous (non-blocking)
  void (async () => {
    try {
      const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
      await Promise.allSettled([
        classifyLeaveReason(params.reason, { leaveId: leaveDocId, idToken }),
        emitBusinessNotificationEvent({
          eventType: 'leave_submitted',
          leaveId: leaveDocId,
          sessionId: params.sessionId,
          labId: params.labId || '',
          eventKey: `leave_submitted_${leaveDocId}`,
        }),
      ]);
    } catch {
      // Non-blocking
    }
  })();

  return initialRequest;
}

/**
 * Keputusan persetujuan/penolakan izin wajib melalui backend (/api/leaves/review)
 * agar pembuatan excused_absence dan pengecekan konflik presensi/denda berjalan atomik.
 */
export async function reviewLeaveRequest(
  leaveId: string,
  decision: 'approved' | 'rejected',
  _assistantUid: string,
  reviewNotes = ''
): Promise<void> {
  const baseUrl = getBackendBaseUrl();
  const currentUser = auth.currentUser;
  if (!baseUrl || !currentUser) {
    throw new Error('Backend Pertemuan-9 belum aktif atau sesi autentikasi tidak ditemukan.');
  }
  const idToken = await currentUser.getIdToken();
  const resp = await fetch(`${baseUrl}/api/leaves/review`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ leaveId, decision, reviewNotes }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `Gagal memproses keputusan izin (HTTP ${resp.status}).`);
  }
}

export function subscribeStudentLeaveRequests(
  studentUid: string,
  callback: (requests: LeaveRequest[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(getP9Collection('leaveRequests'), where('studentUid', '==', studentUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapLeaveDoc(d.id, d.data()));
      list.sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
      callback(list);
    },
    (error) => {
      console.warn('subscribeStudentLeaveRequests error:', error.message);
      if (onError) onError(error);
    }
  );
}

export function subscribeSessionLeaveRequests(
  sessionId: string,
  callback: (requests: LeaveRequest[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(getP9Collection('leaveRequests'), where('sessionId', '==', sessionId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapLeaveDoc(d.id, d.data()));
      callback(list);
    },
    (error) => {
      console.warn('subscribeSessionLeaveRequests error:', error.message);
      if (onError) onError(error);
    }
  );
}

export function subscribeAssistantLeaveRequests(
  callback: (requests: LeaveRequest[]) => void,
  labIds?: string[],
  onError?: (error: Error) => void
): Unsubscribe {
  const cleanLabIds = Array.isArray(labIds) ? Array.from(new Set(labIds.filter(Boolean))).slice(0, 30) : [];
  if (Array.isArray(labIds) && cleanLabIds.length === 0) {
    callback([]);
    return () => {};
  }
  const q = cleanLabIds.length
    ? query(getP9Collection('leaveRequests'), where('labId', 'in', cleanLabIds))
    : getP9Collection('leaveRequests');
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapLeaveDoc(d.id, d.data()));
      list.sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
      callback(list);
    },
    (error) => {
      console.warn('subscribeAssistantLeaveRequests error:', error.message);
      if (onError) onError(error);
    }
  );
}
