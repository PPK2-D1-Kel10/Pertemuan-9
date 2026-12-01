import { useEffect, useState, type PropsWithChildren } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, usePathname } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useDemo } from '@/context/DemoContext';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { PracticalSession } from '@/types';
import { SessionStatusBadge } from '@/components/SessionStatusBadge';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function Icon({
  name,
  size = 20,
  color = academicTheme.icon,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  return <Ionicons name={name} size={size} color={color} />;
}

export function BackgroundDecor() {
  return null;
}

export function Button({
  label,
  onPress,
  disabled = false,
  variant = 'primary',
  loading = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'success';
  loading?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        ds.button,
        variant === 'secondary' && ds.secondaryButton,
        variant === 'danger' && ds.dangerButton,
        variant === 'success' && ds.successButton,
        (disabled || loading) && ds.disabled,
        pressed && ds.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={variant === 'secondary' ? academicTheme.primary : '#FFFFFF'} />
      ) : (
        <Text style={[ds.buttonText, variant === 'secondary' && ds.secondaryText]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Input({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  secureTextEntry = false,
  multiline = false,
  editable = true,
}: {
  label?: string;
  value: string;
  onChangeText: (val: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  secureTextEntry?: boolean;
  multiline?: boolean;
  editable?: boolean;
}) {
  return (
    <View style={ds.loginField}>
      {label ? <Text style={ds.loginLabel}>{label}</Text> : null}
      <View style={[ds.passwordRow, !editable && { opacity: 0.65, backgroundColor: academicTheme.surfaceMuted }]}>
        <TextInput
          style={[ds.loginInput, multiline && { minHeight: 84, textAlignVertical: 'top' }]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={academicTheme.textSecondary}
          keyboardType={keyboardType}
          secureTextEntry={secureTextEntry}
          multiline={multiline}
          editable={editable}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
    </View>
  );
}

export function AlertBanner({
  type = 'info',
  message,
}: {
  type?: 'info' | 'success' | 'warning' | 'error';
  message: string;
}) {
  if (!message) return null;
  const boxStyle =
    type === 'success'
      ? ds.success
      : type === 'error'
        ? ds.errorBox
        : type === 'warning'
          ? ds.notice
          : ds.infoBox;
  const textStyle =
    type === 'success'
      ? ds.successText
      : type === 'error'
        ? ds.errorText
        : type === 'warning'
          ? ds.noticeText
          : ds.infoText;
  const iconName: IconName =
    type === 'success'
      ? 'checkmark-circle-outline'
      : type === 'error'
        ? 'alert-circle-outline'
        : type === 'warning'
          ? 'warning-outline'
          : 'information-circle-outline';
  const iconColor =
    type === 'success'
      ? academicTheme.success
      : type === 'error'
        ? academicTheme.error
        : type === 'warning'
          ? academicTheme.warning
          : academicTheme.primary;

  return (
    <View style={boxStyle} accessibilityRole="alert">
      <View style={[ds.row, { alignItems: 'flex-start', gap: 8 }]}>
        <Icon name={iconName} size={18} color={iconColor} />
        <Text style={[textStyle, { flex: 1 }]}>{message}</Text>
      </View>
    </View>
  );
}

export function LoadingState({ message = 'Memuat data...' }: { message?: string }) {
  return (
    <Card>
      <View style={[ds.row, { justifyContent: 'center', paddingVertical: 16 }]}>
        <ActivityIndicator size="small" color={academicTheme.primary} />
        <Text style={ds.small}>{message}</Text>
      </View>
    </Card>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Card>
      <AlertBanner type="error" message={message} />
      {onRetry ? <Button label="Coba Lagi" variant="secondary" onPress={onRetry} /> : null}
    </Card>
  );
}

export function AppModal({
  visible,
  title,
  onClose,
  children,
}: PropsWithChildren<{ visible: boolean; title: string; onClose: () => void }>) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={modalStyles.overlay}>
        <Pressable style={ds.scrim} onPress={onClose} />
        <View style={modalStyles.dialog}>
          <ScrollView contentContainerStyle={modalStyles.content}>
            <View style={[ds.row, { justifyContent: 'space-between' }]}>
              <Text style={[ds.cardTitle, { flex: 1 }]}>{title}</Text>
              <Pressable onPress={onClose} style={ds.iconButton} accessibilityLabel="Tutup modal">
                <Icon name="close" />
              </Pressable>
            </View>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function Header({
  roleInitials,
  onOpenMenu,
}: {
  roleInitials: string;
  onOpenMenu: () => void;
}) {
  return (
    <View style={ds.header}>
      <View style={ds.headerInner}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Buka menu navigasi"
          onPress={onOpenMenu}
          style={ds.iconButton}
        >
          <Icon name="menu-outline" />
        </Pressable>
        <Pressable onPress={() => router.replace('/home')} style={ds.brand}>
          <View style={ds.brandIcon}>
            <Icon name="school-outline" size={20} color="#FFFFFF" />
          </View>
          <View style={{ minWidth: 0 }}>
            <Text style={ds.brandText} numberOfLines={1}>
              PraktiKu
            </Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Buka profil"
          onPress={() => router.push('/profile')}
          style={ds.avatar}
        >
          <Text style={ds.avatarText}>{roleInitials}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Sidebar({ visible, close }: { visible: boolean; close: () => void }) {
  const { user, profile, isAslab, isAssistant, logout } = useAuth();
  const { state: demoState, dispatch: demoDispatch } = useDemo();
  const pathname = usePathname();

  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [visible, close]);

  const assistant = user ? isAssistant : demoState.role === 'Asisten';
  const displayName =
    profile?.name || user?.displayName || user?.email?.split('@')[0] || demoState.username || 'Pengguna';
  const displayRole = isAslab ? 'Aslab' : assistant ? 'Asisten Praktikum' : 'Praktikan';

  type NavHref = '/home' | '/schedule' | '/history' | '/leave' | '/classes' | '/profile';
  const items: { label: string; href: NavHref; icon: IconName }[] = isAslab ? [{ label: 'Dashboard & Laboratorium', href: '/home', icon: 'grid-outline' }, { label: 'Profil', href: '/profile', icon: 'person-circle-outline' }] : assistant
    ? [
        { label: 'Dashboard', href: '/home', icon: 'grid-outline' },
        { label: 'Kelola Kelas', href: '/classes', icon: 'library-outline' },
        { label: 'Kelola Sesi & Lokasi', href: '/schedule', icon: 'calendar-outline' },
        { label: 'Pemeriksaan Izin', href: '/leave', icon: 'document-text-outline' },
        { label: 'Rekap Kehadiran', href: '/history', icon: 'bar-chart-outline' },
        { label: 'Profil & Keamanan', href: '/profile', icon: 'person-circle-outline' },
      ]
    : [
        { label: 'Dashboard', href: '/home', icon: 'grid-outline' },
        { label: 'Jadwal & Presensi', href: '/schedule', icon: 'calendar-outline' },
        { label: 'Izin Praktikum', href: '/leave', icon: 'document-text-outline' },
        { label: 'Riwayat Kehadiran', href: '/history', icon: 'bar-chart-outline' },
        { label: 'Profil & Keamanan', href: '/profile', icon: 'person-circle-outline' },
      ];

  const handleLogout = async () => {
    close();
    try {
      await logout();
    } catch {
      // ignore
    }
    demoDispatch({ type: 'logout' });
    router.replace('/');
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={ds.menuOverlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="Tutup menu" onPress={close} style={ds.scrim} />
        <SafeAreaView style={ds.drawer}>
          <View style={ds.drawerTop}>
            <Text style={ds.brandText}>PraktiKu P8</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tutup sidebar"
              onPress={close}
              style={ds.iconButton}
            >
              <Icon name="close" />
            </Pressable>
          </View>
          <View style={ds.row}>
            <View style={ds.avatar}>
              <Icon name="person-outline" color={academicTheme.primary} />
            </View>
            <View style={ds.grow}>
              <Text numberOfLines={1} style={ds.cardTitle}>
                {displayName}
              </Text>
              <Text style={ds.small}>{displayRole}</Text>
            </View>
          </View>
          <View style={ds.divider} />
          <ScrollView contentContainerStyle={{ gap: 6 }}>
            {items.map((item) => {
              const active = pathname === item.href;
              return (
                <Pressable
                  key={item.href}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[ds.menuItem, active && ds.menuActive]}
                  onPress={() => {
                    close();
                    router.replace(item.href);
                  }}
                >
                  <Icon name={item.icon} color={active ? academicTheme.primary : academicTheme.textSecondary} />
                  <Text style={[ds.menuText, active && ds.menuActiveText]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Button label="Keluar Akun" variant="secondary" onPress={handleLogout} />
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export function Screen({
  title,
  subtitle,
  children,
  requireRole = true,
}: PropsWithChildren<{ title: string; subtitle?: string; requireRole?: boolean }>) {
  const { user, isAssistant, isAslab, loading: authLoading } = useAuth();
  const { state: demoState, storageError } = useDemo();
  const [menuOpen, setMenuOpen] = useState(false);

  const isUserAuthenticated = !!user || !!demoState.username;

  if (requireRole && authLoading && !isUserAuthenticated) {
    return (
      <View style={[ds.page, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={academicTheme.primary} accessibilityLabel="Memuat data" />
      </View>
    );
  }

  if (requireRole && !isUserAuthenticated) {
    return <Redirect href="/" />;
  }

  const assistant = user ? isAssistant : demoState.role === 'Asisten';
  const roleInitials = isAslab ? 'AL' : assistant ? 'AS' : 'PR';

  return (
    <SafeAreaView style={ds.page}>
      <Header roleInitials={roleInitials} onOpenMenu={() => setMenuOpen(true)} />
      <ScrollView contentContainerStyle={ds.content}>
        <View style={ds.column}>
          <View>
            <Text accessibilityRole="header" style={ds.title}>
              {title}
            </Text>
            {subtitle ? <Text style={ds.subtitle}>{subtitle}</Text> : null}
          </View>
          {storageError ? (
            <AlertBanner
              type="warning"
              message="Penyimpanan lokal browser terbatas. Perubahan data tersinkronisasi langsung dengan Cloud Firestore."
            />
          ) : null}
          {children}
          <Text style={[ds.small, { textAlign: 'center', marginTop: 8 }]}>
            PraktiKu Pertemuan 8 • Presensi Berbasis Lokasi & Cloud Firestore
          </Text>
        </View>
      </ScrollView>
      <Sidebar visible={menuOpen} close={() => setMenuOpen(false)} />
    </SafeAreaView>
  );
}

export function Card({ children }: PropsWithChildren) {
  return <View style={ds.card}>{children}</View>;
}

export function StatusBadge({ status }: { status: string }) {
  const isSuccess = status === 'Hadir' || status === 'Diterima' || status === 'Asisten Praktikum';
  const isInfo = status === 'Praktikan' || status === 'Lokasi Terverifikasi';
  const isError = status === 'Ditolak' || status === 'Tidak presensi' || status === 'Di Luar Radius';

  return (
    <View
      style={[
        ds.badge,
        isSuccess && ds.liveBadge,
        isInfo && ds.doneBadge,
        isError && ds.errorBadge,
        !isSuccess && !isInfo && !isError && ds.pendingBadge,
      ]}
    >
      <Text
        style={[
          ds.badgeText,
          isSuccess && ds.liveText,
          isInfo && ds.doneText,
          isError && ds.errorBadgeText,
        ]}
      >
        {status}
      </Text>
    </View>
  );
}

export function SessionCard({ session, onPress }: { session: PracticalSession; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [ds.card, pressed && ds.pressed]}
    >
      <View style={ds.sessionHeader}>
        <View style={ds.iconButton}>
          <Icon name="calendar-outline" color={academicTheme.primary} />
        </View>
        <View style={ds.grow}>
          <Text style={ds.cardTitle}>{session.practicalName}</Text>
          <Text style={ds.small}>{session.className}</Text>
        </View>
        <SessionStatusBadge status={session.status} />
      </View>
      <View style={ds.wrap}>
        <Text style={ds.small}>
          {session.date} • {session.startTime} - {session.endTime} WIB
        </Text>
        {session.labName ? (
          <View style={ds.badge}>
            <Text style={[ds.badgeText, { color: academicTheme.textSecondary }]}>
              📍 {session.labName} (Radius {session.radiusMeters ?? 100}m)
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <View style={[ds.card, { alignItems: 'center', paddingVertical: 24 }]}>
      <Icon name="folder-open-outline" size={28} color={academicTheme.textSecondary} />
      <Text style={[ds.small, { textAlign: 'center' }]}>{message}</Text>
    </View>
  );
}

const modalStyles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },
  dialog: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    backgroundColor: academicTheme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: academicTheme.border,
  },
  content: { padding: 20, gap: 14 },
});
