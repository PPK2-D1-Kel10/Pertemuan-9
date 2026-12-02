import type { BillStatus, PaymentUiStatus } from '@/types';

export type MidtransStatusMappingResult = {
  uiStatus: PaymentUiStatus;
  billStatus: BillStatus;
  isRefundOrReversal: boolean;
  reason: string;
};

/**
 * Mapping status resmi Midtrans berdasarkan dokumentasi:
 * https://docs.midtrans.com/docs/https-notification-webhooks
 * https://docs.midtrans.com/reference/get-transaction-status
 */
export function mapMidtransStatus(params: {
  transactionStatus?: string;
  fraudStatus?: string;
}): MidtransStatusMappingResult {
  const txStatus = String(params.transactionStatus || '').trim().toLowerCase();
  const fraud = String(params.fraudStatus || '').trim().toLowerCase();

  if (txStatus === 'capture') {
    if (fraud === 'challenge') {
      return {
        uiStatus: 'pending',
        billStatus: 'unpaid',
        isRefundOrReversal: false,
        reason: 'Transaksi dalam pemeriksaan fraud (challenge).',
      };
    }
    if (fraud === 'deny') {
      return {
        uiStatus: 'failed',
        billStatus: 'unpaid',
        isRefundOrReversal: false,
        reason: 'Transaksi ditolak sistem anti-fraud Midtrans.',
      };
    }
    return {
      uiStatus: 'success',
      billStatus: 'paid',
      isRefundOrReversal: false,
      reason: 'Pembayaran kartu berhasil (capture accept).',
    };
  }

  if (txStatus === 'settlement') {
    return {
      uiStatus: 'success',
      billStatus: 'paid',
      isRefundOrReversal: false,
      reason: 'Pembayaran berhasil terverifikasi (settlement).',
    };
  }

  if (txStatus === 'pending' || txStatus === 'authorize') {
    return {
      uiStatus: 'pending',
      billStatus: 'unpaid',
      isRefundOrReversal: false,
      reason: 'Menunggu penyelesaian pembayaran di Midtrans Sandbox.',
    };
  }

  if (
    txStatus === 'refund' ||
    txStatus === 'partial_refund' ||
    txStatus === 'chargeback' ||
    txStatus === 'partial_chargeback'
  ) {
    return {
      uiStatus: 'failed',
      billStatus: 'unpaid',
      isRefundOrReversal: true,
      reason: `Transaksi dibalik/refund oleh gateway (${txStatus}).`,
    };
  }

  if (txStatus === 'deny' || txStatus === 'cancel' || txStatus === 'expire' || txStatus === 'failure') {
    return {
      uiStatus: 'failed',
      billStatus: 'unpaid',
      isRefundOrReversal: false,
      reason: `Pembayaran tidak berhasil (${txStatus}).`,
    };
  }

  return {
    uiStatus: 'pending',
    billStatus: 'unpaid',
    isRefundOrReversal: false,
    reason: `Status transaksi belum final (${txStatus || 'unknown'}).`,
  };
}

/**
 * Mencegah penurunan status transaksi sukses menjadi pending/failed akibat webhook lama
 * yang datang tidak berurutan (kecuali event refund/chargeback resmi).
 */
export function resolveMonotonicPaymentTransition(
  currentStatus: PaymentUiStatus,
  incoming: MidtransStatusMappingResult
): {
  shouldApply: boolean;
  nextStatus: PaymentUiStatus;
  nextBillStatus: BillStatus;
  ignoredReason?: string;
} {
  if (currentStatus === 'success') {
    if (incoming.isRefundOrReversal) {
      return {
        shouldApply: true,
        nextStatus: 'failed',
        nextBillStatus: 'unpaid',
      };
    }
    if (incoming.uiStatus !== 'success') {
      return {
        shouldApply: false,
        nextStatus: 'success',
        nextBillStatus: 'paid',
        ignoredReason: 'Transaksi sudah sukses; notifikasi lama (pending/failed) diabaikan.',
      };
    }
    return {
      shouldApply: false,
      nextStatus: 'success',
      nextBillStatus: 'paid',
      ignoredReason: 'Webhook duplikat untuk transaksi yang sudah sukses.',
    };
  }

  if (currentStatus === 'failed' && incoming.uiStatus === 'pending') {
    return {
      shouldApply: false,
      nextStatus: 'failed',
      nextBillStatus: 'unpaid',
      ignoredReason: 'Transaksi sudah gagal/kedaluwarsa; notifikasi pending lama diabaikan.',
    };
  }

  if (currentStatus === incoming.uiStatus) {
    return {
      shouldApply: false,
      nextStatus: currentStatus,
      nextBillStatus: 'unpaid',
      ignoredReason: 'Status transaksi tidak berubah.',
    };
  }

  return {
    shouldApply: true,
    nextStatus: incoming.uiStatus,
    nextBillStatus: incoming.billStatus,
  };
}

/**
 * Membandingkan gross_amount dari Midtrans (string misal "5000.00" atau "5000") terhadap nominal integer Rupiah.
 */
export function isMidtransGrossAmountMatching(
  grossAmountRaw: string | number | undefined,
  expectedRupiahInt: number
): boolean {
  if (grossAmountRaw === undefined || grossAmountRaw === null) return false;
  const parsed = Number(String(grossAmountRaw).trim());
  if (!Number.isFinite(parsed)) return false;
  return Math.round(parsed * 100) === Math.round(expectedRupiahInt * 100);
}
