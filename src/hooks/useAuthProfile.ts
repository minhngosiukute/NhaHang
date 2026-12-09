import { useCallback, useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { CustomAuthSession, UserProfile } from '../types';
import {
  buildCustomCredentialKey,
  clearCustomSessionStorage,
  loadCustomSession,
  saveCustomSession,
} from '../utils/customAuth';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
} from '../utils/permissions';

export function useAuthProfile() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [customSession, setCustomSessionState] = useState<CustomAuthSession | null>(() =>
    loadCustomSession()
  );
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const provisioningRef = useRef<string | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const uid = firebaseUser?.uid || customSession?.uid || null;

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setFirebaseUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        clearCustomSessionStorage();
        setCustomSessionState(null);
        setProfileReady(false);
      } else {
        provisioningRef.current = null;
        if (!loadCustomSession()) {
          setProfile(null);
          setProfileReady(true);
        } else {
          setProfileReady(false);
        }
      }
    });
    return unsub;
  }, []);

  const activateCustomSession = useCallback((session: CustomAuthSession) => {
    saveCustomSession(session);
    setCustomSessionState(session);
    setProfileReady(false);
  }, []);

  const signOutAll = useCallback(async () => {
    clearCustomSessionStorage();
    setCustomSessionState(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
    setProfile(null);
    setProfileReady(true);
  }, []);

  useEffect(() => {
    if (!authReady) return;

    if (!uid) {
      setProfile(null);
      setProfileReady(true);
      return;
    }

    let cancelled = false;
    setProfileReady(false);
    const userRef = doc(db, 'users', uid);

    const captureError = (err: unknown, op: OperationType, path: string) => {
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        if (!cancelled) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    };

    const provisionFirstLoginProfile = async () => {
      if (!firebaseUser || provisioningRef.current === firebaseUser.uid) return;
      provisioningRef.current = firebaseUser.uid;

      try {
        const bootstrapRef = doc(db, 'system', 'bootstrap');
        const bootstrapSnap = await getDoc(bootstrapRef);
        const batch = writeBatch(db);

        const email = (firebaseUser.email || `${firebaseUser.uid}@user.local`)
          .trim()
          .toLowerCase()
          .slice(0, 200);
        const displayName = (
          firebaseUser.displayName?.trim() ||
          email.split('@')[0] ||
          'Thành viên'
        ).slice(0, 120);
        const photoURL = firebaseUser.photoURL ? firebaseUser.photoURL.slice(0, 500) : undefined;

        if (!bootstrapSnap.exists()) {
          batch.set(bootstrapRef, {
            adminUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
          batch.set(userRef, {
            uid: firebaseUser.uid,
            email,
            displayName,
            ...(photoURL ? { photoURL } : {}),
            role: 'admin',
            isActive: true,
            permissions: { ...DEFAULT_ADMIN_PERMISSIONS },
            authType: 'firebase',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          let invitedData: {
            displayName?: string;
            role: 'admin' | 'staff';
            isActive: boolean;
            permissions: UserProfile['permissions'];
          } | null = null;

          if (firebaseUser.emailVerified && firebaseUser.email) {
            const inviteRef = doc(db, 'invites', email);
            const inviteSnap = await getDoc(inviteRef);
            if (inviteSnap.exists()) {
              const d = inviteSnap.data();
              invitedData = {
                displayName: typeof d.displayName === 'string' ? d.displayName : undefined,
                role: d.role === 'admin' ? 'admin' : 'staff',
                isActive: Boolean(d.isActive),
                permissions: d.permissions,
              };
              batch.delete(inviteRef);
            }
          }

          batch.set(userRef, {
            uid: firebaseUser.uid,
            email,
            displayName: (
              firebaseUser.displayName?.trim() ||
              invitedData?.displayName ||
              displayName
            ).slice(0, 120),
            ...(photoURL ? { photoURL } : {}),
            role: invitedData ? invitedData.role : 'staff',
            isActive: invitedData ? invitedData.isActive : true,
            permissions: invitedData
              ? invitedData.permissions
              : { ...DEFAULT_STAFF_PERMISSIONS },
            authType: 'firebase',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
      } catch (err) {
        provisioningRef.current = null;
        captureError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
      }
    };

    const unsub = onSnapshot(
      userRef,
      async (snap) => {
        if (cancelled) return;

        if (!snap.exists()) {
          if (firebaseUser) {
            void provisionFirstLoginProfile();
          } else {
            // Custom Auth user deleted from Firestore
            clearCustomSessionStorage();
            setCustomSessionState(null);
            setProfile(null);
            setProfileReady(true);
          }
          return;
        }

        const d = snap.data();

        // Verify custom session integrity against stored credential key
        if (!firebaseUser && customSession) {
          const docEmail = String(d.email || '').trim().toLowerCase();
          const docHash = String(d.passwordHash || '');
          const expectedKey = await buildCustomCredentialKey(docEmail, docHash);
          if (cancelled) return;
          if (
            d.authType !== 'custom' ||
            docEmail !== customSession.email ||
            expectedKey !== customSession.credKey
          ) {
            clearCustomSessionStorage();
            setCustomSessionState(null);
            setProfile(null);
            setProfileReady(true);
            return;
          }
        }

        setProfile({
          uid: String(d.uid || snap.id),
          email: String(d.email || firebaseUser?.email || customSession?.email || ''),
          displayName: String(d.displayName || firebaseUser?.displayName || 'Thành viên'),
          ...(d.photoURL ? { photoURL: String(d.photoURL) } : {}),
          role: d.role === 'admin' ? 'admin' : 'staff',
          isActive: d.isActive !== false,
          permissions: {
            viewDashboard: Boolean(d.permissions?.viewDashboard),
            manageRooms: Boolean(d.permissions?.manageRooms),
            managePos: Boolean(d.permissions?.managePos),
            manageCatalog: Boolean(d.permissions?.manageCatalog),
            manageInventory: Boolean(d.permissions?.manageInventory),
            viewInvoices: Boolean(d.permissions?.viewInvoices),
            manageInvoices: Boolean(d.permissions?.manageInvoices),
            resetData: Boolean(d.permissions?.resetData),
          },
          authType: d.authType === 'custom' ? 'custom' : 'firebase',
        });
        setProfileReady(true);
      },
      (err) => {
        captureError(err, OperationType.GET, `users/${uid}`);
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, uid, firebaseUser, customSession]);

  return {
    uid,
    firebaseUser,
    customSession,
    authReady,
    profile,
    profileReady,
    activateCustomSession,
    signOutAll,
  };
}
