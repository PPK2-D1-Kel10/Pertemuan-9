export const EARTH_RADIUS_METERS = 6371000;
export const DEFAULT_RADIUS_METERS = 100;
export const DEFAULT_MAX_ACCURACY_METERS = 100;
export const MIN_RADIUS_METERS = 10;
export const MAX_RADIUS_METERS = 5000;
export const MIN_ACCURACY_LIMIT_METERS = 5;
export const MAX_ACCURACY_LIMIT_METERS = 500;
export const MAX_LOCATION_AGE_MS = 120000; // 2 menit

/**
 * Titik pusat resmi Gedung Departemen Informatika, Fakultas Sains dan Matematika (FSM),
 * Universitas Diponegoro, Kampus Tembalang, Semarang.
 * Sumber terverifikasi: OpenStreetMap way/313703685 ("Gedung Teknik Informatika").
 * Catatan: Titik ini merupakan pusat gedung departemen; kalibrasi ruangan spesifik
 * dapat dilakukan langsung oleh Aslab melalui peta.
 */
export const UNDIP_INFORMATIKA_DEFAULT_COORDS = {
  latitude: -7.048125,
  longitude: 110.440837,
  label: 'Gedung Departemen Informatika, FSM Universitas Diponegoro, Tembalang, Semarang',
  source: 'OpenStreetMap way/313703685 (Gedung Teknik Informatika FSM Undip)',
} as const;

export type LabConfigurationInput = {
  labName?: string;
  labLatitude?: number | null;
  labLongitude?: number | null;
  radiusMeters?: number | null;
  maxAccuracyMeters?: number | null;
};

export type LabValidationResult =
  | {
      valid: true;
      labName: string;
      labLatitude: number;
      labLongitude: number;
      radiusMeters: number;
      maxAccuracyMeters: number;
    }
  | {
      valid: false;
      message: string;
    };

export type LocationAttendanceInput = {
  labLatitude?: number | null;
  labLongitude?: number | null;
  radiusMeters?: number | null;
  maxAccuracyMeters?: number | null;
  userLatitude?: number | null;
  userLongitude?: number | null;
  accuracyMeters?: number | null;
  timestampMs?: number | null;
  nowMs?: number;
  maxAgeMs?: number;
};

export type LocationValidationCode =
  | 'lab_unconfigured'
  | 'invalid_coords'
  | 'location_unavailable'
  | 'stale_location'
  | 'poor_accuracy'
  | 'outside_radius'
  | 'uncertain_boundary';

export type LocationValidationResult =
  | {
      valid: true;
      distanceMeters: number;
      accuracyMeters: number;
      radiusMeters: number;
      maxAccuracyMeters: number;
    }
  | {
      valid: false;
      code: LocationValidationCode;
      message: string;
      distanceMeters?: number;
    };

