import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { CustomAuthSession, UserPermissions, UserRole } from '../types';
import { generateId } from './format';
import { DEFAULT_ADMIN_PERMISSIONS, DEFAULT_STAFF_PERMISSIONS } from './permissions';

export const CUSTOM_AUTH_SESSION_KEY = 'annhien_custom_auth_session';

// Pure-TS SHA-256 fallback in case window.crypto.subtle is unavailable
function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words: number[] = [];
  const utf8 = unescape(encodeURIComponent(ascii));
  const asciiBitLength = utf8.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let padded = utf8 + '\x80';
  while ((padded.length % 64) - 56) padded += '\x00';
  for (let i = 0; i < padded.length; i++) {
    const j = padded.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash[7] = hash[6];
      hash[6] = hash[5];
      hash[5] = hash[4];
      hash[4] = (hash[3] + temp1) | 0;
      hash[3] = hash[2];
      hash[2] = hash[1];
      hash[1] = hash[0];
      hash[0] = (temp1 + temp2) | 0;
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function sha256Hex(input: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const encoded = new TextEncoder().encode(input);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return sha256Fallback(input);
    }
  }
  return sha256Fallback(input);
}

export async function hashPasswordSha256(password: string): Promise<string> {
  return sha256Hex(password);
}

export async function buildCustomEmailLockId(email: string): Promise<string> {
  return sha256Hex(`email_lock:${email.trim().toLowerCase()}`);
}

export async function buildCustomCredentialKey(
  email: string,
  passwordHash: string
): Promise<string> {
  return sha256Hex(`cred_v1:${email.trim().toLowerCase()}:${passwordHash}`);
}

