import { DateField, TimeField, ChoiceField } from '@/components/BookingFields';
import { LAB_ROOMS, ROOM_UNAVAILABLE, roomUnavailable, todayWib, validateBooking } from '@/utils/booking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SessionStatusBadge } from '@/components/SessionStatusBadge';
import { AlertBanner, AppModal, Button, Card, EmptyState, Icon, Input, Screen } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { subscribeClasses } from '@/services/classService';
import { requestAndGetCurrentLocation } from '@/services/locationService';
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
import type { PracticumClass, PracticumSession } from '@/types';
import { getSessionStatusLabel } from '@/types';
import { DEFAULT_MAX_ACCURACY_METERS, DEFAULT_RADIUS_METERS } from '@/utils/locationValidation';

const filters = ['Semua', 'Belum Dibuka', 'Berlangsung', 'Selesai'] as const;

export default function AssistantSessionScreen() {
  const { user, isAssistant } = useAuth();
  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [allSessions, setAllSessions] = useState<PracticumSession[]>([]);
  const [availabilityReady, setAvailabilityReady] = useState(false);
  const [classes, setClasses] = useState<PracticumClass[]>([]);
  const [filter, setFilter] = useState<(typeof filters)[number]>('Semua');
  const [closingSessionId, setClosingSessionId] = useState<string | null>(null);
  const [deleteSessionItem, setDeleteSessionItem] = useState<PracticumSession | null>(null);

  // Create/Edit session modal state
  const [formModalVisible, setFormModalVisible] = useState(false);
  const [editingSession, setEditingSession] = useState<PracticumSession | null>(null);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [sessionDate, setSessionDate] = useState(todayWib());
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');

  // Lab location config fields (no hardcoded UNDIP coordinates!)
  const [labName, setLabName] = useState('');
  const [labLatText, setLabLatText] = useState('');
  const [labLonText, setLabLonText] = useState('');
  const [radiusText, setRadiusText] = useState(String(DEFAULT_RADIUS_METERS));
  const [maxAccText, setMaxAccText] = useState(String(DEFAULT_MAX_ACCURACY_METERS));

  const [locatingLab, setLocatingLab] = useState(false);
  const [pendingLabCoords, setPendingLabCoords] = useState<{ lat: number; lon: number; acc: number } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    if (!user || !isAssistant) return;
    const unsub = subscribeSessions((list) => setSessions(list), user.uid);
    return () => unsub();
  }, [user, isAssistant]);

  useEffect(() => {
    if (!user || !isAssistant) return;
    const unsub = subscribeClasses((list) => {
      setClasses(list);
      if (list.length) {
        setSelectedClassId((prev) => prev || list[0].id);
      }
    }, user.uid);
    return () => unsub();
  }, [user, isAssistant]);

  useEffect(() => {
    if (!user || !isAssistant) return;
    return subscribeSessions(list => { setAllSessions(list); setAvailabilityReady(true); }, undefined, () => { setAvailabilityReady(false); setModalError('Gagal memuat ketersediaan ruangan. Coba lagi.'); });
  }, [user, isAssistant]);

  const openCreateModal = () => {
    setEditingSession(null);
    setModalError('');
    setPendingLabCoords(null);
    setSessionDate(todayWib());
    setStartTime('');
    setEndTime('');
    setLabName('');
    setLabLatText('');
    setLabLonText('');
    setRadiusText(String(DEFAULT_RADIUS_METERS));
    setMaxAccText(String(DEFAULT_MAX_ACCURACY_METERS));
    setFormModalVisible(true);
  };

  const openEditModal = (session: PracticumSession) => {
    setEditingSession(session);
    setModalError('');
    setPendingLabCoords(null);
    setSelectedClassId(session.classId);
    setSessionDate(session.date);
    setStartTime(session.startTime);
    setEndTime(session.endTime);
    setLabName(session.labName || '');
    setLabLatText(typeof session.labLatitude === 'number' ? String(session.labLatitude) : '');
    setLabLonText(typeof session.labLongitude === 'number' ? String(session.labLongitude) : '');
    setRadiusText(String(session.radiusMeters ?? DEFAULT_RADIUS_METERS));
    setMaxAccText(String(session.maxAccuracyMeters ?? DEFAULT_MAX_ACCURACY_METERS));
    setFormModalVisible(true);
  };

  const handleFetchAssistantLocation = async () => {
    setLocatingLab(true);
    setModalError('');
    setPendingLabCoords(null);
    try {
      const pos = await requestAndGetCurrentLocation();
      setPendingLabCoords({
        lat: Number(pos.latitude.toFixed(6)),
        lon: Number(pos.longitude.toFixed(6)),
        acc: Math.round(pos.accuracyMeters),
      });
    } catch (err: any) {
      setModalError(err?.message || 'Gagal mengambil lokasi perangkat Anda.');
    } finally {
      setLocatingLab(false);
    }
  };

  const confirmApplyLabCoords = () => {
    if (!pendingLabCoords) return;
    setLabLatText(String(pendingLabCoords.lat));
    setLabLonText(String(pendingLabCoords.lon));
    setPendingLabCoords(null);
  };

  const handleSaveSession = async () => {
    setModalError('');
    if (!sessionDate.trim() || !startTime.trim() || !endTime.trim()) {
      setModalError('Tanggal, waktu mulai, dan waktu selesai wajib diisi.');
      return;
    }

    try {
      validateBooking({ date: sessionDate, startTime, endTime, labName });
      if (!availabilityReady) throw new Error('Menunggu data ketersediaan ruangan.');
      if (roomUnavailable(allSessions, sessionDate, startTime, endTime, labName, editingSession?.id)) throw new Error(ROOM_UNAVAILABLE);
      if (!labLatText.trim() || !labLonText.trim()) throw new Error('Koordinat laboratorium wajib diisi.');
    } catch (error) { setModalError((error as Error).message); return; }
    const parsedLat = Number(labLatText.trim());
    const parsedLon = Number(labLonText.trim());
    const parsedRadius = Number(radiusText.trim() || DEFAULT_RADIUS_METERS);
    const parsedAcc = Number(maxAccText.trim() || DEFAULT_MAX_ACCURACY_METERS);

    setSubmitting(true);
    try {
      if (editingSession) {
        const isScheduled = getSessionStatusLabel(editingSession.status) === 'Belum Dibuka';
        await updateSession(editingSession.id, {
          date: sessionDate.trim(),
          startTime: startTime.trim(),
          endTime: endTime.trim(),
          ...(isScheduled
            ? {
                labName: labName.trim(),
                labLatitude: parsedLat,
                labLongitude: parsedLon,
                radiusMeters: parsedRadius,
                maxAccuracyMeters: parsedAcc,
              }
            : {}),
        });
      } else {
        const classObj = classes.find((c) => c.id === selectedClassId);
        if (!classObj) {
          setModalError('Pilih kelas praktikum terlebih dahulu.');
          setSubmitting(false);
          return;
        }
        await createSession({
          classId: classObj.id,
          className: classObj.name,
          practicumName: classObj.practicumName,
          assistantUid: user?.uid || '',
          assistantName: user?.displayName || 'Asisten',
          date: sessionDate.trim(),
          startTime: startTime.trim(),
          endTime: endTime.trim(),
          labName: labName.trim(),
          labLatitude: parsedLat,
          labLongitude: parsedLon,
          radiusMeters: parsedRadius,
          maxAccuracyMeters: parsedAcc,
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
    setErrorMessage('');
    try {
      await deleteSession(deleteSessionItem.id);
      setDeleteSessionItem(null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal menghapus sesi.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAssistant) {
    return (
      <Screen title="Kelola Sesi & Lokasi" subtitle="Kontrol sesi praktikum.">
        <EmptyState message="Kontrol sesi hanya tersedia untuk Asisten Praktikum." />
      </Screen>
    );
  }

  const filteredSessions = sessions.filter((s) => {
    if (filter === 'Semua') return true;
    return getSessionStatusLabel(s.status) === filter;
  });

  const labEditable = !editingSession || getSessionStatusLabel(editingSession.status) === 'Belum Dibuka';

  return (
    <Screen
      title="Kelola Sesi & Lokasi"
      subtitle="Atur titik laboratorium, radius presensi, dan kontrol buka/tutup sesi secara real-time."
    >
      <View style={ds.stats}>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{sessions.length}</Text>
          <Text style={ds.statLabel}>Total Sesi Anda</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>
            {sessions.filter((s) => s.status === 'open' || s.status === 'Berlangsung').length}
          </Text>
          <Text style={ds.statLabel}>Sesi Dibuka</Text>
        </View>
        <View style={[ds.stat, { justifyContent: 'center' }]}>
          <Button label="+ Buat Sesi & Lokasi" onPress={openCreateModal} />
        </View>
      </View>

      <View style={ds.filters}>
        {filters.map((item) => (
          <Pressable
            key={item}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === item }}
            onPress={() => {
              setFilter(item);
              setClosingSessionId(null);
            }}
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
          const isClosed = statusLabel === 'Selesai';
          const isScheduled = statusLabel === 'Belum Dibuka';

          return (
            <Card key={session.id}>
              <View style={ds.sessionHeader}>
                <View style={ds.iconButton}>
                  <Icon name="calendar-outline" color={academicTheme.primary} />
                </View>
                <View style={ds.grow}>
                  <Text style={ds.cardTitle}>{session.practicumName}</Text>
                  <Text style={ds.small}>{session.className}</Text>
                </View>
                <SessionStatusBadge status={statusLabel} />
              </View>

              <Text style={ds.small}>
                {session.date} • {session.startTime} - {session.endTime} WIB
              </Text>
              <Text style={ds.small}>
                📍 {session.labName || 'Lab belum diatur'} • Radius {session.radiusMeters ?? DEFAULT_RADIUS_METERS}m • Akurasi maks {session.maxAccuracyMeters ?? DEFAULT_MAX_ACCURACY_METERS}m
              </Text>

              {isScheduled ? (
                <Button label="Buka Sesi Presensi" onPress={() => handleOpenSession(session.id)} />
              ) : null}

              {isOpen &&
                (closingSessionId === session.id ? (
                  <View style={ds.notice}>
                    <Text style={ds.noticeText}>
                      Tutup sesi {session.practicumName}? Praktikan tidak dapat presensi lagi setelah sesi ditutup.
                    </Text>
                    <View style={ds.wrap}>
                      <Button label="Ya, Tutup Sesi" variant="danger" onPress={() => handleCloseSession(session.id)} />
                      <Button label="Batal" variant="secondary" onPress={() => setClosingSessionId(null)} />
                    </View>
                  </View>
                ) : (
                  <Button label="Tutup Sesi Presensi" variant="danger" onPress={() => setClosingSessionId(session.id)} />
                ))}

              {isClosed ? (
                <Text style={ds.small}>Sesi sudah ditutup permanen. Lokasi terkunci dan catatan tersimpan.</Text>
              ) : null}

              <View style={ds.wrap}>
                <Button label="Edit Jadwal/Lab" variant="secondary" disabled={!isScheduled} onPress={() => openEditModal(session)} />
                <Button
                  label="Lihat Rekap"
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/history', params: { id: session.id } })}
                />
                {isScheduled ? (
                  <Button label="Hapus" variant="danger" onPress={() => setDeleteSessionItem(session)} />
                ) : null}
              </View>
            </Card>
          );
        })
      ) : (
        <EmptyState message="Tidak ada sesi praktikum dengan status ini." />
      )}

      {/* Modal Buat / Edit Sesi & Lokasi Laboratorium */}
      <AppModal
        visible={formModalVisible}
        title={editingSession ? 'Edit Sesi & Lokasi Lab' : 'Buat Sesi Praktikum Baru'}
        onClose={() => setFormModalVisible(false)}
      >
        {!editingSession ? (
          <View style={ds.loginField}>
            <Text style={ds.loginLabel}>Pilih Kelas:</Text>
            {classes.length ? (
              classes.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => setSelectedClassId(c.id)}
                  style={[
                    ds.filter,
                    { marginBottom: 6 },
                    selectedClassId === c.id && ds.filterActive,
                  ]}
                >
                  <Text style={[ds.filterText, selectedClassId === c.id && ds.filterActiveText]}>
                    {c.practicumName} - {c.name}
                  </Text>
                </Pressable>
              ))
            ) : (
              <AlertBanner type="warning" message="Belum ada kelas. Buat kelas di menu Kelola Kelas terlebih dahulu." />
            )}
          </View>
        ) : null}

        <DateField label="Tanggal Sesi (WIB)" value={sessionDate} onChange={date => { setSessionDate(date); setStartTime(''); setEndTime(''); }} />
        <TimeField label="Waktu Mulai (WIB)" date={sessionDate} value={startTime} onChange={time => { setStartTime(time); setEndTime(''); }} />
        <TimeField label="Waktu Selesai (WIB)" date={sessionDate} value={endTime} after={startTime} disabled={!startTime} onChange={setEndTime} />

        <View style={ds.divider} />
        <Text style={ds.cardTitle}>Pengaturan Lokasi Laboratorium</Text>
        {!labEditable ? (
          <AlertBanner type="info" message="Lokasi dan radius terkunci karena sesi sudah pernah dibuka." />
        ) : null}

        <ChoiceField label="Laboratorium" value={labName} disabled={!labEditable || !availabilityReady} onChange={setLabName} onBlocked={setModalError} options={LAB_ROOMS.map(name => ({ value: name, unavailable: !!startTime && !!endTime && roomUnavailable(allSessions, sessionDate, startTime, endTime, name, editingSession?.id), reason: ROOM_UNAVAILABLE }))} />
        {labName && startTime && endTime && roomUnavailable(allSessions, sessionDate, startTime, endTime, labName, editingSession?.id) ? <AlertBanner type="error" message={ROOM_UNAVAILABLE} /> : null}

        {labEditable ? (
          <Button
            label="Gunakan Lokasi Saya sebagai Titik Laboratorium"
            variant="secondary"
            onPress={handleFetchAssistantLocation}
            loading={locatingLab}
            disabled={locatingLab}
          />
        ) : null}

        {pendingLabCoords ? (
          <View style={ds.notice}>
            <Text style={ds.noticeText}>
              Konfirmasi: Apakah lokasi saat ini ({pendingLabCoords.lat}, {pendingLabCoords.lon}, akurasi ±{pendingLabCoords.acc}m) benar-benar titik lokasi laboratorium praktikum?
            </Text>
            <View style={ds.wrap}>
              <Button label="Ya, Gunakan Koordinat Ini" onPress={confirmApplyLabCoords} />
              <Button label="Batal" variant="secondary" onPress={() => setPendingLabCoords(null)} />
            </View>
          </View>
        ) : null}

        <Input
          label="Latitude Laboratorium (-90 s/d 90)"
          value={labLatText}
          onChangeText={setLabLatText}
          placeholder="Isi manual atau gunakan lokasi saya"
          keyboardType="numeric"
          editable={labEditable}
        />
        <Input
          label="Longitude Laboratorium (-180 s/d 180)"
          value={labLonText}
          onChangeText={setLabLonText}
          placeholder="Isi manual atau gunakan lokasi saya"
          keyboardType="numeric"
          editable={labEditable}
        />
        <Input
          label="Radius Presensi (meter, default 100)"
          value={radiusText}
          onChangeText={setRadiusText}
          placeholder="100"
          keyboardType="numeric"
          editable={labEditable}
        />
        <Input
          label="Batas Akurasi Lokasi (meter, default 50)"
          value={maxAccText}
          onChangeText={setMaxAccText}
          placeholder="50"
          keyboardType="numeric"
          editable={labEditable}
        />

        {modalError ? <AlertBanner type="error" message={modalError} /> : null}

        <Button
          label={editingSession ? 'Simpan Perubahan' : 'Simpan Sesi Praktikum'}
          onPress={handleSaveSession}
          loading={submitting}
          disabled={submitting || !availabilityReady || (!editingSession && !classes.length)}
        />
      </AppModal>

      <AppModal
        visible={!!deleteSessionItem}
        title="Hapus Sesi Praktikum?"
        onClose={() => setDeleteSessionItem(null)}
      >
        <Text style={ds.subtitle}>
          Yakin ingin menghapus sesi {deleteSessionItem?.practicumName} ({deleteSessionItem?.className})?
        </Text>
        <Button label="Ya, Hapus Sesi" variant="danger" onPress={handleDeleteSession} loading={submitting} />
      </AppModal>
    </Screen>
  );
}
