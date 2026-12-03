import { Platform } from 'react-native';
import * as Location from 'expo-location';

export type LocationPermissionState = 'unknown' | 'granted' | 'denied';

export type DeviceLocationReading = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  timestampMs: number;
  permissionStatus: LocationPermissionState;
  source: 'web_geolocation' | 'expo_location';
};

export type LocationServiceError = Error & {
  code?:
    | 'permission_denied'
    | 'services_disabled'
    | 'insecure_context'
    | 'unavailable'
    | 'timeout'
    | 'mocked'
    | 'aborted';
};

export type LocationRequestOptions = {
  signal?: AbortSignal;
  maxWaitMs?: number;
  targetAccuracyMeters?: number;
};

function createLocationError(
  message: string,
  code: LocationServiceError['code']
): LocationServiceError {
  const err = new Error(message) as LocationServiceError;
  err.code = code;
  return err;
}

// Hentikan lebih awal begitu akurasi <= 20 m; jika tidak, ambil sampel paling akurat dalam 20 detik.
export const TARGET_ACCURACY_METERS = 20;
export const MAX_WAIT_MS = 20000;

export type RawGpsFix = {
  latitude: number;
  longitude: number;
  accuracy: number | null | undefined;
  timestamp?: number;
  mocked?: boolean;
};

const UNAVAILABLE_MESSAGE =
  'Lokasi perangkat belum dapat ditemukan. Pastikan layanan lokasi aktif dan coba kembali.';

/**
 * Pantau posisi hingga akurasi <= targetAccuracyMeters atau batas waktu (maks 20 detik) habis,
 * lalu kembalikan fix paling akurat. Menolak fix tanpa informasi akurasi valid dan mock location.
 * Membersihkan watcher & timer secara pasti saat selesai, timeout, error fatal, atau signal dibatalkan (unmount).
 */
export function collectBestFix(
  source: DeviceLocationReading['source'],
  start: (
    onFix: (fix: RawGpsFix) => void,
    onError: (err: LocationServiceError) => void
  ) => Promise<() => void>,
  options?: LocationRequestOptions
): Promise<DeviceLocationReading> {
  const maxWaitMs =
    typeof options?.maxWaitMs === 'number' && options.maxWaitMs > 0 ? options.maxWaitMs : MAX_WAIT_MS;
  const targetAccuracy =
    typeof options?.targetAccuracyMeters === 'number' && options.targetAccuracyMeters > 0
      ? options.targetAccuracyMeters
      : TARGET_ACCURACY_METERS;
  const signal = options?.signal;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createLocationError('Pengambilan lokasi dibatalkan.', 'aborted'));
      return;
    }

    let best: DeviceLocationReading | null = null;
    let done = false;
    let stop: (() => void) | null = null;
    let lastError: LocationServiceError | null = null;

    const cleanup = () => {
      clearTimeout(timer);
      if (signal) {
        signal.removeEventListener('abort', handleAbort);
      }
      if (stop) {
        const stopFn = stop;
        stop = null;
        try {
          stopFn();
        } catch {
          // Abaikan error pembersihan listener native/browser
        }
      }
    };

    const finish = (err?: LocationServiceError) => {
      if (done) return;
      done = true;
      cleanup();
      if (best && !err) {
        resolve(best);
      } else {
        reject(
          err ??
            lastError ??
            createLocationError(
              'Waktu pencarian lokasi habis. Pastikan sinyal GPS memadai lalu coba kembali.',
              'timeout'
            )
        );
      }
    };

    const handleAbort = () => {
      finish(createLocationError('Pengambilan lokasi dibatalkan.', 'aborted'));
    };

    if (signal) {
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    const timer = setTimeout(() => finish(), maxWaitMs);

    const onFix = (fix: RawGpsFix) => {
      if (done) return;
      // Android menandai aplikasi fake GPS via `mocked`; selalu tolak untuk presensi.
      if (fix.mocked === true) {
        finish(
          createLocationError(
            'Terdeteksi lokasi palsu (mock location). Matikan aplikasi fake GPS lalu coba kembali.',
            'mocked'
          )
        );
        return;
      }
      if (
        typeof fix.latitude !== 'number' ||
        typeof fix.longitude !== 'number' ||
        !Number.isFinite(fix.latitude) ||
        !Number.isFinite(fix.longitude)
      ) {
        return;
      }
      // Tolak hasil GPS tanpa informasi akurasi valid (tidak boleh dianggap 0 m).
      if (typeof fix.accuracy !== 'number' || !Number.isFinite(fix.accuracy) || fix.accuracy <= 0) {
        return;
      }
      if (!best || fix.accuracy < best.accuracyMeters) {
        best = {
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracyMeters: fix.accuracy,
          timestampMs:
            typeof fix.timestamp === 'number' && Number.isFinite(fix.timestamp) && fix.timestamp > 0
              ? fix.timestamp
              : Date.now(),
          permissionStatus: 'granted',
          source,
        };
      }
      if (best.accuracyMeters <= targetAccuracy) {
        finish();
      }
    };

    const onError = (err: LocationServiceError) => {
      if (done) return;
      if (err.code === 'permission_denied' || err.code === 'mocked' || err.code === 'aborted') {
        finish(err);
      } else {
        lastError = err;
      }
    };

    start(onFix, onError).then(
      (stopFn) => {
        if (done) {
          try {
            stopFn();
          } catch {
            // ignore
          }
        } else {
          stop = stopFn;
        }
      },
      (err) =>
        finish(err?.code ? err : createLocationError(err?.message || UNAVAILABLE_MESSAGE, 'unavailable'))
    );
  });
}

