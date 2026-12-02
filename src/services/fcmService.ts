import { Platform } from 'react-native';
import { app, auth } from '@/config/firebase';
import { getBackendBaseUrl } from '@/services/aiService';

export type PushRegistrationStatus =
  | 'idle'
  | 'registered'
  | 'permission_default'
  | 'denied'
  | 'unsupported'
  | 'missing_vapid'
  | 'backend_unavailable'
  | 'error';

export type PushStateSnapshot = {
  status: PushRegistrationStatus;
  platform: 'web' | 'android' | 'ios';
  message: string;
  tokenPreview?: string;
};

export type ForegroundPushMessage = {
  title: string;
  body: string;
  link?: string;
  type?: string;
  receivedAt: string;
};

const WEB_TOKEN_STORAGE_KEY = 'praktiku_p9_fcm_token';
let cachedActiveToken: string | null = null;
const foregroundListeners = new Set<(msg: ForegroundPushMessage) => void>();

function emitForegroundPush(msg: ForegroundPushMessage) {
  foregroundListeners.forEach((cb) => {
    try {
      cb(msg);
    } catch {
      // ignore listener error
    }
  });
}

export function subscribeForegroundPush(cb: (msg: ForegroundPushMessage) => void): () => void {
  foregroundListeners.add(cb);
  return () => {
    foregroundListeners.delete(cb);
  };
}

function getStoredWebToken(): string | null {
  if (cachedActiveToken) return cachedActiveToken;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      return window.localStorage.getItem(WEB_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  }
  return null;
}

function saveActiveToken(token: string | null) {
  cachedActiveToken = token;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      if (token) window.localStorage.setItem(WEB_TOKEN_STORAGE_KEY, token);
      else window.localStorage.removeItem(WEB_TOKEN_STORAGE_KEY);
    } catch {
      // ignore storage quota errors
    }
  }
}

function getPlatformTag(): 'web' | 'android' | 'ios' {
  if (Platform.OS === 'android') return 'android';
  if (Platform.OS === 'ios') return 'ios';
  return 'web';
}

function getDeviceLabel(): string {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    if (/Edg/i.test(ua)) return 'Web Edge';
    if (/Chrome/i.test(ua)) return 'Web Chrome';
    if (/Firefox/i.test(ua)) return 'Web Firefox';
    if (/Safari/i.test(ua)) return 'Web Safari';
    return 'Web Browser';
  }
  return Platform.OS === 'android' ? 'Android Device' : 'iOS Device';
}

