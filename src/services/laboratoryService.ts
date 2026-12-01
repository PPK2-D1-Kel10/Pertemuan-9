import { collection, doc, onSnapshot, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from '@/config/firebase';
import type { Laboratory, LabMember } from '@/types/laboratory';
import { laboratoryFromRow } from '@/utils/labImport';

const col = (name: string) => collection(db, 'pertemuan8Data', 'app', name);
export function subscribeLabData<T>(name: 'laboratories' | 'labMembers' | 'fines' | 'finePayments' | 'sessions', callback: (rows: T[]) => void, error: (e: Error) => void) {
  return onSnapshot(col(name), s => callback(s.docs.map(d => ({ ...d.data(), id: d.id }) as T)), error);
}
export async function recordFinePayment(fineId: string) {
  await runTransaction(db, async tx => {
    const ref = doc(col('finePayments'), fineId);
    const [fine, payment] = await Promise.all([tx.get(doc(col('fines'), fineId)), tx.get(ref)]);
    if (!fine.exists() || payment.exists()) throw new Error('Denda tidak ditemukan atau sudah dibayar.');
    tx.set(ref, { amount: fine.data().amount, receivedBy: auth.currentUser?.uid, paidAt: serverTimestamp() });
  });
}
export async function saveLaboratories(labs: Omit<Laboratory, 'id'>[], id?: string) {
  if (!labs.length || labs.length > 100) throw new Error('Pilih 1–100 laboratorium.');
  const batch = writeBatch(db);
  for (const lab of labs) {
    laboratoryFromRow(Object.fromEntries(Object.entries(lab).map(([k, v]) => [k, String(v)])), lab.course);
    const ref = id ? doc(col('laboratories'), id) : doc(col('laboratories'));
    batch.set(ref, { ...lab, updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.uid }, { merge: true });
  }
  await batch.commit();
}

// Every accepted row commits together. Assignment retains classId so moving labs never changes a schedule.
export async function addLabMembers(labId: string, role: LabMember['role'], rows: { uid: string; classId: string }[]) {
  if (!rows.length || rows.length > 8) throw new Error('Pilih 1–8 anggota per penyimpanan (batas transaksi akses Firestore).');
  const keys = rows.map(r => `${r.classId}_${r.uid}`);
  if (new Set(keys).size !== rows.length) throw new Error('Anggota duplikat pada kelas yang sama.');
  await runTransaction(db, async tx => {
    const lab = await tx.get(doc(col('laboratories'), labId));
    if (!lab.exists()) throw new Error('Laboratorium tidak ditemukan.');
    const resolved = [];
    for (const row of rows) {
      if (!row.uid.trim() || !row.classId.trim() || /\//.test(row.uid + row.classId)) throw new Error('UID dan ID kelas wajib valid.');
      const [user, cls, existing] = await Promise.all([
        tx.get(doc(col('users'), row.uid)), tx.get(doc(col('classes'), row.classId)), tx.get(doc(col('labMembers'), `${row.classId}_${row.uid}`)),
      ]);
      if (!user.exists() || String(user.data().role).toLowerCase() !== role) throw new Error(`Role akun ${row.uid} tidak sesuai. Asprak menggunakan role asisten.`);
      if (!cls.exists() || cls.data().practicumName !== lab.data().course) throw new Error('Mata kuliah kelas harus sama dengan laboratorium.');
      if (existing.exists()) throw new Error('Anggota sudah terdistribusi. Gunakan Pindahkan.');
      resolved.push({ ...row, user: user.data() });
    }
    for (const row of resolved) {
      tx.set(doc(col('labMembers'), `${row.classId}_${row.uid}`), { labId, classId: row.classId, uid: row.uid, role, name: row.user.name, email: row.user.email, updatedAt: serverTimestamp() });
      if (role === 'praktikan') tx.set(doc(col('enrollments'), `${row.classId}_${row.uid}`), { classId: row.classId, studentUid: row.uid, studentName: row.user.name, studentEmail: row.user.email, enrolledAt: serverTimestamp() });
    }
  });
}
export async function moveLabMember(member: LabMember, targetId: string) {
  await runTransaction(db, async tx => {
    const ref = doc(col('labMembers'), member.id);
    const [current, target, source] = await Promise.all([tx.get(ref), tx.get(doc(col('laboratories'), targetId)), tx.get(doc(col('laboratories'), member.labId))]);
    if (!current.exists() || current.data().labId !== member.labId) throw new Error('Distribusi berubah. Muat ulang daftar.');
    if (!target.exists() || !source.exists() || target.data().course !== source.data().course) throw new Error('Tujuan harus berada pada mata kuliah yang sama.');
    tx.update(ref, { labId: targetId, updatedAt: serverTimestamp() });
  });
}
