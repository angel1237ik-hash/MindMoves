import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { CHESS_PUZZLES } from '@/src/services/chess_engine/data';
import {
  DEFAULT_DIFFICULTY_RANGES,
  classifyDifficulty,
  getTodayKey,
  getYesterdayKey,
  hashDateToIndex,
  type DifficultyRanges,
  type PuzzleDifficulty,
  type PuzzleProgressEntry,
  type PuzzleRecord,
  type PuzzleStatsSummary,
  type PuzzleStatusFilter,
  type RawLichessDataset,
} from './types';

interface MindMovesPuzzleDB extends DBSchema {
  puzzles: {
    key: string;
    value: PuzzleRecord;
    indexes: {
      'by-difficulty': string;
      'by-rating': number;
      'by-theme': string;
    };
  };
  progress: {
    key: string;
    value: PuzzleProgressEntry;
  };
  stats: {
    key: string;
    value: PuzzleStatsSummary;
  };
  meta: {
    key: string;
    value: {
      key: string;
      value: unknown;
      updatedAt: string;
    };
  };
}

const DB_NAME = 'mindmoves-puzzles-db';
const DB_VERSION = 1;
const DATASET_URL = '/data/lichess_puzzles_5000.json';
const DATASET_VERSION = 'lichess-5000-v1';

let dbPromise: Promise<IDBPDatabase<MindMovesPuzzleDB>> | null = null;
let memoryPuzzlesCache: PuzzleRecord[] | null = null;
let seedingPromise: Promise<PuzzleRecord[]> | null = null;

