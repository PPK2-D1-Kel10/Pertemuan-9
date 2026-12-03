import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { SessionStatusBadge } from '@/components/SessionStatusBadge';
import { AlertBanner, Button, Card, EmptyState, Icon, Screen, SessionCard } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import AslabDashboardScreen from '@/screens/AslabDashboardScreen';
import {
  subscribeAssistantAttendance,
  subscribeStudentAttendance,
} from '@/services/attendanceService';
import { subscribeMyLabMemberships } from '@/services/labService';
import {
  subscribeAssistantLeaveRequests,
  subscribeStudentLeaveRequests,
} from '@/services/leaveService';
import { subscribeStudentBills } from '@/services/paymentService';
import { subscribeSessions } from '@/services/sessionService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type {
  AttendanceRecord,
  FineBill,
  LabMembership,
  LeaveRequest,
  PracticumSession,
} from '@/types';
import { getSessionStatusLabel } from '@/types';
import { formatRupiah } from '@/utils/latenessAndFine';

export default function HomeScreen() {
  const { user, profile, isAslab, isAsprak } = useAuth();
  const [memberships, setMemberships] = useState<LabMembership[]>([]);
  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [myAttendance, setMyAttendance] = useState<AttendanceRecord[]>([]);
  const [assistantAttendance, setAssistantAttendance] = useState<AttendanceRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [myBills, setMyBills] = useState<FineBill[]>([]);

  useEffect(() => {
    if (!user || isAslab) return;
    const unsub = subscribeMyLabMemberships(user.uid, setMemberships);
    return () => unsub();
  }, [user, isAslab]);

  useEffect(() => {
    if (!user || isAslab) return;
    const unsub = subscribeSessions(setSessions);
    return () => unsub();
  }, [user, isAslab]);

  useEffect(() => {
    if (!user || isAslab || isAsprak) return;
    const u1 = subscribeStudentAttendance(user.uid, setMyAttendance);
    const u2 = subscribeStudentLeaveRequests(user.uid, setLeaveRequests);
    const u3 = subscribeStudentBills(user.uid, setMyBills);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [user, isAslab, isAsprak]);

  const asprakLabIds = useMemo(
    () => memberships.filter((m) => m.status === 'active' && m.role === 'asprak').map((m) => m.labId),
    [memberships]
  );
  const praktikanLabIds = useMemo(
    () => memberships.filter((m) => m.status === 'active' && m.role === 'praktikan').map((m) => m.labId),
    [memberships]
  );
  const visibleSessions = useMemo(() => {
    if (isAsprak) {
      const labSet = new Set(asprakLabIds);
      return sessions.filter((s) => s.assistantUid === user?.uid || (s.labId && labSet.has(s.labId)));
    }
    const labSet = new Set(praktikanLabIds);
    return sessions.filter((s) => (s.labId ? labSet.has(s.labId) : false));
  }, [isAsprak, asprakLabIds, praktikanLabIds, sessions, user?.uid]);

  const asprakSessionIds = useMemo(() => visibleSessions.map((s) => s.id), [visibleSessions]);
  const asprakSessionKey = asprakSessionIds.join(',');
  const asprakLabKey = asprakLabIds.join(',');

  useEffect(() => {
    if (!user || !isAsprak) return;
    const unsubAtt = asprakSessionIds.length
      ? subscribeAssistantAttendance(asprakSessionIds, setAssistantAttendance)
      : () => {};
    const unsubLeaves = subscribeAssistantLeaveRequests(setLeaveRequests, asprakLabIds);
    return () => {
      unsubAtt();
      unsubLeaves();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isAsprak, asprakSessionKey, asprakLabKey]);

  if (isAslab) {
    return <AslabDashboardScreen />;
  }

  const displayName = profile?.name || user?.displayName || user?.email?.split('@')[0] || 'Pengguna';
  const activeAssistantAttendance = isAsprak && visibleSessions.length ? assistantAttendance : [];
  const liveSessions = visibleSessions.filter((s) => getSessionStatusLabel(s.status) === 'Berlangsung');
  const upcomingSessions = visibleSessions.filter((s) => getSessionStatusLabel(s.status) === 'Belum Dibuka');
  const nearestSession = liveSessions[0] || upcomingSessions[0] || visibleSessions[0] || null;
  const pendingLeaves = leaveRequests.filter((l) => l.status === 'pending');
  const unpaidBills = myBills.filter((b) => b.status === 'unpaid');
  const unpaidTotal = unpaidBills.reduce((s, b) => s + b.amount, 0);

  const stats = isAsprak
    ? [
        { label: 'Lab Ditugaskan', count: asprakLabIds.length, icon: 'flask-outline' as const },
        { label: 'Sesi Aktif', count: liveSessions.length, icon: 'radio-outline' as const },
        { label: 'Peserta Tercatat', count: activeAssistantAttendance.length, icon: 'checkmark-circle-outline' as const },
        { label: 'Izin Menunggu', count: pendingLeaves.length, icon: 'document-text-outline' as const },
      ]
    : [
        { label: 'Total Sesi', count: visibleSessions.length, icon: 'calendar-outline' as const },
        { label: 'Sesi Dibuka', count: liveSessions.length, icon: 'radio-outline' as const },
        { label: 'Kehadiran Saya', count: myAttendance.length, icon: 'checkmark-circle-outline' as const },
        { label: 'Tagihan Aktif', count: unpaidBills.length, icon: 'card-outline' as const },
      ];

  return (
    <Screen
      title={isAsprak ? `Beranda Asprak` : `Beranda Praktikan`}
      subtitle={
        isAsprak
          ? `Halo, ${displayName}. Kelola sesi praktikum, presensi real-time, dan pemeriksaan izin pada laboratorium tugas Anda.`
          : `Halo, ${displayName}. Pantau jadwal, presensi berbasis lokasi, izin, serta tagihan denda Anda.`
      }
    >
      {!isAsprak && unpaidBills.length > 0 ? (
        <AlertBanner
          type="warning"
          message={`Anda memiliki ${unpaidBills.length} tagihan denda keterlambatan (${formatRupiah(unpaidTotal)}) yang belum dibayar.`}
        />
      ) : null}

      <View style={ds.stats}>
        {stats.map((st) => (
          <View key={st.label} style={ds.stat}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name={st.icon} size={18} color={academicTheme.primary} />
              <Text style={ds.statNumber}>{st.count}</Text>
            </View>
            <Text style={ds.statLabel}>{st.label}</Text>
          </View>
        ))}
      </View>

      <Card>
        <Text style={ds.cardTitle}>Aksi Cepat</Text>
        <View style={ds.wrap}>
          {isAsprak ? (
            <>
              <Button label="Kelola Sesi Praktikum" onPress={() => router.push('/schedule')} />
              <Button label="Rekap Presensi" variant="secondary" onPress={() => router.push('/history')} />
              <Button label="Pemeriksaan Izin" variant="secondary" onPress={() => router.push('/leave')} />
            </>
          ) : (
            <>
              <Button label="Jadwal & Presensi" onPress={() => router.push('/schedule')} />
              <Button label={`Tagihan (${unpaidBills.length})`} variant="secondary" onPress={() => router.push('/bills')} />
              <Button label="Riwayat & Pembayaran" variant="secondary" onPress={() => router.push('/history')} />
              <Button label="Ajukan Izin" variant="secondary" onPress={() => router.push('/leave')} />
            </>
          )}
        </View>
      </Card>

      {nearestSession ? (
        <Card>
          <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
            <Text style={ds.cardTitle}>
              {liveSessions.length ? 'Sesi Sedang Berlangsung' : 'Sesi Terdekat'}
            </Text>
            <SessionStatusBadge status={getSessionStatusLabel(nearestSession.status)} />
          </View>
          <SessionCard
            session={{
              id: nearestSession.id,
              practicalName: nearestSession.practicumName,
              className: nearestSession.className,
              date: nearestSession.date,
              startTime: nearestSession.startTime,
              endTime: nearestSession.endTime,
              status: getSessionStatusLabel(nearestSession.status),
              labName: nearestSession.labName,
              radiusMeters: nearestSession.radiusMeters,
            }}
            onPress={() =>
              router.push(
                !isAsprak && getSessionStatusLabel(nearestSession.status) === 'Berlangsung'
                  ? { pathname: '/attendance/[sessionId]', params: { sessionId: nearestSession.id } }
                  : { pathname: '/detail', params: { id: nearestSession.id } }
              )
            }
          />
        </Card>
      ) : (
        <EmptyState message="Belum ada sesi praktikum pada laboratorium Anda saat ini." />
      )}
    </Screen>
  );
}
