import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth } from '@/config/firebase';
import { getBackendBaseUrl } from '@/services/aiService';
import { unregisterCurrentDeviceToken } from '@/services/fcmService';
import { getP9Doc } from '@/services/firestorePaths';
import { normalizeRole, type CanonicalRole, type UserProfile } from '@/types';

export function mapAuthError(errorCode: string): string {
  switch (errorCode) {
    case 'auth/email-already-in-use':
      return 'Email sudah terdaftar. Silakan masuk atau gunakan email lain.';
    case 'auth/invalid-email':
      return 'Format email tidak valid. Gunakan format seperti nama@email.com.';
    case 'auth/weak-password':
      return 'Kata sandi terlalu lemah. Gunakan minimal 6 karakter.';
    case 'auth/user-not-found':
      return 'Akun dengan email ini tidak ditemukan. Silakan daftar terlebih dahulu.';
    case 'auth/wrong-password':
      return 'Kata sandi yang Anda masukkan salah.';
    case 'auth/invalid-credential':
      return 'Email atau kata sandi tidak cocok.';
    case 'auth/network-request-failed':
      return 'Koneksi gagal. Periksa koneksi internet atau emulator Firebase Anda.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan gagal. Coba lagi dalam beberapa saat.';
    case 'auth/user-disabled':
      return 'Akun ini telah dinonaktifkan oleh administrator.';
    default:
      return 'Terjadi kendala autentikasi. Silakan periksa kembali data Anda.';
  }
}

export function validateRegistrationInput(
  name: string,
  email: string,
  password: string,
  confirmPassword: string
): { valid: boolean; message: string } {
  if (!name.trim()) {
    return { valid: false, message: 'Nama lengkap wajib diisi.' };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email.trim() || !emailRegex.test(email.trim())) {
    return { valid: false, message: 'Format email tidak valid.' };
  }
  if (!password || password.length < 6) {
    return { valid: false, message: 'Kata sandi minimal 6 karakter.' };
  }
  if (password !== confirmPassword) {
    return { valid: false, message: 'Konfirmasi kata sandi tidak cocok.' };
  }
  return { valid: true, message: '' };
}

function mapUserProfile(uid: string, d: any): UserProfile {
  return {
    uid: d.uid || uid,
    name: d.name || d.email?.split('@')[0] || 'Pengguna',
    email: d.email || '',
    role: normalizeRole(d.role),
    nim: d.nim,
    createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : d.createdAt || '',
    updatedAt: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : d.updatedAt || '',
  };
}

/**
 * Mengklaim undangan laboratorium yang dibuat Aslab melalui Bulk Import (jika ada)
 * setelah akun Firebase Auth terverifikasi.
 */
async function tryClaimPendingInvitations(): Promise<void> {
  const baseUrl = getBackendBaseUrl();
  const currentUser = auth.currentUser;
  if (!baseUrl || !currentUser) return;
  try {
    const idToken = await currentUser.getIdToken();
    await fetch(`${baseUrl}/api/auth/claim-invitations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    });
  } catch {
    // Non-blocking: kegagalan backend lokal tidak membatalkan registrasi
  }
}

export async function registerUser(
  name: string,
  email: string,
  password: string,
  confirmPassword: string
): Promise<UserProfile> {
  const validation = validateRegistrationInput(name, email, password, confirmPassword);
  if (!validation.valid) {
    throw new Error(validation.message);
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim();

  const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  const user = userCredential.user;

  // Registrasi publik SELALU menghasilkan peran 'praktikan' (tidak boleh Aslab atau Asprak otomatis)
  const initialRole: CanonicalRole = 'praktikan';
  const now = new Date().toISOString();

  const userDocRef = getP9Doc('users', user.uid);
  await setDoc(userDocRef, {
    uid: user.uid,
    name: cleanName,
    email: cleanEmail,
    role: initialRole,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Klaim undangan resmi Aslab jika email sudah diundang sebelumnya
  await tryClaimPendingInvitations();

  const refreshed = await getUserProfile(user.uid);
  return (
    refreshed || {
      uid: user.uid,
      name: cleanName,
      email: cleanEmail,
      role: initialRole,
      createdAt: now,
      updatedAt: now,
    }
  );
}

export async function loginUser(email: string, password: string): Promise<UserProfile> {
  if (!email.trim() || !password) {
    throw new Error('Email dan kata sandi wajib diisi.');
  }

  const cleanEmail = email.trim().toLowerCase();
  const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, password);
  const user = userCredential.user;

  let profile = await getUserProfile(user.uid);
  if (!profile) {
    // Buat profil default 'praktikan' di namespace pertemuan9Data/app jika akun lama baru pertama kali login di P9
    const fallbackName = user.displayName || cleanEmail.split('@')[0] || 'Pengguna';
    await setDoc(getP9Doc('users', user.uid), {
      uid: user.uid,
      name: fallbackName,
      email: cleanEmail,
      role: 'praktikan',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await tryClaimPendingInvitations();
    profile = await getUserProfile(user.uid);
  } else {
    void tryClaimPendingInvitations();
  }

  if (!profile) {
    throw new Error('Gagal memuat profil pengguna dari Firestore.');
  }

  return profile;
}

export async function logoutUser(): Promise<void> {
  // Cabut token FCM perangkat sebelum signOut agar akun lama tidak menerima push lagi
  await unregisterCurrentDeviceToken().catch(() => {});
  await signOut(auth);
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(getP9Doc('users', uid));
  if (!snap.exists()) return null;
  return mapUserProfile(uid, snap.data());
}

export function subscribeUserProfile(
  uid: string,
  callback: (profile: UserProfile | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    getP9Doc('users', uid),
    (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }
      callback(mapUserProfile(uid, snap.data()));
    },
    (error) => {
      console.warn('subscribeUserProfile error:', error.message);
      if (onError) onError(error);
    }
  );
}
