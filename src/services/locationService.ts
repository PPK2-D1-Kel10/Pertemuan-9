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
  code?: 'permission_denied' | 'services_disabled' | 'insecure_context' | 'unavailable' | 'timeout';
};

function createLocationError(
  message: string,
  code: LocationServiceError['code']
): LocationServiceError {
  const err = new Error(message) as LocationServiceError;
  err.code = code;
  return err;
}

function getWebSingleReading(timeoutMs: number): Promise<DeviceLocationReading> {
  return new Promise<DeviceLocationReading>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        if (typeof latitude !== 'number' || typeof longitude !== 'number') {
          reject(
            createLocationError(
              'Lokasi perangkat belum dapat ditemukan. Pastikan layanan lokasi aktif dan coba kembali.',
              'unavailable'
            )
          );
          return;
        }
        resolve({
          latitude,
          longitude,
          accuracyMeters: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : 0,
          timestampMs: typeof pos.timestamp === 'number' ? pos.timestamp : Date.now(),
          permissionStatus: 'granted',
          source: 'web_geolocation',
        });
      },
      (geoErr) => {
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          reject(
            createLocationError(
              'Izin lokasi diperlukan untuk melakukan presensi. Aktifkan izin lokasi melalui pengaturan browser/perangkat.',
              'permission_denied'
            )
          );
        } else if (geoErr.code === geoErr.TIMEOUT) {
          reject(
            createLocationError(
              'Waktu pencarian lokasi habis. Pastikan GPS/lokasi aktif dan coba periksa lokasi kembali.',
              'timeout'
            )
          );
        } else {
          reject(
            createLocationError(
              'Lokasi perangkat belum dapat ditemukan. Pastikan layanan lokasi aktif dan coba kembali.',
              'unavailable'
            )
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 0,
      }
    );
  });
}

/**
 * Mengambil lokasi foreground perangkat secara aman (hanya saat diminta pengguna).
 * Jika pembacaan pertama memiliki akurasi kasar (> 100 m), mencoba 1 kali pembacaan ulang
 * high-accuracy dan memilih sampel dengan akurasi terbaik (tanpa pelacakan terus-menerus).
 */
export async function requestAndGetCurrentLocation(): Promise<DeviceLocationReading> {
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

    const first = await getWebSingleReading(12000);
    if (first.accuracyMeters > 0 && first.accuracyMeters <= 100) {
      return first;
    }

    // 1x retry cepat untuk memperbaiki akurasi GPS/Wi-Fi awal yang masih kasar
    try {
      const second = await getWebSingleReading(7000);
      if (second.accuracyMeters > 0 && (first.accuracyMeters <= 0 || second.accuracyMeters < first.accuracyMeters)) {
        return second;
      }
    } catch {
      // Gunakan pembacaan pertama bila retry timeout
    }
    return first;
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

  const fetchNativeOnce = async (timeoutMs: number): Promise<DeviceLocationReading> => {
    const position = await Promise.race([
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.BestForNavigation,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () =>
            reject(
              createLocationError(
                'Waktu pencarian lokasi habis. Pastikan sinyal GPS memadai lalu coba kembali.',
                'timeout'
              )
            ),
          timeoutMs
        )
      ),
    ]);

    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracyMeters:
        typeof position.coords.accuracy === 'number' && Number.isFinite(position.coords.accuracy)
          ? position.coords.accuracy
          : 0,
      timestampMs: typeof position.timestamp === 'number' ? position.timestamp : Date.now(),
      permissionStatus: 'granted',
      source: 'expo_location',
    };
  };

  try {
    const first = await fetchNativeOnce(12000);
    if (first.accuracyMeters > 0 && first.accuracyMeters <= 100) {
      return first;
    }
    try {
      const second = await fetchNativeOnce(7000);
      if (second.accuracyMeters > 0 && (first.accuracyMeters <= 0 || second.accuracyMeters < first.accuracyMeters)) {
        return second;
      }
    } catch {
      // Gunakan sampel pertama
    }
    return first;
  } catch (err: any) {
    if (err?.code) throw err;
    throw createLocationError(
      'Lokasi perangkat belum dapat ditemukan. Pastikan layanan lokasi aktif dan coba kembali.',
      'unavailable'
    );
  }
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
