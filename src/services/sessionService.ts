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
import { saveBookedSession, deleteBookedSession } from '@/services/bookingService';
import { getP9Collection, getP9Doc } from '@/services/firestorePaths';
import { emitBusinessNotificationEvent } from '@/services/notificationService';
import type { PracticumSession, SessionPolicySnapshot, SessionStatus } from '@/types';
import {
  buildJakartaScheduledStartIso,
  DEMO_DEFAULT_GRACE_PERIOD_MINUTES,
  DEMO_DEFAULT_LATE_FINE_AMOUNT,
  isValidGracePeriodMinutes,
  isValidRupiahInteger,
} from '@/utils/latenessAndFine';
import {
  DEFAULT_MAX_ACCURACY_METERS,
  DEFAULT_RADIUS_METERS,
  validateLabConfiguration,
} from '@/utils/locationValidation';

function mapSessionDoc(id: string, d: any): PracticumSession {
  const snap = d.policySnapshot as SessionPolicySnapshot | undefined;
  return {
    id,
    classId: d.classId || '',
    className: d.className || '',
    practicumName: d.practicumName || '',
    courseId: d.courseId || '',
    labId: snap?.labId || d.labId || '',
    assistantUid: d.assistantUid || '',
    assistantName: d.assistantName,
    date: d.date || '',
    startTime: d.startTime || '',
    endTime: d.endTime || '',
    scheduledStartAt: d.scheduledStartAt || '',
    status: (d.status as SessionStatus) || 'scheduled',
    labName: snap?.labName || d.labName || '',
    locationName: snap?.locationName || d.locationName || '',
    labLatitude: typeof snap?.labLatitude === 'number' ? snap.labLatitude : d.labLatitude,
    labLongitude: typeof snap?.labLongitude === 'number' ? snap.labLongitude : d.labLongitude,
    radiusMeters:
      typeof snap?.radiusMeters === 'number'
        ? snap.radiusMeters
        : typeof d.radiusMeters === 'number'
          ? d.radiusMeters
          : DEFAULT_RADIUS_METERS,
    maxAccuracyMeters:
      typeof snap?.maxAccuracyMeters === 'number'
        ? snap.maxAccuracyMeters
        : typeof d.maxAccuracyMeters === 'number'
          ? d.maxAccuracyMeters
          : DEFAULT_MAX_ACCURACY_METERS,
    gracePeriodMinutes:
      typeof snap?.gracePeriodMinutes === 'number'
        ? snap.gracePeriodMinutes
        : typeof d.gracePeriodMinutes === 'number'
          ? d.gracePeriodMinutes
          : DEMO_DEFAULT_GRACE_PERIOD_MINUTES,
    lateFineAmount:
      typeof snap?.lateFineAmount === 'number'
        ? snap.lateFineAmount
        : typeof d.lateFineAmount === 'number'
          ? d.lateFineAmount
          : DEMO_DEFAULT_LATE_FINE_AMOUNT,
    isDemo: Boolean(snap?.isDemo === true || d.isDemo === true || snap?.labType === 'demo' || d.labType === 'demo'),
    labType:
      snap?.labType === 'demo' || d.labType === 'demo' || snap?.isDemo === true || d.isDemo === true
        ? 'demo'
        : 'regular',
    policySnapshot: snap,
    createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : d.createdAt || '',
    updatedAt: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : d.updatedAt || '',
  };
}

