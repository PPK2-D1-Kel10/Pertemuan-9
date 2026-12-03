import {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth } from '@/config/firebase';
import { getBackendBaseUrl } from '@/services/aiService';
import { getP9Collection, getP9Doc } from '@/services/firestorePaths';
import type { Course, LabMembership, Laboratory, UserInvitation } from '@/types';
import { isValidGracePeriodMinutes, isValidRupiahInteger } from '@/utils/latenessAndFine';
import { validateLabConfiguration } from '@/utils/locationValidation';

function mapCourse(id: string, d: any): Course {
  return {
    id,
    code: d.code || '',
    name: d.name || '',
    semester: d.semester || '',
    aslabUid: d.aslabUid || '',
    aslabName: d.aslabName || '',
    isActive: d.isActive !== false,
    createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : d.createdAt || '',
    updatedAt: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : d.updatedAt || '',
  };
}

function mapLab(id: string, d: any): Laboratory {
  return {
    id,
    labCode: d.labCode || '',
    courseId: d.courseId || '',
    courseName: d.courseName || '',
    name: d.name || '',
    locationName: d.locationName || '',
    latitude: typeof d.latitude === 'number' ? d.latitude : 0,
    longitude: typeof d.longitude === 'number' ? d.longitude : 0,
    radiusMeters: typeof d.radiusMeters === 'number' ? d.radiusMeters : 100,
    maxAccuracyMeters: typeof d.maxAccuracyMeters === 'number' ? d.maxAccuracyMeters : 50,
    gracePeriodMinutes: typeof d.gracePeriodMinutes === 'number' ? d.gracePeriodMinutes : 10,
    lateFineAmount: typeof d.lateFineAmount === 'number' ? d.lateFineAmount : 5000,
    isActive: d.isActive !== false,
    labType: d.labType === 'demo' || d.isDemo === true ? 'demo' : 'regular',
    isDemo: Boolean(d.isDemo === true || d.labType === 'demo'),
    aslabUid: d.aslabUid || '',
    createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : d.createdAt || '',
    updatedAt: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : d.updatedAt || '',
  };
}

function mapMembership(id: string, d: any): LabMembership {
  return {
    id,
    labId: d.labId || '',
    labName: d.labName || '',
    courseId: d.courseId || '',
    courseName: d.courseName || '',
    userUid: d.userUid || '',
    userName: d.userName || '',
    userEmail: d.userEmail || '',
    nim: d.nim || '',
    role: d.role === 'asprak' ? 'asprak' : 'praktikan',
    status: d.status || 'active',
    assignedBy: d.assignedBy,
    assignedAt: d.assignedAt || '',
    updatedAt: d.updatedAt || '',
  };
}

function mapInvitation(id: string, d: any): UserInvitation {
  return {
    id,
    email: d.email || '',
    nim: d.nim || '',
    name: d.name || '',
    role: d.role === 'asprak' ? 'asprak' : 'praktikan',
    labId: d.labId || '',
    labName: d.labName || '',
    courseId: d.courseId || '',
    status: d.status === 'claimed' ? 'claimed' : 'pending',
    invitedBy: d.invitedBy || '',
    createdAt: d.createdAt || '',
    claimedAt: d.claimedAt,
    claimedByUid: d.claimedByUid,
  };
}

