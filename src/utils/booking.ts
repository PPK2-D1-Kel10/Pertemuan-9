export const LAB_ROOMS = [
  'Lab Komputer A FSM',
  'Lab Komputer B FSM',
  'Lab Komputer C FSM',
  'Lab Komputer D FSM',
  'Lab Gedung AP Lantai 5',
] as const;

export const ROOM_UNAVAILABLE = 'ruangan tidak tersedia/sedang dipakai';

export type Booking = {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  labName?: string;
};

export function todayWib(now = Date.now()) {
  return new Date(now + 7 * 3600000).toISOString().slice(0, 10);
}

export function bookingTime(date: string, time: string) {
  return Date.parse(`${date}T${time}:00+07:00`);
}

export function overlaps(
  a: Pick<Booking, 'startTime' | 'endTime'>,
  b: Pick<Booking, 'startTime' | 'endTime'>
) {
  return a.startTime < b.endTime && b.startTime < a.endTime;
}

export function roomUnavailable(
  bookings: Booking[],
  date: string,
  startTime: string,
  endTime: string,
  labName: string,
  excludeId?: string
) {
  return bookings.some(
    (b) =>
      b.id !== excludeId &&
      b.date === date &&
      b.labName === labName &&
      overlaps(b, { startTime, endTime })
  );
}

/**
 * Validasi booking ruangan sesi praktikum.
 * Jika allowedRooms tidak diberikan, memvalidasi terhadap daftar default LAB_ROOMS;
 * jika allowedRooms diberikan (daftar laboratorium aktif dari Aslab Pertemuan-9),
 * memvalidasi bahwa labName terdaftar pada allowedRooms atau LAB_ROOMS.
 */
export function validateBooking(
  data: Omit<Booking, 'id'>,
  now = Date.now(),
  allowedRooms?: readonly string[]
) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(data.date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.startTime) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.endTime)
  ) {
    throw new Error('Tanggal atau jam tidak valid.');
  }
  const start = bookingTime(data.date, data.startTime);
  if (!Number.isFinite(start) || todayWib(start) !== data.date) {
    throw new Error('Tanggal tidak valid.');
  }
  if (start <= now) {
    throw new Error('Tanggal dan jam yang sudah lewat tidak dapat dipilih.');
  }
  if (data.endTime <= data.startTime) {
    throw new Error('Jam selesai harus setelah jam mulai pada hari yang sama.');
  }
  const validList = allowedRooms && allowedRooms.length > 0 ? allowedRooms : LAB_ROOMS;
  const trimmedLab = String(data.labName || '').trim();
  if (!trimmedLab || !validList.includes(trimmedLab)) {
    throw new Error('Pilih laboratorium dari daftar yang tersedia.');
  }
}

export function calendarKey(date: string, labName: string) {
  return `${date}_${encodeURIComponent(labName)}`;
}

export const TIME_OPTIONS = Array.from(
  { length: 96 },
  (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`
);
