import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SessionStatusBadge } from '@/components/SessionStatusBadge';
import { AlertBanner, Button, Card, EmptyState, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { subscribeLabAttendance } from '@/services/attendanceService';
import {
  subscribeLaboratories,
  subscribeMembershipsByLabs,
  subscribeMyLabMemberships,
} from '@/services/labService';
import { subscribeAssistantLeaveRequests } from '@/services/leaveService';
import { subscribeSessions } from '@/services/sessionService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { AttendanceRecord, LabMembership, Laboratory, LeaveRequest, PracticumSession } from '@/types';
import { getSessionStatusLabel } from '@/types';

type ModeScope = 'all' | 'regular' | 'demo';

export default function AttendanceRecapScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const { user, isAslab, isAsprak } = useAuth();

  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [myMemberships, setMyMemberships] = useState<LabMembership[]>([]);
  const [aslabLabs, setAslabLabs] = useState<Laboratory[]>([]);
  const [labMemberships, setLabMemberships] = useState<LabMembership[]>([]);
  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>([]);
  const [leaveList, setLeaveList] = useState<LeaveRequest[]>([]);
  const [modeScope, setModeScope] = useState<ModeScope>('all');
  const [listenerError, setListenerError] = useState('');

  const selectedId = Array.isArray(id) ? id[0] : id;

  useEffect(() => {
    if (!user || (!isAsprak && !isAslab)) return;
    const u1 = subscribeSessions(setSessions);
    const u2 = isAsprak ? subscribeMyLabMemberships(user.uid, setMyMemberships) : () => {};
    const u3 = isAslab ? subscribeLaboratories(setAslabLabs, user.uid) : () => {};
    return () => {
      u1();
      u2();
      u3();
    };
  }, [user, isAsprak, isAslab]);

  // Hanya laboratorium aktif yang berwenang (mencegah permission-denied akibat lab yang sudah ditransfer)
  const activeLabIds = useMemo(() => {
    if (isAslab) return aslabLabs.map((l) => l.id);
    return myMemberships
      .filter((m) => m.role === 'asprak' && m.status === 'active')
      .map((m) => m.labId);
  }, [isAslab, aslabLabs, myMemberships]);

  const activeLabKey = activeLabIds.join(',');

  useEffect(() => {
    if (!user || (!isAsprak && !isAslab) || !activeLabIds.length) {
      return;
    }
    const uAtt = subscribeLabAttendance(
      activeLabIds,
      (list) => {
        setListenerError('');
        setAttendanceList(list);
      },
      (err) => setListenerError(`Gagal memuat data kehadiran real-time: ${err.message}`)
    );
    const uMem = subscribeMembershipsByLabs(activeLabIds, setLabMemberships);
    const uLeaves = subscribeAssistantLeaveRequests(setLeaveList, activeLabIds);
    return () => {
      uAtt();
      uMem();
      uLeaves();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isAsprak, isAslab, activeLabKey]);

  const activeLabIdSet = useMemo(() => new Set(activeLabIds), [activeLabIds]);

  const scopedSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (selectedId && s.id !== selectedId) return false;
      if (s.labId && !activeLabIdSet.has(s.labId)) return false;
      if (!s.labId && isAsprak && s.assistantUid !== user?.uid) return false;
      const isDemo = Boolean(s.isDemo === true || s.labType === 'demo' || s.policySnapshot?.isDemo === true);
      if (modeScope === 'regular' && isDemo) return false;
      if (modeScope === 'demo' && !isDemo) return false;
      return true;
    });
  }, [sessions, selectedId, activeLabIdSet, isAsprak, user?.uid, modeScope]);

  if (!isAsprak && !isAslab) {
    return (
      <Screen title="Rekap Kehadiran" subtitle="Rekapitulasi presensi praktikum.">
        <EmptyState message="Rekap presensi hanya dapat diakses oleh Asprak atau Aslab." />
      </Screen>
    );
  }

  const displayedSessionIds = new Set(scopedSessions.map((s) => s.id));
  const relevantAttendance = attendanceList.filter((r) => displayedSessionIds.has(r.sessionId));
  const presentRecords = relevantAttendance.filter((r) => r.attendanceStatus !== 'excused_absence');
  const onTimeCount = presentRecords.filter((r) => r.punctualityStatus !== 'late').length;
  const lateCount = presentRecords.filter((r) => r.punctualityStatus === 'late').length;
  const excusedCount =
    relevantAttendance.filter((r) => r.attendanceStatus === 'excused_absence').length ||
    leaveList.filter((l) => l.status === 'approved' && displayedSessionIds.has(l.sessionId)).length;

  return (
    <Screen
      title="Rekap Presensi Praktikan"
      subtitle="Pantau peserta terdaftar, kehadiran real-time, tepat waktu/terlambat, izin, dan belum hadir."
    >
      {listenerError ? <AlertBanner type="error" message={listenerError} /> : null}

      <View style={ds.filters}>
        {(
          [
            { key: 'all', label: 'Semua Mode' },
            { key: 'regular', label: 'Reguler' },
            { key: 'demo', label: 'Mode Demo' },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            onPress={() => setModeScope(item.key)}
            style={[ds.filter, modeScope === item.key && ds.filterActive]}
          >
            <Text style={[ds.filterText, modeScope === item.key && ds.filterActiveText]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={ds.stats}>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{presentRecords.length}</Text>
          <Text style={ds.statLabel}>Total Hadir</Text>
        </View>
        <View style={ds.stat}>
          <Text style={[ds.statNumber, { color: academicTheme.success }]}>{onTimeCount}</Text>
          <Text style={ds.statLabel}>Tepat Waktu</Text>
        </View>
        <View style={ds.stat}>
          <Text style={[ds.statNumber, { color: academicTheme.warning }]}>{lateCount}</Text>
          <Text style={ds.statLabel}>Terlambat</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{excusedCount}</Text>
          <Text style={ds.statLabel}>Izin Disetujui</Text>
        </View>
      </View>

      {scopedSessions.length ? (
        scopedSessions.map((session) => {
          const sessionRecords = attendanceList.filter((r) => r.sessionId === session.id);
          const sessionPresent = sessionRecords.filter((r) => r.attendanceStatus !== 'excused_absence');
          const sessionOnTime = sessionPresent.filter((r) => r.punctualityStatus !== 'late').length;
          const sessionLate = sessionPresent.filter((r) => r.punctualityStatus === 'late').length;
          const sessionExcused = sessionRecords.filter((r) => r.attendanceStatus === 'excused_absence').length;

          const registeredStudents = labMemberships.filter(
            (m) => m.labId === session.labId && m.role === 'praktikan' && m.status === 'active'
          );
          const recordedUids = new Set(sessionRecords.map((r) => r.studentUid).filter(Boolean));
          const absentStudents = registeredStudents.filter((m) => !recordedUids.has(m.userUid));
          const statusLabel = getSessionStatusLabel(session.status);
          const isDemoSess = Boolean(session.isDemo === true || session.labType === 'demo');

          return (
            <Card key={session.id}>
              <View style={ds.sessionHeader}>
                <View style={ds.grow}>
                  <Text style={ds.cardTitle}>
                    {isDemoSess ? '[DEMO] ' : ''}
                    {session.practicumName}
                  </Text>
                  <Text style={ds.small}>
                    {session.labName || session.className} • {session.date} ({session.startTime} - {session.endTime} WIB)
                  </Text>
                </View>
                <SessionStatusBadge status={statusLabel} />
              </View>
              <Text style={ds.small}>
                Terdaftar: {registeredStudents.length} • Hadir: {sessionPresent.length} (Tepat Waktu: {sessionOnTime}, Terlambat: {sessionLate}) • Izin: {sessionExcused} • Belum Hadir: {absentStudents.length}
              </Text>
              <View style={ds.divider} />
              <Text style={[ds.small, { fontWeight: '700' }]}>
                Peserta Hadir &amp; Izin ({sessionRecords.length}):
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
                      <Text style={{ fontWeight: '700', color: academicTheme.text }}>
                        {rec.studentName} {rec.studentId ? `(${rec.studentId})` : ''}
                      </Text>
                      <Text style={ds.small}>
                        {rec.attendanceStatus === 'excused_absence'
                          ? 'Izin Disetujui (Excused Absence — Tanpa Denda)'
                          : `Waktu: ${rec.attendanceTime}${typeof rec.distanceMeters === 'number' ? ` • Jarak ${rec.distanceMeters} m` : rec.isDemo ? ' • Mode Demo Bebas Lokasi' : ''}${rec.punctualityStatus === 'late' ? ` • Terlambat +${rec.lateDurationSeconds || 0} dtk` : ' • Tepat Waktu'}`}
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

              {absentStudents.length ? (
                <>
                  <Text style={[ds.small, { fontWeight: '700', marginTop: 8 }]}>
                    Belum Hadir ({absentStudents.length}):
                  </Text>
                  {absentStudents.map((m) => (
                    <Text key={m.id} style={ds.small}>
                      • {m.userName} {m.nim ? `(${m.nim})` : ''} — {m.userEmail}
                    </Text>
                  ))}
                </>
              ) : null}
            </Card>
          );
        })
      ) : (
        <EmptyState message="Tidak ada sesi praktikum pada filter atau laboratorium aktif Anda." />
      )}

      {selectedId ? (
        <Button label="Lihat Semua Sesi" variant="secondary" onPress={() => router.replace('/history')} />
      ) : null}
      <Button label="Kembali ke Sesi" variant="secondary" onPress={() => router.replace('/schedule')} />
    </Screen>
  );
}
