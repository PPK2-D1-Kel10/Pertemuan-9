import { query, where, updateDoc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import { auth } from '@/config/firebase';
import { getBackendBaseUrl } from '@/services/aiService';
import { getP9Collection, getP9Doc } from '@/services/firestorePaths';
import type { AppNotification } from '@/types';

function mapNotification(id: string, d: any): AppNotification {
  return {
    id,
    recipientUid: d.recipientUid || '',
    type: d.type || 'bill_created',
    title: d.title || 'Notifikasi',
    message: d.message || '',
    link: d.link || undefined,
    billId: d.billId || undefined,
    paymentId: d.paymentId || undefined,
    sessionId: d.sessionId || undefined,
    labId: d.labId || undefined,
    createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : d.createdAt || '',
    readAt: d.readAt || null,
    isRead: Boolean(d.isRead),
  };
}

export type BusinessNotificationEventPayload = {
  eventType:
    | 'session_created'
    | 'session_updated'
    | 'session_cancelled'
    | 'attendance_opened'
    | 'attendance_closed'
    | 'booking_changed'
    | 'leave_submitted';
  sessionId?: string;
  labId?: string;
  leaveId?: string;
  practicumName?: string;
  labName?: string;
  date?: string;
  eventKey?: string;
};

export type EmitNotificationResult = {
  ok: boolean;
  status?: number;
  recipientCount?: number;
  error?: string;
};

/**
 * Memicu backend tepercaya (/api/notifications/event) untuk menulis notifikasi persisten
 * dan mengirimkan FCM push ke penerima yang berhak (diotorisasi penuh oleh server).
 * Menggunakan bounded retry (maks 3 percobaan) agar cold-start / gangguan transien tidak menghilangkan notifikasi.
 */
export async function emitBusinessNotificationEvent(
  payload: BusinessNotificationEventPayload
): Promise<EmitNotificationResult> {
  const baseUrl = getBackendBaseUrl();
  const user = auth.currentUser;
  if (!baseUrl || !user) {
    return { ok: false, error: 'Backend URL atau sesi autentikasi tidak tersedia.' };
  }

  let lastError = 'Gagal mengirim event notifikasi.';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch(`${baseUrl}/api/notifications/event`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        return {
          ok: true,
          status: resp.status,
          recipientCount: typeof data?.recipientCount === 'number' ? data.recipientCount : 0,
        };
      }
      lastError = data?.error || `HTTP ${resp.status}`;
      // Hanya retry untuk error transien 5xx / 429; jangan retry 400/401/403
      if (resp.status < 500 && resp.status !== 429) {
        console.warn('[NotificationEvent] Ditolak server:', payload.eventType, resp.status, lastError);
        return { ok: false, status: resp.status, error: lastError };
      }
    } catch (err: any) {
      lastError = err?.message || 'Jaringan tidak terjangkau';
    }
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  console.warn('[NotificationEvent] Gagal setelah 3 percobaan:', payload.eventType, lastError);
  return { ok: false, error: lastError };
}

export function subscribeUserNotifications(
  recipientUid: string,
  callback: (items: AppNotification[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(getP9Collection('notifications'), where('recipientUid', '==', recipientUid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapNotification(d.id, d.data()));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callback(list);
    },
    (err) => {
      console.warn('subscribeUserNotifications error:', err.message);
      if (onError) onError(err);
    }
  );
}

export async function markNotificationAsRead(notificationId: string): Promise<void> {
  await updateDoc(getP9Doc('notifications', notificationId), {
    isRead: true,
    readAt: new Date().toISOString(),
  });
}

export async function markAllNotificationsAsRead(notifications: AppNotification[]): Promise<void> {
  const unread = notifications.filter((n) => !n.isRead);
  const nowIso = new Date().toISOString();
  await Promise.all(
    unread.map((n) =>
      updateDoc(getP9Doc('notifications', n.id), {
        isRead: true,
        readAt: nowIso,
      })
    )
  );
}
