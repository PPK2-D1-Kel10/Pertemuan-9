import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { AlertBanner, Button, Card, EmptyState, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { checkP9BackendHealth, type P9BackendHealth } from '@/services/aiService';
import {
  createMidtransPayment,
  refreshMidtransPaymentStatus,
  subscribeBillDetail,
  subscribeStudentPayments,
} from '@/services/paymentService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { FineBill, PaymentAttempt } from '@/types';
import { formatRupiah } from '@/utils/latenessAndFine';

export default function BillDetailScreen() {
  const { billId: rawBillId } = useLocalSearchParams<{ billId?: string | string[] }>();
  const billId = Array.isArray(rawBillId) ? rawBillId[0] : rawBillId || '';
  const { user, isPraktikan } = useAuth();

  const [bill, setBill] = useState<FineBill | null>(null);
  const [attempts, setAttempts] = useState<PaymentAttempt[]>([]);
  const [health, setHealth] = useState<P9BackendHealth | null>(null);
  const [paying, setPaying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  useEffect(() => {
    void checkP9BackendHealth().then(setHealth);
  }, []);

  useEffect(() => {
    if (!user || !billId) return;
    const u1 = subscribeBillDetail(billId, setBill);
    const u2 = subscribeStudentPayments(user.uid, (list) => {
      setAttempts(list.filter((p) => p.billId === billId));
    });
    return () => {
      u1();
      u2();
    };
  }, [user, billId]);

  if (!bill) {
    return (
      <Screen title="Detail Tagihan" subtitle="Memuat informasi tagihan denda.">
        <EmptyState message="Tagihan tidak ditemukan atau tidak dapat diakses." />
        <Button label="Kembali ke Daftar Tagihan" variant="secondary" onPress={() => router.replace('/bills')} />
      </Screen>
    );
  }

  const activeOrderId = bill.activeOrderId || attempts[0]?.orderId || null;

  const handlePayNow = async () => {
    setPaying(true);
    setFeedback(null);
    try {
      const { payment, reused } = await createMidtransPayment(bill.id);
      setFeedback({
        type: 'info',
        message: reused
          ? `Menggunakan transaksi pending aktif (${payment.orderId}). Selesaikan pembayaran di jendela Midtrans Sandbox lalu tekan Periksa Status Pembayaran.`
          : `Transaksi Midtrans Sandbox dibuat (${payment.orderId}). Status hanya berubah menjadi Lunas setelah verifikasi backend.`,
      });

      if (payment.redirectUrl) {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.open(payment.redirectUrl, '_blank', 'noopener,noreferrer');
        } else {
          await WebBrowser.openBrowserAsync(payment.redirectUrl);
        }
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Gagal memulai pembayaran Midtrans Sandbox.',
      });
    } finally {
      setPaying(false);
    }
  };

  const handleRefreshStatus = async (orderIdToCheck: string) => {
    setRefreshing(true);
    setFeedback(null);
    try {
      const synced = await refreshMidtransPaymentStatus(orderIdToCheck);
      setFeedback({
        type: synced.status === 'success' ? 'success' : synced.status === 'failed' ? 'error' : 'info',
        message: `Status terverifikasi dari backend Midtrans (${synced.orderId}): ${synced.status.toUpperCase()} (${synced.midtransTransactionStatus || '-'}).`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Gagal memeriksa status transaksi di backend.',
      });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Screen
      title="Detail Tagihan & Pembayaran"
      subtitle="Pembayaran denda keterlambatan melalui Midtrans Snap Sandbox dengan verifikasi sisi server."
    >
      <AlertBanner
        type="warning"
        message="SANDBOX / SIMULASI PEMBAYARAN — Status lunas tidak pernah ditetapkan dari redirect browser; wajib melalui verifikasi backend Midtrans Get Status / Webhook."
      />

      {health && !health.midtransConnected ? (
        <AlertBanner
          type="info"
          message="Midtrans Sandbox belum terhubung (MIDTRANS_SERVER_KEY belum diisi pada .env.backend.local)."
        />
      ) : null}

      <Card>
        <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Text style={ds.cardTitle}>{bill.practicumName}</Text>
          <StatusBadge status={bill.status === 'paid' ? 'Diterima' : 'Menunggu'} />
        </View>
        <Text style={{ fontSize: 28, fontWeight: '800', color: academicTheme.primary }}>
          {formatRupiah(bill.amount)}
        </Text>
        <View style={ds.divider} />
        <Text style={ds.small}>Laboratorium: {bill.labName}</Text>
        <Text style={ds.small}>Tanggal Sesi: {bill.sessionDate}</Text>
        <Text style={ds.small}>ID Tagihan: {bill.id}</Text>
        <Text style={ds.small}>
          Durasi Terlambat: {bill.lateDurationSeconds} detik (Grace Period: {bill.gracePeriodMinutes} menit)
        </Text>
        <Text style={ds.small}>
          Status Tagihan: {bill.status === 'paid' ? `Lunas (${bill.paidOrderId || '-'})` : 'Belum Dibayar'}
        </Text>

        {feedback ? <AlertBanner type={feedback.type} message={feedback.message} /> : null}

        {isPraktikan ? (
          <View style={ds.wrap}>
            {bill.status === 'unpaid' ? (
              <Button
                label="Bayar Sekarang (Midtrans Sandbox)"
                onPress={handlePayNow}
                loading={paying}
                disabled={paying || refreshing}
              />
            ) : null}
            {activeOrderId ? (
              <Button
                label="Periksa Status Pembayaran"
                variant="secondary"
                onPress={() => handleRefreshStatus(activeOrderId)}
                loading={refreshing}
                disabled={refreshing || paying}
              />
            ) : null}
          </View>
        ) : null}
      </Card>

      <Card>
        <Text style={ds.cardTitle}>Riwayat Percobaan Pembayaran ({attempts.length})</Text>
        {attempts.length ? (
          attempts.map((p) => (
            <View
              key={p.orderId}
              style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: academicTheme.border, gap: 4 }}
            >
              <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                <Text style={{ fontWeight: '700', color: academicTheme.text }}>{p.orderId}</Text>
                <StatusBadge
                  status={p.status === 'success' ? 'Hadir' : p.status === 'failed' ? 'Ditolak' : 'Menunggu'}
                />
              </View>
              <Text style={ds.small}>
                Nominal: {formatRupiah(p.amount)} • Metode: {p.paymentType || '-'} • Midtrans: {p.midtransTransactionStatus || p.status}
              </Text>
              <Text style={ds.small}>
                Dibuat: {p.createdAt ? new Date(p.createdAt).toLocaleString('id-ID') : '-'}
              </Text>
              {p.status === 'pending' && p.redirectUrl ? (
                <View style={ds.wrap}>
                  <Button
                    label="Buka Checkout Lagi"
                    variant="secondary"
                    onPress={() => {
                      if (Platform.OS === 'web' && typeof window !== 'undefined') {
                        window.open(p.redirectUrl, '_blank', 'noopener,noreferrer');
                      } else if (p.redirectUrl) {
                        void WebBrowser.openBrowserAsync(p.redirectUrl);
                      }
                    }}
                  />
                  <Button
                    label="Refresh Status"
                    variant="secondary"
                    onPress={() => handleRefreshStatus(p.orderId)}
                    loading={refreshing}
                  />
                </View>
              ) : null}
            </View>
          ))
        ) : (
          <Text style={ds.small}>Belum ada percobaan transaksi pembayaran untuk tagihan ini.</Text>
        )}
      </Card>

      <Button label="Kembali ke Tagihan" variant="secondary" onPress={() => router.replace('/bills')} />
    </Screen>
  );
}
