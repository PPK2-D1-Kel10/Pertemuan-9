import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { AlertBanner, Button, Card, EmptyState, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import {
  markAllNotificationsAsRead,
  markNotificationAsRead,
  subscribeUserNotifications,
} from '@/services/notificationService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { AppNotification } from '@/types';

export default function NotificationsScreen() {
  const { user } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeUserNotifications(user.uid, setItems);
    return () => unsub();
  }, [user]);

  const unreadCount = items.filter((i) => !i.isRead).length;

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
    }
  };

  return (
    <Screen
      title="Notifikasi Sistem"
      subtitle="Pemberitahuan real-time untuk tagihan denda baru, pembayaran berhasil, dan pembayaran gagal."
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

      <AlertBanner
        type="info"
        message="Notifikasi in-app tersinkronisasi real-time melalui Cloud Firestore. Push notification perangkat fisik memerlukan device token FCM/Expo pada perangkat nyata."
      />

      {items.length ? (
        items.map((notif) => (
          <Card key={notif.id}>
            <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
              <Text style={ds.cardTitle}>{notif.title}</Text>
              <StatusBadge
                status={
                  notif.type === 'payment_success'
                    ? 'Diterima'
                    : notif.type === 'payment_failed'
                      ? 'Ditolak'
                      : notif.isRead
                        ? 'Lokasi Terverifikasi'
                        : 'Menunggu'
                }
              />
            </View>
            <Text style={ds.subtitle}>{notif.message}</Text>
            <Text style={ds.small}>
              {notif.createdAt ? new Date(notif.createdAt).toLocaleString('id-ID') : '-'} •{' '}
              <Text style={{ fontWeight: '700', color: notif.isRead ? academicTheme.textSecondary : academicTheme.primary }}>
                {notif.isRead ? 'Sudah Dibaca' : 'Belum Dibaca'}
              </Text>
            </Text>
            <View style={ds.wrap}>
              {notif.billId ? (
                <Button label="Lihat Detail Tagihan" onPress={() => handleOpenNotification(notif)} />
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
        <EmptyState message="Belum ada notifikasi. Notifikasi muncul otomatis saat tagihan denda dibuat atau pembayaran diverifikasi." />
      )}
    </Screen>
  );
}
