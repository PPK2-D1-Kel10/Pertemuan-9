import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { LocationRadiusView } from '@/components/LocationRadiusView';
import { SessionStatusBadge } from '@/components/SessionStatusBadge';
import { AlertBanner, Button, Card, EmptyState, Icon, LoadingState, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { recordAttendanceWithLocation, subscribeSessionAttendance } from '@/services/attendanceService';
import { subscribeStudentLeaveRequests } from '@/services/leaveService';
import {
  checkForegroundLocationPermission,
  requestAndGetCurrentLocation,
  type DeviceLocationReading,
  type LocationPermissionState,
} from '@/services/locationService';
import { subscribeSessionDetail } from '@/services/sessionService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { AttendanceRecord, PracticumSession } from '@/types';
import { getSessionStatusLabel } from '@/types';
import { formatAttendanceTime } from '@/utils/attendanceValidation';
import { formatRupiah } from '@/utils/latenessAndFine';
import {
  DEFAULT_MAX_ACCURACY_METERS,
  DEFAULT_RADIUS_METERS,
  validateLocationForAttendance,
} from '@/utils/locationValidation';

export default function LocationAttendanceScreen() {
  const { sessionId: rawSessionId } = useLocalSearchParams<{ sessionId?: string | string[] }>();
  const sessionId = Array.isArray(rawSessionId) ? rawSessionId[0] : rawSessionId || '';

  const { user, isPraktikan } = useAuth();
  const [session, setSession] = useState<PracticumSession | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [myLeaveApproved, setMyLeaveApproved] = useState(false);

  const [permissionStatus, setPermissionStatus] = useState<LocationPermissionState>('unknown');
  const [reading, setReading] = useState<DeviceLocationReading | null>(null);
  const [checkingLocation, setCheckingLocation] = useState(false);
  const [locationError, setLocationError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');
  const [createdBillId, setCreatedBillId] = useState<string | null>(null);

  useEffect(() => {
    void checkForegroundLocationPermission().then(setPermissionStatus);
  }, []);

  useEffect(() => {
    if (!user || !sessionId) return;
    const unsub = subscribeSessionDetail(
      sessionId,
      (liveSession) => {
        setSession(liveSession);
        setLoadingSession(false);
      },
      () => setLoadingSession(false)
    );
    return () => unsub();
  }, [user, sessionId]);

  useEffect(() => {
    if (!user || !sessionId) return;
    const unsub = subscribeSessionAttendance(sessionId, setAttendanceRecords);
    return () => unsub();
  }, [user, sessionId]);

  useEffect(() => {
    if (!user || !sessionId) return;
    const unsub = subscribeStudentLeaveRequests(user.uid, (leaves) => {
      const match = leaves.find((l) => l.sessionId === sessionId && l.status === 'approved');
      setMyLeaveApproved(Boolean(match));
    });
    return () => unsub();
  }, [user, sessionId]);

  const handleCheckLocation = async () => {
    setCheckingLocation(true);
    setLocationError('');
    setSubmitError('');
    try {
      const loc = await requestAndGetCurrentLocation();
      setReading(loc);
      setPermissionStatus(loc.permissionStatus);
    } catch (err: any) {
      if (err?.code === 'permission_denied') {
        setPermissionStatus('denied');
      }
      setLocationError(
        err?.message || 'Lokasi perangkat belum dapat ditemukan. Pastikan layanan lokasi aktif dan coba kembali.'
      );
    } finally {
      setCheckingLocation(false);
    }
  };

  const isLoadingSession = Boolean(user && sessionId) && loadingSession;

  if (isLoadingSession) {
    return (
      <Screen title="Presensi Berbasis Lokasi" subtitle="Memuat detail sesi praktikum...">
        <LoadingState message="Mengambil informasi sesi dan laboratorium..." />
      </Screen>
    );
  }

  if (!session) {
    return (
      <Screen title="Presensi Berbasis Lokasi" subtitle="Sesi tidak ditemukan.">
        <EmptyState message="Sesi praktikum tidak ditemukan atau belum tersedia." />
        <Button label="Kembali ke Jadwal" variant="secondary" onPress={() => router.replace('/schedule')} />
      </Screen>
    );
  }

  const statusLabel = getSessionStatusLabel(session.status);
  const isOpen = statusLabel === 'Berlangsung';
  const isClosed = statusLabel === 'Selesai';
  const myRecord = attendanceRecords.find((r) => r.studentUid === user?.uid);

  const radiusMeters = session.radiusMeters ?? DEFAULT_RADIUS_METERS;
  const maxAccuracyMeters = session.maxAccuracyMeters ?? DEFAULT_MAX_ACCURACY_METERS;
  const graceMinutes = session.gracePeriodMinutes ?? 10;
  const fineAmount = session.lateFineAmount ?? 5000;

  const locValidation = reading
    ? validateLocationForAttendance({
        labLatitude: session.labLatitude,
        labLongitude: session.labLongitude,
        radiusMeters,
        maxAccuracyMeters,
        userLatitude: reading.latitude,
        userLongitude: reading.longitude,
        accuracyMeters: reading.accuracyMeters,
        timestampMs: reading.timestampMs,
      })
    : null;

  const canConfirm =
    Boolean(user) &&
    isPraktikan &&
    isOpen &&
    !myRecord &&
    !myLeaveApproved &&
    Boolean(reading) &&
    Boolean(locValidation?.valid) &&
    !checkingLocation &&
    !submitting;

  const handleConfirmAttendance = async () => {
    if (!reading || !canConfirm) return;
    setSubmitting(true);
    setSubmitError('');
    setSubmitSuccess('');
    setCreatedBillId(null);
    try {
      const saved = await recordAttendanceWithLocation({
        sessionId: session.id,
        latitude: reading.latitude,
        longitude: reading.longitude,
        accuracyMeters: reading.accuracyMeters,
        timestampMs: reading.timestampMs,
      });
      if (saved.punctualityStatus === 'late' && saved.bill) {
        setCreatedBillId(saved.bill.id);
        setSubmitSuccess(
          `Kehadiran tercatat TERLAMBAT (+${saved.lateDurationSeconds} dtk) pada ${saved.attendanceTime}. Tagihan denda ${formatRupiah(saved.bill.amount)} telah dibuat otomatis.`
        );
      } else {
        setSubmitSuccess(
          `Kehadiran tercatat TEPAT WAKTU pada ${saved.attendanceTime} (jarak ${saved.distanceMeters} m, tanpa denda).`
        );
      }
    } catch (err: any) {
      setSubmitError(err?.message || 'Presensi belum tersimpan. Periksa koneksi dan coba kembali.');
    } finally {
      setSubmitting(false);
    }
  };

  const permLabel =
    permissionStatus === 'granted' ? 'Diizinkan' : permissionStatus === 'denied' ? 'Ditolak' : 'Belum Diminta';
  const lastUpdatedText = reading ? `${formatAttendanceTime(new Date(reading.timestampMs))} WIB` : 'Belum diperiksa';
  const distanceText =
    locValidation && typeof locValidation.distanceMeters === 'number'
      ? `${locValidation.distanceMeters.toFixed(1)} meter`
      : '-';
  const accuracyText = reading ? `±${Math.round(reading.accuracyMeters)} m (maks ${maxAccuracyMeters} m)` : '-';

  return (
    <Screen
      title="Presensi Berbasis Lokasi"
      subtitle="Validasi lokasi perangkat, waktu server, grace period keterlambatan, dan tagihan denda otomatis."
    >
      <Card>
        <View style={ds.sessionHeader}>
          <View style={ds.iconButton}>
            <Icon name="location-outline" color={academicTheme.primary} />
          </View>
          <View style={ds.grow}>
            <Text style={ds.cardTitle}>{session.practicumName}</Text>
            <Text style={ds.small}>{session.labName || session.className}</Text>
          </View>
          <SessionStatusBadge status={statusLabel} />
        </View>
        <View style={ds.divider} />
        <Text style={ds.small}>
          Jadwal: {session.date} • {session.startTime} - {session.endTime} WIB
        </Text>
        <Text style={ds.small}>
          Radius Lab: {radiusMeters} m • Grace Period: {graceMinutes} menit • Denda Terlambat: {formatRupiah(fineAmount)} (contoh kebijakan demo)
        </Text>
      </Card>

      {myRecord ? (
        <AlertBanner
          type={myRecord.attendanceStatus === 'excused_absence' ? 'info' : myRecord.punctualityStatus === 'late' ? 'warning' : 'success'}
          message={
            myRecord.attendanceStatus === 'excused_absence'
              ? 'Status Anda pada sesi ini adalah Izin Disetujui (excused_absence) tanpa denda keterlambatan.'
              : myRecord.punctualityStatus === 'late'
                ? `Tercatat Hadir TERLAMBAT (+${myRecord.lateDurationSeconds || 0} dtk) pada ${myRecord.attendanceTime} • Jarak ${myRecord.distanceMeters ?? '-'} m.`
                : `Tercatat Hadir TEPAT WAKTU pada ${myRecord.attendanceTime} • Jarak ${myRecord.distanceMeters ?? '-'} m (Tanpa Denda).`
          }
        />
      ) : null}

      {submitSuccess ? <AlertBanner type={createdBillId ? 'warning' : 'success'} message={submitSuccess} /> : null}
      {createdBillId ? (
        <Button
          label="Lihat & Bayar Tagihan Denda"
          onPress={() => router.push({ pathname: '/bills/[billId]', params: { billId: createdBillId } })}
        />
      ) : null}

      {myLeaveApproved ? (
        <AlertBanner
          type="info"
          message="Izin Anda telah disetujui (excused_absence) tanpa denda sehingga presensi tidak diperlukan."
        />
      ) : null}

      {!isPraktikan ? (
        <AlertBanner type="info" message="Halaman presensi mandiri hanya dapat digunakan oleh akun Praktikan." />
      ) : null}

      {isClosed ? (
        <AlertBanner type="error" message="Sesi presensi sudah ditutup oleh Asprak." />
      ) : !isOpen ? (
        <AlertBanner type="warning" message="Sesi presensi belum dibuka oleh Asprak." />
      ) : null}

      <Card>
        <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Text style={ds.cardTitle}>Status Lokasi Perangkat</Text>
          {locValidation ? (
            <StatusBadge status={locValidation.valid ? 'Lokasi Terverifikasi' : 'Di Luar Radius'} />
          ) : (
            <StatusBadge status={permLabel} />
          )}
        </View>

        <View style={ds.stats}>
          <View style={ds.stat}>
            <Text style={ds.statLabel}>Izin Lokasi</Text>
            <Text style={[ds.cardTitle, { fontSize: 15 }]}>{permLabel}</Text>
          </View>
          <View style={ds.stat}>
            <Text style={ds.statLabel}>Jarak ke Lab</Text>
            <Text style={[ds.cardTitle, { fontSize: 15 }]}>{distanceText}</Text>
          </View>
          <View style={ds.stat}>
            <Text style={ds.statLabel}>Akurasi GPS</Text>
            <Text style={[ds.cardTitle, { fontSize: 15 }]}>{accuracyText}</Text>
          </View>
          <View style={ds.stat}>
            <Text style={ds.statLabel}>Diperbarui</Text>
            <Text style={[ds.cardTitle, { fontSize: 15 }]}>{lastUpdatedText}</Text>
          </View>
        </View>

        <LocationRadiusView
          labName={session.labName || 'Laboratorium'}
          radiusMeters={radiusMeters}
          labLatitude={session.labLatitude}
          labLongitude={session.labLongitude}
          userLatitude={reading?.latitude}
          userLongitude={reading?.longitude}
          distanceMeters={locValidation?.distanceMeters}
          isWithinRadius={locValidation?.valid}
        />

        {locationError ? <AlertBanner type="error" message={locationError} /> : null}
        {locValidation && !locValidation.valid ? <AlertBanner type="warning" message={locValidation.message} /> : null}
        {submitError ? <AlertBanner type="error" message={submitError} /> : null}

        {Platform.OS === 'web' ? (
          <Text style={ds.small}>
            Catatan Web: Geolocation bekerja langsung di localhost. Akses lintas perangkat wajib HTTPS.
          </Text>
        ) : null}

        <View style={ds.wrap}>
          <Button
            label={reading ? 'Perbarui Lokasi' : 'Periksa Lokasi'}
            variant="secondary"
            onPress={handleCheckLocation}
            loading={checkingLocation}
            disabled={checkingLocation || submitting || Boolean(myRecord)}
          />
          <Button
            label="Konfirmasi Kehadiran"
            onPress={handleConfirmAttendance}
            loading={submitting}
            disabled={!canConfirm}
          />
        </View>
      </Card>
    </Screen>
  );
}
