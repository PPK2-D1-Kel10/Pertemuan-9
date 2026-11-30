import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { SessionStatusBadge } from '@/components/SessionStatusBadge';
import { Button, Card, EmptyState, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { subscribeAssistantAttendance } from '@/services/attendanceService';
import { subscribeMyLabMemberships } from '@/services/labService';
import { subscribeAssistantLeaveRequests } from '@/services/leaveService';
import { subscribeSessions } from '@/services/sessionService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { AttendanceRecord, LabMembership, LeaveRequest, PracticumSession } from '@/types';
import { getSessionStatusLabel } from '@/types';

export default function AttendanceRecapScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const { user, isAslab, isAsprak } = useAuth();

  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [memberships, setMemberships] = useState<LabMembership[]>([]);
  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>([]);
  const [leaveList, setLeaveList] = useState<LeaveRequest[]>([]);

  const selectedId = Array.isArray(id) ? id[0] : id;

  useEffect(() => {
    if (!user || (!isAsprak && !isAslab)) return;
    const u1 = subscribeSessions(setSessions, isAsprak ? user.uid : undefined);
    const u2 = isAsprak ? subscribeMyLabMemberships(user.uid, setMemberships) : () => {};
    return () => {
      u1();
      u2();
    };
  }, [user, isAsprak, isAslab]);

  const sessionIds = useMemo(() => sessions.map((s) => s.id), [sessions]);
  const sessionIdsKey = sessionIds.join(',');
  const labIds = useMemo(
    () => memberships.filter((m) => m.role === 'asprak').map((m) => m.labId),
    [memberships]
  );
  const labIdsKey = labIds.join(',');

  useEffect(() => {
    if (!user || (!isAsprak && !isAslab) || !sessionIds.length) return;
    const unsub = subscribeAssistantAttendance(sessionIds, setAttendanceList);
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isAsprak, isAslab, sessionIdsKey]);

  useEffect(() => {
    if (!user || (!isAsprak && !isAslab)) return;
    const unsub = subscribeAssistantLeaveRequests(setLeaveList, isAsprak ? labIds : undefined);
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isAsprak, isAslab, labIdsKey]);

  if (!isAsprak && !isAslab) {
    return (
      <Screen title="Rekap Kehadiran" subtitle="Rekapitulasi presensi praktikum.">
        <EmptyState message="Rekap presensi hanya dapat diakses oleh Asprak atau Aslab." />
      </Screen>
    );
  }

  const displayedSessions = sessions.filter((s) => !selectedId || s.id === selectedId);
  const effectiveAttendance = sessions.length ? attendanceList : [];
  const relevantAttendance = effectiveAttendance.filter((r) => displayedSessions.some((s) => s.id === r.sessionId));
  const presentRecords = relevantAttendance.filter((r) => r.attendanceStatus !== 'excused_absence');
  const lateCount = presentRecords.filter((r) => r.punctualityStatus === 'late').length;
  const excusedCount =
    relevantAttendance.filter((r) => r.attendanceStatus === 'excused_absence').length ||
    leaveList.filter((l) => l.status === 'approved' && displayedSessions.some((s) => s.id === l.sessionId)).length;

  return (
    <Screen
      title="Rekap Presensi Praktikan"
      subtitle="Pantau kehadiran tervalidasi lokasi, status tepat waktu/terlambat, dan excused absence secara real-time."
    >
      <View style={ds.stats}>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{presentRecords.length}</Text>
          <Text style={ds.statLabel}>Total Hadir</Text>
        </View>
        <View style={ds.stat}>
          <Text style={[ds.statNumber, { color: academicTheme.warning }]}>{lateCount}</Text>
          <Text style={ds.statLabel}>Terlambat</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{excusedCount}</Text>
          <Text style={ds.statLabel}>Excused Absence</Text>
        </View>
      </View>

      {displayedSessions.length ? (
        displayedSessions.map((session) => {
          const sessionRecords = effectiveAttendance.filter((r) => r.sessionId === session.id);
          const statusLabel = getSessionStatusLabel(session.status);

          return (
            <Card key={session.id}>
              <View style={ds.sessionHeader}>
                <View style={ds.grow}>
                  <Text style={ds.cardTitle}>{session.practicumName}</Text>
                  <Text style={ds.small}>
                    {session.labName || session.className} • {session.date} ({session.startTime} - {session.endTime} WIB)
                  </Text>
                </View>
                <SessionStatusBadge status={statusLabel} />
              </View>
              <View style={ds.divider} />
              <Text style={[ds.small, { fontWeight: '700' }]}>
                Daftar Kehadiran & Izin ({sessionRecords.length}):
              </Text>
              {sessionRecords.length ? (
                sessionRecords.map((rec) => (
                  <View
                    key={rec.id}
                    style={[
                      ds.wrap,
                      {
                        justifyContent: 'space-between',
                        paddingVertical: 8,
                        borderBottomWidth: 1,
                        borderBottomColor: academicTheme.border,
                      },
                    ]}
                  >
                    <View style={ds.grow}>
                      <Text style={{ fontWeight: '700', color: academicTheme.text }}>{rec.studentName}</Text>
                      <Text style={ds.small}>
                        {rec.attendanceStatus === 'excused_absence'
                          ? 'Izin Disetujui (Excused Absence — Tanpa Denda)'
                          : `Waktu: ${rec.attendanceTime}${typeof rec.distanceMeters === 'number' ? ` • Jarak ${rec.distanceMeters} m` : ''}${rec.punctualityStatus === 'late' ? ` • Terlambat +${rec.lateDurationSeconds || 0} dtk` : ' • Tepat Waktu'}`}
                      </Text>
                    </View>
                    <View style={ds.wrap}>
                      {rec.attendanceStatus === 'excused_absence' ? (
                        <StatusBadge status="Diterima" />
                      ) : (
                        <>
                          <StatusBadge status={rec.punctualityStatus === 'late' ? 'Menunggu' : 'Hadir'} />
                          {rec.locationValidated ? <StatusBadge status="Lokasi Terverifikasi" /> : null}
                        </>
                      )}
                    </View>
                  </View>
                ))
              ) : (
                <Text style={ds.small}>Belum ada peserta tercatat pada sesi ini.</Text>
              )}
            </Card>
          );
        })
      ) : (
        <EmptyState message="Tidak ada sesi praktikum untuk ditampilkan." />
      )}

      {selectedId ? (
        <Button label="Lihat Semua Sesi" variant="secondary" onPress={() => router.replace('/history')} />
      ) : null}
      <Button label="Kembali ke Sesi" variant="secondary" onPress={() => router.replace('/schedule')} />
    </Screen>
  );
}
