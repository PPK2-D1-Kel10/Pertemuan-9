export type Laboratory = {
  id: string; name: string; course: string; location: string;
  latitude: number; longitude: number; radiusMeters: number;
  graceMinutes: number; fineAmount: number;
};
export type LabMember = {
  id: string; labId: string; classId: string; uid: string;
  name: string; email: string; role: 'praktikan' | 'asisten';
};
export type FineRecord = {
  id: string; labId: string; sessionId: string; studentUid: string;
  studentName: string; amount: number; lateMinutes: number; createdAt: string;
};
