import type { PunctualityStatusType } from '@/types';

// Contoh nilai demo (BUKAN kebijakan resmi kampus; dapat diubah Aslab per laboratorium)
export const DEMO_DEFAULT_GRACE_PERIOD_MINUTES = 10;
export const DEMO_DEFAULT_LATE_FINE_AMOUNT = 5000;
export const MIN_GRACE_PERIOD_MINUTES = 0;
export const MAX_GRACE_PERIOD_MINUTES = 180;
export const MAX_LATE_FINE_AMOUNT = 1_000_000;

export type PunctualityEvaluationInput = {
  scheduledStartAtMs: number;
  checkedInAtMs: number;
  gracePeriodMinutes: number;
  lateFineAmount: number;
};

export type PunctualityEvaluationResult = {
  deadlineMs: number;
  punctualityStatus: Exclude<PunctualityStatusType, 'excused'>;
  lateDurationSeconds: number;
  gracePeriodMinutes: number;
  fineAmountSnapshot: number;
  shouldCreateBill: boolean;
};

/**
 * Validasi nominal denda wajib integer Rupiah non-negatif (bukan floating point).
 */
export function isValidRupiahInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_LATE_FINE_AMOUNT
  );
}

/**
 * Validasi grace period dalam menit (integer 0..180).
 */
export function isValidGracePeriodMinutes(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_GRACE_PERIOD_MINUTES &&
    value <= MAX_GRACE_PERIOD_MINUTES
  );
}

/**
 * Format integer Rupiah Indonesia, misal 5000 -> "Rp5.000".
 */
export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp${abs}`;
}

/**
 * Mengonversi tanggal (YYYY-MM-DD) & jam (HH:mm atau HH:mm:ss) zona waktu Asia/Jakarta (+07:00) ke timestamp ms.
 */
export function parseJakartaDateTimeToMs(dateStr: string, timeStr: string): number {
  const cleanDate = String(dateStr || '').trim();
  const cleanTime = String(timeStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Format tanggal sesi harus YYYY-MM-DD.');
  }
  const normalizedTime = /^\d{2}:\d{2}$/.test(cleanTime)
    ? `${cleanTime}:00`
    : /^\d{2}:\d{2}:\d{2}$/.test(cleanTime)
      ? cleanTime
      : '';
  if (!normalizedTime) {
    throw new Error('Format waktu mulai sesi harus HH:mm atau HH:mm:ss.');
  }
  const iso = `${cleanDate}T${normalizedTime}+07:00`;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) {
    throw new Error('Tanggal atau waktu sesi tidak valid.');
  }
  return parsed;
}

export function buildJakartaScheduledStartIso(dateStr: string, timeStr: string): string {
  const ms = parseJakartaDateTimeToMs(dateStr, timeStr);
  const d = new Date(ms + 7 * 3600 * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}+07:00`;
}

/**
 * Rumus resmi dosen:
 *   deadline = scheduledStartAt + gracePeriodMinutes
 *   checkedInAt <= deadline  => on_time (tidak ada denda)
 *   checkedInAt >  deadline  => late    (denda otomatis sesuai snapshot)
 */
export function evaluatePunctuality(input: PunctualityEvaluationInput): PunctualityEvaluationResult {
  if (!Number.isFinite(input.scheduledStartAtMs) || !Number.isFinite(input.checkedInAtMs)) {
    throw new Error('Timestamp jadwal mulai atau presensi tidak valid.');
  }
  const grace = isValidGracePeriodMinutes(input.gracePeriodMinutes)
    ? input.gracePeriodMinutes
    : DEMO_DEFAULT_GRACE_PERIOD_MINUTES;
  const fine = isValidRupiahInteger(input.lateFineAmount) ? input.lateFineAmount : 0;

  const deadlineMs = input.scheduledStartAtMs + grace * 60 * 1000;
  if (input.checkedInAtMs <= deadlineMs) {
    return {
      deadlineMs,
      punctualityStatus: 'on_time',
      lateDurationSeconds: 0,
      gracePeriodMinutes: grace,
      fineAmountSnapshot: 0,
      shouldCreateBill: false,
    };
  }

  const diffMs = input.checkedInAtMs - deadlineMs;
  const lateDurationSeconds = Math.max(1, Math.ceil(diffMs / 1000));
  return {
    deadlineMs,
    punctualityStatus: 'late',
    lateDurationSeconds,
    gracePeriodMinutes: grace,
    fineAmountSnapshot: fine,
    shouldCreateBill: fine > 0,
  };
}

export type DashboardPeriodFilter = 'day' | 'week' | 'month';

export type JakartaPeriodBounds = {
  period: DashboardPeriodFilter;
  startMs: number;
  endMs: number;
  startDate: string; // YYYY-MM-DD Asia/Jakarta
  endDate: string; // YYYY-MM-DD Asia/Jakarta
  label: string;
};

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

function formatUtcPartsAsDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Menghitung batas awal dan akhir periode secara konsisten dalam zona waktu Asia/Jakarta (UTC+7):
 * - day:   00:00:00.000 s.d. 23:59:59.999 WIB hari berjalan
 * - week:  Senin 00:00:00.000 s.d. Minggu 23:59:59.999 WIB minggu berjalan
 * - month: Tanggal 1 00:00:00.000 s.d. akhir bulan 23:59:59.999 WIB bulan berjalan
 */
export function getJakartaPeriodBounds(
  period: DashboardPeriodFilter,
  referenceNowMs: number = Date.now()
): JakartaPeriodBounds {
  const wibNow = new Date(referenceNowMs + WIB_OFFSET_MS);
  const year = wibNow.getUTCFullYear();
  const month = wibNow.getUTCMonth();
  const date = wibNow.getUTCDate();

  let startWibUtc: Date;
  let endWibUtc: Date;
  let label: string;

  if (period === 'day') {
    startWibUtc = new Date(Date.UTC(year, month, date, 0, 0, 0, 0));
    endWibUtc = new Date(Date.UTC(year, month, date, 23, 59, 59, 999));
    label = `Hari Ini (${formatUtcPartsAsDate(startWibUtc)} WIB)`;
  } else if (period === 'week') {
    // Senin sebagai hari pertama (ISO week: 0=Min -> 6, 1=Sen -> 0)
    const dayOfWeek = wibNow.getUTCDay();
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    startWibUtc = new Date(Date.UTC(year, month, date - diffToMonday, 0, 0, 0, 0));
    endWibUtc = new Date(Date.UTC(year, month, date - diffToMonday + 6, 23, 59, 59, 999));
    label = `Minggu Ini (${formatUtcPartsAsDate(startWibUtc)} s.d. ${formatUtcPartsAsDate(endWibUtc)} WIB)`;
  } else {
    startWibUtc = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
    endWibUtc = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59, 999));
    label = `Bulan Ini (${formatUtcPartsAsDate(startWibUtc)} s.d. ${formatUtcPartsAsDate(endWibUtc)} WIB)`;
  }

  return {
    period,
    startMs: startWibUtc.getTime() - WIB_OFFSET_MS,
    endMs: endWibUtc.getTime() - WIB_OFFSET_MS,
    startDate: formatUtcPartsAsDate(startWibUtc),
    endDate: formatUtcPartsAsDate(endWibUtc),
    label,
  };
}

export function isTimestampInBounds(isoOrMs: string | number | undefined, bounds: JakartaPeriodBounds): boolean {
  if (isoOrMs === undefined || isoOrMs === null || isoOrMs === '') return false;
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ms)) return false;
  return ms >= bounds.startMs && ms <= bounds.endMs;
}
