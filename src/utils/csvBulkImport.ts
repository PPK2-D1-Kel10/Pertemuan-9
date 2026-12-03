import Papa from 'papaparse';
import { isValidCoordinate, MIN_RADIUS_METERS, MAX_RADIUS_METERS } from '@/utils/locationValidation';
import {
  isValidGracePeriodMinutes,
  isValidRupiahInteger,
  DEMO_DEFAULT_GRACE_PERIOD_MINUTES,
  DEMO_DEFAULT_LATE_FINE_AMOUNT,
} from '@/utils/latenessAndFine';

export type BulkImportKind = 'laboratories' | 'praktikan' | 'asprak';

export const MAX_CSV_FILE_BYTES = 1024 * 1024; // 1 MB
export const MAX_CSV_ROWS = 500;

export type BulkRowDecision = 'pending' | 'accepted' | 'rejected';

export type BulkPreviewRow = {
  rowId: string;
  rowNumber: number;
  data: Record<string, string>;
  errors: string[];
  isDuplicateInFile: boolean;
  isExistingInDb: boolean;
  isValid: boolean;
  decision: BulkRowDecision;
};

export type BulkImportSummary = {
  total: number;
  valid: number;
  invalid: number;
  duplicate: number;
  accepted: number;
  rejected: number;
};

export const CSV_TEMPLATES: Record<
  BulkImportKind,
  { filename: string; headers: string[]; sampleRows: string[][] }
> = {
  laboratories: {
    filename: 'template_laboratorium_praktiku.csv',
    headers: [
      'lab_code',
      'lab_name',
      'location_name',
      'latitude',
      'longitude',
      'radius_meters',
      'grace_period_minutes',
      'late_fine_amount',
    ],
    sampleRows: [
      [
        'LAB-A',
        'Lab Rekayasa Perangkat Lunak (Contoh)',
        'Gedung Departemen Informatika FSM Undip Lt. 2',
        '-7.048125',
        '110.440837',
        '100',
        String(DEMO_DEFAULT_GRACE_PERIOD_MINUTES),
        String(DEMO_DEFAULT_LATE_FINE_AMOUNT),
      ],
      [
        'LAB-B',
        'Lab Jaringan Komputer (Contoh)',
        'Gedung Departemen Informatika FSM Undip Lt. 3',
        '-7.048125',
        '110.440837',
        '100',
        String(DEMO_DEFAULT_GRACE_PERIOD_MINUTES),
        String(DEMO_DEFAULT_LATE_FINE_AMOUNT),
      ],
    ],
  },
  praktikan: {
    filename: 'template_praktikan_praktiku.csv',
    headers: ['nim', 'nama', 'email'],
    sampleRows: [
      ['24060122140001', 'Praktikan Demo', 'praktikan.demo@praktiku.undip.ac.id'],
      ['24060122140099', 'Contoh Mahasiswa Baru', 'mahasiswa.baru@students.example.ac.id'],
    ],
  },
  asprak: {
    filename: 'template_asprak_praktiku.csv',
    headers: ['nim', 'nama', 'email'],
    sampleRows: [
      ['24060121130001', 'Asprak Demo', 'asisten.demo@praktiku.undip.ac.id'],
      ['24060121130088', 'Contoh Asprak Baru', 'asprak.baru@students.example.ac.id'],
    ],
  },
};

