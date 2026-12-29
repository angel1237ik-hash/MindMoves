import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let connectionChecked = false;

export function getFirebaseApp(): FirebaseApp {
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  return cachedApp;
}

export function getFirebaseAuth(): Auth {
  if (!cachedAuth) {
    cachedAuth = getAuth(getFirebaseApp());
  }
  return cachedAuth;
}

export function getFirebaseDb(): Firestore {
  if (!cachedDb) {
    // CRITICAL: explicitly pass firestoreDatabaseId from firebase-applet-config.json
    cachedDb = getFirestore(getFirebaseApp(), firebaseConfig.firestoreDatabaseId);
  }
  return cachedDb;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const user = getFirebaseAuth().currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Checks Firestore reachability lazily when the user opens Online Multiplayer.
 * Never called at app boot so offline mode and local gameplay stay completely unaffected.
 */
export async function testOnlineConnection(): Promise<{
  reachable: boolean;
  offlineMessage?: string;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      reachable: false,
      offlineMessage: 'Internet connection is required for Online Multiplayer.',
    };
  }
  if (connectionChecked) return { reachable: true };

  try {
    const db = getFirebaseDb();
    await getDocFromServer(doc(db, 'test', 'connection'));
    connectionChecked = true;
    return { reachable: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    // Permission denied means Firestore responded normally (our default-deny rule worked)
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      connectionChecked = true;
      return { reachable: true };
    }
    if (msg.includes('the client is offline') || msg.includes('unavailable')) {
      return {
        reachable: false,
        offlineMessage: 'Cannot reach the online match server right now. Check your internet connection.',
      };
    }
    return { reachable: true };
  }
}