export function loadCustomSession(): CustomAuthSession | null {
  try {
    const raw = localStorage.getItem(CUSTOM_AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CustomAuthSession>;
    if (
      typeof parsed?.uid === 'string' &&
      parsed.uid &&
      typeof parsed?.email === 'string' &&
      parsed.email &&
      typeof parsed?.credKey === 'string' &&
      parsed.credKey
    ) {
      return {
        uid: parsed.uid,
        email: parsed.email,
        credKey: parsed.credKey,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCustomSession(session: CustomAuthSession): void {
  try {
    localStorage.setItem(CUSTOM_AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCustomSessionStorage(): void {
  try {
    localStorage.removeItem(CUSTOM_AUTH_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function isOperationNotAllowedError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code.includes('operation-not-allowed') ||
    code.includes('admin-restricted-operation') ||
    msg.includes('operation-not-allowed')
  );
}

export function isFirebaseAuthUserMissingOrInvalidError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  return (
    code.includes('invalid-credential') ||
    code.includes('user-not-found') ||
    code.includes('wrong-password')
  );
}

export async function registerCustomAuthUser(params: {
  email: string;
  password: string;
  displayName: string;
}): Promise<CustomAuthSession> {
  const normalizedEmail = params.email.trim().toLowerCase().slice(0, 200);
  const trimmedName = (params.displayName.trim() || normalizedEmail.split('@')[0] || 'Thành viên').slice(
    0,
    120
  );

  const [emailHash, passwordHash] = await Promise.all([
    buildCustomEmailLockId(normalizedEmail),
    hashPasswordSha256(params.password),
  ]);
  const credKey = await buildCustomCredentialKey(normalizedEmail, passwordHash);

  const emailLockRef = doc(db, 'custom_emails', emailHash);
  const emailLockSnap = await getDoc(emailLockRef);
  if (emailLockSnap.exists()) {
    throw new Error('Email này đã được đăng ký tài khoản trước đó.');
  }

  const bootstrapRef = doc(db, 'system', 'bootstrap');
  const bootstrapSnap = await getDoc(bootstrapRef);
  const isFirstUser = !bootstrapSnap.exists();

  const uid = generateId('usr');
  const batch = writeBatch(db);

  if (isFirstUser) {
    batch.set(bootstrapRef, {
      adminUid: uid,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'users', uid), {
    uid,
    email: normalizedEmail,
    displayName: trimmedName,
    role: isFirstUser ? 'admin' : 'staff',
    isActive: true,
    permissions: isFirstUser
      ? { ...DEFAULT_ADMIN_PERMISSIONS }
      : { ...DEFAULT_STAFF_PERMISSIONS },
    authType: 'custom',
    passwordHash,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'custom_auth', credKey), {
    uid,
    email: normalizedEmail,
    createdAt: serverTimestamp(),
  });

  batch.set(emailLockRef, {
    uid,
    createdAt: serverTimestamp(),
  });

  await batch.commit();

  const session: CustomAuthSession = { uid, email: normalizedEmail, credKey };
  saveCustomSession(session);
  return session;
}

export async function createCustomAuthUserByAdmin(params: {
  email: string;
  password: string;
  displayName: string;
  role: UserRole;
  permissions: UserPermissions;
  createdByUid: string;
}): Promise<{ uid: string; email: string }> {
  const normalizedEmail = params.email.trim().toLowerCase().slice(0, 200);
  const trimmedName = (params.displayName.trim() || normalizedEmail.split('@')[0] || 'Thành viên').slice(
    0,
    120
  );

  const [emailHash, passwordHash] = await Promise.all([
    buildCustomEmailLockId(normalizedEmail),
    hashPasswordSha256(params.password),
  ]);
  const credKey = await buildCustomCredentialKey(normalizedEmail, passwordHash);

  const emailLockRef = doc(db, 'custom_emails', emailHash);
  const emailLockSnap = await getDoc(emailLockRef);
  if (emailLockSnap.exists()) {
    throw new Error('Email này đã được đăng ký tài khoản trước đó.');
  }

  const uid = generateId('usr');
  const batch = writeBatch(db);

  batch.set(doc(db, 'users', uid), {
    uid,
    email: normalizedEmail,
    displayName: trimmedName,
    role: params.role,
    isActive: true,
    permissions:
      params.role === 'admin'
        ? { ...DEFAULT_ADMIN_PERMISSIONS }
        : { ...params.permissions },
    authType: 'custom',
    passwordHash,
    createdBy: params.createdByUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'custom_auth', credKey), {
    uid,
    email: normalizedEmail,
    createdAt: serverTimestamp(),
  });

  batch.set(emailLockRef, {
    uid,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return { uid, email: normalizedEmail };
}

export async function signInCustomAuthUser(params: {
  email: string;
  password: string;
}): Promise<CustomAuthSession> {
  const normalizedEmail = params.email.trim().toLowerCase().slice(0, 200);
  const passwordHash = await hashPasswordSha256(params.password);
  const credKey = await buildCustomCredentialKey(normalizedEmail, passwordHash);

  const credSnap = await getDoc(doc(db, 'custom_auth', credKey));
  if (!credSnap.exists()) {
    throw new Error('Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.');
  }

  const uid = String(credSnap.data().uid || '');
  if (!uid) {
    throw new Error('Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.');
  }

  const userSnap = await getDoc(doc(db, 'users', uid));
  if (!userSnap.exists()) {
    throw new Error('Tài khoản không tồn tại hoặc đã bị xóa khỏi hệ thống.');
  }

  const userData = userSnap.data();
  if (
    String(userData.email || '').toLowerCase() !== normalizedEmail ||
    String(userData.passwordHash || '') !== passwordHash
  ) {
    throw new Error('Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.');
  }

  if (userData.isActive === false) {
    throw new Error('Tài khoản đã bị khóa, vui lòng liên hệ Quản lý.');
  }

  const session: CustomAuthSession = { uid, email: normalizedEmail, credKey };
  saveCustomSession(session);
  return session;
}

export async function deleteCustomAuthArtifacts(
  email: string,
  passwordHash?: string
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return;

  const emailHash = await buildCustomEmailLockId(normalizedEmail);
  const batch = writeBatch(db);
  batch.delete(doc(db, 'custom_emails', emailHash));

  if (passwordHash && passwordHash.length === 64) {
    const credKey = await buildCustomCredentialKey(normalizedEmail, passwordHash);
    batch.delete(doc(db, 'custom_auth', credKey));
  }

  await batch.commit();
}
