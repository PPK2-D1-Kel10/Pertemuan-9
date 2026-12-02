import { saveBookedSession, deleteBookedSession } from '@/services/bookingService';
import {
  doc,
  getDoc,
  getDocs,
  updateDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { getP8Collection, getP8Doc } from '@/services/firestorePaths';
import { auth, db } from '@/config/firebase';
import type { PracticumSession, SessionStatus } from '@/types';
import {
  DEFAULT_MAX_ACCURACY_METERS,
  DEFAULT_RADIUS_METERS,
  validateLabConfiguration,
} from '@/utils/locationValidation';

function mapSessionDoc(id: string, d: any): PracticumSession {
  return {
    id,
    classId: d.classId || '',
    className: d.className || '',
    practicumName: d.practicumName || '',
    assistantUid: d.assistantUid || '',
    assistantName: d.assistantName,
    date: d.date || '',
    startTime: d.startTime || '',
    endTime: d.endTime || '',
    status: (d.status as SessionStatus) || 'scheduled',
    labName: d.labName || '',
    labLatitude: typeof d.labLatitude === 'number' ? d.labLatitude : undefined,
    labLongitude: typeof d.labLongitude === 'number' ? d.labLongitude : undefined,
    radiusMeters: typeof d.radiusMeters === 'number' ? d.radiusMeters : DEFAULT_RADIUS_METERS,
    maxAccuracyMeters:
      typeof d.maxAccuracyMeters === 'number' ? d.maxAccuracyMeters : DEFAULT_MAX_ACCURACY_METERS,
    createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : d.createdAt || '',
    updatedAt: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : d.updatedAt || '',
  };
}

export async function createSession(data: {
  classId: string;
  className: string;
  practicumName: string;
  assistantUid: string;
  assistantName?: string;
  date: string;
  startTime: string;
  endTime: string;
  labName?: string;
  labLatitude?: number;
  labLongitude?: number;
  radiusMeters?: number;
  maxAccuracyMeters?: number;
}): Promise<string> {
  if (!data.classId || !data.date || !data.startTime || !data.endTime) {
    throw new Error('Data sesi tidak lengkap (kelas, tanggal, waktu mulai, dan selesai wajib diisi).');
  }

  const labCheck = validateLabConfiguration({
    labName: data.labName,
    labLatitude: data.labLatitude,
    labLongitude: data.labLongitude,
    radiusMeters: data.radiusMeters ?? DEFAULT_RADIUS_METERS,
    maxAccuracyMeters: data.maxAccuracyMeters ?? DEFAULT_MAX_ACCURACY_METERS,
  });
  if (!labCheck.valid) {
    throw new Error(labCheck.message);
  }

  const sessionRef = doc(getP8Collection('sessions'));
  await saveBookedSession(sessionRef, {
    classId: data.classId,
    className: data.className,
    practicumName: data.practicumName,
    assistantUid: data.assistantUid,
    assistantName: data.assistantName || 'Asisten',
    date: data.date,
    startTime: data.startTime,
    endTime: data.endTime,
    status: 'scheduled' as SessionStatus,
    labName: labCheck.labName,
    labLatitude: labCheck.labLatitude,
    labLongitude: labCheck.labLongitude,
    radiusMeters: labCheck.radiusMeters,
    maxAccuracyMeters: labCheck.maxAccuracyMeters,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }, false);

  return sessionRef.id;
}

export async function updateSession(
  sessionId: string,
  data: Partial<
    Pick<
      PracticumSession,
      | 'date'
      | 'startTime'
      | 'endTime'
      | 'className'
      | 'practicumName'
      | 'labName'
      | 'labLatitude'
      | 'labLongitude'
      | 'radiusMeters'
      | 'maxAccuracyMeters'
    >
  >
): Promise<void> {
  const sessionRef = getP8Doc('sessions', sessionId);
  const existing = await getDoc(sessionRef);
  if (!existing.exists()) {
    throw new Error('Sesi praktikum tidak ditemukan.');
  }
  const current = existing.data();
  const modifyingLab =
    data.labName !== undefined ||
    data.labLatitude !== undefined ||
    data.labLongitude !== undefined ||
    data.radiusMeters !== undefined ||
    data.maxAccuracyMeters !== undefined;

  if (modifyingLab && current.status !== 'scheduled') {
    throw new Error('Lokasi dan radius laboratorium tidak dapat diubah setelah sesi dibuka atau ditutup.');
  }

  if (modifyingLab) {
    const labCheck = validateLabConfiguration({
      labName: data.labName ?? current.labName,
      labLatitude: data.labLatitude ?? current.labLatitude,
      labLongitude: data.labLongitude ?? current.labLongitude,
      radiusMeters: data.radiusMeters ?? current.radiusMeters,
      maxAccuracyMeters: data.maxAccuracyMeters ?? current.maxAccuracyMeters,
    });
    if (!labCheck.valid) {
      throw new Error(labCheck.message);
    }
  }

  await saveBookedSession(sessionRef, { ...current, ...data, updatedAt: serverTimestamp() }, true);
}

export async function deleteSession(sessionId: string): Promise<void> {
  const attendanceQuery = query(getP8Collection('attendance'), where('sessionId', '==', sessionId));
  const attendanceSnap = await getDocs(attendanceQuery);
  if (!attendanceSnap.empty) {
    throw new Error('Sesi tidak dapat dihapus karena sudah memiliki data presensi praktikan.');
  }

  const leaveQuery = query(getP8Collection('leaveRequests'), where('sessionId', '==', sessionId));
  const leaveSnap = await getDocs(leaveQuery);
  if (!leaveSnap.empty) {
    throw new Error('Sesi tidak dapat dihapus karena memiliki pengajuan izin praktikan.');
  }

  await deleteBookedSession(getP8Doc('sessions', sessionId));
}

export async function openSession(sessionId: string): Promise<void> {
  const sessionRef = getP8Doc('sessions', sessionId);
  const snap = await getDoc(sessionRef);
  if (!snap.exists()) {
    throw new Error('Sesi praktikum tidak ditemukan.');
  }
  const data = snap.data();
  const labCheck = validateLabConfiguration({
    labName: data.labName,
    labLatitude: data.labLatitude,
    labLongitude: data.labLongitude,
    radiusMeters: data.radiusMeters,
    maxAccuracyMeters: data.maxAccuracyMeters,
  });
  if (!labCheck.valid) {
    throw new Error(`Sesi tidak dapat dibuka sebelum lokasi laboratorium valid: ${labCheck.message}`);
  }

  await updateDoc(sessionRef, {
    status: 'open' as SessionStatus,
    updatedAt: serverTimestamp(),
  });
}

export async function closeSession(sessionId: string): Promise<void> {
  const sessionRef = getP8Doc('sessions', sessionId);
  await updateDoc(sessionRef, {
    status: 'closed' as SessionStatus,
    updatedAt: serverTimestamp(),
  });
}

export function subscribeSessions(
  callback: (sessions: PracticumSession[]) => void,
  assistantUid?: string,
  onError?: (error: Error) => void
): Unsubscribe {
  const sessionsCol = getP8Collection('sessions');
  const q = assistantUid ? query(sessionsCol, where('assistantUid', '==', assistantUid)) : sessionsCol;

  return onSnapshot(
    q,
    (snapshot) => {
      const list: PracticumSession[] = snapshot.docs.map((dSnap) => mapSessionDoc(dSnap.id, dSnap.data()));
      list.sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime));
      callback(list);
    },
    (error) => {
      console.warn('subscribeSessions snapshot error:', error?.message);
      if (onError) onError(error);
    }
  );
}

