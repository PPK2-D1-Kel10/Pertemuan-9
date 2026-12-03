import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { DateField } from '@/components/BookingFields';
import { SessionStatusBadge } from '@/components/SessionStatusBadge';
import { Button, Card, EmptyState, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { subscribeLabAttendance } from '@/services/attendanceService';
import {
  subscribeCourses,
  subscribeLaboratories,
  subscribeMembershipsByLabs,
} from '@/services/labService';
import { subscribeBillsByLabs } from '@/services/paymentService';
import { subscribeSessions } from '@/services/sessionService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type {
  AttendanceRecord,
  Course,
  FineBill,
  LabMembership,
  Laboratory,
  PracticumSession,
} from '@/types';
import { getSessionStatusLabel } from '@/types';
import { todayWib } from '@/utils/booking';
import {
  formatRupiah,
  getJakartaPeriodBounds,
  isTimestampInBounds,
  type DashboardPeriodFilter,
} from '@/utils/latenessAndFine';

export default function AslabDashboardScreen() {
  const { user, profile, isAslab } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  const [labs, setLabs] = useState<Laboratory[]>([]);
  const [memberships, setMemberships] = useState<LabMembership[]>([]);
  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [bills, setBills] = useState<FineBill[]>([]);

  const [period, setPeriod] = useState<DashboardPeriodFilter>('month');
  const [referenceDate, setReferenceDate] = useState<string>(() => todayWib());
  const [fallbackNowMs] = useState<number>(() => Date.now());
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [selectedLabId, setSelectedLabId] = useState<string>('all');
  const [dataScope, setDataScope] = useState<'regular' | 'demo'>('regular');

  useEffect(() => {
    if (!user || !isAslab) return;
    const u1 = subscribeCourses(setCourses, user.uid);
    const u2 = subscribeLaboratories(setLabs, user.uid);
    const u3 = subscribeSessions(setSessions);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [user, isAslab]);

  const managedLabIds = useMemo(() => labs.map((l) => l.id), [labs]);
  const managedLabIdsKey = managedLabIds.join(',');

  useEffect(() => {
    if (!user || !isAslab || !managedLabIds.length) return;
    const u1 = subscribeMembershipsByLabs(managedLabIds, setMemberships);
    const u2 = subscribeLabAttendance(managedLabIds, setAttendance);
    const u3 = subscribeBillsByLabs(managedLabIds, setBills);
    return () => {
      u1();
      u2();
      u3();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isAslab, managedLabIdsKey]);

  const bounds = useMemo(() => {
    const parsedRef = Date.parse(`${referenceDate}T12:00:00+07:00`);
    return getJakartaPeriodBounds(period, Number.isFinite(parsedRef) ? parsedRef : fallbackNowMs);
  }, [period, referenceDate, fallbackNowMs]);

  const scopedLabs = useMemo(
    () =>
      labs.filter((lab) => {
        const isDemoLab = Boolean(lab.isDemo || lab.labType === 'demo');
        if (dataScope === 'regular' && isDemoLab) return false;
        if (dataScope === 'demo' && !isDemoLab) return false;
        if (selectedCourseId !== 'all' && lab.courseId !== selectedCourseId) return false;
        if (selectedLabId !== 'all' && lab.id !== selectedLabId) return false;
        return true;
      }),
    [labs, dataScope, selectedCourseId, selectedLabId]
  );

  const scopedLabIdSet = useMemo(() => new Set(scopedLabs.map((l) => l.id)), [scopedLabs]);

  const activeMembers = useMemo(
    () => memberships.filter((m) => m.status === 'active' && scopedLabIdSet.has(m.labId)),
    [memberships, scopedLabIdSet]
  );

  const scopedSessions = useMemo(
    () =>
      sessions.filter((s) => {
        if (s.labId && !scopedLabIdSet.has(s.labId)) return false;
        if (!s.labId && scopedLabIdSet.size > 0) return false;
        if (!s.date) return true;
        return s.date >= bounds.startDate && s.date <= bounds.endDate;
      }),
    [sessions, scopedLabIdSet, bounds]
  );

  const scopedAttendance = useMemo(
    () =>
      attendance.filter(
        (a) =>
          (!a.labId || scopedLabIdSet.has(a.labId)) &&
          isTimestampInBounds(a.checkedInAt || a.timestamp, bounds)
      ),
    [attendance, scopedLabIdSet, bounds]
  );

  const scopedBills = useMemo(
    () =>
      bills.filter(
        (b) => scopedLabIdSet.has(b.labId) && isTimestampInBounds(b.createdAt, bounds)
      ),
    [bills, scopedLabIdSet, bounds]
  );

  if (!isAslab) {
    return (
      <Screen title="Dashboard Aslab" subtitle="Pemantauan laboratorium.">
        <EmptyState message="Halaman Dashboard Aslab hanya dapat diakses oleh akun Aslab." />
      </Screen>
    );
  }

  const praktikanCount = activeMembers.filter((m) => m.role === 'praktikan').length;
  const asprakCount = activeMembers.filter((m) => m.role === 'asprak').length;
  const liveCount = scopedSessions.filter((s) => getSessionStatusLabel(s.status) === 'Berlangsung').length;
  const upcomingCount = scopedSessions.filter((s) => getSessionStatusLabel(s.status) === 'Belum Dibuka').length;
  const completedCount = scopedSessions.filter((s) => getSessionStatusLabel(s.status) === 'Selesai').length;
  const lateCount = scopedAttendance.filter((a) => a.punctualityStatus === 'late').length;

  const totalBillsAmount = scopedBills.reduce((sum, b) => sum + b.amount, 0);
  const totalPaidAmount = scopedBills.filter((b) => b.status === 'paid').reduce((sum, b) => sum + b.amount, 0);
  const totalUnpaidAmount = scopedBills
    .filter((b) => b.status === 'unpaid')
    .reduce((sum, b) => sum + b.amount, 0);

  return (
    <Screen
      title={`Dashboard Aslab`}
      subtitle={`Selamat datang, ${profile?.name || 'Aslab'}. Ringkasan real-time laboratorium, keterlambatan, dan keuangan denda (${bounds.label}).`}
    >
      {/* Filter Periode & Tanggal Acuan Riwayat (Asia/Jakarta) */}
      <Card>
        <Text style={[ds.cardTitle, { fontSize: 15 }]}>Mode Data Dashboard (Reguler vs Demo Simulasi)</Text>
        <View style={ds.filters}>
          <Pressable
            accessibilityRole="button"
            style={[ds.filter, dataScope === 'regular' && ds.filterActive]}
            onPress={() => {
              setDataScope('regular');
              setSelectedLabId('all');
            }}
          >
            <Text style={[ds.filterText, dataScope === 'regular' && ds.filterActiveText]}>
              Reguler (Resmi)
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={[ds.filter, dataScope === 'demo' && ds.filterActive]}
            onPress={() => {
              setDataScope('demo');
              setSelectedLabId('all');
            }}
          >
            <Text style={[ds.filterText, dataScope === 'demo' && ds.filterActiveText]}>
              Mode Demo (Simulasi)
            </Text>
          </Pressable>
        </View>
        {dataScope === 'demo' ? (
          <Text style={[ds.small, { color: '#92400E', fontWeight: '600' }]}>
            Menampilkan statistik &amp; keuangan khusus Lab Demo (terpisah dari statistik resmi praktikum reguler).
          </Text>
        ) : null}
        <View style={ds.divider} />
        <Text style={[ds.cardTitle, { fontSize: 15 }]}>Filter Periode & Tanggal Riwayat (WIB / Asia/Jakarta)</Text>
        <DateField
          label="Tanggal Acuan Riwayat (WIB — Boleh Tanggal Lampau)"
          value={referenceDate}
          onChange={setReferenceDate}
          allowPast
        />
        <View style={ds.filters}>
          {(
            [
              { key: 'day', label: 'Hari Ini' },
              { key: 'week', label: 'Minggu Ini' },
              { key: 'month', label: 'Bulan Ini' },
            ] as const
          ).map((item) => (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              onPress={() => setPeriod(item.key)}
              style={[ds.filter, period === item.key && ds.filterActive]}
            >
              <Text style={[ds.filterText, period === item.key && ds.filterActiveText]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>

        {courses.length > 0 ? (
          <>
            <Text style={ds.small}>Filter Mata Kuliah:</Text>
            <View style={ds.filters}>
              <Pressable
                onPress={() => {
                  setSelectedCourseId('all');
                  setSelectedLabId('all');
                }}
                style={[ds.filter, selectedCourseId === 'all' && ds.filterActive]}
              >
                <Text style={[ds.filterText, selectedCourseId === 'all' && ds.filterActiveText]}>Semua MK</Text>
              </Pressable>
              {courses.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => {
                    setSelectedCourseId(c.id);
                    setSelectedLabId('all');
                  }}
                  style={[ds.filter, selectedCourseId === c.id && ds.filterActive]}
                >
                  <Text style={[ds.filterText, selectedCourseId === c.id && ds.filterActiveText]}>
                    {c.code}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {labs.length > 0 ? (
          <>
            <Text style={ds.small}>Filter Laboratorium:</Text>
            <View style={ds.filters}>
              <Pressable
                onPress={() => setSelectedLabId('all')}
                style={[ds.filter, selectedLabId === 'all' && ds.filterActive]}
              >
                <Text style={[ds.filterText, selectedLabId === 'all' && ds.filterActiveText]}>Semua Lab</Text>
              </Pressable>
              {labs
                .filter((l) => selectedCourseId === 'all' || l.courseId === selectedCourseId)
                .map((l) => (
                  <Pressable
                    key={l.id}
                    onPress={() => setSelectedLabId(l.id)}
                    style={[ds.filter, selectedLabId === l.id && ds.filterActive]}
                  >
                    <Text style={[ds.filterText, selectedLabId === l.id && ds.filterActiveText]}>
                      {l.labCode || l.name}
                    </Text>
                  </Pressable>
                ))}
            </View>
          </>
        ) : null}
      </Card>

      {/* KPI Cards Data Nyata */}
      <View style={ds.stats}>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{scopedLabs.length}</Text>
          <Text style={ds.statLabel}>Laboratorium</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{praktikanCount}</Text>
          <Text style={ds.statLabel}>Praktikan Aktif</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{asprakCount}</Text>
          <Text style={ds.statLabel}>Asprak Aktif</Text>
        </View>
        <View style={ds.stat}>
          <Text style={[ds.statNumber, { color: academicTheme.warning }]}>{lateCount}</Text>
          <Text style={ds.statLabel}>Terlambat ({period})</Text>
        </View>
      </View>

      <View style={ds.stats}>
        <View style={ds.stat}>
          <Text style={[ds.statNumber, { color: academicTheme.success }]}>{liveCount}</Text>
          <Text style={ds.statLabel}>Sesi Berlangsung</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{upcomingCount}</Text>
          <Text style={ds.statLabel}>Akan Datang</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{completedCount}</Text>
          <Text style={ds.statLabel}>Sesi Selesai</Text>
        </View>
      </View>

      {/* Ringkasan Keuangan Denda */}
      <Card>
        <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Text style={ds.cardTitle}>Ringkasan Keuangan Denda ({bounds.label})</Text>
          <Button label="Detail Keuangan" variant="secondary" onPress={() => router.push('/finance')} />
        </View>
        <View style={ds.stats}>
          <View style={ds.stat}>
            <Text style={[ds.cardTitle, { fontSize: 16 }]}>{formatRupiah(totalBillsAmount)}</Text>
            <Text style={ds.statLabel}>Total Tagihan ({scopedBills.length})</Text>
          </View>
          <View style={ds.stat}>
            <Text style={[ds.cardTitle, { fontSize: 16, color: academicTheme.success }]}>
              {formatRupiah(totalPaidAmount)}
            </Text>
            <Text style={ds.statLabel}>Pembayaran Berhasil</Text>
          </View>
          <View style={ds.stat}>
            <Text style={[ds.cardTitle, { fontSize: 16, color: academicTheme.error }]}>
              {formatRupiah(totalUnpaidAmount)}
            </Text>
            <Text style={ds.statLabel}>Belum Dibayar</Text>
          </View>
        </View>
      </Card>

      {/* Aksi Cepat Aslab */}
      <Card>
        <Text style={ds.cardTitle}>Aksi Cepat Pengelolaan Aslab</Text>
        <View style={ds.wrap}>
          <Button label="Kelola Lab & Bulk CSV Lab" onPress={() => router.push('/labs')} />
          <Button label="Distribusi & Bulk Praktikan/Asprak" variant="secondary" onPress={() => router.push('/distribution')} />
          <Button label="Riwayat Keuangan Denda" variant="secondary" onPress={() => router.push('/finance')} />
        </View>
      </Card>

      {/* Status Kegiatan Per Laboratorium */}
      <Card>
        <Text style={ds.cardTitle}>Status Kegiatan per Laboratorium</Text>
        {scopedLabs.length ? (
          scopedLabs.map((lab) => {
            const labSessions = scopedSessions.filter((s) => s.labId === lab.id);
            const activeSession = labSessions.find((s) => getSessionStatusLabel(s.status) === 'Berlangsung');
            const labPraktikan = activeMembers.filter((m) => m.labId === lab.id && m.role === 'praktikan').length;
            const labAsprak = activeMembers.filter((m) => m.labId === lab.id && m.role === 'asprak').length;
            return (
              <View key={lab.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: academicTheme.border, gap: 4 }}>
                <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                  <Text style={{ fontWeight: '700', color: academicTheme.text }}>
                    {lab.labCode} — {lab.name}
                  </Text>
                  <SessionStatusBadge status={activeSession ? 'Berlangsung' : 'Belum Dibuka'} />
                </View>
                <Text style={ds.small}>
                  Lokasi: {lab.locationName} • Radius {lab.radiusMeters} m • Grace {lab.gracePeriodMinutes} mnt • Denda {formatRupiah(lab.lateFineAmount)}
                </Text>
                <Text style={ds.small}>
                  Praktikan: {labPraktikan} • Asprak: {labAsprak} • Total Sesi Periode Ini: {labSessions.length}
                </Text>
              </View>
            );
          })
        ) : (
          <EmptyState message="Belum ada laboratorium yang Anda kelola. Buka menu Laboratorium untuk menambahkan." />
        )}
      </Card>

      {/* Riwayat Keuangan Denda Terbaru */}
      <Card>
        <Text style={ds.cardTitle}>Riwayat Tagihan Denda Periode Ini ({scopedBills.length})</Text>
        {scopedBills.length ? (
          scopedBills.slice(0, 8).map((bill) => (
            <View
              key={bill.id}
              style={[ds.wrap, { justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: academicTheme.border }]}
            >
              <View style={ds.grow}>
                <Text style={{ fontWeight: '700', color: academicTheme.text }}>
                  {bill.studentName} — {formatRupiah(bill.amount)}
                </Text>
                <Text style={ds.small}>
                  {bill.practicumName} ({bill.labName}) • {bill.sessionDate}
                </Text>
              </View>
              <StatusBadge status={bill.status === 'paid' ? 'Diterima' : 'Menunggu'} />
            </View>
          ))
        ) : (
          <Text style={ds.small}>Belum ada tagihan denda pada periode {bounds.label}.</Text>
        )}
      </Card>
    </Screen>
  );
}
