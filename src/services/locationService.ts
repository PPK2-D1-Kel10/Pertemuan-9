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
  code?: 'permission_denied' | 'services_disabled' | 'unavailable' | 'timeout' | 'mocked';
};

function createLocationError(
  message: string,
  code: LocationServiceError['code']
): LocationServiceError {
  const err = new Error(message) as LocationServiceError;
  err.code = code;
  return err;
}

// Stop early once a fix is this precise; otherwise keep the best fix seen within MAX_WAIT_MS.
const TARGET_ACCURACY_METERS = 20;
const MAX_WAIT_MS = 20000;

type Fix = { latitude: number; longitude: number; accuracy: number | null | undefined; timestamp: number };

/**
 * Pantau posisi hingga akurasi <= TARGET_ACCURACY_METERS atau batas waktu habis,
 * lalu kembalikan fix paling akurat. `start` memasang watcher dan mengembalikan fungsi stop.
 */
function collectBestFix(
  source: DeviceLocationReading['source'],
  start: (onFix: (fix: Fix) => void, onError: (err: LocationServiceError) => void) => Promise<() => void>
): Promise<DeviceLocationReading> {
  return new Promise((resolve, reject) => {
    let best: DeviceLocationReading | null = null;
    let done = false;
    let stop: (() => void) | null = null;
    let lastError: LocationServiceError | null = null;

    const finish = (err?: LocationServiceError) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      stop?.();
      if (best && !err) resolve(best);
      else
        reject(
          err ??
            lastError ??
            createLocationError('Waktu pencarian lokasi habis. Pastikan sinyal GPS memadai lalu coba kembali.', 'timeout')
        );
    };
    const timer = setTimeout(() => finish(), MAX_WAIT_MS);

    const onFix = (fix: Fix) => {
      // Ignore fixes without a usable accuracy: they cannot be trusted for attendance.
      if (typeof fix.accuracy !== 'number' || !Number.isFinite(fix.accuracy) || fix.accuracy <= 0) return;
      if (!best || fix.accuracy < best.accuracyMeters) {
        best = {
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracyMeters: fix.accuracy,
          timestampMs: fix.timestamp || Date.now(),
          permissionStatus: 'granted',
          source,
        };
      }
      if (best.accuracyMeters <= TARGET_ACCURACY_METERS) finish();
    };
    const onError = (err: LocationServiceError) => {
      if (err.code === 'permission_denied' || err.code === 'mocked') finish(err);
      else lastError = err;
    };

    start(onFix, onError).then(
      (s) => (done ? s() : (stop = s)),
      (err) => finish(err?.code ? err : createLocationError(UNAVAILABLE_MESSAGE, 'unavailable'))
    );
  });
}

const UNAVAILABLE_MESSAGE = 'Lokasi perangkat belum dapat ditemukan. Pastikan layanan lokasi aktif dan coba kembali.';

/**
 * Mengambil lokasi foreground perangkat secara aman (hanya saat diminta pengguna).
 * Tidak meminta background location; watcher dihentikan begitu fix akurat didapat.
 */
export async function requestAndGetCurrentLocation(): Promise<DeviceLocationReading> {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      throw createLocationError(
        'Layanan geolokasi browser tidak tersedia. Gunakan browser modern melalui localhost atau HTTPS.',
        'unavailable'
      );
    }

    return collectBestFix('web_geolocation', async (onFix, onError) => {
      const id = navigator.geolocation.watchPosition(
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
        { enableHighAccuracy: true, timeout: MAX_WAIT_MS, maximumAge: 0 }
      );
      return () => navigator.geolocation.clearWatch(id);
    });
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

  return collectBestFix('expo_location', async (onFix, onError) => {
    const sub = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
      (loc) => {
        // Android reports fake-GPS apps via `mocked`; never accept those for attendance.
        if (loc.mocked) {
          onError(
            createLocationError(
              'Terdeteksi lokasi palsu (mock location). Matikan aplikasi fake GPS lalu coba kembali.',
              'mocked'
            )
          );
          return;
        }
        onFix({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
          accuracy: loc.coords.accuracy,
          timestamp: loc.timestamp,
        });
      },
      () => onError(createLocationError(UNAVAILABLE_MESSAGE, 'unavailable'))
    );
    return () => sub.remove();
  });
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
