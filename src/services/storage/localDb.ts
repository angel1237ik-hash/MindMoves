import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppPreferences,
  ChessGameRecord,
  CubeSolveRecord,
  UserProfile,
} from '@/src/types';

interface MindMovesDB extends DBSchema {
  chessGames: {
    key: string;
    value: ChessGameRecord;
    indexes: { 'by-date': string };
  };
  cubeSolves: {
    key: string;
    value: CubeSolveRecord;
    indexes: { 'by-date': string };
  };
  progress: {
    key: string;
    value: {
      key: string;
      completedChessLessons: string[];
      completedCubeLessons: string[];
      solvedPuzzles: string[];
      unlockedAchievements: Record<string, string>;
      profile: UserProfile;
      preferences: AppPreferences;
      activeGameFen?: string | null;
      updatedAt: string;
    };
  };
}

const DB_NAME = 'mindmoves-db';
const DB_VERSION = 1;
const PROGRESS_KEY = 'main';
const PREFS_STORAGE_KEY = 'mindmoves_preferences_v1';

let dbPromise: Promise<IDBPDatabase<MindMovesDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<MindMovesDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('chessGames')) {
          const store = db.createObjectStore('chessGames', { keyPath: 'id' });
          store.createIndex('by-date', 'playedAt');
        }
        if (!db.objectStoreNames.contains('cubeSolves')) {
          const store = db.createObjectStore('cubeSolves', { keyPath: 'id' });
          store.createIndex('by-date', 'solvedAt');
        }
        if (!db.objectStoreNames.contains('progress')) {
          db.createObjectStore('progress', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export interface PersistedProgress {
  completedChessLessons: string[];
  completedCubeLessons: string[];
  solvedPuzzles: string[];
  unlockedAchievements: Record<string, string>;
  profile: UserProfile;
  preferences: AppPreferences;
  activeGameFen?: string | null;
}

export async function loadPersistedState(): Promise<{
  progress: PersistedProgress | null;
  chessGames: ChessGameRecord[];
  cubeSolves: CubeSolveRecord[];
}> {
  try {
    const db = await getDb();
    const [progress, chessGames, cubeSolves] = await Promise.all([
      db.get('progress', PROGRESS_KEY),
      db.getAll('chessGames'),
      db.getAll('cubeSolves'),
    ]);
    chessGames.sort((a, b) => b.playedAt.localeCompare(a.playedAt));
    cubeSolves.sort((a, b) => b.solvedAt.localeCompare(a.solvedAt));
    return {
      progress: progress ?? null,
      chessGames: chessGames.slice(0, 50),
      cubeSolves: cubeSolves.slice(0, 100),
    };
  } catch {
    return { progress: null, chessGames: [], cubeSolves: [] };
  }
}

export async function saveProgressState(data: PersistedProgress): Promise<void> {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(data.preferences));
    const db = await getDb();
    await db.put('progress', {
      key: PROGRESS_KEY,
      ...data,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Graceful fallback if IndexedDB is unavailable in private contexts
  }
}

export async function saveChessGame(record: ChessGameRecord): Promise<void> {
  try {
    const db = await getDb();
    await db.put('chessGames', record);
  } catch {
    // Ignored safely offline
  }
}

export async function saveCubeSolve(record: CubeSolveRecord): Promise<void> {
  try {
    const db = await getDb();
    await db.put('cubeSolves', record);
  } catch {
    // Ignored safely offline
  }
}

export async function clearLocalData(): Promise<void> {
  try {
    localStorage.removeItem(PREFS_STORAGE_KEY);
    const db = await getDb();
    await Promise.all([
      db.clear('chessGames'),
      db.clear('cubeSolves'),
      db.clear('progress'),
    ]);
  } catch {
    // Ignored safely
  }
}

export function loadQuickPreferences(): AppPreferences | null {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AppPreferences) : null;
  } catch {
    return null;
  }
}