export async function createCourse(input: {
  code: string;
  name: string;
  semester?: string;
  aslabUid: string;
  aslabName?: string;
}): Promise<string> {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  if (!code || !name) {
    throw new Error('Kode dan nama mata kuliah wajib diisi.');
  }
  const ref = doc(getP9Collection('courses'));
  await setDoc(ref, {
    code,
    name,
    semester: (input.semester || 'Ganjil 2026/2027').trim(),
    aslabUid: input.aslabUid,
    aslabName: input.aslabName || 'Aslab',
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function createLaboratory(input: {
  labCode: string;
  courseId: string;
  courseName?: string;
  name: string;
  locationName: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  maxAccuracyMeters?: number;
  gracePeriodMinutes: number;
  lateFineAmount: number;
  aslabUid: string;
}): Promise<string> {
  const labCode = input.labCode.trim().toUpperCase();
  if (!labCode || !/^[A-Z0-9_-]{2,32}$/.test(labCode)) {
    throw new Error('Kode laboratorium harus 2–32 karakter alfanumerik/strip.');
  }
  if (!input.locationName.trim()) {
    throw new Error('Nama lokasi atau ruangan laboratorium wajib diisi.');
  }
  const locCheck = validateLabConfiguration({
    labName: input.name,
    labLatitude: input.latitude,
    labLongitude: input.longitude,
    radiusMeters: input.radiusMeters,
    maxAccuracyMeters: input.maxAccuracyMeters ?? 50,
  });
  if (!locCheck.valid) {
    throw new Error(locCheck.message);
  }
  if (!isValidGracePeriodMinutes(input.gracePeriodMinutes)) {
    throw new Error('Toleransi keterlambatan harus bilangan bulat 0 hingga 180 menit.');
  }
  if (!isValidRupiahInteger(input.lateFineAmount)) {
    throw new Error('Nominal denda harus bilangan bulat Rupiah >= 0 (bukan desimal).');
  }

  const labId = `lab_${input.courseId}_${labCode.toLowerCase()}`;
  await setDoc(getP9Doc('laboratories', labId), {
    labCode,
    courseId: input.courseId,
    courseName: input.courseName || '',
    name: locCheck.labName,
    locationName: input.locationName.trim(),
    latitude: locCheck.labLatitude,
    longitude: locCheck.labLongitude,
    radiusMeters: locCheck.radiusMeters,
    maxAccuracyMeters: locCheck.maxAccuracyMeters,
    gracePeriodMinutes: input.gracePeriodMinutes,
    lateFineAmount: input.lateFineAmount,
    isActive: true,
    aslabUid: input.aslabUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return labId;
}

export async function updateLaboratory(
  labId: string,
  input: {
    labCode: string;
    name: string;
    locationName: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    maxAccuracyMeters: number;
    gracePeriodMinutes: number;
    lateFineAmount: number;
    isActive: boolean;
    aslabUid: string;
  }
): Promise<void> {
  const locCheck = validateLabConfiguration({
    labName: input.name,
    labLatitude: input.latitude,
    labLongitude: input.longitude,
    radiusMeters: input.radiusMeters,
    maxAccuracyMeters: input.maxAccuracyMeters,
  });
  if (!locCheck.valid) {
    throw new Error(locCheck.message);
  }
  if (!isValidGracePeriodMinutes(input.gracePeriodMinutes)) {
    throw new Error('Toleransi keterlambatan harus bilangan bulat 0 hingga 180 menit.');
  }
  if (!isValidRupiahInteger(input.lateFineAmount)) {
    throw new Error('Nominal denda harus bilangan bulat Rupiah >= 0.');
  }
  await updateDoc(getP9Doc('laboratories', labId), {
    labCode: input.labCode.trim().toUpperCase(),
    name: locCheck.labName,
    locationName: input.locationName.trim(),
    latitude: locCheck.labLatitude,
    longitude: locCheck.labLongitude,
    radiusMeters: locCheck.radiusMeters,
    maxAccuracyMeters: locCheck.maxAccuracyMeters,
    gracePeriodMinutes: input.gracePeriodMinutes,
    lateFineAmount: input.lateFineAmount,
    isActive: input.isActive,
    aslabUid: input.aslabUid,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteLaboratory(labId: string): Promise<void> {
  await deleteDoc(getP9Doc('laboratories', labId));
}

export function subscribeCourses(
  callback: (courses: Course[]) => void,
  aslabUid?: string,
  onError?: (err: Error) => void
): Unsubscribe {
  const col = getP9Collection('courses');
  const q = aslabUid ? query(col, where('aslabUid', '==', aslabUid)) : col;
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => mapCourse(d.id, d.data()))),
    (err) => {
      console.warn('subscribeCourses error:', err.message);
      if (onError) onError(err);
    }
  );
}

export function subscribeLaboratories(
  callback: (labs: Laboratory[]) => void,
  aslabUid?: string,
  onError?: (err: Error) => void
): Unsubscribe {
  const col = getP9Collection('laboratories');
  const q = aslabUid ? query(col, where('aslabUid', '==', aslabUid)) : col;
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => mapLab(d.id, d.data()))),
    (err) => {
      console.warn('subscribeLaboratories error:', err.message);
      if (onError) onError(err);
    }
  );
}

export function subscribeMyLabMemberships(
  userUid: string,
  callback: (memberships: LabMembership[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    getP9Collection('labMemberships'),
    where('userUid', '==', userUid),
    where('status', '==', 'active')
  );
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => mapMembership(d.id, d.data()))),
    (err) => {
      console.warn('subscribeMyLabMemberships error:', err.message);
      if (onError) onError(err);
    }
  );
}

