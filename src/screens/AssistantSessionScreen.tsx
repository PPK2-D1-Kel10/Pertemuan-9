import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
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
import { formatRupiah } from '@/utils/latenessAndFine';

const filters = ['Semua', 'Belum Dibuka', 'Berlangsung', 'Selesai'] as const;

export default function AssistantSessionScreen() {
  const { user, profile, isAslab, isAsprak } = useAuth();
  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [labs, setLabs] = useState<Laboratory[]>([]);
  const [memberships, setMemberships] = useState<LabMembership[]>([]);
  const [filter, setFilter] = useState<(typeof filters)[number]>('Semua');
  const [closingSessionId, setClosingSessionId] = useState<string | null>(null);
  const [deleteSessionItem, setDeleteSessionItem] = useState<PracticumSession | null>(null);

  // Create/Edit session modal
  const [formModalVisible, setFormModalVisible] = useState(false);
  const [editingSession, setEditingSession] = useState<PracticumSession | null>(null);
  const [selectedLabId, setSelectedLabId] = useState('');
  const [practicumName, setPracticumName] = useState('');
  const [sessionDate, setSessionDate] = useState('2026-12-01');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('10:00');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    if (!user || (!isAsprak && !isAslab)) return;
    const u1 = subscribeSessions(setSessions, isAsprak ? user.uid : undefined);
    const u2 = subscribeLaboratories(setLabs, isAslab ? user.uid : undefined);
    const u3 = isAsprak ? subscribeMyLabMemberships(user.uid, setMemberships) : () => {};
    return () => {
      u1();
      u2();
      u3();
    };
  }, [user, isAsprak, isAslab]);

  const allowedLabs = useMemo(() => {
    if (isAslab) return labs;
    const assignedLabIds = new Set(
      memberships.filter((m) => m.role === 'asprak' && m.status === 'active').map((m) => m.labId)
    );
    return labs.filter((l) => assignedLabIds.has(l.id));
  }, [isAslab, labs, memberships]);

  const selectedLab = allowedLabs.find((l) => l.id === selectedLabId) || allowedLabs[0] || null;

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
    setSessionDate('2026-12-01');
    setStartTime('08:00');
    setEndTime('10:00');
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

  const handleSaveSession = async () => {
    setModalError('');
    if (!practicumName.trim() || !sessionDate.trim() || !startTime.trim() || !endTime.trim()) {
      setModalError('Nama sesi praktikum, tanggal, waktu mulai, dan waktu selesai wajib diisi.');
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

  const filteredSessions = sessions.filter((s) => {
    if (filter === 'Semua') return true;
    return getSessionStatusLabel(s.status) === filter;
  });

  return (
    <Screen
      title="Pengelolaan Sesi Praktikum"
      subtitle="Buka/tutup sesi dan pantau presensi pada laboratorium tugas Anda. Konfigurasi lokasi & denda dikelola oleh Aslab."
    >
      <View style={ds.stats}>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{allowedLabs.length}</Text>
          <Text style={ds.statLabel}>Lab Ditugaskan</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>
            {sessions.filter((s) => getSessionStatusLabel(s.status) === 'Berlangsung').length}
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

      {/* Modal Buat / Edit Jadwal Sesi (Asprak tidak dapat mengubah lokasi/denda lab) */}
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
              {allowedLabs.map((l) => (
                <Pressable
                  key={l.id}
                  onPress={() => setSelectedLabId(l.id)}
                  style={[ds.filter, (selectedLab?.id === l.id) && ds.filterActive]}
                >
                  <Text style={[ds.filterText, (selectedLab?.id === l.id) && ds.filterActiveText]}>
                    {l.labCode} — {l.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {selectedLab ? (
          <AlertBanner
            type="info"
            message={`Kebijakan Lab (${selectedLab.name}): Radius ${selectedLab.radiusMeters} m, Grace ${selectedLab.gracePeriodMinutes} mnt, Denda ${formatRupiah(selectedLab.lateFineAmount)}. Hanya Aslab yang dapat mengubah kebijakan laboratorium.`}
          />
        ) : null}

        <Input label="Nama Modul / Sesi Praktikum" placeholder="Contoh: Modul 4 — Integrasi Payment" value={practicumName} onChangeText={setPracticumName} />
        <Input label="Tanggal (YYYY-MM-DD, WIB)" value={sessionDate} onChangeText={setSessionDate} />
        <Input label="Waktu Mulai Terjadwal (HH:mm, WIB)" value={startTime} onChangeText={setStartTime} />
        <Input label="Waktu Selesai (HH:mm, WIB)" value={endTime} onChangeText={setEndTime} />

        <Button
          label={editingSession ? 'Simpan Perubahan Jadwal' : 'Buat Sesi (Status Terjadwal)'}
          onPress={handleSaveSession}
          loading={submitting}
          disabled={submitting}
        />
      </AppModal>

      <AppModal
        visible={!!deleteSessionItem}
        title="Hapus Sesi Praktikum?"
        onClose={() => setDeleteSessionItem(null)}
      >
        <Text style={ds.subtitle}>
          Hapus sesi &quot;{deleteSessionItem?.practicumName}&quot;? Hanya sesi terjadwal tanpa presensi yang dapat dihapus.
        </Text>
        <Button label="Ya, Hapus Sesi" variant="danger" onPress={handleDeleteSession} loading={submitting} />
      </AppModal>
    </Screen>
  );
}
