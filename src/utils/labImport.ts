import type { Laboratory } from '@/types/laboratory';

export const labColumns = ['name', 'location', 'latitude', 'longitude', 'radiusMeters', 'graceMinutes', 'fineAmount'];
export const memberColumns = ['uid', 'classId'];
export type ImportRow = { values: Record<string, string>; decision: 'pending' | 'accept' | 'deny' };

// RFC 4180 quoted fields, escaped quotes, BOM, CRLF and embedded newlines.
export function parseCsv(text: string, columns: string[]): ImportRow[] {
  if (text.length > 500000) throw new Error('CSV maksimum 500 KB.');
  const rows: string[][] = []; let row: string[] = []; let field = ''; let quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\n' || c === '\r')) {
      row.push(field.trim()); field = '';
      if (c !== ',') { if (row.some(Boolean)) rows.push(row); row = []; if (c === '\r' && text[i + 1] === '\n') i++; }
    } else field += c;
  }
  if (quoted) throw new Error('Tanda kutip CSV tidak ditutup.');
  row.push(field.trim()); if (row.some(Boolean)) rows.push(row);
  const header = rows.shift() || [];
  if (header.length !== columns.length || columns.some((c, i) => header[i] !== c)) throw new Error('Header CSV tidak sesuai template.');
  if (!rows.length || rows.length > 100) throw new Error('CSV harus berisi 1–100 baris.');
  return rows.map((cells) => {
    if (cells.length > columns.length) throw new Error('Jumlah kolom berlebih. Gunakan tanda kutip untuk teks berisi koma.');
    return { values: Object.fromEntries(columns.map((c, i) => [c, cells[i] || ''])), decision: 'pending' };
  });
}

export function laboratoryFromRow(values: Record<string, string>, course: string): Omit<Laboratory, 'id'> {
  if (!course.trim() || !values.name?.trim() || !values.location?.trim()) throw new Error('Mata kuliah, nama, dan lokasi wajib diisi.');
  const number = (key: string, min: number, max: number) => {
    const n = Number(values[key]);
    if (!values[key]?.trim() || !Number.isFinite(n) || n < min || n > max) throw new Error(`${key} harus di antara ${min} dan ${max}.`);
    return n;
  };
  return { name: values.name.trim(), course: course.trim(), location: values.location.trim(),
    latitude: number('latitude', -90, 90), longitude: number('longitude', -180, 180),
    radiusMeters: number('radiusMeters', 10, 5000), graceMinutes: number('graceMinutes', 0, 240), fineAmount: number('fineAmount', 0, 10000000) };
}

export function periodBounds(date: string, period: 'hari' | 'minggu' | 'bulan') {
  const start = new Date(`${date}T00:00:00+07:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(start.getTime()) || new Date(start.getTime() + 7 * 3600000).toISOString().slice(0, 10) !== date) throw new Error('Tanggal tidak valid.');
  if (period === 'minggu') start.setUTCDate(start.getUTCDate() - ((new Date(start.getTime() + 7 * 3600000).getUTCDay() + 6) % 7));
  if (period === 'bulan') { const day = Number(date.slice(8, 10)); start.setUTCDate(start.getUTCDate() - day + 1); }
  const end = new Date(start);
  if (period === 'bulan') { end.setUTCDate(end.getUTCDate() + 32); const local = new Date(end.getTime() + 7 * 3600000); end.setUTCDate(end.getUTCDate() - local.getUTCDate() + 1); }
  else end.setUTCDate(end.getUTCDate() + (period === 'hari' ? 1 : 7));
  return { start: start.getTime(), end: end.getTime() };
}