export function subscribeMembershipsByLabs(
  labIds: string[],
  callback: (memberships: LabMembership[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanIds = Array.from(new Set(labIds.filter(Boolean))).slice(0, 30);
  if (!cleanIds.length) {
    callback([]);
    return () => {};
  }
  const q = query(getP9Collection('labMemberships'), where('labId', 'in', cleanIds));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => mapMembership(d.id, d.data()))),
    (err) => {
      console.warn('subscribeMembershipsByLabs error:', err.message);
      if (onError) onError(err);
    }
  );
}

export function subscribeInvitationsByLabs(
  labIds: string[],
  callback: (invitations: UserInvitation[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanIds = Array.from(new Set(labIds.filter(Boolean))).slice(0, 30);
  if (!cleanIds.length) {
    callback([]);
    return () => {};
  }
  const q = query(getP9Collection('invitations'), where('labId', 'in', cleanIds));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => mapInvitation(d.id, d.data()))),
    (err) => {
      console.warn('subscribeInvitationsByLabs error:', err.message);
      if (onError) onError(err);
    }
  );
}

async function callAslabBackend<T>(endpoint: string, payload: Record<string, unknown>): Promise<T> {
  const baseUrl = getBackendBaseUrl();
  const currentUser = auth.currentUser;
  if (!baseUrl || !currentUser) {
    throw new Error('Backend Pertemuan-9 belum aktif atau sesi autentikasi tidak ditemukan.');
  }
  const idToken = await currentUser.getIdToken();
  const resp = await fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `Operasi gagal (HTTP ${resp.status}).`);
  }
  return data as T;
}

export async function bulkImportLaboratories(courseId: string, rows: Record<string, string>[]) {
  return callAslabBackend<{
    importedCount: number;
    skippedCount: number;
    created: { id: string; labCode: string; name: string }[];
    skipped: { labCode: string; reason: string }[];
  }>('/api/aslab/bulk-import/laboratories', { courseId, rows });
}

export async function bulkImportPraktikan(labId: string, rows: Record<string, string>[]) {
  return callAslabBackend<{
    importedCount: number;
    linkedExistingCount: number;
    invitedCount: number;
    skippedCount: number;
    skipped?: { email: string; reason: string }[];
  }>('/api/aslab/bulk-import/praktikan', { labId, rows });
}

export async function bulkImportAsprak(labId: string, rows: Record<string, string>[]) {
  return callAslabBackend<{
    importedCount: number;
    linkedExistingCount: number;
    invitedCount: number;
    skippedCount: number;
    skipped?: { email: string; reason: string }[];
  }>('/api/aslab/bulk-import/asprak', { labId, rows });
}

export async function transferLabMembership(params: {
  action: 'transfer' | 'remove';
  userUid: string;
  fromLabId: string;
  toLabId?: string;
  role: 'praktikan' | 'asprak';
}) {
  return callAslabBackend<{ status: string }>('/api/aslab/memberships/transfer', params);
}
