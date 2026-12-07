import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { DateField, TimeField } from '@/components/BookingFields';
import { SessionStatusBadge } from '@/components/SessionStatusBadge';
import { AlertBanner, AppModal, Button, Card, EmptyState, Icon, Input, Screen } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { subscribeLaboratories, subscribeMyLabMemberships } from '@/services/labService';
import {
  closeSession,
  createSession,
  deleteSession,
  openSession,
  subscribeSessions,
  updateSession,
} from '@/services/sessionService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { LabMembership, Laboratory, PracticumSession } from '@/types';
import { getSessionStatusLabel } from '@/types';
import { ROOM_UNAVAILABLE, roomUnavailable, todayWib, validateBooking } from '@/utils/booking';
import { formatRupiah } from '@/utils/latenessAndFine';

const filters = ['Semua', 'Belum Dibuka', 'Berlangsung', 'Selesai'] as const;

export default function AssistantSessionScreen() {
  const { user, profile, isAslab, isAsprak } = useAuth();
  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [allSessions, setAllSessions] = useState<PracticumSession[]>([]);
  const [availabilityReady, setAvailabilityReady] = useState(false);
  const [labs, setLabs] = useState<Laboratory[]>([]);
  const [memberships, setMemberships] = useState<LabMembership[]>([]);
  const [filter, setFilter] = useState<(typeof filters)[number]>('Semua');
  const [closingSessionId, setClosingSessionId] = useState<string | null>(null);
  const [deleteSessionItem, setDeleteSessionItem] = useState<PracticumSession | null>(null);

  // Create/Edit session modal (terintegrasi dengan validasi room booking)
  const [formModalVisible, setFormModalVisible] = useState(false);
  const [editingSession, setEditingSession] = useState<PracticumSession | null>(null);
  const [selectedLabId, setSelectedLabId] = useState('');
  const [practicumName, setPracticumName] = useState('');
  const [sessionDate, setSessionDate] = useState(todayWib());
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [creatingDemo, setCreatingDemo] = useState(false);
  const [demoNotice, setDemoNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    if (!user || (!isAsprak && !isAslab)) return;
    const u1 = subscribeSessions(setSessions, isAsprak ? user.uid : undefined);
    const u2 = subscribeLaboratories(setLabs, isAslab ? user.uid : undefined);
    const u3 = isAsprak ? subscribeMyLabMemberships(user.uid, setMemberships) : () => {};
    const u4 = subscribeSessions(
      (list) => {
        setAllSessions(list);
        setAvailabilityReady(true);
      },
      undefined,
      () => {
        setAvailabilityReady(false);
        setModalError('Gagal memuat ketersediaan ruangan. Coba lagi.');
      }
    );
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [user, isAsprak, isAslab]);

  const assignedLabIdSet = useMemo(
    () =>
      new Set(
        memberships.filter((m) => m.role === 'asprak' && m.status === 'active').map((m) => m.labId)
      ),
    [memberships]
  );

  const allowedLabs = useMemo(() => {
    if (isAslab) return labs;
    return labs.filter((l) => assignedLabIdSet.has(l.id));
  }, [isAslab, labs, assignedLabIdSet]);

  const scopedSessions = useMemo(() => {
    if (isAslab) return sessions;
    const byId = new Map<string, PracticumSession>();
    for (const s of sessions) byId.set(s.id, s);
    for (const s of allSessions) {
      if (s.labId && assignedLabIdSet.has(s.labId)) {
        byId.set(s.id, s);
      }
    }
    return Array.from(byId.values()).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [isAslab, sessions, allSessions, assignedLabIdSet]);

  const selectedLab = allowedLabs.find((l) => l.id === selectedLabId) || allowedLabs[0] || null;
  const activeLabName = editingSession ? editingSession.labName || selectedLab?.name || '' : selectedLab?.name || '';

  if (!isAsprak && !isAslab) {
    return (
      <Screen title="Kelola Sesi Praktikum" subtitle="Kontrol sesi praktikum.">
        <EmptyState message="Kontrol sesi hanya tersedia untuk Asprak dan Aslab." />
      </Screen>
    );
  }

  const openCreateModal = () => {
    setEditingSession(null);
    setModalError('');
    setSelectedLabId(allowedLabs[0]?.id || '');
    setPracticumName('');
    setSessionDate(todayWib());
    setStartTime('');
    setEndTime('');
    setFormModalVisible(true);
  };

  const openEditModal = (session: PracticumSession) => {
    setEditingSession(session);
    setModalError('');
    setSelectedLabId(session.labId || '');
    setPracticumName(session.practicumName);
    setSessionDate(session.date);
    setStartTime(session.startTime);
    setEndTime(session.endTime);
    setFormModalVisible(true);
  };

  const isSelectedRoomBooked =
    Boolean(activeLabName && sessionDate && startTime && endTime) &&
    roomUnavailable(allSessions, sessionDate, startTime, endTime, activeLabName, editingSession?.id);

  const handleSaveSession = async () => {
    setModalError('');
    if (!practicumName.trim() || !sessionDate.trim() || !startTime.trim() || !endTime.trim()) {
      setModalError('Nama sesi praktikum, tanggal, waktu mulai, dan waktu selesai wajib diisi.');
      return;
    }

    const allowedRoomNames = allowedLabs.map((l) => l.name);
    if (editingSession?.labName && !allowedRoomNames.includes(editingSession.labName)) {
      allowedRoomNames.push(editingSession.labName);
    }

    try {
      validateBooking(
        { date: sessionDate.trim(), startTime: startTime.trim(), endTime: endTime.trim(), labName: activeLabName },
        Date.now(),
        allowedRoomNames
      );
      if (!availabilityReady) {
        throw new Error('Menunggu data ketersediaan ruangan.');
      }
      if (
        roomUnavailable(
          allSessions,
          sessionDate.trim(),
          startTime.trim(),
          endTime.trim(),
          activeLabName,
          editingSession?.id
        )
      ) {
        throw new Error(ROOM_UNAVAILABLE);
      }
    } catch (error: any) {
      setModalError(error?.message || 'Jadwal ruangan tidak valid.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingSession) {
        await updateSession(editingSession.id, {
          practicumName: practicumName.trim(),
          date: sessionDate.trim(),
          startTime: startTime.trim(),
          endTime: endTime.trim(),
        });
      } else {
        if (!selectedLab) {
          setModalError('Belum ada laboratorium yang ditugaskan kepada Anda.');
          setSubmitting(false);
          return;
        }
        await createSession({
          classId: selectedLab.id,
          className: selectedLab.name,
          practicumName: practicumName.trim(),
          courseId: selectedLab.courseId,
          labId: selectedLab.id,
          assistantUid: user?.uid || '',
          assistantName: profile?.name || 'Asprak',
          date: sessionDate.trim(),
          startTime: startTime.trim(),
          endTime: endTime.trim(),
        });
      }
      setFormModalVisible(false);
    } catch (err: any) {
      setModalError(err?.message || 'Gagal menyimpan sesi praktikum.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenSession = async (sessionId: string) => {
    setErrorMessage('');
    try {
      await openSession(sessionId);
      setClosingSessionId(null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal membuka sesi.');
    }
  };

  const handleCloseSession = async (sessionId: string) => {
    setErrorMessage('');
    try {
      await closeSession(sessionId);
      setClosingSessionId(null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal menutup sesi.');
    }
  };

  const handleDeleteSession = async () => {
    if (!deleteSessionItem) return;
    setSubmitting(true);
    try {
      await deleteSession(deleteSessionItem.id);
      setDeleteSessionItem(null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal menghapus sesi.');
    } finally {
      setSubmitting(false);
    }
  };

  const demoLab = allowedLabs.find((l) => l.id === 'lab_demo_anywhere' || l.isDemo === true || l.labType === 'demo') || null;

  const handleQuickStartDemoSession = async () => {
    if (!user || !demoLab || creatingDemo) return;
    setCreatingDemo(true);
    setDemoNotice(null);
    try {
      const now = new Date();
      const dateWib = todayWib();
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(now);
      const h = Number(parts.find((p) => p.type === 'hour')?.value || '8');
      const m = Number(parts.find((p) => p.type === 'minute')?.value || '0');
      // Cari slot 30 menit bebas bentrok mulai dari menit sekarang + 1 WIB
      const fmt = (mins: number) =>
        `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
      let startMin = Math.min(23 * 60 + 25, h * 60 + m + 1);
      let endMin = Math.min(23 * 60 + 55, startMin + 25);
      let foundFreeSlot = false;
      for (let candStart = startMin; candStart <= 23 * 60 + 25; candStart += 15) {
        const candEnd = Math.min(23 * 60 + 55, candStart + 25);
        if (candEnd > candStart && !roomUnavailable(allSessions, dateWib, fmt(candStart), fmt(candEnd), demoLab.name)) {
          startMin = candStart;
          endMin = candEnd;
          foundFreeSlot = true;
          break;
        }
      }
      if (!foundFreeSlot) {
        throw new Error('Tidak ada slot WIB kosong tersisa hari ini di Lab Demo. Tutup salah satu sesi demo lama terlebih dahulu.');
      }
      const newId = await createSession({
        classId: demoLab.id,
        className: demoLab.name,
        practicumName: `Sesi Demo Anywhere (${fmt(startMin)} WIB)`,
        courseId: demoLab.courseId,
        labId: demoLab.id,
        assistantUid: user.uid,
        assistantName: profile?.name || 'Asprak Demo',
        date: dateWib,
        startTime: fmt(startMin),
        endTime: fmt(endMin),
      });
      await openSession(newId);
      setDemoNotice({
        type: 'success',
        message: `Sesi Demo Anywhere (${dateWib} ${fmt(startMin)}-${fmt(endMin)} WIB) berhasil dibuat, dibuka, dan notifikasi dikirim ke Praktikan.`,
      });
    } catch (err: any) {
      setDemoNotice({
        type: 'error',
        message: err?.message || 'Gagal membuat sesi demo cepat. Gunakan tombol + Buat Sesi Baru.',
      });
    } finally {
      setCreatingDemo(false);
    }
  };

  const filteredSessions = scopedSessions.filter((s) => {
    if (filter === 'Semua') return true;
    return getSessionStatusLabel(s.status) === filter;
  });

  return (
    <Screen
      title="Pengelolaan Sesi Praktikum"
      subtitle="Buka/tutup sesi dan booking jadwal ruangan pada laboratorium tugas Anda. Konfigurasi lokasi & denda dikelola oleh Aslab."
    >
      {demoLab ? (
        <Card>
          <Text style={ds.cardTitle}>MODE DEMO — {demoLab.name}</Text>
          <Text style={ds.small}>
            Buat dan buka sesi simulasi bebas lokasi dengan jadwal aktual WIB sekarang (otomatis mengirim notifikasi ke Praktikan demo).
          </Text>
          {demoNotice ? <AlertBanner type={demoNotice.type} message={demoNotice.message} /> : null}
          <Button
            label="Buat & Buka Sesi Demo Sekarang (WIB)"
            onPress={handleQuickStartDemoSession}
            loading={creatingDemo}
            disabled={creatingDemo}
          />
        </Card>
      ) : null}

      <View style={ds.stats}>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{allowedLabs.length}</Text>
          <Text style={ds.statLabel}>Lab Ditugaskan</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>
            {scopedSessions.filter((s) => getSessionStatusLabel(s.status) === 'Berlangsung').length}
          </Text>
          <Text style={ds.statLabel}>Sesi Dibuka</Text>
        </View>
        <View style={[ds.stat, { justifyContent: 'center' }]}>
          <Button label="+ Buat Sesi Baru" onPress={openCreateModal} disabled={allowedLabs.length === 0} />
        </View>
      </View>

      {allowedLabs.length === 0 ? (
        <AlertBanner
          type="warning"
          message="Anda belum ditugaskan ke laboratorium mana pun oleh Aslab. Hubungi Aslab untuk penugasan laboratorium."
        />
      ) : null}

      <View style={ds.filters}>
        {filters.map((item) => (
          <Pressable
            key={item}
            onPress={() => setFilter(item)}
            style={[ds.filter, filter === item && ds.filterActive]}
          >
            <Text style={[ds.filterText, filter === item && ds.filterActiveText]}>{item}</Text>
          </Pressable>
        ))}
      </View>

      {errorMessage ? <AlertBanner type="error" message={errorMessage} /> : null}

      {filteredSessions.length ? (
        filteredSessions.map((session) => {
          const statusLabel = getSessionStatusLabel(session.status);
          const isOpen = statusLabel === 'Berlangsung';
          const isScheduled = statusLabel === 'Belum Dibuka';

          return (
            <Card key={session.id}>
              <View style={ds.sessionHeader}>
                <View style={ds.iconButton}>
                  <Icon name="calendar-outline" color={academicTheme.primary} />
                </View>
                <View style={ds.grow}>
                  <Text style={ds.cardTitle}>{session.practicumName}</Text>
                  <Text style={ds.small}>{session.labName || session.className}</Text>
                </View>
                <SessionStatusBadge status={statusLabel} />
              </View>

              <Text style={ds.small}>
                Jadwal: {session.date} • {session.startTime} - {session.endTime} WIB
              </Text>
              <Text style={ds.small}>
                Kebijakan Lab: Radius {session.radiusMeters ?? 100} m • Grace {session.gracePeriodMinutes ?? 10} mnt • Denda {formatRupiah(session.lateFineAmount ?? 5000)}
                {session.policySnapshot ? ' (Terkunci Snapshot)' : ''}
              </Text>

              <View style={ds.wrap}>
                {isScheduled ? (
                  <>
                    <Button label="Buka Sesi" onPress={() => handleOpenSession(session.id)} />
                    <Button label="Edit Jadwal" variant="secondary" onPress={() => openEditModal(session)} />
                    <Button label="Hapus" variant="danger" onPress={() => setDeleteSessionItem(session)} />
                  </>
                ) : null}

                {isOpen ? (
                  closingSessionId === session.id ? (
                    <>
                      <Button label="Konfirmasi Tutup Sesi" variant="danger" onPress={() => handleCloseSession(session.id)} />
                      <Button label="Batal" variant="secondary" onPress={() => setClosingSessionId(null)} />
                    </>
                  ) : (
                    <Button label="Tutup Sesi" variant="danger" onPress={() => setClosingSessionId(session.id)} />
                  )
                ) : null}

                <Button
                  label="Rekap Presensi"
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/history', params: { id: session.id } })}
                />
              </View>
            </Card>
          );
        })
      ) : (
        <EmptyState message="Tidak ada sesi praktikum pada filter ini." />
      )}

      {/* Modal Buat / Edit Jadwal Sesi dengan Validasi Booking Ruangan */}
      <AppModal
        visible={formModalVisible}
        title={editingSession ? 'Edit Jadwal Sesi' : 'Buat Sesi Praktikum'}
        onClose={() => setFormModalVisible(false)}
      >
        {modalError ? <AlertBanner type="error" message={modalError} /> : null}

        {!editingSession ? (
          <View style={{ gap: 6 }}>
            <Text style={ds.loginLabel}>Pilih Laboratorium Tugas:</Text>
            <View style={ds.filters}>
              {allowedLabs.map((l) => {
                const unavailable =
                  Boolean(sessionDate && startTime && endTime) &&
                  roomUnavailable(allSessions, sessionDate, startTime, endTime, l.name);
                return (
                  <Pressable
                    key={l.id}
                    onPress={() => {
                      if (unavailable) {
                        setModalError(ROOM_UNAVAILABLE);
                        return;
                      }
                      setSelectedLabId(l.id);
                    }}
                    style={[
                      ds.filter,
                      selectedLab?.id === l.id && ds.filterActive,
                      unavailable && { opacity: 0.45 },
                    ]}
                  >
                    <Text style={[ds.filterText, selectedLab?.id === l.id && ds.filterActiveText]}>
                      {l.labCode} — {l.name}
                      {unavailable ? ' (Terpakai)' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {selectedLab ? (
          <AlertBanner
            type="info"
            message={`Kebijakan Lab (${selectedLab.name}): Radius ${selectedLab.radiusMeters} m, Grace ${selectedLab.gracePeriodMinutes} mnt, Denda ${formatRupiah(selectedLab.lateFineAmount)}. Hanya Aslab yang dapat mengubah kebijakan laboratorium.`}
          />
        ) : null}

        <Input
          label="Nama Modul / Sesi Praktikum"
          placeholder="Contoh: Modul 4 — Integrasi Payment"
          value={practicumName}
          onChangeText={setPracticumName}
        />

        <DateField
          label="Tanggal Sesi (WIB)"
          value={sessionDate}
          onChange={(date) => {
            setSessionDate(date);
            setStartTime('');
            setEndTime('');
          }}
        />
        <TimeField
          label="Waktu Mulai Terjadwal (WIB)"
          date={sessionDate}
          value={startTime}
          onChange={(time) => {
            setStartTime(time);
            setEndTime('');
          }}
        />
        <TimeField
          label="Waktu Selesai (WIB)"
          date={sessionDate}
          value={endTime}
          after={startTime}
          disabled={!startTime}
          onChange={setEndTime}
        />

        {isSelectedRoomBooked ? <AlertBanner type="error" message={ROOM_UNAVAILABLE} /> : null}

        <Button
          label={editingSession ? 'Simpan Perubahan Jadwal' : 'Buat Sesi (Status Terjadwal)'}
          onPress={handleSaveSession}
          loading={submitting}
          disabled={submitting || !availabilityReady || isSelectedRoomBooked || (!editingSession && !allowedLabs.length)}
        />
      </AppModal>

      <AppModal
        visible={!!deleteSessionItem}
        title="Hapus Sesi Praktikum?"
        onClose={() => setDeleteSessionItem(null)}
      >
        <Text style={ds.subtitle}>
          Hapus sesi &quot;{deleteSessionItem?.practicumName}&quot;? Hanya sesi terjadwal tanpa presensi dan izin yang dapat dihapus.
        </Text>
        <Button label="Ya, Hapus Sesi" variant="danger" onPress={handleDeleteSession} loading={submitting} />
      </AppModal>
    </Screen>
  );
}
