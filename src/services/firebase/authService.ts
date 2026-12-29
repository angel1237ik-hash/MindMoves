import {
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { getFirebaseAuth } from './client';

export type OnlineAuthErrorCode =
  | 'ANONYMOUS_DISABLED'
  | 'POPUP_CLOSED'
  | 'CREDENTIAL_IN_USE'
  | 'NETWORK'
  | 'UNKNOWN';

export class OnlineAuthError extends Error {
  public readonly code: OnlineAuthErrorCode;

  constructor(code: OnlineAuthErrorCode, message: string) {
    super(message);
    this.name = 'OnlineAuthError';
    this.code = code;
  }
}

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  try {
    const auth = getFirebaseAuth();
    return onAuthStateChanged(auth, callback);
  } catch {
    callback(null);
    return () => {};
  }
}

export function getCurrentAuthUser(): User | null {
  try {
    return getFirebaseAuth().currentUser;
  } catch {
    return null;
  }
}

function mapAuthError(err: unknown): OnlineAuthError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const msg = err instanceof Error ? err.message : String(err);

  if (
    code === 'auth/admin-restricted-operation' ||
    code === 'auth/operation-not-allowed' ||
    msg.includes('admin-restricted-operation') ||
    msg.includes('operation-not-allowed')
  ) {
    return new OnlineAuthError(
      'ANONYMOUS_DISABLED',
      'Guest (Anonymous) sign-in is not enabled yet in Firebase Authentication. You can sign in with Google right now instead.'
    );
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new OnlineAuthError(
      'POPUP_CLOSED',
      'Sign-in window was closed before completing.'
    );
  }
  if (code === 'auth/credential-already-in-use' || code === 'auth/account-exists-with-different-credential') {
    return new OnlineAuthError(
      'CREDENTIAL_IN_USE',
      'This Google account is already linked to another MindMoves session. Please sign in directly with Google.'
    );
  }
  if (code === 'auth/network-request-failed') {
    return new OnlineAuthError(
      'NETWORK',
      'Internet connection lost during sign-in. Please check your connection and try again.'
    );
  }
  return new OnlineAuthError(
    'UNKNOWN',
    'Could not connect to online authentication. Please try again.'
  );
}

/**
 * Ensures an authenticated Firebase session exists for online matches.
 * Uses anonymous guest sign-in first so players can play immediately without an account.
 */
export async function ensureOnlineAuthUser(): Promise<User> {
  const auth = getFirebaseAuth();
  if (auth.currentUser) return auth.currentUser;

  try {
    const cred = await signInAnonymously(auth);
    return cred.user;
  } catch (err) {
    throw mapAuthError(err);
  }
}

export async function signInWithGoogleForOnline(): Promise<User> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err) {
    throw mapAuthError(err);
  }
}

/**
 * Links an anonymous guest session to a Google account while preserving the exact UID
 * so any active chess room seat remains intact.
 */
export async function linkGuestAccountWithGoogle(): Promise<User> {
  const auth = getFirebaseAuth();
  const current = auth.currentUser;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    if (current && current.isAnonymous) {
      const cred = await linkWithPopup(current, provider);
      return cred.user;
    }
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err) {
    throw mapAuthError(err);
  }
}

export async function signOutOnlineAccount(): Promise<void> {
  const auth = getFirebaseAuth();
  await signOut(auth);
}
