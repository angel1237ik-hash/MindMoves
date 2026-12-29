import type { AnyCubeMove } from '@/src/services/cube_engine/multiPuzzle';

export const DAILY_CHALLENGE_XP = 75;
export const DAILY_BOTH_BONUS_XP = 50;

const STORAGE_KEY = 'mindmoves_daily_v1';

interface PersistedDailyState {
  streak: number;
  lastCompletedDate: string | null;
  lastDate: string;
  chessDone: boolean;
  cubeDone: boolean;
}

export interface DailyChallengeSnapshot {
  todayKey: string;
  streak: number;
  chessDone: boolean;
  cubeDone: boolean;
  cubeScramble: AnyCubeMove[];
}

export interface DailyCompletionResult {
  newlyCompleted: boolean;
  bothJustCompleted: boolean;
  xpAwarded: number;
  streak: number;
}

export function getTodayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayKey(date = new Date()): string {
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  return getTodayKey(prev);
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CUBE_FACES = ['R', 'L', 'U', 'D', 'F', 'B'] as const;
const CUBE_MODS = ['', "'", '2'] as const;
const AXIS_OF: Record<(typeof CUBE_FACES)[number], number> = {
  R: 0,
  L: 0,
  U: 1,
  D: 1,
  F: 2,
  B: 2,
};

export function getDailyCubeScramble(dateKey = getTodayKey(), length = 12): AnyCubeMove[] {
  const rng = createRng(hashSeed(`mindmoves-daily-cube:${dateKey}`));
  const moves: AnyCubeMove[] = [];
  let prevAxis = -1;
  let prevFace = '';

  for (let i = 0; i < length; i++) {
    const candidates = CUBE_FACES.filter(
      (f) => f !== prevFace && AXIS_OF[f] !== prevAxis
    );
    const face = candidates[Math.floor(rng() * candidates.length)];
    const mod = CUBE_MODS[Math.floor(rng() * CUBE_MODS.length)];
    moves.push(`${face}${mod}` as AnyCubeMove);
    prevAxis = AXIS_OF[face];
    prevFace = face;
  }
  return moves;
}

function loadRawState(todayKey: string): PersistedDailyState {
  const fallback: PersistedDailyState = {
    streak: 0,
    lastCompletedDate: null,
    lastDate: todayKey,
    chessDone: false,
    cubeDone: false,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedDailyState>;
    const yesterdayKey = getYesterdayKey();
    const lastCompleted =
      typeof parsed.lastCompletedDate === 'string' ? parsed.lastCompletedDate : null;
    const streakAlive = lastCompleted === todayKey || lastCompleted === yesterdayKey;
    const isSameDay = parsed.lastDate === todayKey;

    return {
      streak: streakAlive && typeof parsed.streak === 'number' ? Math.max(0, parsed.streak) : 0,
      lastCompletedDate: streakAlive ? lastCompleted : null,
      lastDate: todayKey,
      chessDone: isSameDay ? Boolean(parsed.chessDone) : false,
      cubeDone: isSameDay ? Boolean(parsed.cubeDone) : false,
    };
  } catch {
    return fallback;
  }
}

function saveRawState(state: PersistedDailyState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function getDailyChallengeSnapshot(): DailyChallengeSnapshot {
  const todayKey = getTodayKey();
  const state = loadRawState(todayKey);
  return {
    todayKey,
    streak: state.streak,
    chessDone: state.chessDone,
    cubeDone: state.cubeDone,
    cubeScramble: getDailyCubeScramble(todayKey),
  };
}

function markDailyKindComplete(kind: 'chess' | 'cube'): DailyCompletionResult {
  const todayKey = getTodayKey();
  const yesterdayKey = getYesterdayKey();
  const state = loadRawState(todayKey);

  const alreadyDone = kind === 'chess' ? state.chessDone : state.cubeDone;
  if (alreadyDone) {
    return {
      newlyCompleted: false,
      bothJustCompleted: false,
      xpAwarded: 0,
      streak: state.streak,
    };
  }

  const nextState: PersistedDailyState = { ...state, lastDate: todayKey };
  if (kind === 'chess') nextState.chessDone = true;
  else nextState.cubeDone = true;

  if (nextState.lastCompletedDate !== todayKey) {
    nextState.streak =
      state.lastCompletedDate === yesterdayKey ? state.streak + 1 : 1;
    nextState.lastCompletedDate = todayKey;
  }

  const bothJustCompleted = nextState.chessDone && nextState.cubeDone;
  const xpAwarded =
    DAILY_CHALLENGE_XP + (bothJustCompleted ? DAILY_BOTH_BONUS_XP : 0);

  saveRawState(nextState);
  return {
    newlyCompleted: true,
    bothJustCompleted,
    xpAwarded,
    streak: nextState.streak,
  };
}

export function markDailyChessComplete(): DailyCompletionResult {
  return markDailyKindComplete('chess');
}

export function markDailyCubeComplete(): DailyCompletionResult {
  return markDailyKindComplete('cube');
}
