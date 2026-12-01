import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { AlertBanner, Button, Card, Icon, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { useDemo } from '@/context/DemoContext';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';

export default function ProfileScreen() {
  const { user, profile, isAslab, isAssistant, logout } = useAuth();
  const { dispatch: demoDispatch } = useDemo();

  const displayName = profile?.name || user?.displayName || user?.email?.split('@')[0] || 'Pengguna';
  const displayEmail = profile?.email || user?.email || '-';
  const displayUid = user?.uid || '-';
  const roleLabel = isAslab ? 'Aslab' : isAssistant ? 'Asisten Praktikum' : 'Praktikan';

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
    <Screen title="Profil & Keamanan" subtitle="Informasi akun pengguna dan status otorisasi peran berbasis Cloud Firestore.">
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

        <View style={ds.wrap}>
          <View style={ds.row}>
            <Icon name="shield-checkmark-outline" size={16} />
            <Text style={ds.small}>Verifikasi Peran Firestore: AKTIF</Text>
          </View>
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
              {isAslab ? 'Hak Aslab: Mengelola laboratorium, distribusi praktikan dan asprak, kebijakan presensi, serta dashboard kegiatan dan denda.' : isAssistant
                ? 'Hak Asisten: Mengelola kelas, membuat/membuka/menutup sesi praktikum, memantau rekap peserta, dan menyetujui/menolak pengajuan izin praktikan.'
                : 'Hak Praktikan: Melihat jadwal praktikum terdaftar, melakukan presensi mandiri saat sesi dibuka, dan mengajukan izin praktikum.'}
            </Text>
          </View>
        </View>
      </Card>

      {/* Security & Admin Procedure Panel */}
      <Card>
        <Text style={ds.cardTitle}>Prosedur Keamanan Otorisasi Peran</Text>
        <Text style={ds.subtitle}>
          Tidak ada pintu belakang (backdoor) untuk memilih atau mengubah peran menjadi Asisten dari sisi aplikasi klien. Presensi lokasi juga diverifikasi langsung oleh backend tepercaya.
        </Text>

        <AlertBanner
          type="info"
          message={
            'Cara Mengangkat Akun Menjadi Asisten:\n' +
            '1. Buka Firebase Console > Firestore Database > pertemuan8Data/app/users.\n' +
            '2. Temukan dokumen dengan ID UID pengguna yang bersangkutan.\n' +
            '3. Ubah field "role" dari "praktikan" menjadi "asisten".'
          }
        />

        <Text style={ds.small}>
          Perubahan peran oleh Administrator di Firebase Console akan langsung tersinkronisasi secara real-time ke aplikasi tanpa perlu login ulang.
        </Text>
      </Card>

      <Card>
        <Text style={ds.cardTitle}>Keluar Sesi</Text>
        <Text style={ds.small}>
          Menghapus sesi login Firebase dari perangkat ini dan menghentikan seluruh subscription data Firestore.
        </Text>
        <Button label="Keluar dari Akun" variant="danger" onPress={handleLogout} />
      </Card>
    </Screen>
  );
}