export function subscribeSessionDetail(
  sessionId: string,
  callback: (session: PracticumSession | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const sessionRef = getP8Doc('sessions', sessionId);
  let stopMember: Unsubscribe | undefined;
  let stopLab: Unsubscribe | undefined;
  const stopSession = onSnapshot(
    sessionRef,
    (docSnap) => {
      stopMember?.(); stopLab?.();
      if (!docSnap.exists()) {
        callback(null);
        return;
      }
      const session = mapSessionDoc(docSnap.id, docSnap.data());
      if (!auth.currentUser) { callback(session); return; }
      stopMember = onSnapshot(doc(db, 'pertemuan8Data/app/labMembers', `${session.classId}_${auth.currentUser.uid}`), member => {
        stopLab?.();
        if (!member.exists()) { callback(session); return; }
        stopLab = onSnapshot(doc(db, 'pertemuan8Data/app/laboratories', member.data().labId), lab => {
          if (!lab.exists()) { callback(null); onError?.(new Error('Laboratorium distribusi tidak ditemukan.')); return; }
          const data = lab.data();
          callback({ ...session, labName: data.name, labLatitude: data.latitude, labLongitude: data.longitude, radiusMeters: data.radiusMeters });
        }, onError);
      }, onError);
    },
    (error) => {
      console.warn('subscribeSessionDetail snapshot error:', error?.message);
      if (onError) onError(error);
    }
  );
  return () => { stopSession(); stopMember?.(); stopLab?.(); };
}
