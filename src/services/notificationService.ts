import { query, where, updateDoc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import { getP9Collection, getP9Doc } from '@/services/firestorePaths';
import type { AppNotification } from '@/types';

function mapNotification(id: string, d: any): AppNotification {
  return {
    id,
    recipientUid: d.recipientUid || '',
    type: d.type || 'bill_created',
    title: d.title || 'Notifikasi',
    message: d.message || '',
    billId: d.billId || undefined,
    paymentId: d.paymentId || undefined,
    createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : d.createdAt || '',
    readAt: d.readAt || null,
    isRead: Boolean(d.isRead),
  };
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
