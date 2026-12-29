export type SudokuDifficulty = 'easy' | 'medium' | 'hard' | 'expert';
export type SudokuGrid = number[][]; // 9x9, 0 = empty, 1..9 = digit

export interface SudokuPuzzle {
  id: string;
  difficulty: SudokuDifficulty;
  puzzle: SudokuGrid;
  solution: SudokuGrid;
  cluesCount: number;
  isDaily?: boolean;
  dateKey?: string;
}

export interface SudokuHint {
  row: number;
  col: number;
  value: number;
  strategy: 'naked-single' | 'hidden-single' | 'deduction';
  title: string;
  explanation: string;
  focusCells: Array<[number, number]>;
  houseType?: 'row' | 'col' | 'box';
  houseIndex?: number;
}

export interface SudokuStats {
  totalSolved: number;
  bestTimesMs: Partial<Record<SudokuDifficulty, number>>;
  solvedByDiff: Record<SudokuDifficulty, number>;
  dailyCompletedDates: string[];
}

export interface SudokuSavedGame {
  puzzle: SudokuPuzzle;
  board: SudokuGrid;
  notes: number[][][]; // 9x9 array of sorted digit arrays
  elapsedMs: number;
  mistakes: number;
  hintsUsed: number;
}

export const DIFFICULTY_META: Record<
  SudokuDifficulty,
  { label: string; targetClues: number; xp: number; desc: string }
> = {
  easy: { label: 'Easy', targetClues: 40, xp: 50, desc: 'Warm-up · mostly singles' },
  medium: { label: 'Medium', targetClues: 33, xp: 80, desc: 'Balanced logic & scanning' },
  hard: { label: 'Hard', targetClues: 28, xp: 120, desc: 'Needs notes & careful pairs' },
  expert: { label: 'Expert', targetClues: 24, xp: 170, desc: 'Deep elimination challenge' },
};

const STATS_KEY = 'mindmoves_sudoku_stats_v1';
const LESSONS_KEY = 'mindmoves_sudoku_lessons_v1';
const SAVE_KEY = 'mindmoves_sudoku_save_v1';

export function cloneGrid(grid: SudokuGrid): SudokuGrid {
  return grid.map((row) => row.slice());
}

export function createEmptyNotes(): number[][][] {
  return Array.from({ length: 9 }, () =>
    Array.from({ length: 9 }, () => [] as number[])
  );
}

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed?: number): () => number {
  if (seed === undefined) return Math.random;
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function isValidPlacement(
  grid: SudokuGrid,
  row: number,
  col: number,
  num: number
): boolean {
  for (let i = 0; i < 9; i++) {
    if (i !== col && grid[row][i] === num) return false;
    if (i !== row && grid[i][col] === num) return false;
  }
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  for (let r = br; r < br + 3; r++) {
    for (let c = bc; c < bc + 3; c++) {
      if ((r !== row || c !== col) && grid[r][c] === num) return false;
    }
  }
  return true;
}

export function getCandidates(grid: SudokuGrid, row: number, col: number): number[] {
  if (grid[row][col] !== 0) return [];
  const used = new Set<number>();
  for (let i = 0; i < 9; i++) {
    if (grid[row][i] !== 0) used.add(grid[row][i]);
    if (grid[i][col] !== 0) used.add(grid[i][col]);
  }
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  for (let r = br; r < br + 3; r++) {
    for (let c = bc; c < bc + 3; c++) {
      if (grid[r][c] !== 0) used.add(grid[r][c]);
    }
  }
  const out: number[] = [];
  for (let n = 1; n <= 9; n++) {
    if (!used.has(n)) out.push(n);
  }
  return out;
}

export function computeAllCandidates(grid: SudokuGrid): number[][][] {
  const notes = createEmptyNotes();
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] === 0) {
        notes[r][c] = getCandidates(grid, r, c);
      }
    }
  }
  return notes;
}

export function findConflicts(grid: SudokuGrid): Set<string> {
  const conflicts = new Set<string>();
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const val = grid[r][c];
      if (val === 0) continue;
      if (!isValidPlacement(grid, r, c, val)) {
        conflicts.add(`${r}-${c}`);
      }
    }
  }
  return conflicts;
}

