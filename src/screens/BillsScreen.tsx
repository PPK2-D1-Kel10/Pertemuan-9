import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AlertBanner, Button, Card, EmptyState, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { checkP9BackendHealth, type P9BackendHealth } from '@/services/aiService';
import { subscribeStudentBills } from '@/services/paymentService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { FineBill } from '@/types';
import { formatRupiah } from '@/utils/latenessAndFine';

export default function BillsScreen() {
  const { user, isPraktikan } = useAuth();
  const [bills, setBills] = useState<FineBill[]>([]);
  const [filter, setFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [health, setHealth] = useState<P9BackendHealth | null>(null);

  useEffect(() => {
    void checkP9BackendHealth().then(setHealth);
  }, []);

  useEffect(() => {
    if (!user || !isPraktikan) return;
    const unsub = subscribeStudentBills(user.uid, setBills);
    return () => unsub();
  }, [user, isPraktikan]);

  if (!isPraktikan) {
    return (
      <Screen title="Tagihan Denda" subtitle="Daftar tagihan keterlambatan Praktikan.">
        <EmptyState message="Halaman tagihan denda pribadi hanya tersedia untuk akun Praktikan." />
      </Screen>
    );
  }

  const unpaidTotal = bills.filter((b) => b.status === 'unpaid').reduce((s, b) => s + b.amount, 0);
  const paidTotal = bills.filter((b) => b.status === 'paid').reduce((s, b) => s + b.amount, 0);
  const filtered = bills.filter((b) => filter === 'all' || b.status === filter);

  return (
    <Screen
      title="Tagihan Denda Keterlambatan"
      subtitle="Kelola tagihan otomatis akibat keterlambatan presensi dan selesaikan melalui Midtrans Sandbox."
    >
      <AlertBanner
        type="warning"
        message="SANDBOX / SIMULASI PEMBAYARAN — Hanya menggunakan Midtrans Sandbox (bukan uang asli)."
      />

      {health ? (
        <AlertBanner
          type={health.midtransConnected ? 'success' : 'info'}
          message={
            health.midtransConnected
              ? `Midtrans Sandbox Terhubung (${health.midtransEnv}) • Webhook Publik: ${health.webhookConfigured ? 'Terkonfigurasi' : 'Gunakan Refresh Status Backend'}`
              : 'Midtrans Sandbox: Belum Terhubung (MIDTRANS_SERVER_KEY belum diisi pada .env.backend.local). Tidak ada transaksi simulasi palsu.'
          }
        />
      ) : null}

      <View style={ds.stats}>
        <View style={ds.stat}>
          <Text style={[ds.cardTitle, { fontSize: 16, color: academicTheme.error }]}>
            {formatRupiah(unpaidTotal)}
          </Text>
          <Text style={ds.statLabel}>Belum Dibayar</Text>
        </View>
        <View style={ds.stat}>
          <Text style={[ds.cardTitle, { fontSize: 16, color: academicTheme.success }]}>
            {formatRupiah(paidTotal)}
          </Text>
          <Text style={ds.statLabel}>Sudah Lunas</Text>
        </View>
        <View style={ds.stat}>
          <Text style={ds.statNumber}>{bills.length}</Text>
          <Text style={ds.statLabel}>Total Tagihan</Text>
        </View>
      </View>

      <View style={ds.filters}>
        {(
          [
            { key: 'all', label: 'Semua' },
            { key: 'unpaid', label: 'Belum Dibayar' },
            { key: 'paid', label: 'Lunas' },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.key}
            onPress={() => setFilter(item.key)}
            style={[ds.filter, filter === item.key && ds.filterActive]}
          >
            <Text style={[ds.filterText, filter === item.key && ds.filterActiveText]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>

      {filtered.length ? (
        filtered.map((bill) => (
          <Card key={bill.id}>
            <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
              <View style={ds.grow}>
                <Text style={ds.cardTitle}>{bill.practicumName}</Text>
                <Text style={ds.small}>
                  {bill.labName} • Tanggal Sesi: {bill.sessionDate}
                </Text>
              </View>
              <StatusBadge status={bill.status === 'paid' ? 'Diterima' : 'Menunggu'} />
            </View>
            <Text style={{ fontSize: 20, fontWeight: '800', color: academicTheme.text }}>
              {formatRupiah(bill.amount)}
            </Text>
            <Text style={ds.small}>
              Terlambat {bill.lateDurationSeconds} detik (melewati grace period {bill.gracePeriodMinutes} menit).
            </Text>
            <Button
              label={bill.status === 'paid' ? 'Lihat Bukti & Detail' : 'Detail & Bayar Sekarang'}
              variant={bill.status === 'paid' ? 'secondary' : 'primary'}
              onPress={() =>
                router.push({
                  pathname: '/bills/[billId]',
                  params: { billId: bill.id },
                })
              }
            />
          </Card>
        ))
      ) : (
        <EmptyState message="Tidak ada tagihan denda pada kategori ini. Pertahankan presensi tepat waktu!" />
      )}
    </Screen>
  );
}
