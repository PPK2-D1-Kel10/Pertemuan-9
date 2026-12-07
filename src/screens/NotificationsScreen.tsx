import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { AlertBanner, Button, Card, EmptyState, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import {
  enablePushNotifications,
  inspectPushStatus,
  type PushStateSnapshot,
} from '@/services/fcmService';
import {
  markAllNotificationsAsRead,
  markNotificationAsRead,
  subscribeUserNotifications,
} from '@/services/notificationService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { AppNotification } from '@/types';

function getNotificationBadgeLabel(notif: AppNotification): string {
  switch (notif.type) {
    case 'payment_pending':
      return 'Menunggu Pembayaran';
    case 'payment_success':
      return 'Lunas';
    case 'payment_failed':
      return 'Ditolak';
    case 'session_created':
      return 'Sesi Baru';
    case 'bill_created':
      return 'Tagihan Denda';
    case 'attendance_opened':
      return 'Presensi Dibuka';
    case 'attendance_closed':
      return 'Sesi Ditutup';
    case 'leave_reviewed':
      return 'Status Izin';
    case 'leave_submitted':
      return 'Izin Baru';
    case 'lab_assigned':
    case 'distribution_changed':
      return 'Penugasan Lab';
    case 'booking_changed':
      return 'Booking Ruangan';
    case 'session_cancelled':
      return 'Dibatalkan';
    default:
      return notif.isRead ? 'Sudah Dibaca' : 'Menunggu';
  }
}

export default function NotificationsScreen() {
  const { user } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [busy, setBusy] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushState, setPushState] = useState<PushStateSnapshot | null>(null);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeUserNotifications(user.uid, setItems);
    void inspectPushStatus().then(setPushState);
    return () => unsub();
  }, [user]);

  const unreadCount = items.filter((i) => !i.isRead).length;

  const handleEnablePush = async () => {
    setPushBusy(true);
    try {
      const res = await enablePushNotifications({ silentIfNotGranted: false });
      setPushState(res);
    } finally {
      setPushBusy(false);
    }
  };

  const handleReadAll = async () => {
    setBusy(true);
    try {
      await markAllNotificationsAsRead(items);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenNotification = async (notif: AppNotification) => {
    if (!notif.isRead) {
      await markNotificationAsRead(notif.id).catch(() => {});
    }
    if (notif.billId) {
      router.push({ pathname: '/bills/[billId]', params: { billId: notif.billId } });
      return;
    }
    if (notif.type === 'attendance_opened' && notif.sessionId) {
      router.push({ pathname: '/attendance/[sessionId]', params: { sessionId: notif.sessionId } });
      return;
    }
    if (notif.sessionId) {
      router.push({ pathname: '/detail', params: { id: notif.sessionId } });
      return;
    }
    if (notif.type === 'leave_submitted' || notif.type === 'leave_reviewed') {
      router.push('/leave');
      return;
    }
    if (notif.link && notif.link.startsWith('/') && notif.link !== '/notifications') {
      router.push(notif.link as any);
    }
  };

  const pushBannerType =
    pushState?.status === 'registered'
      ? 'success'
      : pushState?.status === 'denied' || pushState?.status === 'error'
        ? 'error'
        : pushState?.status === 'missing_vapid' || pushState?.status === 'backend_unavailable'
          ? 'warning'
          : 'info';

  return (
    <Screen
      title="Notifikasi Sistem"
      subtitle="Pemberitahuan real-time in-app & Firebase Cloud Messaging (FCM) untuk sesi, presensi, izin, denda, dan pembayaran."
    >
      <View style={ds.stats}>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{unreadCount}</Text>
          <Text style={ds.statLabel}>Belum Dibaca</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{items.length}</Text>
          <Text style={ds.statLabel}>Total Notifikasi</Text>
        </View>
        <View style={[ds.stat, { justifyContent: 'center' }]}>
          <Button
            label="Tandai Semua Dibaca"
            variant="secondary"
            onPress={handleReadAll}
            loading={busy}
            disabled={unreadCount === 0 || busy}
          />
        </View>
      </View>

      <Card>
        <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Text style={ds.cardTitle}>Push Notification (FCM)</Text>
          <StatusBadge
            status={
              pushState?.status === 'registered'
                ? 'Terdaftar'
                : pushState?.status === 'denied'
                  ? 'Ditolak'
                  : 'Menunggu'
            }
          />
        </View>
        <AlertBanner
          type={pushBannerType}
          message={
            pushState?.message ||
            'Memeriksa status Firebase Cloud Messaging perangkat ini...'
          }
        />
        {pushState?.tokenPreview ? (
          <Text style={ds.small}>
            Platform: {pushState.platform.toUpperCase()} • Token aktif: {pushState.tokenPreview}
          </Text>
        ) : null}
        <View style={ds.wrap}>
          <Button
            label={
              pushState?.status === 'registered'
                ? 'Sinkronkan Ulang Token FCM'
                : 'Aktifkan Notifikasi Push (FCM)'
            }
            onPress={handleEnablePush}
            loading={pushBusy}
            disabled={pushBusy || pushState?.status === 'unsupported'}
          />
        </View>
      </Card>

      {items.length ? (
        items.map((notif) => (
          <Card key={notif.id}>
            <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
              <Text style={ds.cardTitle}>{notif.title}</Text>
              <StatusBadge status={getNotificationBadgeLabel(notif)} />
            </View>
            <Text style={ds.subtitle}>{notif.message}</Text>
            <Text style={ds.small}>
              {notif.createdAt ? new Date(notif.createdAt).toLocaleString('id-ID') : '-'} •{' '}
              <Text
                style={{
                  fontWeight: '700',
                  color: notif.isRead ? academicTheme.textSecondary : academicTheme.primary,
                }}
              >
                {notif.isRead ? 'Sudah Dibaca' : 'Belum Dibaca'}
              </Text>
            </Text>
            <View style={ds.wrap}>
              {notif.billId || notif.sessionId || (notif.link && notif.link !== '/notifications') ? (
                <Button
                  label={
                    notif.billId
                      ? 'Lihat Detail Tagihan'
                      : notif.type === 'attendance_opened'
                        ? 'Buka Presensi'
                        : 'Buka Detail'
                  }
                  onPress={() => void handleOpenNotification(notif)}
                />
              ) : null}
              {!notif.isRead ? (
                <Button
                  label="Tandai Dibaca"
                  variant="secondary"
                  onPress={() => void markNotificationAsRead(notif.id)}
                />
              ) : null}
            </View>
          </Card>
        ))
      ) : (
        <EmptyState message="Belum ada notifikasi. Pemberitahuan akan masuk otomatis untuk sesi, presensi, izin, penugasan lab, denda, dan pembayaran." />
      )}
    </Screen>
  );
}