/**
 * Mengambil lokasi foreground perangkat secara aman (hanya saat diminta pengguna).
 * Tidak meminta background location; watcher dihentikan segera setelah akurasi <= 20 m,
 * timeout 20 detik, error fatal, atau pengguna meninggalkan halaman (AbortSignal).
 */
export async function requestAndGetCurrentLocation(
  options?: LocationRequestOptions
): Promise<DeviceLocationReading> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      throw createLocationError(
        'Geolocation browser memerlukan HTTPS (atau localhost). Buka aplikasi melalui link web HTTPS.',
        'insecure_context'
      );
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      throw createLocationError(
        'Layanan geolokasi browser tidak tersedia. Gunakan browser modern melalui localhost atau HTTPS.',
        'unavailable'
      );
    }

    return collectBestFix(
      'web_geolocation',
      async (onFix, onError) => {
        const watchId = navigator.geolocation.watchPosition(
          (pos) =>
            onFix({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
              timestamp: pos.timestamp,
            }),
          (geoErr) =>
            onError(
              geoErr.code === geoErr.PERMISSION_DENIED
                ? createLocationError(
                    'Izin lokasi diperlukan untuk melakukan presensi. Aktifkan izin lokasi melalui pengaturan browser/perangkat.',
                    'permission_denied'
                  )
                : geoErr.code === geoErr.TIMEOUT
                  ? createLocationError(
                      'Waktu pencarian lokasi habis. Pastikan GPS/lokasi aktif dan coba periksa lokasi kembali.',
                      'timeout'
                    )
                  : createLocationError(UNAVAILABLE_MESSAGE, 'unavailable')
            ),
          {
            enableHighAccuracy: true,
            timeout: options?.maxWaitMs ?? MAX_WAIT_MS,
            maximumAge: 0,
          }
        );
        return () => navigator.geolocation.clearWatch(watchId);
      },
      options
    );
  }

  // Android / iOS via Expo Location (foreground only)
  const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
  if (!servicesEnabled) {
    throw createLocationError(
      'Layanan lokasi perangkat (GPS) belum aktif. Aktifkan GPS pada pengaturan perangkat lalu coba kembali.',
      'services_disabled'
    );
  }

  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') {
    throw createLocationError(
      'Izin lokasi diperlukan untuk melakukan presensi. Aktifkan izin lokasi melalui pengaturan perangkat.',
      'permission_denied'
    );
  }

  return collectBestFix(
    'expo_location',
    async (onFix, onError) => {
      const sub = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 1000,
          distanceInterval: 0,
        },
        (loc) => {
          onFix({
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            accuracy: loc.coords.accuracy,
            timestamp: loc.timestamp,
            mocked: Boolean(loc.mocked),
          });
        },
        () => onError(createLocationError(UNAVAILABLE_MESSAGE, 'unavailable'))
      );
      return () => sub.remove();
    },
    options
  );
}

export async function checkForegroundLocationPermission(): Promise<LocationPermissionState> {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.permissions) return 'unknown';
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      if (status.state === 'granted') return 'granted';
      if (status.state === 'denied') return 'denied';
      return 'unknown';
    } catch {
      return 'unknown';
    }
  }

  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status === 'granted') return 'granted';
    if (perm.status === 'denied') return 'denied';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}
