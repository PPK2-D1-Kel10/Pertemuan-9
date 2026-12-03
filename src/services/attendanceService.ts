import { query, where, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import { auth } from '@/config/firebase';
import { getBackendBaseUrl } from '@/services/aiService';
import { getP9Collection } from '@/services/firestorePaths';
import type { AttendanceRecord, FineBill, SessionRecap } from '@/types';

function mapAttendanceDoc(id: string, d: any): AttendanceRecord {
  return {
    id,
    sessionId: d.sessionId || '',
    courseId: d.courseId || '',
    labId: d.labId || '',
    studentUid: d.studentUid || '',
    studentName: d.studentName || '',
    studentEmail: d.studentEmail || '',
    studentId: d.studentId || '',
    attendanceTime: d.attendanceTime || '',
    status: d.status || 'hadir',
    attendanceStatus: d.attendanceStatus || (d.status === 'excused_absence' ? 'excused_absence' : 'present'),
    punctualityStatus: d.punctualityStatus || (d.status === 'excused_absence' ? 'excused' : 'on_time'),
    lateDurationSeconds: typeof d.lateDurationSeconds === 'number' ? d.lateDurationSeconds : 0,
    gracePeriodMinutes: typeof d.gracePeriodMinutes === 'number' ? d.gracePeriodMinutes : undefined,
    fineAmountSnapshot: typeof d.fineAmountSnapshot === 'number' ? d.fineAmountSnapshot : 0,
    checkedInAt: d.checkedInAt || '',
    distanceMeters: typeof d.distanceMeters === 'number' ? d.distanceMeters : undefined,
    locationAccuracyMeters:
      typeof d.locationAccuracyMeters === 'number' ? d.locationAccuracyMeters : undefined,
    locationValidated: typeof d.locationValidated === 'boolean' ? d.locationValidated : undefined,
    radiusMeters: typeof d.radiusMeters === 'number' ? d.radiusMeters : undefined,
    isDemo: Boolean(d.isDemo === true || d.labType === 'demo'),
    labType: d.labType === 'demo' || d.isDemo === true ? 'demo' : 'regular',
    timestamp: d.timestamp?.toDate ? d.timestamp.toDate().toISOString() : d.timestamp || '',
  };
}

export type CheckInResponse = AttendanceRecord & {
  bill?: FineBill | null;
};

/**
 * Mengirim permintaan presensi ke backend Pertemuan-9 (/api/attendance/check-in).
 * Validasi lokasi, grace period, dan pembuatan tagihan denda berjalan atomik di server.
 */
export async function recordAttendanceWithLocation(params: {
  sessionId: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  timestampMs?: number | null;
}): Promise<CheckInResponse> {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    throw new Error(
      'Backend validasi presensi lokasi belum tersedia pada perangkat ini. Jalankan demo laptop atau konfigurasi EXPO_PUBLIC_BACKEND_URL HTTPS.'
    );
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sesi autentikasi tidak ditemukan. Silakan masuk kembali.');
  }

  const idToken = await currentUser.getIdToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);

  try {
    const response = await fetch(`${baseUrl}/api/attendance/check-in`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        sessionId: params.sessionId,
        latitude: params.latitude,
        longitude: params.longitude,
        accuracyMeters: params.accuracyMeters,
        timestampMs: params.timestampMs,
      }),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error || `Presensi gagal diproses (HTTP ${response.status}).`);
    }

    return data as CheckInResponse;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Presensi belum tersimpan. Permintaan ke server melebihi batas waktu.');
    }
    if (err?.message?.includes('Failed to fetch') || err?.message?.includes('Network request failed')) {
      throw new Error('Presensi belum tersimpan. Periksa koneksi dan server backend lalu coba kembali.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function subscribeSessionAttendance(
  sessionId: string,
  callback: (records: AttendanceRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(getP9Collection('attendance'), where('sessionId', '==', sessionId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((dSnap) => mapAttendanceDoc(dSnap.id, dSnap.data()));
      callback(list);
    },
    (error) => {
      console.warn('subscribeSessionAttendance error:', error.message);
      if (onError) onError(error);
    }
  );
}

export function subscribeStudentAttendance(
  studentUid: string,
  callback: (records: AttendanceRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(getP9Collection('attendance'), where('studentUid', '==', studentUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((dSnap) => mapAttendanceDoc(dSnap.id, dSnap.data()));
      callback(list);
    },
    (error) => {
      console.warn('subscribeStudentAttendance error:', error.message);
      if (onError) onError(error);
    }
  );
}

export function subscribeLabAttendance(
  labIds: string[],
  callback: (records: AttendanceRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const cleanIds = Array.from(new Set(labIds.filter(Boolean))).slice(0, 30);
  if (!cleanIds.length) {
    callback([]);
    return () => {};
  }
  const q = query(getP9Collection('attendance'), where('labId', 'in', cleanIds));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((dSnap) => mapAttendanceDoc(dSnap.id, dSnap.data()));
      callback(list);
    },
    (error) => {
      console.warn('subscribeLabAttendance error:', error.message);
      if (onError) onError(error);
    }
  );
}

export function subscribeAssistantAttendance(
  sessionIds: string[],
  callback: (records: AttendanceRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const cleanIds = Array.from(new Set(sessionIds.filter(Boolean))).slice(0, 30);
  if (!cleanIds.length) {
    callback([]);
    return () => {};
  }
  const q = query(getP9Collection('attendance'), where('sessionId', 'in', cleanIds));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((dSnap) => mapAttendanceDoc(dSnap.id, dSnap.data()));
      callback(list);
    },
    (error) => {
      console.warn('subscribeAssistantAttendance error:', error.message);
      if (onError) onError(error);
    }
  );
}

export function computeSessionRecap(
  totalEnrolled: number,
  presentCount: number,
  leaveCount: number
): { totalEnrolled: number; presentCount: number; leaveCount: number; absentCount: number };
export function computeSessionRecap(
  sessionId: string,
  totalEnrolled: number,
  attendanceRecords: AttendanceRecord[],
  approvedLeavesCount: number
): SessionRecap;
export function computeSessionRecap(
  firstArg: string | number,
  secondArg: number,
  thirdArg: AttendanceRecord[] | number,
  fourthArg?: number
): SessionRecap | { totalEnrolled: number; presentCount: number; leaveCount: number; absentCount: number } {
  if (typeof firstArg === 'number') {
    const totalEnrolled = Math.max(0, firstArg);
    const presentCount = Math.max(0, secondArg);
    const leaveCount = Math.max(0, typeof thirdArg === 'number' ? thirdArg : 0);
    return {
      totalEnrolled,
      presentCount,
      leaveCount,
      absentCount: Math.max(0, totalEnrolled - presentCount - leaveCount),
    };
  }
  const sessionId = firstArg;
  const totalEnrolled = secondArg;
  const attendanceRecords = Array.isArray(thirdArg) ? thirdArg : [];
  const approvedLeavesCount = fourthArg ?? 0;
  const sessionAtt = attendanceRecords.filter((a) => a.sessionId === sessionId);
  const presentRecords = sessionAtt.filter((a) => a.attendanceStatus !== 'excused_absence');
  const excusedRecords = sessionAtt.filter((a) => a.attendanceStatus === 'excused_absence');
  const presentCount = presentRecords.length;
  const onTimeCount = presentRecords.filter((a) => a.punctualityStatus !== 'late').length;
  const lateCount = presentRecords.filter((a) => a.punctualityStatus === 'late').length;
  const totalExcused = Math.max(approvedLeavesCount, excusedRecords.length);
  const absentCount = Math.max(0, totalEnrolled - presentCount - totalExcused);
  return {
    sessionId,
    totalStudents: totalEnrolled,
    presentCount,
    onTimeCount,
    lateCount,
    leaveApprovedCount: totalExcused,
    absentCount,
  };
}
