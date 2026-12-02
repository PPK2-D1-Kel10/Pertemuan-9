import { doc, getDocs, query, where, runTransaction, type DocumentData, type DocumentReference } from 'firebase/firestore';
import { db } from '@/config/firebase';
import { getP8Collection } from '@/services/firestorePaths';
import { calendarKey, overlaps, ROOM_UNAVAILABLE, validateBooking, type Booking } from '@/utils/booking';

// One room/day document serializes competing reservations, including simultaneous creates.
export async function saveBookedSession(ref: DocumentReference, changes: DocumentData, editing: boolean) {
  const date = changes.date as string;
  const existing = await getDocs(query(getP8Collection('sessions'), where('date', '==', date)));
  const legacy = existing.docs.map(d => ({ ...d.data(), id: d.id }) as Booking);
  await runTransaction(db, async tx => {
    const old = await tx.get(ref);
    if (editing && !old.exists()) throw new Error('Sesi praktikum tidak ditemukan.');
    if (old.exists() && old.data().status !== 'scheduled') throw new Error('Jadwal sesi yang sudah dibuka atau selesai tidak dapat diubah.');
    const data = { ...(old.data() || {}), ...changes };
    const booking = { ...data, id: ref.id } as Booking;
    validateBooking(booking);
    const key = calendarKey(booking.date, booking.labName!);
    const targetRef = doc(db, 'pertemuan8Data/app/roomBookings', key);
    const target = await tx.get(targetRef);
    const previousKey = old.exists() && old.data().bookingKey as string | undefined;
    const previousRef = previousKey && previousKey !== key ? doc(db, 'pertemuan8Data/app/roomBookings', previousKey) : null;
    const previous = previousRef ? await tx.get(previousRef) : null;
    const reservations: Record<string, Booking> = target.data()?.reservations || {};
    const conflicts = [...legacy.filter(b => !existing.docs.find(d => d.id === b.id)?.data().bookingKey), ...Object.values(reservations)];
    if (conflicts.some(b => b.id !== ref.id && b.date === booking.date && b.labName === booking.labName && overlaps(b, booking))) throw new Error(ROOM_UNAVAILABLE);
    reservations[ref.id] = { id: ref.id, date: booking.date, labName: booking.labName!, startTime: booking.startTime, endTime: booking.endTime };
    if (previousRef && previous) {
      const entries = { ...(previous.data()?.reservations || {}) }; delete entries[ref.id];
      tx.set(previousRef, { reservations: entries, changedSessionId: ref.id });
    }
    tx.set(targetRef, { reservations, changedSessionId: ref.id });
    tx.set(ref, { ...data, bookingKey: key });
  });
}

export async function deleteBookedSession(ref: DocumentReference) {
  await runTransaction(db, async tx => {
    const session = await tx.get(ref);
    if (!session.exists()) return;
    if (session.data().status !== 'scheduled') throw new Error('Hanya sesi yang belum dibuka dapat dihapus.');
    const key = session.data().bookingKey;
    const calendarRef = key ? doc(db, 'pertemuan8Data/app/roomBookings', key) : null;
    const calendar = calendarRef ? await tx.get(calendarRef) : null;
    if (calendarRef && calendar) {
      const entries = { ...(calendar.data()?.reservations || {}) }; delete entries[ref.id];
      tx.set(calendarRef, { reservations: entries, changedSessionId: ref.id });
    }
    tx.delete(ref);
  });
}
