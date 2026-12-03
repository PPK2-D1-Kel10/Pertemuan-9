/**
 * Backend Tepercaya Pertemuan-9 / Sprint 4 (Port 127.0.0.1:3003)
 *
 * Modul terpisah:
 * 1. Presensi Lokasi + Keterlambatan + Denda Otomatis (POST /api/attendance/check-in)
 * 2. Persetujuan Izin & Excused Absence (POST /api/leaves/review)
 * 3. Operasi Aslab: 3 Bulk Insert Terpisah, Transfer Membership, Claim Invitation
 * 4. Pembayaran Midtrans Snap Sandbox & Webhook Terverifikasi
 * 5. Klasifikasi Alasan Izin Gemini AI Free Tier (POST /api/classify)
 * 6. Health Check tanpa membocorkan secret (GET /health)
 */

const http = require('node:http');
const { getFirebaseAdminState } = require('./modules/firebaseAdminBackend.cjs');
const { handleP9AttendanceCheckIn } = require('./modules/attendanceFineValidator.cjs');
const { handleReviewLeave } = require('./modules/leaveApprovalHandler.cjs');
const {
  handleBulkImportLaboratories,
  handleBulkImportPraktikan,
  handleBulkImportAsprak,
  handleMembershipTransfer,
  handleClaimInvitations,
} = require('./modules/aslabOperations.cjs');
const {
  getMidtransConfig,
  handleCreatePayment,
  handleGetPaymentStatus,
  handleMidtransWebhook,
} = require('./modules/midtransPaymentService.cjs');
const { verifyGeminiFreeTierModel, handleP9LeaveClassify } = require('./modules/geminiClassifierP9.cjs');
const {
  handleRegisterDeviceToken,
  handleUnregisterDeviceToken,
  handleBusinessNotificationEvent,
} = require('./modules/fcmNotificationService.cjs');

const HOST = process.env.P9_BACKEND_HOST || process.env.IP || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const PORT = Number(process.env.P9_BACKEND_PORT || process.env.PORT || 3003);

