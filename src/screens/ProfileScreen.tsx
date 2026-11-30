import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { AlertBanner, Button, Card, Icon, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { useDemo } from '@/context/DemoContext';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import { getRoleDisplayLabel } from '@/types';

export default function ProfileScreen() {
  const { user, profile, role, isAslab, isAsprak, logout } = useAuth();
  const { dispatch: demoDispatch } = useDemo();

  const displayName = profile?.name || user?.displayName || user?.email?.split('@')[0] || 'Pengguna';
  const displayEmail = profile?.email || user?.email || '-';
  const displayUid = user?.uid || '-';
  const roleLabel = getRoleDisplayLabel(role);

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // ignore
    }
    demoDispatch({ type: 'logout' });
    router.replace('/');
  };

  return (
    <Screen title="Profil & Keamanan" subtitle="Informasi akun pengguna dan otorisasi tiga peran (Aslab, Asprak, Praktikan).">
      <Card>
        <View style={ds.sessionHeader}>
          <View style={ds.loginAvatar}>
            <Icon name="person" size={34} color={academicTheme.primary} />
          </View>
          <View style={ds.grow}>
            <Text style={ds.cardTitle}>{displayName}</Text>
            <Text style={ds.small}>{displayEmail}</Text>
          </View>
          <StatusBadge status={roleLabel} />
        </View>

        <View style={ds.divider} />

        <View style={ds.column}>
          <View>
            <Text style={ds.loginLabel}>User ID (Firebase UID):</Text>
            <Text style={[ds.small, { fontFamily: 'monospace' }]}>{displayUid}</Text>
          </View>
          <View>
            <Text style={ds.loginLabel}>Email Akun:</Text>
            <Text style={ds.small}>{displayEmail}</Text>
          </View>
          <View>
            <Text style={ds.loginLabel}>Hak Akses Sistem:</Text>
            <Text style={ds.small}>
              {isAslab
                ? 'Hak Aslab: Mengelola mata kuliah & laboratorium, 3 bulk import CSV terpisah, distribusi & perpindahan Praktikan/Asprak, kebijakan radius/grace period/denda, dashboard real-time, dan riwayat keuangan denda.'
                : isAsprak
                  ? 'Hak Asprak: Mengelola sesi pada laboratorium yang ditugaskan, membuka/menutup sesi, memantau presensi real-time, memeriksa izin (excused_absence), tanpa mengubah konfigurasi lab atau pembayaran.'
                  : 'Hak Praktikan: Melihat jadwal, melakukan presensi lokasi, mengajukan izin, memantau tagihan denda & notifikasi, serta membayar melalui Midtrans Sandbox.'}
            </Text>
          </View>
        </View>
      </Card>

      <Card>
        <Text style={ds.cardTitle}>Keamanan Otorisasi Tiga Peran</Text>
        <AlertBanner
          type="info"
          message={
            'Registrasi publik hanya memberikan peran Praktikan. Provisioning peran Aslab atau Asprak dilakukan melalui mekanisme tepercaya pada pertemuan9Data/app/users dan undangan resmi Aslab.'
          }
        />
      </Card>

      <Card>
        <Text style={ds.cardTitle}>Keluar Sesi</Text>
        <Button label="Keluar dari Akun" variant="danger" onPress={handleLogout} />
      </Card>
    </Screen>
  );
}