export async function createSession(data: {
  classId: string;
  className: string;
  practicumName: string;
  courseId?: string;
  labId: string;
  assistantUid: string;
  assistantName?: string;
  date: string;
  startTime: string;
  endTime: string;
  labName?: string;
  locationName?: string;
  labLatitude?: number;
  labLongitude?: number;
  radiusMeters?: number;
  maxAccuracyMeters?: number;
  gracePeriodMinutes?: number;
  lateFineAmount?: number;
}): Promise<string> {
  if (!data.labId || !data.date || !data.startTime || !data.endTime) {
    throw new Error('Data sesi tidak lengkap (laboratorium, tanggal, waktu mulai, dan selesai wajib diisi).');
  }

  // Ambil kebijakan resmi langsung dari dokumen Laboratorium yang dikelola Aslab
  const labSnap = await getDoc(getP9Doc('laboratories', data.labId));
  const labDoc = labSnap.exists() ? labSnap.data() : null;

  const resolvedLabName = labDoc?.name || data.labName || '';
  const resolvedLocationName = labDoc?.locationName || data.locationName || '';
  const resolvedLat = typeof labDoc?.latitude === 'number' ? labDoc.latitude : data.labLatitude;
  const resolvedLon = typeof labDoc?.longitude === 'number' ? labDoc.longitude : data.labLongitude;
  const resolvedRadius =
    typeof labDoc?.radiusMeters === 'number'
      ? labDoc.radiusMeters
      : (data.radiusMeters ?? DEFAULT_RADIUS_METERS);
  const resolvedAcc =
    typeof labDoc?.maxAccuracyMeters === 'number'
      ? labDoc.maxAccuracyMeters
      : (data.maxAccuracyMeters ?? DEFAULT_MAX_ACCURACY_METERS);
  const resolvedGrace = isValidGracePeriodMinutes(labDoc?.gracePeriodMinutes)
    ? labDoc.gracePeriodMinutes
    : isValidGracePeriodMinutes(data.gracePeriodMinutes)
      ? data.gracePeriodMinutes
      : DEMO_DEFAULT_GRACE_PERIOD_MINUTES;
  const resolvedFine = isValidRupiahInteger(labDoc?.lateFineAmount)
    ? labDoc.lateFineAmount
    : isValidRupiahInteger(data.lateFineAmount)
      ? data.lateFineAmount
      : DEMO_DEFAULT_LATE_FINE_AMOUNT;

  const labCheck = validateLabConfiguration({
    labName: resolvedLabName,
    labLatitude: resolvedLat,
    labLongitude: resolvedLon,
    radiusMeters: resolvedRadius,
    maxAccuracyMeters: resolvedAcc,
  });
  if (!labCheck.valid) {
    throw new Error(labCheck.message);
  }

  const isDemoLab = Boolean(labDoc?.isDemo === true || labDoc?.labType === 'demo');
  const scheduledStartAt = buildJakartaScheduledStartIso(data.date, data.startTime);
  const sessionRef = doc(getP9Collection('sessions'));
  await saveBookedSession(
    sessionRef,
    {
      classId: data.classId || data.labId,
      className: data.className || resolvedLabName,
      practicumName: data.practicumName,
      courseId: labDoc?.courseId || data.courseId || '',
      labId: data.labId,
      assistantUid: data.assistantUid,
      assistantName: data.assistantName || 'Asprak',
      date: data.date,
      startTime: data.startTime,
      endTime: data.endTime,
      scheduledStartAt,
      status: 'scheduled' as SessionStatus,
      labName: labCheck.labName,
      locationName: resolvedLocationName,
      labLatitude: labCheck.labLatitude,
      labLongitude: labCheck.labLongitude,
      radiusMeters: labCheck.radiusMeters,
      maxAccuracyMeters: labCheck.maxAccuracyMeters,
      gracePeriodMinutes: resolvedGrace,
      lateFineAmount: resolvedFine,
      isDemo: isDemoLab,
      labType: isDemoLab ? 'demo' : 'regular',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    false,
    [labCheck.labName]
  );

  await emitBusinessNotificationEvent({
    eventType: 'session_created',
    sessionId: sessionRef.id,
    labId: data.labId,
    practicumName: data.practicumName,
    labName: labCheck.labName,
    date: data.date,
    eventKey: `session_created_${sessionRef.id}`,
  });

  return sessionRef.id;
}

export async function updateSession(
  sessionId: string,
  data: Partial<Pick<PracticumSession, 'date' | 'startTime' | 'endTime' | 'className' | 'practicumName'>>
): Promise<void> {
  const sessionRef = getP9Doc('sessions', sessionId);
  const existing = await getDoc(sessionRef);
  if (!existing.exists()) {
    throw new Error('Sesi praktikum tidak ditemukan.');
  }
  const current = existing.data();
  if (current.status !== 'scheduled') {
    throw new Error('Jadwal sesi yang sudah dibuka atau selesai tidak dapat diubah.');
  }
  const nextDate = data.date || current.date;
  const nextStart = data.startTime || current.startTime;
  const updatePayload: Record<string, any> = {
    ...current,
    ...data,
    updatedAt: serverTimestamp(),
  };
  if (nextDate && nextStart) {
    updatePayload.scheduledStartAt = buildJakartaScheduledStartIso(nextDate, nextStart);
  }
  const allowedRoomName = String(current.labName || '').trim();
  await saveBookedSession(
    sessionRef,
    updatePayload,
    true,
    allowedRoomName ? [allowedRoomName] : undefined
  );

  const scheduleChanged =
    (data.date && data.date !== current.date) ||
    (data.startTime && data.startTime !== current.startTime) ||
    (data.endTime && data.endTime !== current.endTime);

  void emitBusinessNotificationEvent({
    eventType: 'session_updated',
    sessionId,
    labId: current.labId || '',
    practicumName: data.practicumName || current.practicumName,
    labName: current.labName || '',
    date: nextDate,
  });

  if (scheduleChanged) {
    void emitBusinessNotificationEvent({
      eventType: 'booking_changed',
      sessionId,
      labId: current.labId || '',
      practicumName: data.practicumName || current.practicumName,
      labName: current.labName || '',
      date: nextDate,
    });
  }
}

export async function deleteSession(sessionId: string): Promise<void> {
  const attendanceSnap = await getDocs(
    query(getP9Collection('attendance'), where('sessionId', '==', sessionId))
  );
  if (!attendanceSnap.empty) {
    throw new Error('Sesi tidak dapat dihapus karena sudah memiliki data presensi praktikan.');
  }

  const leaveSnap = await getDocs(
    query(getP9Collection('leaveRequests'), where('sessionId', '==', sessionId))
  );
  if (!leaveSnap.empty) {
    throw new Error('Sesi tidak dapat dihapus karena memiliki pengajuan izin praktikan.');
  }

  const sessionRef = getP9Doc('sessions', sessionId);
  const existingSnap = await getDoc(sessionRef);
  const existingData = existingSnap.exists() ? existingSnap.data() : null;

  await deleteBookedSession(sessionRef);

  if (existingData?.labId) {
    void emitBusinessNotificationEvent({
      eventType: 'session_cancelled',
      labId: existingData.labId,
      practicumName: existingData.practicumName || 'Sesi Praktikum',
      labName: existingData.labName || 'Laboratorium',
      date: existingData.date || '',
      eventKey: `session_cancelled_${sessionId}`,
    });
  }
}

/**
 * Membuka sesi dan membekukan snapshot konfigurasi laboratorium terbaru (lokasi, radius, grace period, nominal denda)
 * agar perubahan kebijakan lab di masa mendatang tidak mengubah sesi maupun tagihan lama.
 */
export async function openSession(sessionId: string): Promise<void> {
  const sessionRef = getP9Doc('sessions', sessionId);
  const snap = await getDoc(sessionRef);
  if (!snap.exists()) {
    throw new Error('Sesi praktikum tidak ditemukan.');
  }
  const data = snap.data();

  // Baca konfigurasi terkini dari dokumen Laboratory bila labId tersedia
  let labData: any = null;
  if (data.labId) {
    const labSnap = await getDoc(getP9Doc('laboratories', data.labId));
    if (labSnap.exists()) labData = labSnap.data();
  }

  const labName = labData?.name || data.labName || '';
  const locationName = labData?.locationName || data.locationName || '';
  const labLatitude = typeof labData?.latitude === 'number' ? labData.latitude : data.labLatitude;
  const labLongitude = typeof labData?.longitude === 'number' ? labData.longitude : data.labLongitude;
  const radiusMeters = typeof labData?.radiusMeters === 'number' ? labData.radiusMeters : data.radiusMeters;
  const maxAccuracyMeters =
    typeof labData?.maxAccuracyMeters === 'number' ? labData.maxAccuracyMeters : data.maxAccuracyMeters;
  const gracePeriodMinutes = isValidGracePeriodMinutes(labData?.gracePeriodMinutes)
    ? labData.gracePeriodMinutes
    : isValidGracePeriodMinutes(data.gracePeriodMinutes)
      ? data.gracePeriodMinutes
      : DEMO_DEFAULT_GRACE_PERIOD_MINUTES;
  const lateFineAmount = isValidRupiahInteger(labData?.lateFineAmount)
    ? labData.lateFineAmount
    : isValidRupiahInteger(data.lateFineAmount)
      ? data.lateFineAmount
      : DEMO_DEFAULT_LATE_FINE_AMOUNT;

  const labCheck = validateLabConfiguration({
    labName,
    labLatitude,
    labLongitude,
    radiusMeters,
    maxAccuracyMeters,
  });
  if (!labCheck.valid) {
    throw new Error(`Sesi tidak dapat dibuka sebelum lokasi laboratorium valid: ${labCheck.message}`);
  }

  // Tipe DEMO sesi bersifat immutable setelah sesi dibuat: perubahan tipe lab tidak mengubah sesi reguler existing
  const isDemoLab =
    typeof data.isDemo === 'boolean'
      ? data.isDemo
      : Boolean(data.labType === 'demo' || labData?.isDemo === true || labData?.labType === 'demo');
  const policySnapshot: SessionPolicySnapshot = {
    labId: data.labId || '',
    labName: labCheck.labName,
    locationName,
    labLatitude: labCheck.labLatitude,
    labLongitude: labCheck.labLongitude,
    radiusMeters: labCheck.radiusMeters,
    maxAccuracyMeters: labCheck.maxAccuracyMeters,
    gracePeriodMinutes,
    lateFineAmount,
    isDemo: isDemoLab,
    labType: isDemoLab ? 'demo' : 'regular',
    capturedAt: new Date().toISOString(),
  };

  await updateDoc(sessionRef, {
    status: 'open' as SessionStatus,
    labName: policySnapshot.labName,
    locationName: policySnapshot.locationName,
    labLatitude: policySnapshot.labLatitude,
    labLongitude: policySnapshot.labLongitude,
    radiusMeters: policySnapshot.radiusMeters,
    maxAccuracyMeters: policySnapshot.maxAccuracyMeters,
    gracePeriodMinutes: policySnapshot.gracePeriodMinutes,
    lateFineAmount: policySnapshot.lateFineAmount,
    isDemo: isDemoLab,
    labType: isDemoLab ? 'demo' : 'regular',
    policySnapshot,
    scheduledStartAt:
      data.scheduledStartAt || buildJakartaScheduledStartIso(data.date, data.startTime),
    updatedAt: serverTimestamp(),
  });

  void emitBusinessNotificationEvent({
    eventType: 'attendance_opened',
    sessionId,
    labId: data.labId || '',
    practicumName: data.practicumName || 'Sesi Praktikum',
    labName: policySnapshot.labName,
    date: data.date || '',
    eventKey: `attendance_opened_${sessionId}`,
  });
}

export async function closeSession(sessionId: string): Promise<void> {
  const sessionRef = getP9Doc('sessions', sessionId);
  const snap = await getDoc(sessionRef);
  const data = snap.exists() ? snap.data() : null;

  await updateDoc(sessionRef, {
    status: 'closed' as SessionStatus,
    updatedAt: serverTimestamp(),
  });

  if (data?.labId) {
    void emitBusinessNotificationEvent({
      eventType: 'attendance_closed',
      sessionId,
      labId: data.labId,
      practicumName: data.practicumName || 'Sesi Praktikum',
      labName: data.labName || 'Laboratorium',
      date: data.date || '',
      eventKey: `attendance_closed_${sessionId}`,
    });
  }
}

export function subscribeSessions(
  callback: (sessions: PracticumSession[]) => void,
  assistantUid?: string,
  onError?: (error: Error) => void
): Unsubscribe {
  const colRef = getP9Collection('sessions');
  const q = assistantUid ? query(colRef, where('assistantUid', '==', assistantUid)) : colRef;

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((dSnap) => mapSessionDoc(dSnap.id, dSnap.data()));
      list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      callback(list);
    },
    (error) => {
      console.warn('subscribeSessions error:', error.message);
      if (onError) onError(error);
    }
  );
}

export function subscribeSessionDetail(
  sessionId: string,
  callback: (session: PracticumSession | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    getP9Doc('sessions', sessionId),
    (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }
      callback(mapSessionDoc(snap.id, snap.data()));
    },
    (error) => {
      console.warn('subscribeSessionDetail error:', error.message);
      if (onError) onError(error);
    }
  );
}
