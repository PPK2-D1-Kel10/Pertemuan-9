const crypto = require('node:crypto');
const {
  FieldValue,
  p9Col,
  p9Doc,
  fetchWithTimeout,
  authenticateRequest,
  buildAuditLogPayload,
} = require('./firebaseAdminBackend.cjs');
const { dispatchBusinessNotification, resolveLabRecipients } = require('./fcmNotificationService.cjs');

const MIDTRANS_SNAP_SANDBOX_URL = 'https://app.sandbox.midtrans.com/snap/v1/transactions';
const MIDTRANS_CORE_SANDBOX_BASE = 'https://api.sandbox.midtrans.com/v2';
const PENDING_REUSE_WINDOW_MS = 20 * 60 * 1000; // 20 menit

let mockGatewayTransport = null;

function setMidtransMockTransportForTest(transport) {
  mockGatewayTransport = transport;
}

function getMidtransConfig() {
  const serverKey = (process.env.MIDTRANS_SERVER_KEY || '').trim();
  const clientKey = (process.env.MIDTRANS_CLIENT_KEY || '').trim();
  const signatureSecretKey = (process.env.MIDTRANS_SIGNATURE_SECRET_KEY || '').trim();
  const env = (process.env.MIDTRANS_ENV || 'sandbox').trim().toLowerCase();
  const webhookUrl = (process.env.MIDTRANS_WEBHOOK_URL || process.env.MIDTRANS_PUBLIC_BASE_URL || '').trim();
  const isSandbox = env === 'sandbox';
  const configured = Boolean(mockGatewayTransport || (serverKey && isSandbox));
  return {
    serverKey,
    clientKeyConfigured: Boolean(clientKey),
    signatureSecretKey,
    hasDedicatedSignatureKey: Boolean(signatureSecretKey),
    env,
    isSandbox,
    webhookUrl,
    configured,
    webhookConfigured: Boolean(webhookUrl && webhookUrl.startsWith('https://')),
    mockActive: Boolean(mockGatewayTransport),
  };
}

function createHttpError(statusCode, message, extra = {}) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.extraPayload = extra;
  return err;
}