const ALLOWED_ORIGINS = new Set(
  (
    process.env.P9_ALLOWED_ORIGINS ||
    'http://localhost:8081,http://localhost:8083,http://127.0.0.1:8083,https://praktiku-p9-kel10.web.app,https://praktiku-p9-kel10.firebaseapp.com'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);

const DEFAULT_MAX_BODY_BYTES = 16 * 1024;
const BULK_MAX_BODY_BYTES = 1024 * 1024; // 1 MB khusus endpoint bulk import CSV
const RATE_LIMIT_WINDOW_MS = 60000;
const RATE_LIMIT_MAX_REQUESTS = 45;
const rateBuckets = new Map();

function isRateLimited(key) {
  const now = Date.now();
  const recent = (rateBuckets.get(key) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateBuckets.set(key, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  return false;
}

function sendJson(res, statusCode, payload, allowedOrigin = null) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(payload));
}

function readRequestBody(req, maxBytes = DEFAULT_MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let oversized = false;
    req.on('data', (chunk) => {
      if (oversized) return;
      total += chunk.length;
      if (total > maxBytes) {
        oversized = true;
        const err = new Error(`Payload melebihi batas ukuran maksimum (${Math.round(maxBytes / 1024)}KB).`);
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!oversized) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

function createP9Server() {
  return http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const pathname = parsedUrl.pathname;

    // Webhook Midtrans dipanggil dari server Midtrans (tanpa CORS Origin browser & tanpa Firebase token)
    if (req.method === 'POST' && pathname === '/api/payments/midtrans/webhook') {
      try {
        const rawBody = await readRequestBody(req, DEFAULT_MAX_BODY_BYTES);
        await handleMidtransWebhook(req, res, { rawBody, sendJson });
      } catch (err) {
        sendJson(res, err.statusCode || 502, { error: err.message || 'Gagal memproses webhook.' });
      }
      return;
    }

    const origin = req.headers.origin;
    const isOriginAllowed = !origin || ALLOWED_ORIGINS.has(origin);
    const corsOrigin = origin && isOriginAllowed ? origin : null;

    if (origin && !isOriginAllowed) {
      sendJson(res, 403, { error: 'Origin tidak diizinkan oleh kebijakan CORS backend Pertemuan-9.' });
      return;
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin, Vary: 'Origin' } : {}),
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      });
      res.end();
      return;
    }

    if (req.method === 'GET' && pathname === '/health') {
      const adminState = getFirebaseAdminState();
      const geminiState = await verifyGeminiFreeTierModel(false);
      const midtransCfg = getMidtransConfig();
      sendJson(
        res,
        200,
        {
          status: 'ok',
          service: 'praktiKu-p9-backend',
          firebaseReady: adminState.ready,
          firebaseMode: adminState.mode,
          firebaseProjectId: adminState.projectId,
          firebaseError: adminState.ready ? null : adminState.error,
          fcmAdminReady: Boolean(adminState.messaging),
          locationValidationReady: adminState.ready,
          geminiConnected: geminiState.geminiConnected,
          model: geminiState.model,
          geminiMode: geminiState.geminiConnected ? 'gemini_live' : 'unavailable',
          midtransConnected: midtransCfg.configured,
          midtransEnv: midtransCfg.env,
          midtransClientKeyConfigured: midtransCfg.clientKeyConfigured,
          midtransSignatureKeyConfigured: midtransCfg.hasDedicatedSignatureKey,
          midtransMockMode: midtransCfg.mockActive,
          webhookConfigured: midtransCfg.webhookConfigured,
          runtimeFeatures: {
            demoAnywhereImmutable: true,
            midtransAuthoritativeSignature: true,
          },
          uptime: process.uptime(),
        },
        corsOrigin
      );
      return;
    }

    const ctxBase = { corsOrigin, sendJson, isRateLimited };

    try {
      if (req.method === 'POST' && pathname === '/api/attendance/check-in') {
        const rawBody = await readRequestBody(req, DEFAULT_MAX_BODY_BYTES);
        await handleP9AttendanceCheckIn(req, res, { ...ctxBase, rawBody });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/leaves/review') {
        const rawBody = await readRequestBody(req, DEFAULT_MAX_BODY_BYTES);
        await handleReviewLeave(req, res, { ...ctxBase, rawBody });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/classify') {
        const rawBody = await readRequestBody(req, DEFAULT_MAX_BODY_BYTES);
        await handleP9LeaveClassify(req, res, { ...ctxBase, rawBody });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/aslab/bulk-import/laboratories') {
        const rawBody = await readRequestBody(req, BULK_MAX_BODY_BYTES);
        await handleBulkImportLaboratories(req, res, { ...ctxBase, rawBody });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/aslab/bulk-import/praktikan') {
        const rawBody = await readRequestBody(req, BULK_MAX_BODY_BYTES);
        await handleBulkImportPraktikan(req, res, { ...ctxBase, rawBody });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/aslab/bulk-import/asprak') {
        const rawBody = await readRequestBody(req, BULK_MAX_BODY_BYTES);
        await handleBulkImportAsprak(req, res, { ...ctxBase, rawBody });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/aslab/memberships/transfer') {
        const rawBody = await readRequestBody(req, DEFAULT_MAX_BODY_BYTES);
        await handleMembershipTransfer(req, res, { ...ctxBase, rawBody });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/claim-invitations') {
        await handleClaimInvitations(req, res, ctxBase);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/payments/create') {
        const rawBody = await readRequestBody(req, DEFAULT_MAX_BODY_BYTES);
        await handleCreatePayment(req, res, { ...ctxBase, rawBody });
        return;
      }

      const statusMatch = pathname.match(/^\/api\/payments\/([A-Za-z0-9_-]{4,120})\/status$/);
      if (req.method === 'GET' && statusMatch) {
        await handleGetPaymentStatus(req, res, statusMatch[1], ctxBase);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/devices/register') {
        const rawBody = await readRequestBody(req, DEFAULT_MAX_BODY_BYTES);
        await handleRegisterDeviceToken(req, res, { ...ctxBase, rawBody });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/devices/unregister') {
        const rawBody = await readRequestBody(req, DEFAULT_MAX_BODY_BYTES);
        await handleUnregisterDeviceToken(req, res, { ...ctxBase, rawBody });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/notifications/event') {
        const rawBody = await readRequestBody(req, DEFAULT_MAX_BODY_BYTES);
        await handleBusinessNotificationEvent(req, res, { ...ctxBase, rawBody });
        return;
      }

      sendJson(res, 404, { error: 'Endpoint Pertemuan-9 tidak ditemukan.' }, corsOrigin);
    } catch (err) {
      const code = err?.statusCode || 502;
      sendJson(res, code, { error: err?.message || 'Terjadi kesalahan pada backend Pertemuan-9.' }, corsOrigin);
    }
  });
}

if (require.main === module) {
  const server = createP9Server();
  server.listen(PORT, HOST, async () => {
    const adminState = getFirebaseAdminState();
    const geminiState = await verifyGeminiFreeTierModel(true);
    const midtransCfg = getMidtransConfig();
    console.log(`[P9 Backend] Berjalan di http://${HOST}:${PORT}`);
    console.log(
      `[P9 Backend] Firebase Admin SDK : ${adminState.ready ? `SIAP (${adminState.mode})` : `BELUM SIAP (${adminState.mode})`}`
    );
    console.log(
      `[P9 Backend] Gemini AI          : ${geminiState.geminiConnected ? `TERHUBUNG (${geminiState.model})` : `BELUM TERHUBUNG (${geminiState.lastError})`}`
    );
    console.log(
      `[P9 Backend] Midtrans Sandbox   : ${midtransCfg.configured ? 'TERHUBUNG (sandbox)' : 'BELUM TERHUBUNG (MIDTRANS_SERVER_KEY kosong)'}`
    );
  });
}

module.exports = { createP9Server };
