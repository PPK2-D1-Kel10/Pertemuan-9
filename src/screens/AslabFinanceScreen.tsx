import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AlertBanner, Card, EmptyState, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { subscribeCourses, subscribeLaboratories } from '@/services/labService';
import { subscribeBillsByLabs, subscribePaymentsByLabs } from '@/services/paymentService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { Course, FineBill, Laboratory, PaymentAttempt } from '@/types';
import {
  formatRupiah,
  getJakartaPeriodBounds,
  isTimestampInBounds,
  type DashboardPeriodFilter,
} from '@/utils/latenessAndFine';

export default function AslabFinanceScreen() {
  const { user, isAslab } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  const [labs, setLabs] = useState<Laboratory[]>([]);
  const [bills, setBills] = useState<FineBill[]>([]);
  const [payments, setPayments] = useState<PaymentAttempt[]>([]);

  const [period, setPeriod] = useState<DashboardPeriodFilter>('month');
  const [selectedCourseId, setSelectedCourseId] = useState('all');
  const [selectedLabId, setSelectedLabId] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'paid'>('all');

  useEffect(() => {
    if (!user || !isAslab) return;
    const u1 = subscribeCourses(setCourses, user.uid);
    const u2 = subscribeLaboratories(setLabs, user.uid);
    return () => {
      u1();
      u2();
    };
  }, [user, isAslab]);

  const labIds = useMemo(() => labs.map((l) => l.id), [labs]);
  const labIdsKey = labIds.join(',');

  useEffect(() => {
    if (!user || !isAslab || !labIds.length) return;
    const u1 = subscribeBillsByLabs(labIds, setBills);
    const u2 = subscribePaymentsByLabs(labIds, setPayments);
    return () => {
      u1();
      u2();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isAslab, labIdsKey]);

  const bounds = useMemo(() => getJakartaPeriodBounds(period), [period]);

  const allowedLabIds = useMemo(
    () =>
      new Set(
        labs
          .filter(
            (l) =>
              (selectedCourseId === 'all' || l.courseId === selectedCourseId) &&
              (selectedLabId === 'all' || l.id === selectedLabId)
          )
          .map((l) => l.id)
      ),
    [labs, selectedCourseId, selectedLabId]
  );

  const filteredBills = useMemo(
    () =>
      bills.filter((b) => {
        if (!allowedLabIds.has(b.labId)) return false;
        if (!isTimestampInBounds(b.createdAt, bounds)) return false;
        if (statusFilter !== 'all' && b.status !== statusFilter) return false;
        return true;
      }),
    [bills, allowedLabIds, bounds, statusFilter]
  );

  const filteredPayments = useMemo(
    () =>
      payments.filter(
        (p) => allowedLabIds.has(p.labId) && isTimestampInBounds(p.createdAt, bounds)
      ),
    [payments, allowedLabIds, bounds]
  );

  if (!isAslab) {
    return (
      <Screen title="Keuangan Denda" subtitle="Laporan keuangan laboratorium.">
        <EmptyState message="Riwayat keuangan denda laboratorium hanya dapat diakses oleh Aslab pengelola." />
      </Screen>
    );
  }

  const totalAmount = filteredBills.reduce((s, b) => s + b.amount, 0);
  const paidAmount = filteredBills.filter((b) => b.status === 'paid').reduce((s, b) => s + b.amount, 0);
  const unpaidAmount = filteredBills.filter((b) => b.status === 'unpaid').reduce((s, b) => s + b.amount, 0);

  return (
    <Screen
      title="Riwayat Keuangan Denda (Aslab)"
      subtitle={`Pemantauan tagihan dan transaksi Midtrans Sandbox laboratorium Anda (${bounds.label}).`}
    >
      <AlertBanner
        type="info"
        message="SANDBOX / SIMULASI PEMBAYARAN — Pembayaran denda yang terverifikasi tidak mengubah catatan kehadiran maupun status keterlambatan Praktikan."
      />

      <Card>
        <Text style={[ds.cardTitle, { fontSize: 15 }]}>Filter Periode & Cakupan Lab</Text>
        <View style={ds.filters}>
          {(
            [
              { key: 'day', label: 'Hari' },
              { key: 'week', label: 'Minggu' },
              { key: 'month', label: 'Bulan' },
            ] as const
          ).map((p) => (
            <Pressable
              key={p.key}
              onPress={() => setPeriod(p.key)}
              style={[ds.filter, period === p.key && ds.filterActive]}
            >
              <Text style={[ds.filterText, period === p.key && ds.filterActiveText]}>{p.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={ds.filters}>
          {(
            [
              { key: 'all', label: 'Semua Status' },
              { key: 'unpaid', label: 'Belum Dibayar' },
              { key: 'paid', label: 'Lunas' },
            ] as const
          ).map((s) => (
            <Pressable
              key={s.key}
              onPress={() => setStatusFilter(s.key)}
              style={[ds.filter, statusFilter === s.key && ds.filterActive]}
            >
              <Text style={[ds.filterText, statusFilter === s.key && ds.filterActiveText]}>{s.label}</Text>
            </Pressable>
          ))}
        </View>

        {courses.length > 0 ? (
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
                <Text style={[ds.filterText, selectedCourseId === c.id && ds.filterActiveText]}>{c.code}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {labs.length > 0 ? (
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
                    {l.labCode}
                  </Text>
                </Pressable>
              ))}
          </View>
        ) : null}
      </Card>

      <View style={ds.stats}>
        <View style={ds.stat}>
          <Text style={[ds.cardTitle, { fontSize: 16 }]}>{formatRupiah(totalAmount)}</Text>
          <Text style={ds.statLabel}>Total Tagihan ({filteredBills.length})</Text>
        </View>
        <View style={ds.stat}>
          <Text style={[ds.cardTitle, { fontSize: 16, color: academicTheme.success }]}>
            {formatRupiah(paidAmount)}
          </Text>
          <Text style={ds.statLabel}>Terbayar</Text>
        </View>
        <View style={ds.stat}>
          <Text style={[ds.cardTitle, { fontSize: 16, color: academicTheme.error }]}>
            {formatRupiah(unpaidAmount)}
          </Text>
          <Text style={ds.statLabel}>Belum Dibayar</Text>
        </View>
      </View>

      <Card>
        <Text style={ds.cardTitle}>Daftar Tagihan Denda ({filteredBills.length})</Text>
        {filteredBills.length ? (
          filteredBills.map((b) => (
            <View
              key={b.id}
              style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: academicTheme.border, gap: 4 }}
            >
              <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                <Text style={{ fontWeight: '700', color: academicTheme.text }}>
                  {b.studentName} ({b.studentNim || b.studentEmail})
                </Text>
                <StatusBadge status={b.status === 'paid' ? 'Diterima' : 'Menunggu'} />
              </View>
              <Text style={ds.small}>
                {b.practicumName} • {b.labName} • Tanggal Sesi: {b.sessionDate}
              </Text>
              <Text style={ds.small}>
                Nominal: <Text style={{ fontWeight: '700', color: academicTheme.text }}>{formatRupiah(b.amount)}</Text> • Terlambat: {b.lateDurationSeconds} dtk • Order Lunas: {b.paidOrderId || '-'}
              </Text>
            </View>
          ))
        ) : (
          <EmptyState message="Tidak ada tagihan denda sesuai filter periode/lab ini." />
        )}
      </Card>

      <Card>
        <Text style={ds.cardTitle}>Log Transaksi Midtrans Sandbox ({filteredPayments.length})</Text>
        {filteredPayments.length ? (
          filteredPayments.map((p) => (
            <View
              key={p.orderId}
              style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: academicTheme.border, gap: 2 }}
            >
              <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                <Text style={{ fontWeight: '700', color: academicTheme.text }}>{p.orderId}</Text>
                <StatusBadge
                  status={p.status === 'success' ? 'Hadir' : p.status === 'failed' ? 'Ditolak' : 'Menunggu'}
                />
              </View>
              <Text style={ds.small}>
                {p.studentName || p.studentUid} • {formatRupiah(p.amount)} • Metode: {p.paymentType || '-'} • Status Gateway: {p.midtransTransactionStatus || p.status}
              </Text>
              <Text style={ds.small}>
                Waktu: {p.createdAt ? new Date(p.createdAt).toLocaleString('id-ID') : '-'}
              </Text>
            </View>
          ))
        ) : (
          <Text style={ds.small}>Belum ada log transaksi pembayaran pada periode ini.</Text>
        )}
      </Card>
    </Screen>
  );
}
