import { useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { UserProfile } from '../types';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
} from '../utils/permissions';

export function useAuthProfile() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const provisioningRef = useRef<string | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setProfileReady(true);
        provisioningRef.current = null;
      } else {
        setProfileReady(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;

    let cancelled = false;
    const userRef = doc(db, 'users', user.uid);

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
      if (provisioningRef.current === user.uid) return;
      provisioningRef.current = user.uid;

      try {
        const bootstrapRef = doc(db, 'system', 'bootstrap');
        const bootstrapSnap = await getDoc(bootstrapRef);
        const batch = writeBatch(db);

        const email = (user.email || `${user.uid}@user.local`).trim().toLowerCase().slice(0, 200);
        const displayName = (
          user.displayName?.trim() ||
          email.split('@')[0] ||
          'Thành viên'
        ).slice(0, 120);
        const photoURL = user.photoURL ? user.photoURL.slice(0, 500) : undefined;

        if (!bootstrapSnap.exists()) {
          // First user in the system becomes Admin
          batch.set(bootstrapRef, {
            adminUid: user.uid,
            createdAt: serverTimestamp(),
          });
          batch.set(userRef, {
            uid: user.uid,
            email,
            displayName,
            ...(photoURL ? { photoURL } : {}),
            role: 'admin',
            isActive: true,
            permissions: { ...DEFAULT_ADMIN_PERMISSIONS },
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          // Check for pre-configured invite if email is verified
          let invitedData: {
            displayName?: string;
            role: 'admin' | 'staff';
            isActive: boolean;
            permissions: UserProfile['permissions'];
          } | null = null;

          if (user.emailVerified && user.email) {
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
            uid: user.uid,
            email,
            displayName: (user.displayName?.trim() || invitedData?.displayName || displayName).slice(
              0,
              120
            ),
            ...(photoURL ? { photoURL } : {}),
            role: invitedData ? invitedData.role : 'staff',
            isActive: invitedData ? invitedData.isActive : true,
            permissions: invitedData
              ? invitedData.permissions
              : { ...DEFAULT_STAFF_PERMISSIONS },
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
      } catch (err) {
        provisioningRef.current = null;
        captureError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    };

    const unsub = onSnapshot(
      userRef,
      (snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          void provisionFirstLoginProfile();
          return;
        }
        const d = snap.data();
        setProfile({
          uid: String(d.uid || snap.id),
          email: String(d.email || user.email || ''),
          displayName: String(d.displayName || user.displayName || 'Thành viên'),
          ...(d.photoURL ? { photoURL: String(d.photoURL) } : {}),
          role: d.role === 'admin' ? 'admin' : 'staff',
          isActive: d.isActive !== false,
          permissions: {
            viewDashboard: Boolean(d.permissions?.viewDashboard),
            manageRooms: Boolean(d.permissions?.manageRooms),
            managePos: Boolean(d.permissions?.managePos),
            manageCatalog: Boolean(d.permissions?.manageCatalog),
            viewInvoices: Boolean(d.permissions?.viewInvoices),
            manageInvoices: Boolean(d.permissions?.manageInvoices),
            resetData: Boolean(d.permissions?.resetData),
          },
        });
        setProfileReady(true);
      },
      (err) => {
        captureError(err, OperationType.GET, `users/${user.uid}`);
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user]);

  return {
    user,
    authReady,
    profile,
    profileReady,
  };
}