export function isBoardCompleteAndValid(grid: SudokuGrid): boolean {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const val = grid[r][c];
      if (val < 1 || val > 9 || !isValidPlacement(grid, r, c, val)) return false;
    }
  }
  return true;
}

function findBestEmptyCell(grid: SudokuGrid): { r: number; c: number; cands: number[] } | null {
  let best: { r: number; c: number; cands: number[] } | null = null;
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] !== 0) continue;
      const cands = getCandidates(grid, r, c);
      if (cands.length === 0) return { r, c, cands };
      if (!best || cands.length < best.cands.length) {
        best = { r, c, cands };
        if (cands.length === 1) return best;
      }
    }
  }
  return best;
}

export function solveSudoku(grid: SudokuGrid, rng?: () => number): SudokuGrid | null {
  const work = cloneGrid(grid);
  const rand = rng ?? Math.random;

  const backtrack = (): boolean => {
    const pick = findBestEmptyCell(work);
    if (!pick) return true;
    if (pick.cands.length === 0) return false;
    const order = rng ? shuffle(pick.cands, rand) : pick.cands;
    for (const n of order) {
      work[pick.r][pick.c] = n;
      if (backtrack()) return true;
      work[pick.r][pick.c] = 0;
    }
    return false;
  };

  return backtrack() ? work : null;
}

export function countSolutions(grid: SudokuGrid, limit = 2): number {
  const work = cloneGrid(grid);
  let count = 0;

  const backtrack = (): void => {
    if (count >= limit) return;
    const pick = findBestEmptyCell(work);
    if (!pick) {
      count++;
      return;
    }
    if (pick.cands.length === 0) return;
    for (const n of pick.cands) {
      work[pick.r][pick.c] = n;
      backtrack();
      work[pick.r][pick.c] = 0;
      if (count >= limit) return;
    }
  };

  backtrack();
  return count;
}

export function generateSudoku(
  difficulty: SudokuDifficulty,
  options?: { seedKey?: string; isDaily?: boolean; dateKey?: string }
): SudokuPuzzle {
  const rng = options?.seedKey ? makeRng(hashString(options.seedKey)) : makeRng();

  // Build full valid board by seeding the 3 independent diagonal 3x3 boxes first
  const base: SudokuGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
  for (let box = 0; box < 3; box++) {
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    let idx = 0;
    for (let r = box * 3; r < box * 3 + 3; r++) {
      for (let c = box * 3; c < box * 3 + 3; c++) {
        base[r][c] = digits[idx++];
      }
    }
  }

  const solution = solveSudoku(base, rng);
  if (!solution) {
    throw new Error('Failed to generate solved Sudoku grid');
  }

  const puzzle = cloneGrid(solution);
  const targetClues = DIFFICULTY_META[difficulty].targetClues;
  let clues = 81;

  // Build unique symmetric cell pairs to preserve classic Sudoku symmetry
  const seen = new Set<string>();
  const pairs: Array<Array<[number, number]>> = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const k1 = `${r}-${c}`;
      if (seen.has(k1)) continue;
      const sr = 8 - r;
      const sc = 8 - c;
      const k2 = `${sr}-${sc}`;
      seen.add(k1);
      seen.add(k2);
      if (r === sr && c === sc) pairs.push([[r, c]]);
      else pairs.push([[r, c], [sr, sc]]);
    }
  }

  const orderedPairs = shuffle(pairs, rng);
  for (const pair of orderedPairs) {
    if (clues <= targetClues) break;
    if (clues - pair.length < targetClues - 1) continue;

    const backups = pair.map(([r, c]) => puzzle[r][c]);
    for (const [r, c] of pair) puzzle[r][c] = 0;

    if (countSolutions(puzzle, 2) === 1) {
      clues -= pair.length;
    } else {
      pair.forEach(([r, c], i) => {
        puzzle[r][c] = backups[i];
      });
    }
  }

  return {
    id: options?.isDaily && options.dateKey ? `daily-${options.dateKey}` : `sdk-${difficulty}-${Date.now()}`,
    difficulty,
    puzzle,
    solution,
    cluesCount: clues,
    isDaily: options?.isDaily,
    dateKey: options?.dateKey,
  };
}

export function getTodaySudokuKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateDailySudoku(dateKey = getTodaySudokuKey()): SudokuPuzzle {
  return generateSudoku('medium', {
    seedKey: `mindmoves-daily-sudoku:${dateKey}`,
    isDaily: true,
    dateKey,
  });
}

