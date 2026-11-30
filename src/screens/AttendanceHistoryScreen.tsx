import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, EmptyState, LoadingState, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { subscribeStudentAttendance } from '@/services/attendanceService';
import { subscribeStudentLeaveRequests } from '@/services/leaveService';
import { subscribeStudentPayments } from '@/services/paymentService';
import { subscribeSessions } from '@/services/sessionService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { AttendanceRecord, LeaveRequest, PaymentAttempt, PracticumSession } from '@/types';
import { getSessionStatusLabel } from '@/types';
import {
  formatRupiah,
  getJakartaPeriodBounds,
  isTimestampInBounds,
  type DashboardPeriodFilter,
} from '@/utils/latenessAndFine';

export default function AttendanceHistoryScreen() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'attendance' | 'payments'>('attendance');
  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [myAttendance, setMyAttendance] = useState<AttendanceRecord[]>([]);
  const [myLeaves, setMyLeaves] = useState<LeaveRequest[]>([]);
  const [myPayments, setMyPayments] = useState<PaymentAttempt[]>([]);
  const [loading, setLoading] = useState(true);

  // Payment history filters
  const [payStatusFilter, setPayStatusFilter] = useState<'all' | 'pending' | 'success' | 'failed'>('all');
  const [payPeriod, setPayPeriod] = useState<DashboardPeriodFilter | 'all'>('all');

  useEffect(() => {
    if (!user) return;
    const u1 = subscribeSessions((list) => {
      setSessions(list);
      setLoading(false);
    });
    const u2 = subscribeStudentAttendance(user.uid, setMyAttendance);
    const u3 = subscribeStudentLeaveRequests(user.uid, setMyLeaves);
    const u4 = subscribeStudentPayments(user.uid, setMyPayments);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [user]);

  const filteredPayments = useMemo(() => {
    const bounds = payPeriod === 'all' ? null : getJakartaPeriodBounds(payPeriod);
    return myPayments.filter((p) => {
      if (payStatusFilter !== 'all' && p.status !== payStatusFilter) return false;
      if (bounds && !isTimestampInBounds(p.createdAt, bounds)) return false;
      return true;
    });
  }, [myPayments, payStatusFilter, payPeriod]);

  const presentRecords = myAttendance.filter((a) => a.attendanceStatus !== 'excused_absence');
  const lateRecords = presentRecords.filter((a) => a.punctualityStatus === 'late');
  const approvedLeaves = myLeaves.filter((l) => l.status === 'approved');

  return (
    <Screen
      title="Riwayat Presensi & Pembayaran"
      subtitle="Rekam jejak kehadiran, status keterlambatan, izin, dan transaksi Midtrans Sandbox Anda yang tersimpan persisten."
    >
      <View style={ds.filters}>
        <Pressable
          onPress={() => setTab('attendance')}
          style={[ds.filter, tab === 'attendance' && ds.filterActive]}
        >
          <Text style={[ds.filterText, tab === 'attendance' && ds.filterActiveText]}>
            Riwayat Presensi ({presentRecords.length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setTab('payments')}
          style={[ds.filter, tab === 'payments' && ds.filterActive]}
        >
          <Text style={[ds.filterText, tab === 'payments' && ds.filterActiveText]}>
            Riwayat Pembayaran ({myPayments.length})
          </Text>
        </Pressable>
      </View>

      {tab === 'attendance' ? (
        <>
          <View style={ds.stats}>
            <View style={ds.stat}>
              <Text style={ds.statNumber}>{presentRecords.length}</Text>
              <Text style={ds.statLabel}>Sesi Hadir</Text>
            </View>
            <View style={ds.stat}>
              <Text style={[ds.statNumber, { color: academicTheme.warning }]}>{lateRecords.length}</Text>
              <Text style={ds.statLabel}>Terlambat</Text>
            </View>
            <View style={ds.stat}>
              <Text style={ds.statNumber}>{approvedLeaves.length}</Text>
              <Text style={ds.statLabel}>Excused Absence</Text>
            </View>
          </View>

          {loading ? <LoadingState message="Memuat riwayat presensi..." /> : null}

          {!loading && !sessions.length ? (
            <EmptyState message="Belum ada catatan sesi praktikum." />
          ) : null}

          {sessions.map((session) => {
            const record = myAttendance.find((item) => item.sessionId === session.id);
            const leaveItem = myLeaves.find((l) => l.sessionId === session.id);
            const statusLabel = getSessionStatusLabel(session.status);
            const isClosed = statusLabel === 'Selesai';
            const isOpen = statusLabel === 'Berlangsung';

            let badgeStatus = 'Belum presensi';
            let statusDescription = 'Sesi belum dibuka oleh Asprak.';

            if (record && record.attendanceStatus === 'excused_absence') {
              badgeStatus = 'Diterima';
              statusDescription = 'Izin disetujui (excused_absence) — tidak dikenakan denda keterlambatan.';
            } else if (record) {
              badgeStatus = record.punctualityStatus === 'late' ? 'Menunggu' : 'Hadir';
              const punctText =
                record.punctualityStatus === 'late'
                  ? `TERLAMBAT (+${record.lateDurationSeconds || 0} dtk)`
                  : 'TEPAT WAKTU';
              const distText =
                typeof record.distanceMeters === 'number' ? ` • Jarak ${record.distanceMeters} m` : '';
              statusDescription = `${punctText} pada ${record.attendanceTime}${distText}`;
            } else if (leaveItem && leaveItem.status === 'approved') {
              badgeStatus = 'Diterima';
              statusDescription = `Excused Absence disetujui: ${leaveItem.reason}`;
            } else if (leaveItem && leaveItem.status === 'pending') {
              badgeStatus = 'Menunggu';
              statusDescription = 'Pengajuan izin menunggu pemeriksaan Asprak.';
            } else if (isClosed) {
              badgeStatus = 'Tidak presensi';
              statusDescription = 'Tidak ada catatan kehadiran pada sesi ini.';
            } else if (isOpen) {
              badgeStatus = 'Belum presensi';
              statusDescription = 'Sesi sedang berlangsung. Buka halaman presensi lokasi.';
            }

            return (
              <Card key={session.id}>
                <Text style={ds.cardTitle}>{session.practicumName}</Text>
                <Text style={ds.small}>
                  {session.date} • {session.labName || session.className} ({session.startTime} - {session.endTime} WIB)
                </Text>
                <View style={ds.wrap}>
                  <StatusBadge status={badgeStatus} />
                  {record?.locationValidated ? <StatusBadge status="Lokasi Terverifikasi" /> : null}
                </View>
                <Text style={ds.subtitle}>{statusDescription}</Text>
                <View style={ds.wrap}>
                  {isOpen && !record && !leaveItem ? (
                    <Button
                      label="Buka Halaman Presensi"
                      onPress={() =>
                        router.push({ pathname: '/attendance/[sessionId]', params: { sessionId: session.id } })
                      }
                    />
                  ) : null}
                  <Button
                    label="Detail Sesi"
                    variant="secondary"
                    onPress={() => router.push({ pathname: '/detail', params: { id: session.id } })}
                  />
                </View>
              </Card>
            );
          })}
        </>
      ) : (
        <>
          <Card>
            <Text style={[ds.cardTitle, { fontSize: 15 }]}>Filter Riwayat Transaksi</Text>
            <View style={ds.filters}>
              {(
                [
                  { key: 'all', label: 'Semua Status' },
                  { key: 'pending', label: 'Pending' },
                  { key: 'success', label: 'Success' },
                  { key: 'failed', label: 'Failed' },
                ] as const
              ).map((s) => (
                <Pressable
                  key={s.key}
                  onPress={() => setPayStatusFilter(s.key)}
                  style={[ds.filter, payStatusFilter === s.key && ds.filterActive]}
                >
                  <Text style={[ds.filterText, payStatusFilter === s.key && ds.filterActiveText]}>{s.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={ds.filters}>
              {(
                [
                  { key: 'all', label: 'Semua Periode' },
                  { key: 'day', label: 'Hari Ini' },
                  { key: 'week', label: 'Minggu Ini' },
                  { key: 'month', label: 'Bulan Ini' },
                ] as const
              ).map((p) => (
                <Pressable
                  key={p.key}
                  onPress={() => setPayPeriod(p.key)}
                  style={[ds.filter, payPeriod === p.key && ds.filterActive]}
                >
                  <Text style={[ds.filterText, payPeriod === p.key && ds.filterActiveText]}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
          </Card>

          {filteredPayments.length ? (
            filteredPayments.map((pay) => (
              <Card key={pay.orderId}>
                <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                  <Text style={ds.cardTitle}>{pay.practicumName || 'Denda Praktikum'}</Text>
                  <StatusBadge
                    status={pay.status === 'success' ? 'Hadir' : pay.status === 'failed' ? 'Ditolak' : 'Menunggu'}
                  />
                </View>
                <Text style={{ fontSize: 18, fontWeight: '800', color: academicTheme.primary }}>
                  {formatRupiah(pay.amount)}
                </Text>
                <Text style={ds.small}>Laboratorium: {pay.labName || '-'}</Text>
                <Text style={ds.small}>Tanggal Sesi: {pay.sessionDate || '-'}</Text>
                <Text style={ds.small}>Order ID: {pay.orderId}</Text>
                <Text style={ds.small}>Metode Pembayaran: {pay.paymentType || '-'}</Text>
                <Text style={ds.small}>
                  Waktu Transaksi: {pay.createdAt ? new Date(pay.createdAt).toLocaleString('id-ID') : '-'}
                </Text>
                <Button
                  label="Lihat Detail Tagihan"
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/bills/[billId]', params: { billId: pay.billId } })}
                />
              </Card>
            ))
          ) : (
            <EmptyState message="Belum ada riwayat transaksi pembayaran pada filter ini." />
          )}
        </>
      )}
    </Screen>
  );
}