function formatRupiah(amount) {
  const safe = Math.trunc(Number(amount) || 0);
  return `Rp${Math.abs(safe).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

function computeMidtransSignature({ orderId, statusCode, grossAmount, serverKey }) {
  return crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest('hex');
}

function verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey, serverKey }) {
  if (!orderId || !statusCode || !grossAmount || !signatureKey || !serverKey) return false;
  const expected = computeMidtransSignature({ orderId, statusCode, grossAmount, serverKey });
  const a = Buffer.from(String(signatureKey).trim().toLowerCase(), 'utf8');
  const b = Buffer.from(expected.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function mapMidtransStatus(transactionStatus, fraudStatus) {
  const txStatus = String(transactionStatus || '').trim().toLowerCase();
  const fraud = String(fraudStatus || '').trim().toLowerCase();

  if (txStatus === 'capture') {
    if (fraud === 'challenge') {
      return { uiStatus: 'pending', billStatus: 'unpaid', isRefundOrReversal: false, reason: 'Fraud challenge' };
    }
    if (fraud === 'deny') {
      return { uiStatus: 'failed', billStatus: 'unpaid', isRefundOrReversal: false, reason: 'Fraud deny' };
    }
    return { uiStatus: 'success', billStatus: 'paid', isRefundOrReversal: false, reason: 'Capture accept' };
  }
  if (txStatus === 'settlement') {
    return { uiStatus: 'success', billStatus: 'paid', isRefundOrReversal: false, reason: 'Settlement' };
  }
  if (txStatus === 'pending' || txStatus === 'authorize') {
    return { uiStatus: 'pending', billStatus: 'unpaid', isRefundOrReversal: false, reason: 'Pending' };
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
      reason: `Reversal/Refund (${txStatus})`,
    };
  }
  if (txStatus === 'deny' || txStatus === 'cancel' || txStatus === 'expire' || txStatus === 'failure') {
    return { uiStatus: 'failed', billStatus: 'unpaid', isRefundOrReversal: false, reason: txStatus };
  }
  return { uiStatus: 'pending', billStatus: 'unpaid', isRefundOrReversal: false, reason: txStatus || 'unknown' };
}

function isGrossAmountMatching(grossAmountRaw, expectedInt) {
  const parsed = Number(String(grossAmountRaw ?? '').trim());
  if (!Number.isFinite(parsed)) return false;
  return Math.round(parsed * 100) === Math.round(expectedInt * 100);
}

function resolveMonotonicTransition(currentStatus, mapped) {
  if (currentStatus === 'success') {
    if (mapped.isRefundOrReversal) {
      return { shouldApply: true, nextStatus: 'failed', nextBillStatus: 'unpaid' };
    }
    return { shouldApply: false, nextStatus: 'success', nextBillStatus: 'paid' };
  }
  if (currentStatus === 'failed' && mapped.uiStatus === 'pending') {
    return { shouldApply: false, nextStatus: 'failed', nextBillStatus: 'unpaid' };
  }
  if (currentStatus === mapped.uiStatus) {
    return {
      shouldApply: false,
      nextStatus: currentStatus,
      nextBillStatus: currentStatus === 'success' ? 'paid' : 'unpaid',
    };
  }
  return {
    shouldApply: true,
    nextStatus: mapped.uiStatus,
    nextBillStatus: mapped.billStatus,
  };
}

async function callMidtransCreateSnap({ orderId, grossAmount, billData, studentName, studentEmail }) {
  const cfg = getMidtransConfig();
  if (!cfg.isSandbox) {
    throw createHttpError(400, 'Hanya Midtrans Sandbox yang diizinkan pada aplikasi praktikum ini.');
  }

  if (mockGatewayTransport) {
    return mockGatewayTransport.createSnap({ orderId, grossAmount, billData, studentName, studentEmail });
  }

  if (!cfg.serverKey) {
    throw createHttpError(
      503,
      'Midtrans Sandbox belum terhubung (MIDTRANS_SERVER_KEY belum diisi pada .env.backend.local).'
    );
  }

  const basicAuth = Buffer.from(`${cfg.serverKey}:`).toString('base64');
  const rawEmail = String(studentEmail || '').trim().toLowerCase();
  const safeCustomerEmail =
    rawEmail && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(rawEmail) && !rawEmail.endsWith('.local')
      ? rawEmail
      : 'praktikan.sandbox@example.ac.id';

  const payload = {
    transaction_details: {
      order_id: orderId,
      gross_amount: Math.trunc(grossAmount),
    },
    item_details: [
      {
        id: billData.sessionId || 'fine',
        price: Math.trunc(grossAmount),
        quantity: 1,
        name: `Denda ${String(billData.practicumName || 'Praktikum')}`.slice(0, 48),
      },
    ],
    customer_details: {
      first_name: String(studentName || 'Praktikan').slice(0, 50),
      email: safeCustomerEmail,
    },
  };

  const resp = await fetchWithTimeout(
    MIDTRANS_SNAP_SANDBOX_URL,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Basic ${basicAuth}`,
      },
      body: JSON.stringify(payload),
    },
    15000
  );

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.token || !data.redirect_url) {
    throw createHttpError(
      502,
      data?.error_messages?.[0] || data?.status_message || `Midtrans Snap gagal (${resp.status}).`
    );
  }

  return {
    snapToken: data.token,
    redirectUrl: data.redirect_url,
  };
}