function getPuzzleDb() {
  if (!dbPromise) {
    dbPromise = openDB<MindMovesPuzzleDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('puzzles')) {
          const store = db.createObjectStore('puzzles', { keyPath: 'id' });
          store.createIndex('by-difficulty', 'difficulty');
          store.createIndex('by-rating', 'rating');
          store.createIndex('by-theme', 'themes', { multiEntry: true });
        }
        if (!db.objectStoreNames.contains('progress')) {
          db.createObjectStore('progress', { keyPath: 'puzzleId' });
        }
        if (!db.objectStoreNames.contains('stats')) {
          db.createObjectStore('stats', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

/** Converts the 7 original MindMoves curated puzzles into the unified PuzzleRecord format */
function getLegacyMindMovesPuzzles(): PuzzleRecord[] {
  const categoryThemes: Record<string, string[]> = {
    daily: ['mateIn1', 'oneMove'],
    tactics: ['fork', 'short'],
    checkmate: ['mateIn1', 'backRankMate'],
    'best-move': ['pin', 'endgame'],
    opening: ['opening'],
    endgame: ['mateIn1', 'endgame'],
  };
  const ratingMap: Record<PuzzleDifficulty, number> = {
    Beginner: 720,
    Intermediate: 1380,
    Advanced: 1920,
  };

  return CHESS_PUZZLES.map((p) => {
    const firstMove = p.solutionMoves[0];
    const uci = firstMove ? `${firstMove.from}${firstMove.to}` : '';
    return {
      id: p.id,
      source: 'mindmoves',
      fen: p.fen,
      moves: uci,
      hasSetupMove: false,
      rating: ratingMap[p.difficulty],
      rd: 45,
      pop: 100,
      difficulty: p.difficulty,
      themes: categoryThemes[p.category] ?? ['tactics'],
      url: '',
      title: p.title,
      prompt: p.prompt,
      hintText: p.hint,
      explanation: p.explanation,
      altSolutionMoves: p.solutionMoves.slice(1),
    };
  });
}

function emptyStats(): PuzzleStatsSummary {
  return {
    key: 'main',
    totalAttempted: 0,
    totalSolved: 0,
    totalIncorrectAttempts: 0,
    currentDifficulty: 'All',
    themeActivity: {},
    dailyStreak: 0,
    lastDailySolvedDate: null,
    lastPlayedIds: [],
  };
}

/**
 * Loads all puzzles (5,000 official Lichess + 7 original MindMoves) from IndexedDB.
 * Seeds IndexedDB once from the precached local JSON file so every future session
 * works instantaneously and 100% offline with zero network dependency.
 */
export async function ensurePuzzleLibraryLoaded(): Promise<PuzzleRecord[]> {
  if (memoryPuzzlesCache && memoryPuzzlesCache.length > 0) {
    return memoryPuzzlesCache;
  }
  if (seedingPromise) {
    return seedingPromise;
  }

  seedingPromise = (async () => {
    const legacy = getLegacyMindMovesPuzzles();
    try {
      const db = await getPuzzleDb();
      const meta = await db.get('meta', 'datasetVersion');
      const existingCount = await db.count('puzzles');

      if (meta?.value === DATASET_VERSION && existingCount >= 5000) {
        const all = await db.getAll('puzzles');
        memoryPuzzlesCache = all;
        return all;
      }

      // Fetch locally precached curated Lichess JSON bundle
      const res = await fetch(DATASET_URL);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} loading puzzle library`);
      }
      const dataset = (await res.json()) as RawLichessDataset;

      const seen = new Set<string>();
      const combined: PuzzleRecord[] = [];

      for (const lp of legacy) {
        if (!seen.has(lp.id)) {
          seen.add(lp.id);
          combined.push(lp);
        }
      }

      for (const raw of dataset.puzzles) {
        if (!raw.id || seen.has(raw.id)) continue;
        seen.add(raw.id);
        combined.push({
          id: raw.id,
          source: 'lichess',
          fen: raw.fen,
          moves: raw.moves,
          hasSetupMove: true,
          rating: raw.rating,
          rd: raw.rd ?? 0,
          pop: raw.pop ?? 0,
          difficulty: classifyDifficulty(raw.rating, DEFAULT_DIFFICULTY_RANGES),
          themes: raw.themes ?? [],
          url: raw.url ?? '',
          opening: raw.opening,
        });
      }

      // Batch write inside a single IndexedDB transaction for speed
      const tx = db.transaction(['puzzles', 'meta'], 'readwrite');
      const puzzleStore = tx.objectStore('puzzles');
      await puzzleStore.clear();
      for (const record of combined) {
        puzzleStore.put(record);
      }
      tx.objectStore('meta').put({
        key: 'datasetVersion',
        value: DATASET_VERSION,
        updatedAt: new Date().toISOString(),
      });
      tx.objectStore('meta').put({
        key: 'sourceAttribution',
        value: {
          name: dataset.source,
          url: dataset.sourceUrl,
          total: combined.length,
        },
        updatedAt: new Date().toISOString(),
      });
      await tx.done;

      memoryPuzzlesCache = combined;
      return combined;
    } catch {
      // Fallback: if IndexedDB or fetch fails, keep the 7 built-in puzzles playable
      memoryPuzzlesCache = legacy;
      return legacy;
    } finally {
      seedingPromise = null;
    }
  })();

  return seedingPromise;
}

export async function loadPuzzleProgressMap(): Promise<Map<string, PuzzleProgressEntry>> {
  const map = new Map<string, PuzzleProgressEntry>();
  try {
    const db = await getPuzzleDb();
    const all = await db.getAll('progress');
    for (const entry of all) {
      map.set(entry.puzzleId, entry);
    }
  } catch {
    // Graceful empty fallback
  }
  return map;
}

export async function loadPuzzleStats(): Promise<PuzzleStatsSummary> {
  try {
    const db = await getPuzzleDb();
    const found = await db.get('stats', 'main');
    return found ? { ...emptyStats(), ...found } : emptyStats();
  } catch {
    return emptyStats();
  }
}

export async function savePuzzleDifficultyPreference(
  diff: PuzzleDifficulty | 'All'
): Promise<void> {
  try {
    const db = await getPuzzleDb();
    const current = (await db.get('stats', 'main')) ?? emptyStats();
    await db.put('stats', { ...current, currentDifficulty: diff });
  } catch {
    // Ignore storage errors gracefully
  }
}

export async function loadDifficultyRanges(): Promise<DifficultyRanges> {
  try {
    const db = await getPuzzleDb();
    const found = await db.get('meta', 'difficultyRanges');
    if (found?.value) return found.value as DifficultyRanges;
  } catch {
    // Ignore
  }
  return DEFAULT_DIFFICULTY_RANGES;
}

export async function saveDifficultyRanges(ranges: DifficultyRanges): Promise<void> {
  try {
    const db = await getPuzzleDb();
    await db.put('meta', {
      key: 'difficultyRanges',
      value: ranges,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Ignore
  }
}

export async function recordPuzzleOutcome(
  puzzle: PuzzleRecord,
  outcome: 'solved' | 'wrong',
  hintsUsed: number,
  isDailyPuzzle: boolean
): Promise<{
  progressEntry: PuzzleProgressEntry;
  stats: PuzzleStatsSummary;
  newlySolved: boolean;
}> {
  const now = new Date().toISOString();
  const today = getTodayKey();
  const yesterday = getYesterdayKey();

  const db = await getPuzzleDb().catch(() => null);
  const existing = db ? await db.get('progress', puzzle.id) : undefined;
  const stats = db ? ((await db.get('stats', 'main')) ?? emptyStats()) : emptyStats();

  const wasAlreadySolved = existing?.status === 'solved';
  const isFirstAttempt = !existing;

  const progressEntry: PuzzleProgressEntry = {
    puzzleId: puzzle.id,
    status:
      outcome === 'solved'
        ? 'solved'
        : existing?.status === 'solved'
          ? 'solved'
          : 'incorrect',
    attempts: (existing?.attempts ?? 0) + 1,
    wrongAttempts: (existing?.wrongAttempts ?? 0) + (outcome === 'wrong' ? 1 : 0),
    hintsUsed: Math.max(existing?.hintsUsed ?? 0, hintsUsed),
    lastAttemptAt: now,
    themes: puzzle.themes,
    rating: puzzle.rating,
  };

  if (isFirstAttempt) {
    stats.totalAttempted += 1;
  }
  if (outcome === 'solved' && !wasAlreadySolved) {
    stats.totalSolved += 1;
  }
  if (outcome === 'wrong') {
    stats.totalIncorrectAttempts += 1;
  }

  for (const t of puzzle.themes) {
    stats.themeActivity[t] = (stats.themeActivity[t] ?? 0) + 1;
  }

  if (isDailyPuzzle && outcome === 'solved') {
    if (stats.lastDailySolvedDate !== today) {
      stats.dailyStreak =
        stats.lastDailySolvedDate === yesterday ? stats.dailyStreak + 1 : 1;
      stats.lastDailySolvedDate = today;
    }
  }

  // Track recently seen puzzle IDs to prevent repeating puzzles
  const nextPlayed = [
    puzzle.id,
    ...stats.lastPlayedIds.filter((id) => id !== puzzle.id),
  ].slice(0, 1200);
  stats.lastPlayedIds = nextPlayed;

  if (db) {
    try {
      const tx = db.transaction(['progress', 'stats'], 'readwrite');
      tx.objectStore('progress').put(progressEntry);
      tx.objectStore('stats').put(stats);
      await tx.done;
    } catch {
      // Ignore transient write errors
    }
  }

  return {
    progressEntry,
    stats,
    newlySolved: outcome === 'solved' && !wasAlreadySolved,
  };
}

/**
 * Selects today's deterministic Daily Puzzle and caches its ID in IndexedDB so
 * it stays identical offline and across restarts.
 */
export async function getOrPickDailyPuzzle(
  allPuzzles: PuzzleRecord[]
): Promise<PuzzleRecord | null> {
  if (allPuzzles.length === 0) return null;
  const today = getTodayKey();
  const cacheKey = `daily:${today}`;

  try {
    const db = await getPuzzleDb();
    const cached = await db.get('meta', cacheKey);
    if (typeof cached?.value === 'string') {
      const found = allPuzzles.find((p) => p.id === cached.value);
      if (found) return found;
    }
  } catch {
    // Fallback to deterministic hash below
  }

  // Prefer popular Intermediate/Beginner puzzles for an engaging daily challenge
  const pool = allPuzzles.filter((p) => p.pop >= 85 && p.rating >= 800 && p.rating <= 1900);
  const effectivePool = pool.length > 0 ? pool : allPuzzles;
  const picked = effectivePool[hashDateToIndex(today, effectivePool.length)];

  try {
    const db = await getPuzzleDb();
    await db.put('meta', {
      key: cacheKey,
      value: picked.id,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Ignore
  }

  return picked;
}

export function filterPuzzlePool(
  allPuzzles: PuzzleRecord[],
  progressMap: Map<string, PuzzleProgressEntry>,
  options: {
    difficulty: PuzzleDifficulty | 'All';
    theme: string | 'all';
    status: PuzzleStatusFilter;
    ranges: DifficultyRanges;
  }
): PuzzleRecord[] {
  return allPuzzles.filter((p) => {
    if (options.difficulty !== 'All') {
      const d = classifyDifficulty(p.rating, options.ranges);
      if (d !== options.difficulty) return false;
    }
    if (options.theme !== 'all' && !p.themes.includes(options.theme)) {
      return false;
    }
    if (options.status !== 'all') {
      const entry = progressMap.get(p.id);
      if (options.status === 'unsolved') {
        if (entry?.status === 'solved') return false;
      } else if (options.status === 'completed') {
        if (entry?.status !== 'solved') return false;
      } else if (options.status === 'incorrect') {
        if (!entry || (entry.status !== 'incorrect' && entry.wrongAttempts === 0)) {
          return false;
        }
      }
    }
    return true;
  });
}

/**
 * Picks a random puzzle from the filtered pool while avoiding repeats until the
 * entire filtered collection has been exhausted.
 */
export function pickNonRepeatingRandomPuzzle(
  pool: PuzzleRecord[],
  seenIds: Set<string>,
  currentId?: string
): PuzzleRecord | null {
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0];

  const unseen = pool.filter((p) => !seenIds.has(p.id) && p.id !== currentId);
  const candidates =
    unseen.length > 0 ? unseen : pool.filter((p) => p.id !== currentId);
  return candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
}