function getBoxIndex(r: number, c: number): number {
  return Math.floor(r / 3) * 3 + Math.floor(c / 3);
}

/**
 * Finds the clearest real logical next move for the learner:
 * 1) Naked Single (only 1 candidate fits in a cell)
 * 2) Hidden Single (digit fits in only 1 cell of a row, column, or 3x3 box)
 * 3) Verified unique solution deduction fallback
 */
export function findNextLogicalHint(
  board: SudokuGrid,
  solution: SudokuGrid
): SudokuHint | null {
  // First fix any wrong entry immediately
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] !== 0 && board[r][c] !== solution[r][c]) {
        return {
          row: r,
          col: c,
          value: solution[r][c],
          strategy: 'deduction',
          title: 'Correct Mistake',
          explanation: `Row ${r + 1}, Column ${c + 1} currently has ${board[r][c]}, which blocks the unique solution. It should be ${solution[r][c]}.`,
          focusCells: [[r, c]],
        };
      }
    }
  }

  // 1) Naked Single
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] !== 0) continue;
      const cands = getCandidates(board, r, c);
      if (cands.length === 1) {
        const val = cands[0];
        return {
          row: r,
          col: c,
          value: val,
          strategy: 'naked-single',
          title: 'Only Possible Digit',
          explanation: `Row ${r + 1}, Column ${c + 1} can only be ${val} — every other number from 1 to 9 already appears in its row, column, or 3×3 box.`,
          focusCells: [[r, c]],
          houseType: 'box',
          houseIndex: getBoxIndex(r, c),
        };
      }
    }
  }

  // 2) Hidden Single across rows, columns, and 3x3 boxes
  for (let n = 1; n <= 9; n++) {
    // Rows
    for (let r = 0; r < 9; r++) {
      if (board[r].includes(n)) continue;
      const spots: Array<[number, number]> = [];
      for (let c = 0; c < 9; c++) {
        if (board[r][c] === 0 && getCandidates(board, r, c).includes(n)) {
          spots.push([r, c]);
        }
      }
      if (spots.length === 1) {
        const [tr, tc] = spots[0];
        return {
          row: tr,
          col: tc,
          value: n,
          strategy: 'hidden-single',
          title: 'Hidden Single in Row',
          explanation: `In Row ${tr + 1}, the number ${n} can only go in Column ${tc + 1} — every other empty cell in that row is blocked by its column or 3×3 box.`,
          focusCells: [[tr, tc]],
          houseType: 'row',
          houseIndex: tr,
        };
      }
    }

    // Columns
    for (let c = 0; c < 9; c++) {
      let exists = false;
      for (let r = 0; r < 9; r++) if (board[r][c] === n) exists = true;
      if (exists) continue;
      const spots: Array<[number, number]> = [];
      for (let r = 0; r < 9; r++) {
        if (board[r][c] === 0 && getCandidates(board, r, c).includes(n)) {
          spots.push([r, c]);
        }
      }
      if (spots.length === 1) {
        const [tr, tc] = spots[0];
        return {
          row: tr,
          col: tc,
          value: n,
          strategy: 'hidden-single',
          title: 'Hidden Single in Column',
          explanation: `In Column ${tc + 1}, the number ${n} only fits in Row ${tr + 1} because every other empty cell in that column is already eliminated.`,
          focusCells: [[tr, tc]],
          houseType: 'col',
          houseIndex: tc,
        };
      }
    }

    // 3x3 Boxes
    for (let b = 0; b < 9; b++) {
      const br = Math.floor(b / 3) * 3;
      const bc = (b % 3) * 3;
      let exists = false;
      for (let r = br; r < br + 3; r++) {
        for (let c = bc; c < bc + 3; c++) {
          if (board[r][c] === n) exists = true;
        }
      }
      if (exists) continue;
      const spots: Array<[number, number]> = [];
      for (let r = br; r < br + 3; r++) {
        for (let c = bc; c < bc + 3; c++) {
          if (board[r][c] === 0 && getCandidates(board, r, c).includes(n)) {
            spots.push([r, c]);
          }
        }
      }
      if (spots.length === 1) {
        const [tr, tc] = spots[0];
        return {
          row: tr,
          col: tc,
          value: n,
          strategy: 'hidden-single',
          title: 'Hidden Single in Box',
          explanation: `Inside Box ${b + 1}, the only cell where ${n} can fit is Row ${tr + 1}, Column ${tc + 1} after scanning the surrounding rows and columns.`,
          focusCells: [[tr, tc]],
          houseType: 'box',
          houseIndex: b,
        };
      }
    }
  }

  // 3) Deeper logical fallback from verified unique solution
  let best: { r: number; c: number; len: number } | null = null;
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] !== 0) continue;
      const len = getCandidates(board, r, c).length;
      if (!best || len < best.len) best = { r, c, len };
    }
  }
  if (!best) return null;
  const val = solution[best.r][best.c];
  return {
    row: best.r,
    col: best.c,
    value: val,
    strategy: 'deduction',
    title: 'Next Key Cell',
    explanation: `Try placing ${val} in Row ${best.r + 1}, Column ${best.c + 1} — this cell only has ${best.len} candidates left and unlocks the next chain of eliminations.`,
    focusCells: [[best.r, best.c]],
    houseType: 'box',
    houseIndex: getBoxIndex(best.r, best.c),
  };
}