async function callMidtransGetStatus(orderId) {
  const cfg = getMidtransConfig();
  if (!cfg.isSandbox) {
    throw createHttpError(400, 'Hanya Midtrans Sandbox yang diizinkan.');
  }

  if (mockGatewayTransport) {
    return mockGatewayTransport.getStatus(orderId);
  }

  if (!cfg.serverKey) {
    throw createHttpError(
      503,
      'Midtrans Sandbox belum terhubung (MIDTRANS_SERVER_KEY belum diisi pada .env.backend.local).'
    );
  }

  const basicAuth = Buffer.from(`${cfg.serverKey}:`).toString('base64');
  const resp = await fetchWithTimeout(
    `${MIDTRANS_CORE_SANDBOX_BASE}/${encodeURIComponent(orderId)}/status`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${basicAuth}`,
      },
    },
    12000
  );

  const data = await resp.json().catch(() => ({}));
  if (resp.status === 404 || data?.status_code === '404') {
    return {
      order_id: orderId,
      transaction_status: 'pending',
      status_code: '404',
      gross_amount: null,
      notFoundYet: true,
    };
  }
  if (!resp.ok) {
    throw createHttpError(502, data?.status_message || `Gagal memeriksa status Midtrans (${resp.status}).`);
  }
  return data;
}

/**
 * Menerapkan status hasil verifikasi Midtrans Get Status API ke payment & bill secara atomik
 * tanpa pernah mengubah catatan kehadiran atau keterlambatan Praktikan.
 */
async function applyVerifiedPaymentStatus(db, orderId, gatewayStatus, sourceLabel) {
  const nowIso = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const payRef = p9Doc(db, 'payments', orderId);
    const paySnap = await tx.get(payRef);
    if (!paySnap.exists) {
      throw createHttpError(404, 'Transaksi pembayaran tidak ditemukan.');
    }

    const payData = paySnap.data() || {};
    const billId = String(payData.billId || '');
    const billRef = p9Doc(db, 'bills', billId);
    const billSnap = await tx.get(billRef);
    if (!billSnap.exists) {
      throw createHttpError(404, 'Tagihan terkait transaksi ini tidak ditemukan.');
    }
    const billData = billSnap.data() || {};

    // Cocokkan order_id dan gross_amount bila transaksi sudah terbentuk di Midtrans
    if (gatewayStatus.order_id && gatewayStatus.order_id !== orderId) {
      throw createHttpError(400, 'Order ID dari gateway tidak cocok.');
    }
    if (
      !gatewayStatus.notFoundYet &&
      gatewayStatus.gross_amount !== null &&
      gatewayStatus.gross_amount !== undefined &&
      !isGrossAmountMatching(gatewayStatus.gross_amount, billData.amount)
    ) {
      throw createHttpError(400, 'Nominal gross_amount dari Midtrans tidak cocok dengan nominal tagihan Firestore.');
    }

    const mapped = mapMidtransStatus(gatewayStatus.transaction_status, gatewayStatus.fraud_status);
    const transition = resolveMonotonicTransition(payData.status || 'pending', mapped);

    // Jika tagihan sudah dibayar oleh orderId lain, tolak menandai paid ganda
    if (
      transition.shouldApply &&
      transition.nextStatus === 'success' &&
      billData.status === 'paid' &&
      billData.paidOrderId &&
      billData.paidOrderId !== orderId
    ) {
      tx.set(
        p9Col(db, 'auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: 'midtrans_webhook',
          actorRole: 'system_webhook',
          action: 'payment_duplicate_settlement_detected',
          targetType: 'payment',
          targetId: orderId,
          details: { billId, existingPaidOrderId: billData.paidOrderId, sourceLabel },
        })
      );
      return {
        orderId,
        billId,
        status: payData.status,
        billStatus: billData.status,
        applied: false,
        duplicateSettlement: true,
      };
    }

    if (!transition.shouldApply) {
      return {
        orderId,
        billId,
        status: transition.nextStatus,
        billStatus: billData.status,
        midtransTransactionStatus: gatewayStatus.transaction_status || payData.midtransTransactionStatus,
        paymentType: gatewayStatus.payment_type || payData.paymentType || null,
        applied: false,
      };
    }

    tx.update(payRef, {
      status: transition.nextStatus,
      midtransTransactionStatus: String(gatewayStatus.transaction_status || ''),
      midtransTransactionId: String(gatewayStatus.transaction_id || payData.midtransTransactionId || ''),
      fraudStatus: String(gatewayStatus.fraud_status || ''),
      paymentType: String(gatewayStatus.payment_type || payData.paymentType || ''),
      settlementTime:
        transition.nextStatus === 'success'
          ? String(gatewayStatus.settlement_time || nowIso)
          : payData.settlementTime || null,
      failureReason: transition.nextStatus === 'failed' ? mapped.reason : null,
      refunded: Boolean(mapped.isRefundOrReversal),
      updatedAt: nowIso,
    });

    // Update status tagihan saja (TIDAK menyentuh koleksi attendance!)
    if (transition.nextStatus === 'success') {
      tx.update(billRef, {
        status: 'paid',
        paidAt: String(gatewayStatus.settlement_time || nowIso),
        paidOrderId: orderId,
        updatedAt: nowIso,
      });

      // Deduplikasi notifikasi pembayaran sukses berbasis event ID
      const notifRef = p9Doc(db, 'notifications', `notif_pay_ok_${orderId}`);
      tx.set(notifRef, {
        recipientUid: billData.studentUid,
        type: 'payment_success',
        title: 'Pembayaran Denda Berhasil',
        message: `Pembayaran denda ${formatRupiah(billData.amount)} untuk ${billData.practicumName} (${orderId}) telah diverifikasi berhasil.`,
        billId,
        paymentId: orderId,
        isRead: false,
        readAt: null,
        createdAt: nowIso,
        serverTimestamp: FieldValue.serverTimestamp(),
      });
    } else if (transition.nextStatus === 'pending') {
      const notifRef = p9Doc(db, 'notifications', `notif_pay_pending_${orderId}`);
      tx.set(notifRef, {
        recipientUid: billData.studentUid,
        type: 'payment_pending',
        title: 'Menunggu Pembayaran Denda',
        message: `Transaksi ${orderId} sebesar ${formatRupiah(billData.amount)} untuk ${billData.practicumName} berstatus pending. Selesaikan pembayaran di Midtrans Sandbox.`,
        billId,
        paymentId: orderId,
        isRead: false,
        readAt: null,
        createdAt: nowIso,
        serverTimestamp: FieldValue.serverTimestamp(),
      });
    } else if (transition.nextStatus === 'failed') {
      const nextBillUpdate = {
        status: 'unpaid',
        activeOrderId: billData.activeOrderId === orderId ? null : billData.activeOrderId,
        updatedAt: nowIso,
      };
      if (mapped.isRefundOrReversal) {
        nextBillUpdate.paidAt = null;
        nextBillUpdate.paidOrderId = null;
      }
      tx.update(billRef, nextBillUpdate);

      const notifRef = p9Doc(db, 'notifications', `notif_pay_fail_${orderId}`);
      tx.set(notifRef, {
        recipientUid: billData.studentUid,
        type: 'payment_failed',
        title: mapped.isRefundOrReversal ? 'Transaksi Pembayaran Dibalik/Refund' : 'Pembayaran Denda Gagal',
        message: `Transaksi ${orderId} untuk ${billData.practicumName} berstatus gagal (${mapped.reason}). Silakan coba pembayaran ulang bila tagihan masih aktif.`,
        billId,
        paymentId: orderId,
        isRead: false,
        readAt: null,
        createdAt: nowIso,
        serverTimestamp: FieldValue.serverTimestamp(),
      });
    }

    tx.set(
      p9Col(db, 'auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: sourceLabel === 'webhook' ? 'midtrans_webhook' : billData.studentUid,
        actorRole: sourceLabel === 'webhook' ? 'system_webhook' : 'praktikan',
        action: `payment_status_${transition.nextStatus}`,
        targetType: 'payment',
        targetId: orderId,
        details: {
          billId,
          midtransTransactionStatus: gatewayStatus.transaction_status,
          fraudStatus: gatewayStatus.fraud_status || null,
          refunded: Boolean(mapped.isRefundOrReversal),
          sourceLabel,
        },
      })
    );

    return {
      orderId,
      billId,
      status: transition.nextStatus,
      billStatus: transition.nextBillStatus,
      midtransTransactionStatus: gatewayStatus.transaction_status || '',
      paymentType: gatewayStatus.payment_type || payData.paymentType || null,
      refunded: Boolean(mapped.isRefundOrReversal),
      applied: true,
      _notifyMeta: {
        studentUid: billData.studentUid,
        studentName: billData.studentName || 'Praktikan',
        labId: billData.labId || payData.labId || '',
        practicumName: billData.practicumName || 'Praktikum',
        amount: billData.amount || 0,
        reason: mapped.reason,
      },
    };
  });
}

async function dispatchPaymentPushAfterApply(db, synced) {
  if (!synced?.applied || !synced?._notifyMeta?.studentUid) return;
  const meta = synced._notifyMeta;
  if (synced.status === 'success') {
    await dispatchBusinessNotification(db, {
      eventKey: `pay_ok_${synced.orderId}`,
      type: 'payment_success',
      title: 'Pembayaran Denda Berhasil',
      message: `Pembayaran denda ${formatRupiah(meta.amount)} untuk ${meta.practicumName} (${synced.orderId}) telah diverifikasi berhasil.`,
      link: `/bills/${synced.billId}`,
      recipientUids: [meta.studentUid],
      billId: synced.billId,
      paymentId: synced.orderId,
      labId: meta.labId || null,
      skipInAppWrite: true,
    }).catch(() => {});

    if (meta.labId) {
      const aslabRecipients = await resolveLabRecipients(db, meta.labId, {
        includeAslab: true,
        excludeUid: meta.studentUid,
      }).catch(() => []);
      if (aslabRecipients.length > 0) {
        await dispatchBusinessNotification(db, {
          eventKey: `pay_ok_aslab_${synced.orderId}`,
          type: 'payment_success',
          title: 'Pembayaran Denda Praktikan Lunas',
          message: `${meta.studentName} telah melunasi denda ${formatRupiah(meta.amount)} pada ${meta.practicumName} (${synced.orderId}).`,
          link: '/aslab-dashboard',
          recipientUids: aslabRecipients,
          billId: synced.billId,
          paymentId: synced.orderId,
          labId: meta.labId,
        }).catch(() => {});
      }
    }
  } else if (synced.status === 'failed') {
    await dispatchBusinessNotification(db, {
      eventKey: `pay_fail_${synced.orderId}`,
      type: 'payment_failed',
      title: synced.refunded ? 'Transaksi Pembayaran Dibalik/Refund' : 'Pembayaran Denda Gagal',
      message: `Transaksi ${synced.orderId} untuk ${meta.practicumName} berstatus gagal (${meta.reason}).`,
      link: `/bills/${synced.billId}`,
      recipientUids: [meta.studentUid],
      billId: synced.billId,
      paymentId: synced.orderId,
      labId: meta.labId || null,
      skipInAppWrite: true,
    }).catch(() => {});
  }
}

/**
 * POST /api/payments/create
 * Membuat atau menggunakan ulang Snap payment attempt secara idempotent.
 * Nominal dibaca mutlak dari Firestore (menolak manipulasi nominal client).
 */
async function handleCreatePayment(req, res, { rawBody, corsOrigin, sendJson, isRateLimited }) {
  const caller = await authenticateRequest(req);
  if (caller.role !== 'praktikan') {
    sendJson(res, 403, { error: 'Hanya Praktikan pemilik tagihan yang dapat membuat pembayaran.' }, corsOrigin);
    return;
  }

  const clientIp = req.socket?.remoteAddress || '127.0.0.1';
  if (isRateLimited(`pay:${clientIp}:${caller.uid}`)) {
    sendJson(res, 429, { error: 'Terlalu banyak permintaan pembayaran. Coba lagi sebentar.' }, corsOrigin);
    return;
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  const billId = typeof body.billId === 'string' ? body.billId.trim() : '';
  if (!billId || !/^[a-zA-Z0-9_-]{3,160}$/.test(billId)) {
    sendJson(res, 400, { error: 'Identitas tagihan (billId) tidak valid.' }, corsOrigin);
    return;
  }

  // Tolak tegas apabila client mencoba memanipulasi nominal atau studentUid
  const db = caller.db;
  const billRef = p9Doc(db, 'bills', billId);

  try {
    const preCheck = await db.runTransaction(async (tx) => {
      const billSnap = await tx.get(billRef);
      if (!billSnap.exists) {
        throw createHttpError(404, 'Tagihan denda tidak ditemukan.');
      }
      const billData = billSnap.data() || {};
      if (billData.studentUid !== caller.uid) {
        throw createHttpError(403, 'Anda tidak berhak membayar tagihan milik pengguna lain.');
      }
      if (billData.status === 'paid') {
        throw createHttpError(409, 'Tagihan ini sudah berstatus lunas.');
      }
      if (billData.status !== 'unpaid') {
        throw createHttpError(400, `Tagihan tidak dapat dibayar (status: ${billData.status}).`);
      }
      if (!Number.isInteger(billData.amount) || billData.amount <= 0) {
        throw createHttpError(400, 'Nominal tagihan tidak valid.');
      }
      if (body.amount !== undefined && Number(body.amount) !== billData.amount) {
        throw createHttpError(400, 'Manipulasi nominal pembayaran terdeteksi dan ditolak oleh server.');
      }

      // Idempotency: gunakan ulang transaksi pending aktif yang masih layak pakai
      if (billData.activeOrderId) {
        const activeSnap = await tx.get(p9Doc(db, 'payments', billData.activeOrderId));
        if (activeSnap.exists) {
          const activePay = activeSnap.data() || {};
          const ageMs = Date.now() - Date.parse(activePay.createdAt || '');
          if (
            activePay.status === 'pending' &&
            activePay.snapToken &&
            activePay.redirectUrl &&
            Number.isFinite(ageMs) &&
            ageMs < PENDING_REUSE_WINDOW_MS
          ) {
            return { reuse: true, payment: { id: activeSnap.id, ...activePay } };
          }
        }
      }

      // Reservasi orderId baru secara atomik agar request bersamaan tidak memicu transaksi ganda
      const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
      const shortBill = billId.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase();
      const orderId = `PK9-${shortBill}-${Date.now().toString(36).toUpperCase()}-${suffix}`;
      const nowIso = new Date().toISOString();

      tx.update(billRef, {
        activeOrderId: orderId,
        updatedAt: nowIso,
      });

      tx.set(p9Doc(db, 'payments', orderId), {
        orderId,
        billId,
        studentUid: caller.uid,
        studentName: caller.name,
        courseId: billData.courseId || '',
        labId: billData.labId || '',
        labName: billData.labName || '',
        sessionId: billData.sessionId || '',
        practicumName: billData.practicumName || '',
        sessionDate: billData.sessionDate || '',
        amount: billData.amount,
        gateway: 'midtrans_sandbox',
        status: 'pending',
        snapToken: '',
        redirectUrl: '',
        createdAt: nowIso,
        updatedAt: nowIso,
        serverTimestamp: FieldValue.serverTimestamp(),
      });

      return { reuse: false, orderId, billData, nowIso };
    });

    if (preCheck.reuse) {
      sendJson(res, 200, { reused: true, payment: preCheck.payment }, corsOrigin);
      return;
    }

    let snapResult;
    try {
      snapResult = await callMidtransCreateSnap({
        orderId: preCheck.orderId,
        grossAmount: preCheck.billData.amount,
        billData: preCheck.billData,
        studentName: caller.name,
        studentEmail: caller.email,
      });
    } catch (gatewayErr) {
      // Tandai attempt gagal & bebaskan activeOrderId agar pengguna bisa mencoba ulang dengan bersih
      const failIso = new Date().toISOString();
      await db.runTransaction(async (tx) => {
        const bSnap = await tx.get(billRef);
        tx.update(p9Doc(db, 'payments', preCheck.orderId), {
          status: 'failed',
          failureReason: gatewayErr.message || 'Gagal menghubungi Midtrans Sandbox.',
          updatedAt: failIso,
        });
        if (bSnap.exists && bSnap.data()?.activeOrderId === preCheck.orderId) {
          tx.update(billRef, { activeOrderId: null, updatedAt: failIso });
        }
      });
      throw gatewayErr;
    }

    const updatedIso = new Date().toISOString();
    await p9Doc(db, 'payments', preCheck.orderId).update({
      snapToken: snapResult.snapToken,
      redirectUrl: snapResult.redirectUrl,
      updatedAt: updatedIso,
    });

    sendJson(
      res,
      201,
      {
        reused: false,
        payment: {
          id: preCheck.orderId,
          orderId: preCheck.orderId,
          billId,
          amount: preCheck.billData.amount,
          gateway: 'midtrans_sandbox',
          status: 'pending',
          snapToken: snapResult.snapToken,
          redirectUrl: snapResult.redirectUrl,
          createdAt: preCheck.nowIso,
        },
      },
      corsOrigin
    );
  } catch (err) {
    if (err?.statusCode) {
      sendJson(res, err.statusCode, { error: err.message }, corsOrigin);
      return;
    }
    sendJson(res, 502, { error: err?.message || 'Gagal membuat transaksi pembayaran.' }, corsOrigin);
  }
}

/**
 * GET /api/payments/:orderId/status
 * Refresh status pembayaran melalui Midtrans Get Status API di sisi server.
 */
async function handleGetPaymentStatus(req, res, orderId, { corsOrigin, sendJson }) {
  const caller = await authenticateRequest(req);
  const db = caller.db;

  try {
    const paySnap = await p9Doc(db, 'payments', orderId).get();
    if (!paySnap.exists) {
      sendJson(res, 404, { error: 'Transaksi pembayaran tidak ditemukan.' }, corsOrigin);
      return;
    }
    const payData = paySnap.data() || {};

    if (caller.role === 'praktikan' && payData.studentUid !== caller.uid) {
      sendJson(res, 403, { error: 'Anda tidak berhak melihat status transaksi pengguna lain.' }, corsOrigin);
      return;
    }
    if (caller.role === 'asprak') {
      sendJson(res, 403, { error: 'Asprak tidak memiliki otorisasi pengelolaan transaksi pembayaran.' }, corsOrigin);
      return;
    }
    if (caller.role === 'aslab' && payData.labId) {
      const labSnap = await p9Doc(db, 'laboratories', payData.labId).get();
      if (labSnap.exists && labSnap.data()?.aslabUid !== caller.uid) {
        sendJson(res, 403, { error: 'Transaksi berada di luar laboratorium tanggung jawab Anda.' }, corsOrigin);
        return;
      }
    }

    const gatewayStatus = await callMidtransGetStatus(orderId);
    const synced = await applyVerifiedPaymentStatus(db, orderId, gatewayStatus, 'status_poll');
    await dispatchPaymentPushAfterApply(db, synced);
    const { _notifyMeta, ...publicSynced } = synced;

    sendJson(res, 200, publicSynced, corsOrigin);
  } catch (err) {
    if (err?.statusCode) {
      sendJson(res, err.statusCode, { error: err.message }, corsOrigin);
      return;
    }
    sendJson(res, 502, { error: err?.message || 'Gagal memeriksa status pembayaran.' }, corsOrigin);
  }
}

/**
 * POST /api/payments/midtrans/webhook
 * Endpoint publik khusus Midtrans HTTP Notification Webhook (TIDAK membutuhkan Firebase ID token).
 * Melakukan verifikasi SHA-512 signature_key + konfirmasi ulang ke Midtrans Get Status API.
 */
async function handleMidtransWebhook(req, res, { rawBody, sendJson }) {
  const { requireFirebaseAdmin } = require('./firebaseAdminBackend.cjs');

  let payload;
  try {
    payload = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Webhook JSON tidak valid.' });
    return;
  }

  const orderId = String(payload.order_id || '').trim();
  const statusCode = String(payload.status_code || '').trim();
  const grossAmount = String(payload.gross_amount || '').trim();
  const signatureKey = String(payload.signature_key || '').trim();

  const cfg = getMidtransConfig();
  const candidateKeys = [];
  if (cfg.signatureSecretKey) candidateKeys.push(cfg.signatureSecretKey);
  if (cfg.serverKey && !candidateKeys.includes(cfg.serverKey)) candidateKeys.push(cfg.serverKey);
  if (mockGatewayTransport?.serverKey && !candidateKeys.includes(mockGatewayTransport.serverKey)) {
    candidateKeys.push(mockGatewayTransport.serverKey);
  }
  if (candidateKeys.length === 0) {
    sendJson(res, 503, { error: 'MIDTRANS_SERVER_KEY / MIDTRANS_SIGNATURE_SECRET_KEY belum dikonfigurasi di backend.' });
    return;
  }

  let validSig = candidateKeys.some((key) =>
    verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      signatureKey,
      serverKey: key,
    })
  );

  let authoritativeStatus = null;
  try {
    const { db } = requireFirebaseAdmin();

    // Fallback aman untuk akun Midtrans Sandbox yang memakai kunci signature internal berbeda dari SB-Mid-server-*:
    // verifikasi orderId eksis di Firestore, ambil status otoritatif langsung dari Midtrans Get Status API,
    // lalu bandingkan signature_key dengan timingSafeEqual sebelum memproses transaksi.
    if (!validSig && orderId && /^[a-f0-9]{128}$/i.test(signatureKey)) {
      const existingPay = await p9Doc(db, 'payments', orderId).get();
      if (existingPay.exists) {
        authoritativeStatus = await callMidtransGetStatus(orderId);
        const authSig = String(authoritativeStatus?.signature_key || '').trim().toLowerCase();
        const incomingSig = signatureKey.toLowerCase();
        if (
          authSig &&
          authSig.length === incomingSig.length &&
          crypto.timingSafeEqual(Buffer.from(incomingSig, 'utf8'), Buffer.from(authSig, 'utf8'))
        ) {
          validSig = true;
        }
      }
    }

    if (!validSig) {
      sendJson(res, 401, { error: 'Signature webhook Midtrans tidak valid.' });
      return;
    }

    // Konfirmasi status terbaru langsung dari Midtrans Get Status API (anti spoof notification)
    if (!authoritativeStatus) {
      authoritativeStatus = await callMidtransGetStatus(orderId);
    }
    const synced = await applyVerifiedPaymentStatus(db, orderId, authoritativeStatus, 'webhook');
    await dispatchPaymentPushAfterApply(db, synced);
    const { _notifyMeta, ...publicSynced } = synced;
    sendJson(res, 200, { received: true, ...publicSynced });
  } catch (err) {
    if (err?.statusCode) {
      sendJson(res, err.statusCode, { error: err.message });
      return;
    }
    sendJson(res, 502, { error: err?.message || 'Gagal memproses webhook Midtrans.' });
  }
}

module.exports = {
  getMidtransConfig,
  computeMidtransSignature,
  verifyMidtransSignature,
  mapMidtransStatus,
  resolveMonotonicTransition,
  setMidtransMockTransportForTest,
  handleCreatePayment,
  handleGetPaymentStatus,
  handleMidtransWebhook,
};