export function generateCsvTemplateContent(kind: BulkImportKind): string {
  const tpl = CSV_TEMPLATES[kind];
  const csv = Papa.unparse({
    fields: tpl.headers,
    data: tpl.sampleRows,
  });
  // Prefix UTF-8 BOM agar Excel Indonesia membaca karakter UTF-8 dengan bersih
  return `\uFEFF${csv}\r\n`;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

function normalizeKey(kind: BulkImportKind, data: Record<string, string>): string {
  if (kind === 'laboratories') {
    return (data.lab_code || '').trim().toUpperCase();
  }
  return (data.email || '').trim().toLowerCase();
}

function validateSingleRowFields(kind: BulkImportKind, data: Record<string, string>): string[] {
  const errors: string[] = [];

  if (kind === 'laboratories') {
    const labCode = (data.lab_code || '').trim();
    const labName = (data.lab_name || '').trim();
    const locationName = (data.location_name || '').trim();
    const lat = Number((data.latitude || '').trim());
    const lon = Number((data.longitude || '').trim());
    const radius = Number((data.radius_meters || '').trim());
    const grace = Number((data.grace_period_minutes || '').trim());
    const fine = Number((data.late_fine_amount || '').trim());

    if (!labCode || !/^[A-Za-z0-9_-]{2,32}$/.test(labCode)) {
      errors.push('lab_code wajib 2–32 karakter alfanumerik/strip.');
    }
    if (!labName) errors.push('lab_name wajib diisi.');
    if (!locationName) errors.push('location_name wajib diisi.');
    if ((data.latitude || '').trim() === '' || (data.longitude || '').trim() === '' || !isValidCoordinate(lat, lon)) {
      errors.push('latitude (-90..90) dan longitude (-180..180) harus angka valid.');
    }
    if (!Number.isFinite(radius) || radius < MIN_RADIUS_METERS || radius > MAX_RADIUS_METERS) {
      errors.push(`radius_meters harus antara ${MIN_RADIUS_METERS} hingga ${MAX_RADIUS_METERS}.`);
    }
    if (!isValidGracePeriodMinutes(grace)) {
      errors.push('grace_period_minutes harus bilangan bulat 0–180 menit.');
    }
    if (!isValidRupiahInteger(fine)) {
      errors.push('late_fine_amount harus bilangan bulat Rupiah >= 0 (tanpa desimal).');
    }
    return errors;
  }

  // Praktikan & Asprak schema
  const nim = (data.nim || '').trim();
  const nama = (data.nama || '').trim();
  const email = (data.email || '').trim().toLowerCase();

  if (kind === 'praktikan') {
    if (!nim || nim.length < 4 || nim.length > 32) {
      errors.push('nim wajib diisi untuk Praktikan (4–32 karakter).');
    }
  } else if (nim && (nim.length < 4 || nim.length > 32)) {
    errors.push('Jika diisi, nim Asprak harus 4–32 karakter.');
  }
  if (!nama || nama.length < 2) {
    errors.push('nama wajib diisi minimal 2 karakter.');
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    errors.push('email tidak valid.');
  }
  return errors;
}

/**
 * Validasi ulang seluruh row preview (dipakai saat awal parse maupun setelah edit cell oleh Aslab).
 */
export function revalidateBulkRows(
  kind: BulkImportKind,
  rows: BulkPreviewRow[],
  existingKeys: Set<string> = new Set()
): BulkPreviewRow[] {
  const seenKeys = new Map<string, number>();
  for (const row of rows) {
    const key = normalizeKey(kind, row.data);
    if (key) {
      seenKeys.set(key, (seenKeys.get(key) || 0) + 1);
    }
  }

  const firstOccurrenceSeen = new Set<string>();

  return rows.map((row) => {
    const fieldErrors = validateSingleRowFields(kind, row.data);
    const key = normalizeKey(kind, row.data);

    let isDuplicateInFile = false;
    if (key) {
      if (firstOccurrenceSeen.has(key)) {
        isDuplicateInFile = true;
      } else {
        firstOccurrenceSeen.add(key);
      }
    }

    const isExistingInDb = Boolean(key && existingKeys.has(key));
    const errors = [...fieldErrors];
    if (isDuplicateInFile) {
      errors.push('Duplikat dalam file CSV yang sama.');
    }
    if (isExistingInDb) {
      errors.push(
        kind === 'laboratories'
          ? 'Kode lab sudah terdaftar pada mata kuliah ini.'
          : 'Email ini sudah terdaftar pada laboratorium terpilih.'
      );
    }

    const isValid = errors.length === 0;
    const nextDecision: BulkRowDecision = !isValid && row.decision === 'accepted' ? 'pending' : row.decision;

    return {
      ...row,
      errors,
      isDuplicateInFile,
      isExistingInDb,
      isValid,
      decision: nextDecision,
    };
  });
}

/**
 * Mem-parsing isi CSV UTF-8 dengan papaparse (mendukung quoted CSV, koma dalam kutip, BOM, baris kosong).
 */
export function parseBulkCsvText(
  kind: BulkImportKind,
  rawCsvText: string,
  existingKeys: Set<string> = new Set()
): { rows: BulkPreviewRow[]; parseError: string | null } {
  const byteSize = typeof Buffer !== 'undefined'
    ? Buffer.byteLength(rawCsvText, 'utf8')
    : new Blob([rawCsvText]).size;

  if (byteSize > MAX_CSV_FILE_BYTES) {
    return {
      rows: [],
      parseError: `Ukuran file CSV melebihi batas maksimum (${Math.round(MAX_CSV_FILE_BYTES / 1024)} KB).`,
    };
  }

  const cleanedText = rawCsvText.replace(/^\uFEFF/, '');
  if (!cleanedText.trim()) {
    return { rows: [], parseError: 'File CSV kosong. Unduh template CSV terlebih dahulu.' };
  }

  const parsed = Papa.parse<Record<string, unknown>>(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.replace(/^\uFEFF/, '').trim().toLowerCase(),
  });

  const templateHeaders = CSV_TEMPLATES[kind].headers;
  const requiredHeaders =
    kind === 'asprak' ? templateHeaders.filter((h) => h !== 'nim') : templateHeaders;
  const actualHeaders = (parsed.meta.fields || []).map((h) => h.trim().toLowerCase());
  const missingHeaders = requiredHeaders.filter((h) => !actualHeaders.includes(h));
  if (missingHeaders.length > 0) {
    return {
      rows: [],
      parseError: `Kolom CSV tidak sesuai template ${kind}. Kolom kurang: ${missingHeaders.join(', ')}.`,
    };
  }

  const nonEmptyRows = (parsed.data || []).filter((record) =>
    templateHeaders.some((h) => String(record?.[h] ?? '').trim() !== '')
  );

  if (nonEmptyRows.length === 0) {
    return { rows: [], parseError: 'Tidak ada baris data pada file CSV.' };
  }
  if (nonEmptyRows.length > MAX_CSV_ROWS) {
    return {
      rows: [],
      parseError: `Jumlah baris (${nonEmptyRows.length}) melebihi batas maksimum ${MAX_CSV_ROWS} baris per import.`,
    };
  }

  const initialRows: BulkPreviewRow[] = nonEmptyRows.map((record, index) => {
    const data: Record<string, string> = {};
    for (const h of templateHeaders) {
      data[h] = String(record?.[h] ?? '').trim();
    }
    return {
      rowId: `${kind}_row_${index + 1}_${Date.now()}`,
      rowNumber: index + 1,
      data,
      errors: [],
      isDuplicateInFile: false,
      isExistingInDb: false,
      isValid: false,
      decision: 'pending',
    };
  });

  const validated = revalidateBulkRows(kind, initialRows, existingKeys);
  return { rows: validated, parseError: null };
}

export function acceptAllValidRows(rows: BulkPreviewRow[]): BulkPreviewRow[] {
  return rows.map((row) => (row.isValid ? { ...row, decision: 'accepted' } : row));
}

export function resetRowSelections(rows: BulkPreviewRow[]): BulkPreviewRow[] {
  return rows.map((row) => ({ ...row, decision: 'pending' }));
}

export function computeBulkSummary(rows: BulkPreviewRow[]): BulkImportSummary {
  let valid = 0;
  let invalid = 0;
  let duplicate = 0;
  let accepted = 0;
  let rejected = 0;

  for (const row of rows) {
    if (row.isValid) valid += 1;
    else invalid += 1;
    if (row.isDuplicateInFile || row.isExistingInDb) duplicate += 1;
    if (row.decision === 'accepted' && row.isValid) accepted += 1;
    if (row.decision === 'rejected') rejected += 1;
  }

  return { total: rows.length, valid, invalid, duplicate, accepted, rejected };
}
