const {
  fetchWithTimeout,
  authenticateRequest,
  p9Doc,
} = require('./firebaseAdminBackend.cjs');

const UPSTREAM_TIMEOUT_MS = 20000;
const ALLOWED_CATEGORIES = [
  'Sakit',
  'Kegiatan Akademik',
  'Urusan Keluarga',
  'Kondisi Darurat',
  'Lain-lain',
];

const PREFERRED_GEMINI_MODEL = (process.env.GEMINI_MODEL || '').trim();
const PREFERRED_MODELS = [
  ...(PREFERRED_GEMINI_MODEL ? [PREFERRED_GEMINI_MODEL] : []),
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

let geminiState = {
  checkedAt: 0,
  geminiConnected: false,
  model: null,
  lastError: (process.env.GEMINI_API_KEY || '').trim()
    ? 'Belum diverifikasi'
    : 'GEMINI_API_KEY belum diisi di .env.backend.local',
};

async function verifyGeminiFreeTierModel(forceRefresh = false) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    geminiState = {
      checkedAt: Date.now(),
      geminiConnected: false,
      model: null,
      lastError: 'GEMINI_API_KEY belum diisi di .env.backend.local',
    };
    return geminiState;
  }

  const now = Date.now();
  if (!forceRefresh && geminiState.checkedAt && now - geminiState.checkedAt < 600000 && geminiState.geminiConnected) {
    return geminiState;
  }

  try {
    const resp = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { method: 'GET' },
      8000
    );
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error?.message || `HTTP ${resp.status}`);
    }

    const models = Array.isArray(data.models) ? data.models : [];
    const flashCandidates = models
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          typeof m.name === 'string' &&
          m.name.toLowerCase().includes('flash') &&
          !/-(tts|image)|omni/i.test(m.name)
      )
      .map((m) => m.name.replace(/^models\//, ''));

    const orderedCandidates = [
      ...PREFERRED_MODELS.filter((pref) => flashCandidates.includes(pref)),
      ...flashCandidates.filter((c) => !PREFERRED_MODELS.includes(c)),
    ];

    let chosen = null;
    let lastProbeErr = '';
    for (const candidate of orderedCandidates.slice(0, 5)) {
      const probeResp = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'OK' }] }],
            generationConfig: { maxOutputTokens: 5 },
          }),
        },
        8000
      );
      if (probeResp.ok) {
        chosen = candidate;
        break;
      }
      const errJson = await probeResp.json().catch(() => ({}));
      lastProbeErr = errJson?.error?.message || `HTTP ${probeResp.status}`;
    }

    if (!chosen) {
      throw new Error(lastProbeErr || 'Tidak ditemukan model Gemini Flash / Flash-Lite aktif pada akun Free Tier ini.');
    }

    geminiState = {
      checkedAt: now,
      geminiConnected: true,
      model: chosen,
      lastError: null,
    };
  } catch (err) {
    geminiState = {
      checkedAt: now,
      geminiConnected: false,
      model: null,
      lastError: err.message || 'Gagal memverifikasi Gemini API',
    };
  }
  return geminiState;
}

