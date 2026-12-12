import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAdditionalUserInfo,
  onIdTokenChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateEmail,
  updatePassword,
  updateProfile,
  User,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import { AuthUser } from '../types';
import { auth, googleProvider } from '../firebase';
import { getFirebaseAuthErrorMessage } from './passwordValidation';
import { setInMemoryAccessToken } from './authSession';

export interface AuthActionResult {
  user: AuthUser;
  idToken: string;
  rememberMe: boolean;
  isNewUser?: boolean;
}

async function verifyIdTokenWithServer(idToken: string): Promise<AuthUser> {
  const response = await fetch('/api/auth/verify-session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ idToken }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.user) {
    const err: any = new Error(
      data?.message || 'Unable to verify your session with the server.'
    );
    err.status = response.status;
    err.code = data?.code === 'INVALID_PROVIDER_TOKEN' ? 'auth/user-token-expired' : '';
    throw err;
  }

  return data.user as AuthUser;
}

export async function signUpWithEmail(params: {
  name: string;
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<AuthActionResult> {
  if (!auth) {
    throw new Error('Authentication is not configured for this environment yet.');
  }

  try {
    await setPersistence(
      auth,
      params.rememberMe ? browserLocalPersistence : browserSessionPersistence
    );
    const credential = await createUserWithEmailAndPassword(
      auth,
      params.email,
      params.password
    );
    if (params.name) {
      await updateProfile(credential.user, { displayName: params.name }).catch(() => {});
    }
    await sendEmailVerification(credential.user).catch(() => {});

    const idToken = await credential.user.getIdToken(true);
    const verifiedUser = await verifyIdTokenWithServer(idToken);
    setInMemoryAccessToken(idToken);

    return {
      user: {
        ...verifiedUser,
        name: params.name || verifiedUser.name,
      },
      idToken,
      rememberMe: params.rememberMe,
      isNewUser: true,
    };
  } catch (err) {
    throw new Error(getFirebaseAuthErrorMessage(err, 'signup'));
  }
}

export async function logInWithEmail(params: {
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<AuthActionResult> {
  if (!auth) {
    throw new Error('Authentication is not configured for this environment yet.');
  }

  try {
    await setPersistence(
      auth,
      params.rememberMe ? browserLocalPersistence : browserSessionPersistence
    );
    const credential = await signInWithEmailAndPassword(
      auth,
      params.email,
      params.password
    );
    const idToken = await credential.user.getIdToken(true);
    const verifiedUser = await verifyIdTokenWithServer(idToken);
    setInMemoryAccessToken(idToken);

    return {
      user: verifiedUser,
      idToken,
      rememberMe: params.rememberMe,
      isNewUser: false,
    };
  } catch (err) {
    throw new Error(getFirebaseAuthErrorMessage(err, 'signin'));
  }
}

export async function logInWithGoogle(rememberMe: boolean): Promise<AuthActionResult> {
  if (!auth) {
    throw new Error('Google sign-in is not configured for this environment yet.');
  }

  try {
    await setPersistence(
      auth,
      rememberMe ? browserLocalPersistence : browserSessionPersistence
    );
    const credential = await signInWithPopup(auth, googleProvider);
    const additionalInfo = getAdditionalUserInfo(credential);
    const idToken = await credential.user.getIdToken(true);
    const verifiedUser = await verifyIdTokenWithServer(idToken);
    setInMemoryAccessToken(idToken);

    return {
      user: {
        ...verifiedUser,
        provider: 'google',
      },
      idToken,
      rememberMe,
      isNewUser: Boolean(additionalInfo?.isNewUser),
    };
  } catch (err) {
    throw new Error(getFirebaseAuthErrorMessage(err, 'google'));
  }
}

export async function sendForgotPasswordEmail(email: string): Promise<void> {
  if (!auth) {
    throw new Error('Password reset is not configured for this environment yet.');
  }

  try {
    await sendPasswordResetEmail(auth, email);
  } catch (err) {
    throw new Error(getFirebaseAuthErrorMessage(err, 'reset'));
  }
}

export async function changeAccountEmail(params: {
  currentPassword: string;
  newEmail: string;
}): Promise<{ immediate: boolean; message: string; newEmail: string; idToken?: string }> {
  const user = auth?.currentUser;
  if (!user || !user.email) {
    throw new Error('No active signed-in email account found.');
  }

  try {
    const cred = EmailAuthProvider.credential(user.email, params.currentPassword);
    await reauthenticateWithCredential(user, cred);

    try {
      await updateEmail(user, params.newEmail);
      const refreshedToken = await user.getIdToken(true);
      setInMemoryAccessToken(refreshedToken);
      return {
        immediate: true,
        newEmail: params.newEmail,
        idToken: refreshedToken,
        message: `Your account email has been updated to ${params.newEmail}.`,
      };
    } catch (innerErr: any) {
      if (innerErr?.code === 'auth/operation-not-allowed') {
        await verifyBeforeUpdateEmail(user, params.newEmail);
        return {
          immediate: false,
          newEmail: params.newEmail,
          message: `Verification link sent to ${params.newEmail}. Open it to complete your email change.`,
        };
      }
      throw innerErr;
    }
  } catch (err) {
    throw new Error(getFirebaseAuthErrorMessage(err, 'update'));
  }
}

export async function changeAccountPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ message: string; idToken?: string }> {
  const user = auth?.currentUser;
  if (!user || !user.email) {
    throw new Error('No active signed-in email account found.');
  }

  try {
    const cred = EmailAuthProvider.credential(user.email, params.currentPassword);
    await reauthenticateWithCredential(user, cred);
    await updatePassword(user, params.newPassword);
    const refreshedToken = await user.getIdToken(true).catch(() => undefined);
    if (refreshedToken) {
      setInMemoryAccessToken(refreshedToken);
    }
    return {
      message: 'Your password has been updated.',
      idToken: refreshedToken,
    };
  } catch (err) {
    throw new Error(getFirebaseAuthErrorMessage(err, 'update'));
  }
}

export async function deleteFirebaseAccount(params: {
  provider: AuthUser['provider'];
  currentPassword?: string;
}): Promise<void> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error('Active sign-in session not found. Please log in again.');
  }

  try {
    if (params.provider === 'email' && user.email && params.currentPassword) {
      const cred = EmailAuthProvider.credential(user.email, params.currentPassword);
      await reauthenticateWithCredential(user, cred);
    }
    await deleteUser(user);
  } catch (err: any) {
    if (err?.code === 'auth/requires-recent-login' && params.provider === 'google') {
      try {
        await reauthenticateWithPopup(user, googleProvider);
        await deleteUser(user);
        return;
      } catch (reauthErr) {
        throw new Error(getFirebaseAuthErrorMessage(reauthErr, 'update'));
      }
    }
    throw new Error(getFirebaseAuthErrorMessage(err, 'update'));
  }
}

export interface AuthLifecycleCallbacks {
  getActiveUser: () => AuthUser | null;
  onSessionSynced: (user: AuthUser, idToken: string) => void;
  onSessionExpired: (reason: string) => void;
}

/**
 * Monitors Firebase Auth ID tokens, schedules silent background refresh before expiry,
 * refreshes stale tokens on tab focus/visibility, and cleanly handles expired sessions.
 */
export function subscribeAuthLifecycle(callbacks: AuthLifecycleCallbacks): () => void {
  if (!auth) {
    return () => {};
  }

  let refreshTimer: number | null = null;
  let activeFirebaseUser: User | null = null;
  let lastVerifiedToken: string | null = null;

  const clearTimer = () => {
    if (refreshTimer !== null) {
      window.clearTimeout(refreshTimer);
      refreshTimer = null;
    }
  };

  const refreshTokenSilently = async (user: User, force = true) => {
    try {
      const freshToken = await user.getIdToken(force);
      if (freshToken !== lastVerifiedToken) {
        const verified = await verifyIdTokenWithServer(freshToken);
        lastVerifiedToken = freshToken;
        setInMemoryAccessToken(freshToken);
        callbacks.onSessionSynced(verified, freshToken);
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (
        code === 'auth/user-token-expired' ||
        code === 'auth/invalid-user-token' ||
        err?.status === 401
      ) {
        clearTimer();
        callbacks.onSessionExpired('Your session has expired. Please log in again.');
      }
    }
  };

  const scheduleSilentRefresh = async (user: User) => {
    clearTimer();
    try {
      const result = await user.getIdTokenResult();
      const expiresAtMs = Date.parse(result.expirationTime);
      if (!Number.isFinite(expiresAtMs)) return;

      const msRemaining = expiresAtMs - Date.now();
      const fiveMinutesMs = 5 * 60 * 1000;

      if (msRemaining <= 0) {
        await refreshTokenSilently(user, true);
        return;
      }

      const delayMs = Math.max(10_000, Math.min(msRemaining - fiveMinutesMs, 45 * 60 * 1000));
      refreshTimer = window.setTimeout(() => {
        if (activeFirebaseUser) {
          void refreshTokenSilently(activeFirebaseUser, true);
        }
      }, delayMs);
    } catch {
      // Ignore non-fatal token metadata read errors
    }
  };

  const unsubscribe = onIdTokenChanged(auth, async (firebaseUser) => {
    activeFirebaseUser = firebaseUser;
    const currentAppUser = callbacks.getActiveUser();

    if (!firebaseUser) {
      clearTimer();
      lastVerifiedToken = null;
      if (currentAppUser && currentAppUser.provider !== 'demo') {
        callbacks.onSessionExpired('Your session has expired or ended. Please log in again.');
      }
      return;
    }

    try {
      const token = await firebaseUser.getIdToken(false);
      setInMemoryAccessToken(token);
      if (token !== lastVerifiedToken) {
        const verified = await verifyIdTokenWithServer(token);
        lastVerifiedToken = token;
        callbacks.onSessionSynced(verified, token);
      }
      await scheduleSilentRefresh(firebaseUser);
    } catch (err: any) {
      const code = err?.code || '';
      if (
        code === 'auth/user-token-expired' ||
        code === 'auth/invalid-user-token' ||
        err?.status === 401
      ) {
        clearTimer();
        callbacks.onSessionExpired('Your session has expired. Please log in again.');
      }
    }
  });

  const handleVisibilityOrFocus = () => {
    if (document.visibilityState === 'hidden' || !activeFirebaseUser) return;
    void activeFirebaseUser.getIdTokenResult().then((res) => {
      const exp = Date.parse(res.expirationTime);
      if (Number.isFinite(exp) && exp - Date.now() <= 5 * 60 * 1000 && activeFirebaseUser) {
        void refreshTokenSilently(activeFirebaseUser, true);
      }
    }).catch(() => {});
  };

  window.addEventListener('focus', handleVisibilityOrFocus);
  document.addEventListener('visibilitychange', handleVisibilityOrFocus);

  return () => {
    clearTimer();
    unsubscribe();
    window.removeEventListener('focus', handleVisibilityOrFocus);
    document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
  };
}
