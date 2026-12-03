import type { AIStatus } from '@/types';

export type AIClassificationResult = {
  category: string;
  confidence: number;
  explanation: string;
  status: AIStatus;
  persistedByBackend?: boolean;
  model?: string;
};

export type GeminiBackendHealth = {
  connected: boolean;
  model: string | null;
  error?: string | null;
};

export type P9BackendHealth = {
  reachable: boolean;
  firebaseReady: boolean;
  firebaseMode: string;
  fcmAdminReady: boolean;
  locationValidationReady: boolean;
  geminiConnected: boolean;
  model: string | null;
  midtransConnected: boolean;
  midtransEnv: string;
  webhookConfigured: boolean;
  error?: string | null;
};

// Deteksi endpoint backend lokal Pertemuan-9 (port 3003) khusus Web laptop
export function getBackendBaseUrl(): string | null {
  const configured = process.env.EXPO_PUBLIC_BACKEND_URL || process.env.EXPO_PUBLIC_AI_API_URL;
  if (configured && configured.trim()) {
    return configured.trim().replace(/\/+$/, '').replace(/\/api\/classify$/, '');
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const host = window.location?.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://127.0.0.1:3003';
    }
  }

  return null;
}

export async function checkP9BackendHealth(): Promise<P9BackendHealth> {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return {
      reachable: false,
      firebaseReady: false,
      firebaseMode: 'non_local',
      fcmAdminReady: false,
      locationValidationReady: false,
      geminiConnected: false,
      model: null,
      midtransConnected: false,
      midtransEnv: 'sandbox',
      webhookConfigured: false,
      error: 'Backend HTTPS belum dikonfigurasi pada perangkat ini (EXPO_PUBLIC_BACKEND_URL).',
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const response = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      return {
        reachable: false,
        firebaseReady: false,
        firebaseMode: 'error',
        fcmAdminReady: false,
        locationValidationReady: false,
        geminiConnected: false,
        model: null,
        midtransConnected: false,
        midtransEnv: 'sandbox',
        webhookConfigured: false,
        error: `HTTP ${response.status}`,
      };
    }

    const data = await response.json();
    return {
      reachable: true,
      firebaseReady: Boolean(data?.firebaseReady),
      firebaseMode: String(data?.firebaseMode || 'unknown'),
      fcmAdminReady: Boolean(data?.fcmAdminReady),
      locationValidationReady: Boolean(data?.locationValidationReady),
      geminiConnected: Boolean(data?.geminiConnected && data?.model),
      model: data?.model || null,
      midtransConnected: Boolean(data?.midtransConnected),
      midtransEnv: String(data?.midtransEnv || 'sandbox'),
      webhookConfigured: Boolean(data?.webhookConfigured),
      error: data?.firebaseError || null,
    };
  } catch {
    return {
      reachable: false,
      firebaseReady: false,
      firebaseMode: 'offline',
      fcmAdminReady: false,
      locationValidationReady: false,
      geminiConnected: false,
      model: null,
      midtransConnected: false,
      midtransEnv: 'sandbox',
      webhookConfigured: false,
      error: 'Backend lokal Pertemuan-9 (:3003) belum aktif.',
    };
  }
}

export async function checkGeminiBackendHealth(): Promise<GeminiBackendHealth> {
  const h = await checkP9BackendHealth();
  return {
    connected: h.geminiConnected,
    model: h.model,
    error: h.error,
  };
}

function classifyReasonLocally(reason: string): { category: string; confidence: number; explanation: string } {
  const lower = reason.toLowerCase();
  let baseCategory = 'Lain-lain';
  let confidence = 0.7;
  let detail = 'Alasan memerlukan peninjauan manual langsung oleh Asprak.';

  if (lower.match(/sakit|demam|flu|batuk|puskesmas|rumah sakit|dokter|opname|tenggorokan|mual|muntah/)) {
    baseCategory = 'Sakit';
    confidence = 0.9;
    detail = 'Terdeteksi indikasi masalah kesehatan atau kondisi medis.';
  } else if (lower.match(/lomba|seminar|konferensi|workshop|kuliah|tugas|ujian|magang|studi|akademik|sidang/)) {
    baseCategory = 'Kegiatan Akademik';
    confidence = 0.85;
    detail = 'Terdeteksi indikasi penugasan akademik atau kompetisi kemahasiswaan.';
  } else if (lower.match(/keluarga|dika|duka|meninggal|orang tua|saudara|pernikahan|hajatan/)) {
    baseCategory = 'Urusan Keluarga';
    confidence = 0.85;
    detail = 'Terdeteksi indikasi keperluan keluarga mendesak.';
  } else if (lower.match(/banjir|bencana|kecelakaan|macet parah|kendaraan mogok|ban bocor/)) {
    baseCategory = 'Kondisi Darurat';
    confidence = 0.8;
    detail = 'Terdeteksi indikasi keadaan darurat insidental di luar kendali.';
  }

  return {
    category: `[SIMULASI LOKAL] ${baseCategory}`,
    confidence,
    explanation: `${detail} (Simulasi lokal; Gemini AI alternatif tidak aktif pada mode ini).`,
  };
}

/**
 * Klasifikasi alasan izin melalui backend Pertemuan-9 (:3003).
 * Tidak mengirim PII, koordinat lokasi, ataupun data pembayaran ke Gemini.
 */
export async function classifyLeaveReason(
  reason: string,
  options?: { leaveId?: string; idToken?: string }
): Promise<AIClassificationResult> {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    return {
      category: 'Lain-lain',
      confidence: 0,
      explanation: 'Alasan kosong.',
      status: 'failed',
    };
  }

  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    const localResult = classifyReasonLocally(cleanReason);
    return {
      ...localResult,
      status: 'unavailable',
    };
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 22000);

    const response = await fetch(`${baseUrl}/api/classify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(options?.idToken ? { Authorization: `Bearer ${options.idToken}` } : {}),
      },
      body: JSON.stringify({
        reason: cleanReason,
        ...(options?.leaveId ? { leaveId: options.leaveId } : {}),
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error || `HTTP ${response.status}`);
    }

    return {
      category: data.category || 'Lain-lain',
      confidence: typeof data.confidence === 'number' ? data.confidence : 0.8,
      explanation: data.explanation || 'Analisis Gemini AI berhasil.',
      status: 'success',
      persistedByBackend: Boolean(data.persistedByBackend),
      model: data.model,
    };
  } catch (err: any) {
    const localResult = classifyReasonLocally(cleanReason);
    return {
      ...localResult,
      explanation: `${localResult.explanation} (${err?.message || 'Backend tidak terjangkau'})`,
      status: 'unavailable',
    };
  }
}