export function formatSudokuTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function loadSudokuStats(): SudokuStats {
  const fallback: SudokuStats = {
    totalSolved: 0,
    bestTimesMs: {},
    solvedByDiff: { easy: 0, medium: 0, hard: 0, expert: 0 },
    dailyCompletedDates: [],
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STATS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SudokuStats>;
    return {
      totalSolved: typeof parsed.totalSolved === 'number' ? parsed.totalSolved : 0,
      bestTimesMs: parsed.bestTimesMs ?? {},
      solvedByDiff: {
        easy: parsed.solvedByDiff?.easy ?? 0,
        medium: parsed.solvedByDiff?.medium ?? 0,
        hard: parsed.solvedByDiff?.hard ?? 0,
        expert: parsed.solvedByDiff?.expert ?? 0,
      },
      dailyCompletedDates: Array.isArray(parsed.dailyCompletedDates)
        ? parsed.dailyCompletedDates
        : [],
    };
  } catch {
    return fallback;
  }
}

export function recordSudokuWin(
  difficulty: SudokuDifficulty,
  timeMs: number,
  dailyDateKey?: string
): { stats: SudokuStats; isNewBest: boolean; isNewDaily: boolean } {
  const current = loadSudokuStats();
  const prevBest = current.bestTimesMs[difficulty];
  const isNewBest = prevBest === undefined || timeMs < prevBest;
  const isNewDaily = Boolean(
    dailyDateKey && !current.dailyCompletedDates.includes(dailyDateKey)
  );
  const updated: SudokuStats = {
    totalSolved: current.totalSolved + 1,
    bestTimesMs: {
      ...current.bestTimesMs,
      [difficulty]: isNewBest ? timeMs : prevBest,
    },
    solvedByDiff: {
      ...current.solvedByDiff,
      [difficulty]: (current.solvedByDiff[difficulty] ?? 0) + 1,
    },
    dailyCompletedDates: isNewDaily && dailyDateKey
      ? [...current.dailyCompletedDates.slice(-60), dailyDateKey]
      : current.dailyCompletedDates,
  };
  try {
    window.localStorage.setItem(STATS_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return { stats: updated, isNewBest, isNewDaily };
}

export function isDailySudokuDone(dateKey = getTodaySudokuKey()): boolean {
  return loadSudokuStats().dailyCompletedDates.includes(dateKey);
}

export function loadCompletedSudokuLessons(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LESSONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function markSudokuLessonComplete(lessonId: string): string[] {
  const existing = loadCompletedSudokuLessons();
  if (existing.includes(lessonId)) return existing;
  const next = [...existing, lessonId];
  try {
    window.localStorage.setItem(LESSONS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadSavedSudokuGame(): SudokuSavedGame | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SudokuSavedGame;
  } catch {
    return null;
  }
}

export function saveSudokuGame(game: SudokuSavedGame | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!game) window.localStorage.removeItem(SAVE_KEY);
    else window.localStorage.setItem(SAVE_KEY, JSON.stringify(game));
  } catch {
    // ignore
  }
}
