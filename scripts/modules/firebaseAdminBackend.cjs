const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const adminApp = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { getMessaging } = require('firebase-admin/messaging');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const P9_ROOT_COLLECTION = 'pertemuan9Data';
const P9_APP_DOC = 'app';

function loadEnvFile(filePath, { override = false } = {}) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (override || process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(ROOT_DIR, '.env.backend.local'), { override: true });
loadEnvFile(path.join(ROOT_DIR, '.env'), { override: false });

function normalizeRole(raw) {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower === 'aslab') return 'aslab';
  if (lower === 'asprak' || lower === 'asisten') return 'asprak';
  return 'praktikan';
}

function getFirebaseProjectId() {
  return (process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || 'zerovaapp').trim();
}

function isEmulatorMode() {
  return Boolean(
    (process.env.FIRESTORE_EMULATOR_HOST || '').trim() ||
      (process.env.FIREBASE_AUTH_EMULATOR_HOST || '').trim()
  );
}

function detectAdminCredentialSource() {
  if (isEmulatorMode()) {
    return { ready: true, mode: 'emulator', reason: null };
  }
  const saPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  if (saPath && fs.existsSync(saPath)) {
    return { ready: true, mode: 'service_account_file', saPath, reason: null };
  }
  const inlineJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (inlineJson) {
    return { ready: true, mode: 'service_account_json', inlineJson, reason: null };
  }
  const adcWin = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'gcloud', 'application_default_credentials.json');
  const adcUnix = path.join(os.homedir(), '.config', 'gcloud', 'application_default_credentials.json');
  if (fs.existsSync(adcWin) || fs.existsSync(adcUnix)) {
    return { ready: true, mode: 'adc', reason: null };
  }
  return {
    ready: false,
    mode: 'unconfigured',
    reason:
      'Kredensial Firebase Admin SDK (GOOGLE_APPLICATION_CREDENTIALS atau ADC) belum tersedia. Gunakan Firebase Emulator untuk pengujian lokal atau siapkan ADC untuk mode Cloud.',
  };
}

let cachedAdminState = null;

function getFirebaseAdminState() {
  if (cachedAdminState) return cachedAdminState;

  const projectId = getFirebaseProjectId();
  const source = detectAdminCredentialSource();
  if (!source.ready) {
    cachedAdminState = {
      ready: false,
      mode: source.mode,
      projectId,
      error: source.reason,
      app: null,
      db: null,
      auth: null,
      messaging: null,
    };
    return cachedAdminState;
  }

  try {
    let app = adminApp.getApps().find((a) => a && a.name === 'praktiku-p9-admin');
    if (!app) {
      if (source.mode === 'emulator') {
        app = adminApp.initializeApp({ projectId }, 'praktiku-p9-admin');
      } else if (source.mode === 'service_account_file') {
        const certObj = JSON.parse(fs.readFileSync(source.saPath, 'utf8'));
        app = adminApp.initializeApp(
          { credential: adminApp.cert(certObj), projectId },
          'praktiku-p9-admin'
        );
      } else if (source.mode === 'service_account_json') {
        const certObj = JSON.parse(source.inlineJson);
        app = adminApp.initializeApp(
          { credential: adminApp.cert(certObj), projectId },
          'praktiku-p9-admin'
        );
      } else {
        app = adminApp.initializeApp(
          { credential: adminApp.applicationDefault(), projectId },
          'praktiku-p9-admin'
        );
      }
    }

    let messagingInstance = null;
    try {
      messagingInstance = source.mode === 'emulator' ? null : getMessaging(app);
    } catch {
      messagingInstance = null;
    }

    cachedAdminState = {
      ready: true,
      mode: source.mode,
      projectId,
      error: null,
      app,
      db: getFirestore(app),
      auth: getAuth(app),
      messaging: messagingInstance,
    };
  } catch (err) {
    cachedAdminState = {
      ready: false,
      mode: 'error',
      projectId,
      error: err.message || 'Gagal menginisialisasi Firebase Admin SDK.',
      app: null,
      db: null,
      auth: null,
      messaging: null,
    };
  }

  return cachedAdminState;
}

function requireFirebaseAdmin() {
  const state = getFirebaseAdminState();
  if (!state.ready || !state.db || !state.auth) {
    const err = new Error(state.error || 'Firebase Admin SDK belum siap.');
    err.statusCode = 503;
    throw err;
  }
  return state;
}

function p9Col(db, subCollection) {
  return db.collection(P9_ROOT_COLLECTION).doc(P9_APP_DOC).collection(subCollection);
}

function p9Doc(db, subCollection, docId) {
  return p9Col(db, subCollection).doc(String(docId));
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Memverifikasi Firebase ID Token melalui Admin SDK dan membaca profil role resmi
 * dari pertemuan9Data/app/users/{uid} (TIDAK pernah mempercayai role yang dikirim client).
 */
async function authenticateRequest(req, { requireProfile = true } = {}) {
  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    const err = new Error('Authorization Bearer Firebase ID token wajib disertakan.');
    err.statusCode = 401;
    throw err;
  }

  const { auth, db } = requireFirebaseAdmin();

  let decoded;
  try {
    decoded = await auth.verifyIdToken(idToken);
  } catch {
    const err = new Error('Token Firebase tidak valid atau sudah kedaluwarsa.');
    err.statusCode = 401;
    throw err;
  }

  const uid = decoded.uid;
  const tokenEmail = String(decoded.email || '').toLowerCase();
  const userSnap = await p9Doc(db, 'users', uid).get();

  if (!userSnap.exists) {
    if (requireProfile) {
      const err = new Error('Profil pengguna Pertemuan-9 tidak ditemukan.');
      err.statusCode = 403;
      throw err;
    }
    return {
      uid,
      email: tokenEmail,
      name: decoded.name || tokenEmail.split('@')[0] || 'Pengguna',
      nim: '',
      role: 'praktikan',
      profileExists: false,
      db,
      auth,
    };
  }

  const profile = userSnap.data() || {};
  const role = normalizeRole(profile.role);

  return {
    uid,
    email: String(profile.email || tokenEmail).toLowerCase(),
    name: String(profile.name || decoded.name || tokenEmail.split('@')[0] || 'Pengguna'),
    nim: String(profile.nim || ''),
    role,
    profileExists: true,
    db,
    auth,
  };
}

function buildAuditLogPayload({ actorUid, actorRole, action, targetType, targetId, details = {} }) {
  return {
    actorUid,
    actorRole,
    action,
    targetType,
    targetId: String(targetId),
    details,
    createdAt: new Date().toISOString(),
    serverTimestamp: FieldValue.serverTimestamp(),
  };
}

async function writeAuditLog(db, entry) {
  const ref = p9Col(db, 'auditLogs').doc();
  await ref.set(buildAuditLogPayload(entry));
  return ref.id;
}

module.exports = {
  ROOT_DIR,
  admin: adminApp,
  FieldValue,
  loadEnvFile,
  normalizeRole,
  getFirebaseProjectId,
  isEmulatorMode,
  getFirebaseAdminState,
  requireFirebaseAdmin,
  p9Col,
  p9Doc,
  fetchWithTimeout,
  authenticateRequest,
  buildAuditLogPayload,
  writeAuditLog,
};
