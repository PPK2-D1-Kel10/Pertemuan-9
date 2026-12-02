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
import { subscribeForegroundPush, type ForegroundPushMessage } from '@/services/fcmService';
import { subscribeUserNotifications } from '@/services/notificationService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import { getRoleDisplayLabel, type PracticalSession } from '@/types';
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
  unreadCount = 0,
  onOpenMenu,
}: {
  roleInitials: string;
  unreadCount?: number;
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Buka notifikasi"
            onPress={() => router.push('/notifications')}
            style={[ds.iconButton, { position: 'relative' }]}
          >
            <Icon name="notifications-outline" color={academicTheme.icon} />
            {unreadCount > 0 ? (
              <View
                style={{
                  position: 'absolute',
                  top: 2,
                  right: 2,
                  minWidth: 16,
                  height: 16,
                  borderRadius: 999,
                  backgroundColor: academicTheme.error,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 3,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700' }}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            ) : null}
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
    </View>
  );
}

function Sidebar({ visible, close, unreadCount }: { visible: boolean; close: () => void; unreadCount: number }) {
  const { user, profile, role, isAslab, isAsprak, logout } = useAuth();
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

  const displayName =
    profile?.name || user?.displayName || user?.email?.split('@')[0] || demoState.username || 'Pengguna';
  const displayRole = getRoleDisplayLabel(role);

  type NavHref =
    | '/home'
    | '/schedule'
    | '/history'
    | '/leave'
    | '/labs'
    | '/distribution'
    | '/finance'
    | '/bills'
    | '/notifications'
    | '/profile';

  const items: { label: string; href: NavHref; icon: IconName }[] = isAslab
    ? [
        { label: 'Dashboard', href: '/home', icon: 'grid-outline' },
        { label: 'Laboratorium', href: '/labs', icon: 'flask-outline' },
        { label: 'Distribusi', href: '/distribution', icon: 'people-outline' },
        { label: 'Keuangan', href: '/finance', icon: 'wallet-outline' },
        { label: `Notifikasi${unreadCount ? ` (${unreadCount})` : ''}`, href: '/notifications', icon: 'notifications-outline' },
        { label: 'Profil', href: '/profile', icon: 'person-circle-outline' },
      ]
    : isAsprak
      ? [
          { label: 'Beranda', href: '/home', icon: 'grid-outline' },
          { label: 'Sesi', href: '/schedule', icon: 'calendar-outline' },
          { label: 'Presensi', href: '/history', icon: 'bar-chart-outline' },
          { label: 'Izin', href: '/leave', icon: 'document-text-outline' },
          { label: `Notifikasi${unreadCount ? ` (${unreadCount})` : ''}`, href: '/notifications', icon: 'notifications-outline' },
          { label: 'Profil', href: '/profile', icon: 'person-circle-outline' },
        ]
      : [
          { label: 'Beranda', href: '/home', icon: 'grid-outline' },
          { label: 'Jadwal', href: '/schedule', icon: 'calendar-outline' },
          { label: 'Tagihan', href: '/bills', icon: 'card-outline' },
          { label: 'Riwayat', href: '/history', icon: 'bar-chart-outline' },
          { label: 'Izin Praktikum', href: '/leave', icon: 'document-text-outline' },
          { label: `Notifikasi${unreadCount ? ` (${unreadCount})` : ''}`, href: '/notifications', icon: 'notifications-outline' },
          { label: 'Profil', href: '/profile', icon: 'person-circle-outline' },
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
            <Text style={ds.brandText}>PraktiKu P9</Text>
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
              const active = pathname === item.href || (item.href !== '/home' && pathname.startsWith(item.href));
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
  const { user, isAslab, isAsprak, loading: authLoading } = useAuth();
  const { state: demoState, storageError } = useDemo();
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [foregroundToast, setForegroundToast] = useState<ForegroundPushMessage | null>(null);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeUserNotifications(user.uid, (items) => {
      setUnreadCount(items.filter((n) => !n.isRead).length);
    });
    return () => unsub();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeForegroundPush((msg) => {
      setForegroundToast(msg);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setForegroundToast(null), 6500);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [user]);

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

  const roleInitials = isAslab ? 'AL' : isAsprak ? 'AP' : 'PR';

  return (
    <SafeAreaView style={ds.page}>
      <Header
        roleInitials={roleInitials}
        unreadCount={user ? unreadCount : 0}
        onOpenMenu={() => setMenuOpen(true)}
      />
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
          {foregroundToast ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const target = foregroundToast.link || '/notifications';
                setForegroundToast(null);
                if (target.startsWith('/')) router.push(target as any);
              }}
              style={[ds.infoBox, { borderWidth: 1, borderColor: academicTheme.primary }]}
            >
              <View style={[ds.row, { justifyContent: 'space-between' }]}>
                <Text style={[ds.infoText, { fontWeight: '700', flex: 1 }]}>🔔 {foregroundToast.title}</Text>
                <Pressable onPress={() => setForegroundToast(null)} accessibilityLabel="Tutup notifikasi">
                  <Icon name="close" size={16} color={academicTheme.primary} />
                </Pressable>
              </View>
              {foregroundToast.body ? <Text style={ds.infoText}>{foregroundToast.body}</Text> : null}
            </Pressable>
          ) : null}
          {children}
          <Text style={[ds.small, { textAlign: 'center', marginTop: 8 }]}>
            PraktiKu Pertemuan 9 • Manajemen Lab, Presensi Lokasi & Midtrans Sandbox
          </Text>
        </View>
      </ScrollView>
      <Sidebar visible={menuOpen} close={() => setMenuOpen(false)} unreadCount={user ? unreadCount : 0} />
    </SafeAreaView>
  );
}

export function Card({ children }: PropsWithChildren) {
  return <View style={ds.card}>{children}</View>;
}

export function StatusBadge({ status }: { status: string }) {
  const isSuccess =
    status === 'Hadir' ||
    status === 'Diterima' ||
    status === 'Asisten Praktikum' ||
    status === 'Dalam Radius' ||
    status === 'Lunas' ||
    status === 'Terdaftar' ||
    status === 'Presensi Dibuka';
  const isInfo =
    status === 'Praktikan' ||
    status === 'Lokasi Terverifikasi' ||
    status === 'Sudah Dibaca' ||
    status === 'Penugasan Lab' ||
    status === 'Booking Ruangan';
  const isError =
    status === 'Ditolak' ||
    status === 'Tidak presensi' ||
    status === 'Di Luar Radius' ||
    status === 'Dibatalkan' ||
    status === 'Backend Tidak Tersedia' ||
    status === 'Sesi Sudah Ditutup';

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
