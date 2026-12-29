import {
  type CubeBaseMove,
  type CubeMove,
  type StickerColor,
  STICKER_HEX,
} from './cubeState';
import type { CubeSolveRecord } from '@/src/types';

export type ScrambleDifficulty = 'easy' | 'medium' | 'standard';

export const SCRAMBLE_LENGTHS: Record<ScrambleDifficulty, { label: string; moves: number }> = {
  easy: { label: 'Easy (5)', moves: 5 },
  medium: { label: 'Medium (10)', moves: 10 },
  standard: { label: 'Standard (20)', moves: 20 },
};

export interface CubePattern {
  id: string;
  name: string;
  description: string;
  moves: CubeMove[];
}

export const CUBE_PATTERNS: CubePattern[] = [
  {
    id: 'checkerboard',
    name: 'Checkerboard',
    description: 'Alternating opposite colors across every face.',
    moves: ['U2', 'D2', 'F2', 'B2', 'R2', 'L2'],
  },
  {
    id: 'six-dots',
    name: 'Six Dots',
    description: 'Swaps all six centers for a clean dot on each face.',
    moves: ['U', "D'", 'R', "L'", 'F', "B'", 'U', "D'"],
  },
  {
    id: 'cross',
    name: 'Cross',
    description: 'Centered cross bars on all six sides.',
    moves: ['U', 'F', "B'", 'L2', 'U2', 'L2', "F'", 'B', 'U2', 'L2', 'U'],
  },
  {
    id: 'cube-in-cube',
    name: 'Cube in a Cube',
    description: 'A smaller 2×2 cube illusion tucked inside the 3×3.',
    moves: ['F', 'L', 'F', "U'", 'R', 'U', 'F2', 'L2', "U'", "L'", 'B', "D'", "B'", 'L2', 'U'],
  },
  {
    id: 'vertical-stripes',
    name: 'Stripes',
    description: 'Bold vertical ribbons wrapping around the cube.',
    moves: ['F', 'U', 'F', 'R', 'L2', 'B', "D'", 'R', 'D2', 'L', "D'", 'B', 'R2', 'L', 'F', 'U', 'F'],
  },
  {
    id: 'anaconda',
    name: 'Anaconda',
    description: 'A winding serpentine stripe twisting across all faces.',
    moves: ['L', 'U', "B'", "U'", 'R', "L'", 'B', "R'", 'F', "B'", 'D', 'R', "D'", "F'"],
  },
];

export interface CubeAlgorithmDrill {
  id: string;
  name: string;
  category: 'Trigger' | 'Cross & F2L' | 'OLL' | 'PLL';
  summary: string;
  moves: CubeMove[];
}

export const CUBE_ALGORITHMS: CubeAlgorithmDrill[] = [
  {
    id: 'righty-trigger',
    name: 'Righty Trigger',
    category: 'Trigger',
    summary: 'The foundational 4-move sequence used throughout every solve.',
    moves: ['R', 'U', "R'", "U'"],
  },
  {
    id: 'sledgehammer',
    name: 'Sledgehammer',
    category: 'Trigger',
    summary: 'Fast front-right trigger for edge control and corner inserts.',
    moves: ["R'", 'F', 'R', "F'"],
  },
  {
    id: 'middle-right-insert',
    name: 'Right Edge Insert',
    category: 'Cross & F2L',
    summary: 'Slots a front-top edge cleanly into the right middle layer.',
    moves: ['U', 'R', "U'", "R'", "U'", "F'", 'U', 'F'],
  },
  {
    id: 'yellow-cross',
    name: 'Yellow Cross',
    category: 'OLL',
    summary: 'Orients top edges through dot, L-shape, line, and cross.',
    moves: ['F', 'R', 'U', "R'", "U'", "F'"],
  },
  {
    id: 'sune',
    name: 'Sune',
    category: 'OLL',
    summary: 'Orients top corners smoothly while preserving the yellow cross.',
    moves: ['R', 'U', "R'", 'U', 'R', 'U2', "R'"],
  },
  {
    id: 'u-perm',
    name: 'U-Perm (Counterclockwise)',
    category: 'PLL',
    summary: 'Cycles three top-layer edges to finish the final step.',
    moves: ['R', "U'", 'R', 'U', 'R', 'U', 'R', "U'", "R'", "U'", 'R2'],
  },
];

