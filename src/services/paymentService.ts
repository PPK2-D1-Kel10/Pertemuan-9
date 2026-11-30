import { query, where, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import { auth } from '@/config/firebase';
import { getBackendBaseUrl } from '@/services/aiService';
import { getP9Collection, getP9Doc } from '@/services/firestorePaths';
import type { FineBill, PaymentAttempt } from '@/types';

function mapBill(id: string, d: any): FineBill {
  return {
    id,
    studentUid: d.studentUid || '',
    studentName: d.studentName || '',
    studentEmail: d.studentEmail || '',
    studentNim: d.studentNim || '',
    sessionId: d.sessionId || '',
    attendanceId: d.attendanceId || '',
    courseId: d.courseId || '',
    labId: d.labId || '',
    practicumName: d.practicumName || '',
    labName: d.labName || '',
    sessionDate: d.sessionDate || '',
    lateDurationSeconds: typeof d.lateDurationSeconds === 'number' ? d.lateDurationSeconds : 0,
    gracePeriodMinutes: typeof d.gracePeriodMinutes === 'number' ? d.gracePeriodMinutes : 10,
    amount: typeof d.amount === 'number' ? d.amount : 0,
    status: d.status || 'unpaid',
    activeOrderId: d.activeOrderId || null,
    paidAt: d.paidAt || null,
    paidOrderId: d.paidOrderId || null,
    createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : d.createdAt || '',
    updatedAt: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : d.updatedAt || '',
  };
}

function mapPayment(id: string, d: any): PaymentAttempt {
  return {
    id,
    orderId: d.orderId || id,
    billId: d.billId || '',
    studentUid: d.studentUid || '',
    studentName: d.studentName || '',
    courseId: d.courseId || '',
    labId: d.labId || '',
    labName: d.labName || '',
    sessionId: d.sessionId || '',
    practicumName: d.practicumName || '',
    sessionDate: d.sessionDate || '',
    amount: typeof d.amount === 'number' ? d.amount : 0,
    gateway: 'midtrans_sandbox',
    snapToken: d.snapToken,
    redirectUrl: d.redirectUrl,
    status: d.status || 'pending',
    midtransTransactionStatus: d.midtransTransactionStatus,
    midtransTransactionId: d.midtransTransactionId,
    fraudStatus: d.fraudStatus,
    paymentType: d.paymentType,
    settlementTime: d.settlementTime || null,
    failureReason: d.failureReason || null,
    refunded: Boolean(d.refunded),
    createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : d.createdAt || '',
    updatedAt: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : d.updatedAt || '',
  };
}

export function subscribeStudentBills(
  studentUid: string,
  callback: (bills: FineBill[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(getP9Collection('bills'), where('studentUid', '==', studentUid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapBill(d.id, d.data()));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callback(list);
    },
    (err) => {
      console.warn('subscribeStudentBills error:', err.message);
      if (onError) onError(err);
    }
  );
}

export function subscribeBillDetail(
  billId: string,
  callback: (bill: FineBill | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    getP9Doc('bills', billId),
    (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }
      callback(mapBill(snap.id, snap.data()));
    },
    (err) => {
      console.warn('subscribeBillDetail error:', err.message);
      if (onError) onError(err);
    }
  );
}

export function subscribeBillsByLabs(
  labIds: string[],
  callback: (bills: FineBill[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanIds = Array.from(new Set(labIds.filter(Boolean))).slice(0, 30);
  if (!cleanIds.length) {
    callback([]);
    return () => {};
  }
  const q = query(getP9Collection('bills'), where('labId', 'in', cleanIds));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapBill(d.id, d.data()));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callback(list);
    },
    (err) => {
      console.warn('subscribeBillsByLabs error:', err.message);
      if (onError) onError(err);
    }
  );
}

export function subscribeStudentPayments(
  studentUid: string,
  callback: (payments: PaymentAttempt[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(getP9Collection('payments'), where('studentUid', '==', studentUid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapPayment(d.id, d.data()));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callback(list);
    },
    (err) => {
      console.warn('subscribeStudentPayments error:', err.message);
      if (onError) onError(err);
    }
  );
}

export function subscribePaymentsByLabs(
  labIds: string[],
  callback: (payments: PaymentAttempt[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanIds = Array.from(new Set(labIds.filter(Boolean))).slice(0, 30);
  if (!cleanIds.length) {
    callback([]);
    return () => {};
  }
  const q = query(getP9Collection('payments'), where('labId', 'in', cleanIds));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapPayment(d.id, d.data()));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callback(list);
    },
    (err) => {
      console.warn('subscribePaymentsByLabs error:', err.message);
      if (onError) onError(err);
    }
  );
}

export async function createMidtransPayment(billId: string): Promise<{
  reused: boolean;
  payment: PaymentAttempt;
}> {
  const baseUrl = getBackendBaseUrl();
  const currentUser = auth.currentUser;
  if (!baseUrl || !currentUser) {
    throw new Error('Backend pembayaran belum tersedia. Jalankan demo laptop atau konfigurasi EXPO_PUBLIC_BACKEND_URL.');
  }
  const idToken = await currentUser.getIdToken();
  const resp = await fetch(`${baseUrl}/api/payments/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ billId }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `Gagal membuat transaksi Midtrans Sandbox (HTTP ${resp.status}).`);
  }
  return data;
}

export async function refreshMidtransPaymentStatus(orderId: string): Promise<{
  orderId: string;
  billId: string;
  status: 'pending' | 'success' | 'failed';
  billStatus: 'unpaid' | 'paid' | 'void';
  midtransTransactionStatus?: string;
  paymentType?: string | null;
}> {
  const baseUrl = getBackendBaseUrl();
  const currentUser = auth.currentUser;
  if (!baseUrl || !currentUser) {
    throw new Error('Backend pembayaran belum tersedia.');
  }
  const idToken = await currentUser.getIdToken();
  const resp = await fetch(`${baseUrl}/api/payments/${encodeURIComponent(orderId)}/status`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `Gagal memperbarui status pembayaran (HTTP ${resp.status}).`);
  }
  return data;
}