async function registerTokenWithBackend(token: string): Promise<{ ok: boolean; error?: string }> {
  const baseUrl = getBackendBaseUrl();
  const currentUser = auth.currentUser;
  if (!baseUrl) {
    return { ok: false, error: 'Backend HTTPS belum dikonfigurasi (EXPO_PUBLIC_BACKEND_URL).' };
  }
  if (!currentUser) {
    return { ok: false, error: 'Pengguna belum login.' };
  }
  try {
    const idToken = await currentUser.getIdToken();
    const resp = await fetch(`${baseUrl}/api/devices/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        token,
        platform: getPlatformTag(),
        deviceLabel: getDeviceLabel(),
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    saveActiveToken(token);
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Gagal menghubungi backend registrasi token FCM.' };
  }
}

/**
 * Mencabut token perangkat aktif di backend sebelum logout / ganti akun
 * agar akun lama tidak lagi menerima push notification pada perangkat ini.
 */
export async function unregisterCurrentDeviceToken(): Promise<void> {
  const baseUrl = getBackendBaseUrl();
  const currentUser = auth.currentUser;
  const token = getStoredWebToken();
  saveActiveToken(null);

  if (!baseUrl || !currentUser) return;
  try {
    const idToken = await currentUser.getIdToken();
    await fetch(`${baseUrl}/api/devices/unregister`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(token ? { token } : {}),
    });
  } catch {
    // Non-blocking saat logout offline
  }
}

let webForegroundUnsub: (() => void) | null = null;

async function setupWebMessagingForeground(): Promise<void> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if (webForegroundUnsub) return;
  try {
    const { isSupported, getMessaging, onMessage } = await import('firebase/messaging');
    if (!(await isSupported())) return;
    const messaging = getMessaging(app);
    webForegroundUnsub = onMessage(messaging, (payload) => {
      const title = payload.notification?.title || String(payload.data?.title || 'Notifikasi PraktiKu');
      const body = payload.notification?.body || String(payload.data?.message || '');
      const link = typeof payload.data?.link === 'string' ? payload.data.link : '/notifications';
      emitForegroundPush({
        title,
        body,
        link,
        type: typeof payload.data?.type === 'string' ? payload.data.type : undefined,
        receivedAt: new Date().toISOString(),
      });
    });
  } catch {
    // Abaikan jika browser tidak mendukung Web Messaging
  }
}

/**
 * Cek status izin push saat ini TANPA memicu prompt izin browser otomatis.
 */
export async function inspectPushStatus(): Promise<PushStateSnapshot> {
  const platform = getPlatformTag();
  if (platform === 'web') {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
      return {
        status: 'unsupported',
        platform,
        message: 'Browser ini belum mendukung Web Push / Service Worker. Notifikasi in-app tetap aktif real-time.',
      };
    }
    if (!window.isSecureContext) {
      return {
        status: 'unsupported',
        platform,
        message: 'Web Push FCM membutuhkan HTTPS (atau localhost). Gunakan link web HTTPS untuk menerima push.',
      };
    }
    const vapidKey = (process.env.EXPO_PUBLIC_FIREBASE_VAPID_KEY || '').trim();
    if (!vapidKey) {
      return {
        status: 'missing_vapid',
        platform,
        message:
          'VAPID Key Web Push (EXPO_PUBLIC_FIREBASE_VAPID_KEY) belum dikonfigurasi. Notifikasi in-app real-time tetap berjalan.',
      };
    }
    if (Notification.permission === 'denied') {
      return {
        status: 'denied',
        platform,
        message: 'Izin notifikasi browser diblokir. Aktifkan izin notifikasi pada pengaturan situs browser Anda.',
      };
    }
    if (Notification.permission === 'granted') {
      const existing = getStoredWebToken();
      return {
        status: existing ? 'registered' : 'permission_default',
        platform,
        message: existing
          ? 'Notifikasi push Web (FCM) aktif untuk akun ini.'
          : 'Izin notifikasi browser telah diberikan. Tekan tombol untuk menyinkronkan token perangkat.',
        tokenPreview: existing ? `${existing.slice(0, 12)}...` : undefined,
      };
    }
    return {
      status: 'permission_default',
      platform,
      message: 'Tekan "Aktifkan Notifikasi Push" untuk menerima pemberitahuan real-time di browser ini.',
    };
  }

  // Android / iOS via expo-notifications
  try {
    const Notifications = await import('expo-notifications');
    const perms = await Notifications.getPermissionsAsync();
    if (perms.status === 'denied') {
      return {
        status: 'denied',
        platform,
        message: 'Izin notifikasi perangkat ditolak. Aktifkan melalui Pengaturan Aplikasi Android.',
      };
    }
    if (perms.status === 'granted') {
      const existing = getStoredWebToken();
      return {
        status: existing ? 'registered' : 'permission_default',
        platform,
        message: existing
          ? 'Notifikasi push perangkat aktif untuk akun ini.'
          : 'Izin notifikasi perangkat aktif. Tekan tombol untuk mendaftarkan token FCM.',
        tokenPreview: existing ? `${existing.slice(0, 12)}...` : undefined,
      };
    }
    return {
      status: 'permission_default',
      platform,
      message: 'Tekan "Aktifkan Notifikasi Push" untuk menerima notifikasi langsung di HP Anda.',
    };
  } catch {
    return {
      status: 'unsupported',
      platform,
      message: 'Modul notifikasi native tidak tersedia di lingkungan ini. Notifikasi in-app tetap aktif.',
    };
  }
}

/**
 * Dipanggil dari aksi eksplisit pengguna (klik tombol) untuk meminta izin push & mendaftarkan token FCM.
 * Juga bisa dipanggil dengan { silentIfNotGranted: true } saat user sudah login & izin sudah granted sebelumnya.
 */
export async function enablePushNotifications(options?: {
  silentIfNotGranted?: boolean;
}): Promise<PushStateSnapshot> {
  const platform = getPlatformTag();
  const silent = Boolean(options?.silentIfNotGranted);

  if (platform === 'web') {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
      return {
        status: 'unsupported',
        platform,
        message: 'Browser tidak mendukung Web Push FCM. Notifikasi in-app tetap aktif.',
      };
    }
    if (!window.isSecureContext) {
      return {
        status: 'unsupported',
        platform,
        message: 'Web Push FCM membutuhkan konteks HTTPS atau localhost.',
      };
    }

    const vapidKey = (process.env.EXPO_PUBLIC_FIREBASE_VAPID_KEY || '').trim();
    if (!vapidKey) {
      return {
        status: 'missing_vapid',
        platform,
        message:
          'EXPO_PUBLIC_FIREBASE_VAPID_KEY belum diisi. Tambahkan Web Push VAPID key dari Firebase Console untuk mengaktifkan Web FCM.',
      };
    }

    let permission = Notification.permission;
    if (permission === 'default') {
      if (silent) {
        return {
          status: 'permission_default',
          platform,
          message: 'Menunggu persetujuan pengguna untuk mengaktifkan notifikasi push.',
        };
      }
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      return {
        status: 'denied',
        platform,
        message: 'Izin notifikasi browser tidak diberikan. Notifikasi in-app tetap tersedia.',
      };
    }

    try {
      const { isSupported, getMessaging, getToken } = await import('firebase/messaging');
      const supported = await isSupported();
      if (!supported) {
        return {
          status: 'unsupported',
          platform,
          message: 'Firebase Cloud Messaging Web tidak didukung pada browser/mode incognito ini.',
        };
      }

      const swReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;

      const messaging = getMessaging(app);
      const token = await getToken(messaging, {
        vapidKey,
        serviceWorkerRegistration: swReg,
      });

      if (!token) {
        return {
          status: 'error',
          platform,
          message: 'FCM tidak mengembalikan token perangkat. Periksa konfigurasi VAPID key dan service worker.',
        };
      }

      await setupWebMessagingForeground();
      const backendRes = await registerTokenWithBackend(token);
      if (!backendRes.ok) {
        return {
          status: 'backend_unavailable',
          platform,
          message: backendRes.error || 'Token browser didapat, tetapi backend belum terjangkau untuk mendaftarkannya.',
        };
      }

      return {
        status: 'registered',
        platform,
        message: 'Notifikasi push Web (FCM) berhasil diaktifkan dan terdaftar untuk akun Anda.',
        tokenPreview: `${token.slice(0, 12)}...`,
      };
    } catch (err: any) {
      return {
        status: 'error',
        platform,
        message: err?.message || 'Gagal mengaktifkan Web Push FCM.',
      };
    }
  }

  // Android / iOS native push via expo-notifications
  try {
    const Notifications = await import('expo-notifications');

    if (platform === 'android') {
      await Notifications.setNotificationChannelAsync('praktiku-default', {
        name: 'Notifikasi PraktiKu',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#2563EB',
      });
    }

    const existingPerm = await Notifications.getPermissionsAsync();
    let finalStatus = existingPerm.status;
    if (finalStatus !== 'granted') {
      if (silent) {
        return {
          status: 'permission_default',
          platform,
          message: 'Menunggu persetujuan izin notifikasi perangkat.',
        };
      }
      const req = await Notifications.requestPermissionsAsync();
      finalStatus = req.status;
    }

    if (finalStatus !== 'granted') {
      return {
        status: 'denied',
        platform,
        message: 'Izin notifikasi perangkat ditolak. Aktifkan dari Pengaturan HP jika ingin menerima push.',
      };
    }

    // Ambil native FCM device push token (bukan Expo Push Token) agar langsung kompatibel dengan firebase-admin/messaging
    const deviceToken = await Notifications.getDevicePushTokenAsync();
    const token = typeof deviceToken?.data === 'string' ? deviceToken.data : '';
    if (!token) {
      return {
        status: 'error',
        platform,
        message:
          'Token FCM perangkat tidak tersedia (memerlukan Android development/release build dengan google-services.json).',
      };
    }

    const backendRes = await registerTokenWithBackend(token);
    if (!backendRes.ok) {
      return {
        status: 'backend_unavailable',
        platform,
        message: backendRes.error || 'Gagal mendaftarkan token FCM perangkat ke backend.',
      };
    }

    return {
      status: 'registered',
      platform,
      message: 'Notifikasi push perangkat (FCM) berhasil diaktifkan untuk akun Anda.',
      tokenPreview: `${token.slice(0, 12)}...`,
    };
  } catch (err: any) {
    return {
      status: 'error',
      platform,
      message: err?.message || 'Gagal mengaktifkan notifikasi push perangkat.',
    };
  }
}

/**
 * Inisialisasi listener notifikasi foreground & tap-to-navigate pada root layout.
 */
export function startNativePushListeners(onNavigate: (link: string) => void): () => void {
  if (Platform.OS === 'web') {
    void setupWebMessagingForeground();
    return () => {};
  }

  let active = true;
  let recvSub: { remove: () => void } | null = null;
  let respSub: { remove: () => void } | null = null;

  void (async () => {
    try {
      const Notifications = await import('expo-notifications');
      if (!active) return;

      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
        }),
      });

      recvSub = Notifications.addNotificationReceivedListener((notification) => {
        const content = notification.request.content;
        const data = (content.data || {}) as Record<string, unknown>;
        emitForegroundPush({
          title: content.title || 'Notifikasi PraktiKu',
          body: content.body || '',
          link: typeof data.link === 'string' ? data.link : '/notifications',
          type: typeof data.type === 'string' ? data.type : undefined,
          receivedAt: new Date().toISOString(),
        });
      });

      respSub = Notifications.addNotificationResponseReceivedListener((response) => {
        const data = (response.notification.request.content.data || {}) as Record<string, unknown>;
        const link = typeof data.link === 'string' ? data.link : '/notifications';
        if (link.startsWith('/')) {
          onNavigate(link);
        }
      });
    } catch {
      // Abaikan jika native notifications tidak tersedia (mis. web/test runner)
    }
  })();

  return () => {
    active = false;
    recvSub?.remove();
    respSub?.remove();
  };
}