export interface CubeThemeOption {
  id: 'classic' | 'vibrant' | 'pastel' | 'obsidian';
  label: string;
  swatchClasses: [string, string, string];
  colors: Record<StickerColor, number>;
}

export const CUBE_THEMES: CubeThemeOption[] = [
  {
    id: 'classic',
    label: 'Classic',
    swatchClasses: ['bg-amber-500', 'bg-green-600', 'bg-red-600'],
    colors: STICKER_HEX,
  },
  {
    id: 'vibrant',
    label: 'Vibrant',
    swatchClasses: ['bg-yellow-300', 'bg-green-500', 'bg-red-500'],
    colors: {
      W: 0xffffff,
      Y: 0xfde047,
      G: 0x22c55e,
      B: 0x3b82f6,
      O: 0xfb923c,
      R: 0xef4444,
      X: 0x0b0f1c,
    },
  },
  {
    id: 'pastel',
    label: 'Pastel',
    swatchClasses: ['bg-yellow-200', 'bg-green-300', 'bg-red-300'],
    colors: {
      W: 0xf8fafc,
      Y: 0xfef08a,
      G: 0x86efac,
      B: 0x93c5fd,
      O: 0xfdba74,
      R: 0xfca5a5,
      X: 0x1e293b,
    },
  },
  {
    id: 'obsidian',
    label: 'Contrast',
    swatchClasses: ['bg-yellow-400', 'bg-emerald-500', 'bg-rose-600'],
    colors: {
      W: 0xe2e8f0,
      Y: 0xfacc15,
      G: 0x10b981,
      B: 0x0ea5e9,
      O: 0xf97316,
      R: 0xe11d48,
      X: 0x020617,
    },
  },
];

const VALID_BASES = new Set<CubeBaseMove>(['R', 'L', 'U', 'D', 'F', 'B']);

/**
 * Parses a space-separated standard cube notation string into validated CubeMoves.
 */
export function parseScrambleInput(raw: string): { moves: CubeMove[]; error?: string } {
  const cleaned = raw
    .trim()
    .replace(/[’′`]/g, "'")
    .split(/\s+/)
    .filter(Boolean);

  if (cleaned.length === 0) {
    return { moves: [], error: 'Enter moves separated by spaces (e.g. R U R\' U\').' };
  }
  if (cleaned.length > 60) {
    return { moves: [], error: 'Keep custom scrambles to 60 moves or fewer.' };
  }

  const moves: CubeMove[] = [];
  for (const token of cleaned) {
    const base = token[0].toUpperCase() as CubeBaseMove;
    const mod = token.slice(1);
    if (!VALID_BASES.has(base) || (mod !== '' && mod !== "'" && mod !== '2')) {
      return {
        moves: [],
        error: `Unknown move "${token}". Use R, L, U, D, F, B with optional ' or 2.`,
      };
    }
    moves.push(`${base}${mod}` as CubeMove);
  }
  return { moves };
}

export function formatCubeTimeMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '--';
  const totalSec = ms / 1000;
  if (totalSec < 60) {
    return `${totalSec.toFixed(1)}s`;
  }
  const mins = Math.floor(totalSec / 60);
  const sec = Math.floor(totalSec % 60);
  return `${mins}:${String(sec).padStart(2, '0')}`;
}

export function computeTrimmedAverage(solves: CubeSolveRecord[], count: number): number | null {
  if (solves.length < count) return null;
  const times = solves
    .slice(0, count)
    .map((s) => s.timeMs)
    .sort((a, b) => a - b);
  // Drop best and worst (standard speedcubing trimmed mean)
  const middle = times.slice(1, -1);
  if (middle.length === 0) return null;
  return middle.reduce((sum, t) => sum + t, 0) / middle.length;
}

export interface DrillProgress {
  completions: number;
  bestMs: number | null;
}

const DRILL_STORAGE_KEY = 'mindmoves_cube_drills_v1';

export function loadDrillProgress(): Record<string, DrillProgress> {
  try {
    const raw = window.localStorage.getItem(DRILL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DrillProgress>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveDrillProgress(data: Record<string, DrillProgress>): void {
  try {
    window.localStorage.setItem(DRILL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}
