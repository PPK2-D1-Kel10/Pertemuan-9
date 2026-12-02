import {
  getDoc,
  getDocs,
  query,
  where,
  runTransaction,
  type DocumentData,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import { getP9Collection, getP9Doc } from '@/services/firestorePaths';
import {
  calendarKey,
  overlaps,
  ROOM_UNAVAILABLE,
  validateBooking,
  type Booking,
} from '@/utils/booking';

// Satu dokumen roomBookings per ruangan/hari pada namespace /pertemuan9Data/app
// menserialisasi reservasi agar jadwal bentrok (termasuk request bersamaan) ditolak secara atomik.
export async function saveBookedSession(
  ref: DocumentReference,
  changes: DocumentData,
  editing: boolean,
  allowedRooms?: readonly string[]
) {
  const date = changes.date as string;
  const existing = await getDocs(query(getP9Collection('sessions'), where('date', '==', date)));
  const legacy = existing.docs.map((d) => ({ ...d.data(), id: d.id }) as Booking);

  let attemptedTargetKey: string | null = null;
  let attemptedBooking: Booking | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const old = await tx.get(ref);
      if (editing && !old.exists()) throw new Error('Sesi praktikum tidak ditemukan.');
      if (old.exists() && old.data().status !== 'scheduled') {
        throw new Error('Jadwal sesi yang sudah dibuka atau selesai tidak dapat diubah.');
      }
      const data = { ...(old.data() || {}), ...changes };
      const booking = { ...data, id: ref.id } as Booking;
      validateBooking(booking, Date.now(), allowedRooms);

      const key = calendarKey(booking.date, booking.labName!);
      attemptedTargetKey = key;
      attemptedBooking = booking;
      const targetRef = getP9Doc('roomBookings', key);
      const target = await tx.get(targetRef);

      const previousKey = old.exists() ? (old.data().bookingKey as string | undefined) : undefined;
      const previousRef =
        previousKey && previousKey !== key ? getP9Doc('roomBookings', previousKey) : null;
      const previous = previousRef ? await tx.get(previousRef) : null;

      const reservations: Record<string, Booking> = target.data()?.reservations || {};
      const conflicts = [
        ...legacy.filter((b) => !existing.docs.find((d) => d.id === b.id)?.data().bookingKey),
        ...Object.values(reservations),
      ];
      if (
        conflicts.some(
          (b) =>
            b.id !== ref.id &&
            b.date === booking.date &&
            b.labName === booking.labName &&
            overlaps(b, booking)
        )
      ) {
        throw new Error(ROOM_UNAVAILABLE);
      }

      reservations[ref.id] = {
        id: ref.id,
        date: booking.date,
        labName: booking.labName!,
        startTime: booking.startTime,
        endTime: booking.endTime,
      };

      if (previousRef && previous) {
        const entries = { ...(previous.data()?.reservations || {}) };
        delete entries[ref.id];
        tx.set(previousRef, { reservations: entries, changedSessionId: ref.id });
      }
      tx.set(targetRef, { reservations, changedSessionId: ref.id });
      tx.set(ref, { ...data, bookingKey: key });
    });
  } catch (err: any) {
    // Jika terjadi contention bersamaan di level transaksi Firestore, cek apakah slot baru saja diambil
    if (
      attemptedTargetKey &&
      attemptedBooking &&
      err?.message !== ROOM_UNAVAILABLE &&
      (err?.code === 'aborted' || err?.code === 'permission-denied')
    ) {
      const latestSnap = await getDoc(getP9Doc('roomBookings', attemptedTargetKey)).catch(() => null);
      const latestReservations: Record<string, Booking> = latestSnap?.data()?.reservations || {};
      const bookingCheck = attemptedBooking as Booking;
      const wonByOther = Object.values(latestReservations).some(
        (b) =>
          b.id !== ref.id &&
          b.date === bookingCheck.date &&
          b.labName === bookingCheck.labName &&
          overlaps(b, bookingCheck)
      );
      if (wonByOther) {
        throw new Error(ROOM_UNAVAILABLE);
      }
    }
    throw err;
  }
}

export async function deleteBookedSession(ref: DocumentReference) {
  await runTransaction(db, async (tx) => {
    const session = await tx.get(ref);
    if (!session.exists()) return;
    if (session.data().status !== 'scheduled') {
      throw new Error('Hanya sesi yang belum dibuka dapat dihapus.');
    }
    const key = session.data().bookingKey as string | undefined;
    const calendarRef = key ? getP9Doc('roomBookings', key) : null;
    const calendar = calendarRef ? await tx.get(calendarRef) : null;
    if (calendarRef && calendar) {
      const entries = { ...(calendar.data()?.reservations || {}) };
      delete entries[ref.id];
      tx.set(calendarRef, { reservations: entries, changedSessionId: ref.id });
    }
    tx.delete(ref);
  });
}