export function isValidCoordinate(lat: unknown, lon: unknown): boolean {
  if (typeof lat !== 'number' || typeof lon !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

/**
 * Mendeteksi kemungkinan Latitude & Longitude tertukar untuk wilayah Indonesia
 * (Latitude Indonesia sekitar -11..+6, Longitude sekitar 95..141).
 */
export function isLikelySwappedCoordinate(lat: number, lon: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (Math.abs(lat) > 90 && Math.abs(lon) <= 90) return true;
  if (lat > 20 && lon >= -15 && lon <= 15) return true;
  return false;
}

/**
 * Mendeteksi koordinat dummy bawaan demo lama (-6.2, 106.8) agar Aslab diingatkan untuk kalibrasi.
 */
export function isLikelyUncalibratedDemoCoord(lat?: number | null, lon?: number | null): boolean {
  if (typeof lat !== 'number' || typeof lon !== 'number') return false;
  return Math.abs(lat - -6.2) < 0.002 && Math.abs(lon - 106.8) < 0.002;
}

export function getLocationStatusBadgeLabel(result: LocationValidationResult | null): string {
  if (!result) return 'Lokasi Belum Tersedia';
  if (result.valid) return 'Dalam Radius';
  switch (result.code) {
    case 'outside_radius':
      return 'Di Luar Radius';
    case 'poor_accuracy':
    case 'uncertain_boundary':
      return 'Akurasi Tidak Mencukupi';
    case 'stale_location':
    case 'location_unavailable':
    case 'invalid_coords':
    case 'lab_unconfigured':
    default:
      return 'Lokasi Belum Tersedia';
  }
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Menghitung jarak permukaan bumi dalam satuan meter menggunakan rumus Haversine.
 */
export function calculateHaversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  if (!isValidCoordinate(lat1, lon1) || !isValidCoordinate(lat2, lon2)) {
    throw new Error('Koordinat lintang atau bujur tidak valid.');
  }
  if (lat1 === lat2 && lon1 === lon2) {
    return 0;
  }

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Number((EARTH_RADIUS_METERS * c).toFixed(2));
}

/**
 * Memvalidasi konfigurasi titik laboratorium sebelum sesi disimpan atau dibuka.
 */
export function validateLabConfiguration(input: LabConfigurationInput): LabValidationResult {
  const labName = typeof input.labName === 'string' ? input.labName.trim() : '';
  if (!labName) {
    return { valid: false, message: 'Nama laboratorium wajib diisi sebelum sesi dibuka.' };
  }
  if (!isValidCoordinate(input.labLatitude, input.labLongitude)) {
    return {
      valid: false,
      message: 'Koordinat laboratorium tidak valid (Latitude -90..90, Longitude -180..180).',
    };
  }

  const radiusMeters =
    typeof input.radiusMeters === 'number' && Number.isFinite(input.radiusMeters)
      ? input.radiusMeters
      : DEFAULT_RADIUS_METERS;
  if (radiusMeters < MIN_RADIUS_METERS || radiusMeters > MAX_RADIUS_METERS) {
    return {
      valid: false,
      message: `Radius presensi harus antara ${MIN_RADIUS_METERS} hingga ${MAX_RADIUS_METERS} meter.`,
    };
  }

  const maxAccuracyMeters =
    typeof input.maxAccuracyMeters === 'number' && Number.isFinite(input.maxAccuracyMeters)
      ? input.maxAccuracyMeters
      : DEFAULT_MAX_ACCURACY_METERS;
  if (maxAccuracyMeters < MIN_ACCURACY_LIMIT_METERS || maxAccuracyMeters > MAX_ACCURACY_LIMIT_METERS) {
    return {
      valid: false,
      message: `Batas akurasi lokasi harus antara ${MIN_ACCURACY_LIMIT_METERS} hingga ${MAX_ACCURACY_LIMIT_METERS} meter.`,
    };
  }

  return {
    valid: true,
    labName,
    labLatitude: input.labLatitude as number,
    labLongitude: input.labLongitude as number,
    radiusMeters,
    maxAccuracyMeters,
  };
}

/**
 * Memvalidasi posisi perangkat Praktikan terhadap konfigurasi radius & akurasi laboratorium.
 * Menerapkan kebijakan konservatif bila akurasi terlalu buruk atau posisi di batas radius tidak pasti.
 */
export function validateLocationForAttendance(input: LocationAttendanceInput): LocationValidationResult {
  if (!isValidCoordinate(input.labLatitude, input.labLongitude)) {
    return {
      valid: false,
      code: 'lab_unconfigured',
      message: 'Lokasi laboratorium sesi ini belum dikonfigurasi oleh Asisten.',
    };
  }

  const radiusMeters =
    typeof input.radiusMeters === 'number' && Number.isFinite(input.radiusMeters) && input.radiusMeters > 0
      ? input.radiusMeters
      : DEFAULT_RADIUS_METERS;
  const maxAccuracyMeters =
    typeof input.maxAccuracyMeters === 'number' &&
    Number.isFinite(input.maxAccuracyMeters) &&
    input.maxAccuracyMeters > 0
      ? input.maxAccuracyMeters
      : DEFAULT_MAX_ACCURACY_METERS;

  if (input.userLatitude === null || input.userLatitude === undefined || input.userLongitude === null || input.userLongitude === undefined) {
    return {
      valid: false,
      code: 'location_unavailable',
      message: 'Lokasi perangkat belum dapat ditemukan. Pastikan layanan lokasi aktif dan coba kembali.',
    };
  }

  if (!isValidCoordinate(input.userLatitude, input.userLongitude)) {
    return {
      valid: false,
      code: 'invalid_coords',
      message: 'Koordinat lokasi perangkat tidak valid. Silakan perbarui lokasi.',
    };
  }

  const nowMs = typeof input.nowMs === 'number' ? input.nowMs : Date.now();
  const maxAgeMs = typeof input.maxAgeMs === 'number' ? input.maxAgeMs : MAX_LOCATION_AGE_MS;
  if (typeof input.timestampMs !== 'number' || !Number.isFinite(input.timestampMs) || input.timestampMs <= 0) {
    return {
      valid: false,
      code: 'stale_location',
      message: 'Waktu pengambilan lokasi tidak valid. Silakan perbarui lokasi Anda.',
    };
  }
  if (nowMs - input.timestampMs > maxAgeMs) {
    return {
      valid: false,
      code: 'stale_location',
      message: 'Data lokasi sudah kedaluwarsa. Tekan Perbarui Lokasi untuk mengambil posisi terbaru.',
    };
  }

  const accuracyMeters = input.accuracyMeters;
  if (typeof accuracyMeters !== 'number' || !Number.isFinite(accuracyMeters) || accuracyMeters <= 0) {
    return {
      valid: false,
      code: 'poor_accuracy',
      message: 'Akurasi lokasi belum mencukupi. Coba periksa lokasi kembali.',
    };
  }

  const distanceMeters = calculateHaversineDistanceMeters(
    input.labLatitude as number,
    input.labLongitude as number,
    input.userLatitude,
    input.userLongitude
  );

  if (accuracyMeters > maxAccuracyMeters) {
    return {
      valid: false,
      code: 'poor_accuracy',
      message: `Akurasi lokasi belum mencukupi (${Math.round(accuracyMeters)}m > batas ${Math.round(maxAccuracyMeters)}m). Coba periksa lokasi kembali.`,
      distanceMeters,
    };
  }

  if (distanceMeters > radiusMeters) {
    return {
      valid: false,
      code: 'outside_radius',
      message: 'Anda berada di luar radius laboratorium. Silakan mendekat ke lokasi praktikum.',
      distanceMeters,
    };
  }

  // Kebijakan konservatif: jika jarak dekat sekali dengan batas (>= 90% radius) dan margin error GPS menembus batas
  if (distanceMeters >= radiusMeters * 0.9 && distanceMeters + accuracyMeters > radiusMeters && accuracyMeters > 15) {
    return {
      valid: false,
      code: 'uncertain_boundary',
      message:
        'Posisi Anda berada di area batas radius dengan akurasi GPS kurang stabil. Mendekatlah ke titik lab lalu tekan Perbarui Lokasi.',
      distanceMeters,
    };
  }

  return {
    valid: true,
    distanceMeters,
    accuracyMeters: Number(accuracyMeters.toFixed(1)),
    radiusMeters,
    maxAccuracyMeters,
  };
}