async function classifyWithGemini(reasonOnly, modelName) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemPrompt =
    'Anda asisten klasifikasi alasan izin praktikum mahasiswa. ' +
    'Tugas Anda HANYA mengklasifikasikan alasan ke tepat satu kategori berikut: ' +
    '"Sakit", "Kegiatan Akademik", "Urusan Keluarga", "Kondisi Darurat", atau "Lain-lain". ' +
    'Berikan confidence (0.0 sampai 1.0) dan explanation singkat 1 kalimat dalam bahasa Indonesia. ' +
    'JANGAN pernah menyetujui, menolak izin, atau menghapus denda.';

  const body = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: [{ text: `Alasan izin praktikan: "${reasonOnly}"` }] }],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 512,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          category: { type: 'STRING', enum: ALLOWED_CATEGORIES },
          confidence: { type: 'NUMBER' },
          explanation: { type: 'STRING' },
        },
        required: ['category', 'confidence', 'explanation'],
      },
    },
  };

  const resp = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    UPSTREAM_TIMEOUT_MS
  );

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Gemini API HTTP ${resp.status}`);
  }

  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Respons Gemini kosong.');
  }

  const cleanedJson = String(rawText)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '');
  const parsed = JSON.parse(cleanedJson);
  const category = ALLOWED_CATEGORIES.includes(parsed.category) ? parsed.category : 'Lain-lain';
  const rawConf = typeof parsed.confidence === 'number' ? parsed.confidence : 0.85;
  const confidence = Math.max(0, Math.min(1, Number(rawConf.toFixed(2))));
  const cleanExpl = String(parsed.explanation || 'Memerlukan peninjauan manual Asprak.')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);

  return {
    category,
    confidence,
    explanation: `[Gemini AI • ${modelName}] ${cleanExpl}`,
    status: 'success',
    model: modelName,
  };
}

async function handleP9LeaveClassify(req, res, { rawBody, corsOrigin, sendJson, isRateLimited }) {
  const caller = await authenticateRequest(req);
  const clientIp = req.socket?.remoteAddress || '127.0.0.1';
  if (isRateLimited(`ai:${clientIp}:${caller.uid}`)) {
    sendJson(res, 429, { error: 'Terlalu banyak permintaan klasifikasi. Coba lagi sebentar.' }, corsOrigin);
    return;
  }

  let parsedBody;
  try {
    parsedBody = JSON.parse(rawBody || '{}');
  } catch {
    sendJson(res, 400, { error: 'Body JSON tidak valid.' }, corsOrigin);
    return;
  }

  const rawReason = typeof parsedBody.reason === 'string' ? parsedBody.reason.replace(/\s+/g, ' ').trim() : '';
  const leaveId = typeof parsedBody.leaveId === 'string' ? parsedBody.leaveId.trim() : '';
  if (!rawReason || rawReason.length > 1000) {
    sendJson(res, 400, { error: 'Field "reason" wajib diisi (maksimal 1000 karakter).' }, corsOrigin);
    return;
  }
  if (!leaveId || !/^[a-zA-Z0-9_-]{3,140}$/.test(leaveId)) {
    sendJson(res, 400, { error: 'Field "leaveId" wajib diisi dengan format valid.' }, corsOrigin);
    return;
  }

  const leaveRef = p9Doc(caller.db, 'leaveRequests', leaveId);
  const leaveSnap = await leaveRef.get();
  if (!leaveSnap.exists) {
    sendJson(res, 404, { error: 'Dokumen pengajuan izin tidak ditemukan.' }, corsOrigin);
    return;
  }
  const leaveData = leaveSnap.data() || {};
  if (leaveData.studentUid !== caller.uid && caller.role !== 'asprak' && caller.role !== 'aslab') {
    sendJson(res, 403, { error: 'Anda tidak memiliki izin menganalisis pengajuan ini.' }, corsOrigin);
    return;
  }

  const state = await verifyGeminiFreeTierModel(false);
  if (!state.geminiConnected || !state.model) {
    sendJson(
      res,
      503,
      {
        error: state.lastError || 'Gemini API belum terhubung.',
        status: 'unavailable',
        geminiConnected: false,
      },
      corsOrigin
    );
    return;
  }

  // Hanya kirim teks alasan izin (TANPA PII, koordinat, atau info pembayaran) ke Gemini.
  // Retry otomatis & fallback ke model Free Tier lain bila terjadi error transien (502/503/429).
  const candidateModels = [
    state.model,
    ...PREFERRED_MODELS.filter((m) => m !== state.model),
  ].slice(0, 3);

  let aiResult = null;
  let lastClassifyErr = null;
  for (let i = 0; i < candidateModels.length; i++) {
    try {
      aiResult = await classifyWithGemini(rawReason, candidateModels[i]);
      break;
    } catch (err) {
      lastClassifyErr = err;
      if (i < candidateModels.length - 1) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }
  }

  if (!aiResult) {
    // Jangan biarkan dokumen izin terjebak di aiStatus: 'pending' selamanya
    try {
      await leaveRef.update({
        aiStatus: 'failed',
        aiExplanation: `Analisis Gemini AI gagal sementara (${String(lastClassifyErr?.message || 'upstream error').slice(0, 120)}). Asprak dapat meninjau secara manual.`,
      });
    } catch {
      // ignore
    }
    sendJson(
      res,
      502,
      {
        error: lastClassifyErr?.message || 'Gagal menghubungi Gemini AI.',
        status: 'failed',
        geminiConnected: false,
      },
      corsOrigin
    );
    return;
  }

  let persistedByBackend = false;
  try {
    await leaveRef.update({
      aiCategory: aiResult.category,
      aiConfidence: aiResult.confidence,
      aiExplanation: aiResult.explanation,
      aiStatus: aiResult.status,
    });
    persistedByBackend = true;
  } catch (err) {
    console.warn('[P9 Gemini] Gagal menyimpan hasil AI ke Firestore:', err.message);
  }

  sendJson(
    res,
    200,
    {
      ...aiResult,
      geminiConnected: true,
      persistedByBackend,
    },
    corsOrigin
  );
}

module.exports = {
  verifyGeminiFreeTierModel,
  handleP9LeaveClassify,
};
