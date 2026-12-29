import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';

export type PuzzleDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';
export type PuzzleStatusFilter = 'all' | 'unsolved' | 'completed' | 'incorrect';

export interface DifficultyRanges {
  Beginner: [number, number];
  Intermediate: [number, number];
  Advanced: [number, number]; // [min, Infinity-sentinel like 9999]
}

export const DEFAULT_DIFFICULTY_RANGES: DifficultyRanges = {
  Beginner: [400, 1199],
  Intermediate: [1200, 1799],
  Advanced: [1800, 9999],
};

export interface PuzzleThemeMeta {
  id: string;
  label: string;
  description: string;
}

export const PUZZLE_THEMES: PuzzleThemeMeta[] = [
  { id: 'mateIn1', label: 'Checkmate in 1', description: 'Deliver checkmate in a single move.' },
  { id: 'mateIn2', label: 'Checkmate in 2', description: 'Force checkmate in two moves.' },
  { id: 'mateIn3', label: 'Checkmate in 3', description: 'Spot a three-move mating net.' },
  { id: 'fork', label: 'Fork', description: 'Attack two or more pieces at once.' },
  { id: 'pin', label: 'Pin', description: 'Immobilize a piece against a stronger target.' },
  { id: 'skewer', label: 'Skewer', description: 'Force a valuable piece aside to win what lies behind.' },
  { id: 'discoveredAttack', label: 'Discovered Attack', description: 'Unleash a hidden attack by moving another piece.' },
  { id: 'doubleCheck', label: 'Double Check', description: 'Check the king with two pieces simultaneously.' },
  { id: 'deflection', label: 'Deflection', description: 'Lure a defender away from a crucial square.' },
  { id: 'sacrifice', label: 'Sacrifice', description: 'Give up material for a decisive attack or mate.' },
  { id: 'hangingPiece', label: 'Hanging Piece', description: 'Capture an undefended or loosely protected piece.' },
  { id: 'endgame', label: 'Endgame', description: 'Convert advantages or rescue tough endgames.' },
  { id: 'opening', label: 'Opening Tactics', description: 'Punish early opening mistakes.' },
];

export const THEME_LABELS: Record<string, string> = {
  ...Object.fromEntries(PUZZLE_THEMES.map((t) => [t.id, t.label])),
  crushing: 'Winning Attack',
  advantage: 'Advantage',
  short: 'Short Sequence',
  long: 'Multi-Move',
  veryLong: 'Deep Calculation',
  oneMove: 'One Move',
  middlegame: 'Middlegame',
  master: 'Master Game',
  masterVsMaster: 'Grandmaster',
  equality: 'Defensive Save',
  backRankMate: 'Back-Rank Mate',
  smotheredMate: 'Smothered Mate',
  arabianMate: 'Arabian Mate',
  mate: 'Checkmate',
  trappedPiece: 'Trapped Piece',
  exposedKing: 'Exposed King',
  kingsideAttack: 'Kingside Attack',
  queensideAttack: 'Queenside Attack',
  xRayAttack: 'X-Ray Attack',
  interference: 'Interference',
  attraction: 'Attraction',
  clearance: 'Clearance',
  promotion: 'Promotion',
  advancedPawn: 'Advanced Pawn',
  enPassant: 'En Passant',
  quietMove: 'Quiet Move',
  zugzwang: 'Zugzwang',
  defensiveMove: 'Defensive Move',
  capturingDefender: 'Remove Defender',
};

export interface PuzzleRecord {
  id: string;
  source: 'lichess' | 'mindmoves';
  fen: string; // Initial FEN (for Lichess, BEFORE moves[0] setup move!)
  moves: string; // Space-separated UCI moves (for Lichess, moves[0] is opponent setup move)
  hasSetupMove: boolean;
  rating: number;
  rd: number;
  pop: number;
  difficulty: PuzzleDifficulty;
  themes: string[];
  url: string;
  opening?: string;
  title?: string;
  prompt?: string;
  hintText?: string;
  explanation?: string;
  /** Optional alternate valid first moves for legacy MindMoves puzzles */
  altSolutionMoves?: Array<{ from: string; to: string }>;
}

export interface RawLichessPuzzle {
  id: string;
  fen: string;
  moves: string;
  rating: number;
  rd?: number;
  pop?: number;
  themes: string[];
  url?: string;
  opening?: string;
}

export interface RawLichessDataset {
  source: string;
  sourceUrl: string;
  generatedAt: string;
  total: number;
  counts: Record<PuzzleDifficulty, number>;
  themeCounts: Record<string, number>;
  puzzles: RawLichessPuzzle[];
}

export interface PuzzleProgressEntry {
  puzzleId: string;
  status: 'attempted' | 'solved' | 'incorrect';
  attempts: number;
  wrongAttempts: number;
  hintsUsed: number;
  lastAttemptAt: string;
  themes: string[];
  rating: number;
}

export interface PuzzleStatsSummary {
  key: 'main';
  totalAttempted: number;
  totalSolved: number;
  totalIncorrectAttempts: number;
  currentDifficulty: PuzzleDifficulty | 'All';
  themeActivity: Record<string, number>;
  dailyStreak: number;
  lastDailySolvedDate: string | null;
  lastPlayedIds: string[];
}

export interface ParsedUci {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}

export function parseUci(uci: string): ParsedUci | null {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    promotion: uci.length === 5 ? (uci[4] as PieceSymbol) : undefined,
  };
}

export function classifyDifficulty(
  rating: number,
  ranges: DifficultyRanges = DEFAULT_DIFFICULTY_RANGES
): PuzzleDifficulty {
  if (rating <= ranges.Beginner[1]) return 'Beginner';
  if (rating <= ranges.Intermediate[1]) return 'Intermediate';
  return 'Advanced';
}

export function formatThemeLabel(themeId: string): string {
  if (THEME_LABELS[themeId]) return THEME_LABELS[themeId];
  return themeId
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

export function getPrimaryThemeLabel(themes: string[]): string {
  const priority = PUZZLE_THEMES.map((t) => t.id);
  const found = priority.find((id) => themes.includes(id));
  if (found) return formatThemeLabel(found);
  return themes[0] ? formatThemeLabel(themes[0]) : 'Tactics';
}

export function formatOpeningTag(opening?: string): string | null {
  if (!opening) return null;
  const first = opening.split(' ')[0];
  if (!first) return null;
  return first.replace(/_/g, ' ');
}

export interface PuzzlePlaybackSession {
  puzzle: PuzzleRecord;
  uciList: string[];
  /** Index of the next move to play (1 for Lichess after setup move, 0 for legacy) */
  startStepIndex: number;
  fenAfterSetup: string;
  setupMove: Move | null;
  userColor: 'w' | 'b';
}

/**
 * Prepares a puzzle cleanly using chess.js, executing the opponent's initial setup move
 * for Lichess puzzles so the user always gets the exact right side to move.
 */
export function initPuzzleSession(puzzle: PuzzleRecord): PuzzlePlaybackSession | null {
  const uciList = puzzle.moves.split(' ').filter(Boolean);
  if (uciList.length === 0) return null;

  let chess: Chess;
  try {
    chess = new Chess(puzzle.fen);
  } catch {
    return null;
  }

  let setupMove: Move | null = null;
  let startStepIndex = 0;

  if (puzzle.hasSetupMove) {
    const parsed = parseUci(uciList[0]);
    if (!parsed) return null;
    try {
      setupMove = chess.move({
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion,
      });
    } catch {
      return null;
    }
    if (!setupMove) return null;
    startStepIndex = 1;
  }

  return {
    puzzle,
    uciList,
    startStepIndex,
    fenAfterSetup: chess.fen(),
    setupMove,
    userColor: chess.turn(),
  };
}

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export interface PuzzleProgressiveHint {
  level1: string; // Tactical theme clue
  level2: string; // Piece / board area
  level3: string; // Candidate move + glowing arrow target
  from: Square;
  to: Square;
  san: string;
}

/**
 * Generates the three-level progressive hint for the CURRENT step inside a puzzle
 * directly from the verified legal solution sequence.
 */
export function buildPuzzleHint(
  puzzle: PuzzleRecord,
  currentFen: string,
  expectedUci: string
): PuzzleProgressiveHint | null {
  const parsed = parseUci(expectedUci);
  if (!parsed) return null;

  let chess: Chess;
  try {
    chess = new Chess(currentFen);
  } catch {
    return null;
  }

  let moveObj: Move | null = null;
  try {
    moveObj = chess.move({
      from: parsed.from,
      to: parsed.to,
      promotion: parsed.promotion,
    });
  } catch {
    return null;
  }
  if (!moveObj) return null;

  const themeLabel = getPrimaryThemeLabel(puzzle.themes);
  const pieceName = PIECE_NAME[moveObj.piece];
  const file = moveObj.to[0].toUpperCase();
  const isCapture = Boolean(moveObj.captured);

  const level1 = puzzle.hintText
    ? `Theme: ${themeLabel}. ${puzzle.hintText}`
    : `Look for a ${themeLabel.toLowerCase()} tactic! ${
        moveObj.san.includes('#')
          ? 'There is a forced checkmate available.'
          : moveObj.san.includes('+')
            ? 'Forcing checks will crack open the position.'
            : isCapture
              ? 'Check which opponent piece is vulnerable or overloaded.'
              : 'Find the strongest active move for the initiative.'
      }`;

  const level2 = `Focus on your ${pieceName} on ${moveObj.from}. Look toward the ${file}-file${
    isCapture ? ' for a tactical capture' : ''
  }.`;

  const level3 = `Candidate move: ${moveObj.san} (${moveObj.from} to ${moveObj.to})${
    moveObj.promotion ? `, promoting to a ${PIECE_NAME[moveObj.promotion]}` : ''
  }.`;

  return {
    level1,
    level2,
    level3,
    from: moveObj.from,
    to: moveObj.to,
    san: moveObj.san,
  };
}

export function getTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getYesterdayKey(): string {
  const d = new Date(Date.now() - 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Deterministic daily puzzle index so the same puzzle appears offline & online each day */
export function hashDateToIndex(dateKey: string, length: number): number {
  if (length <= 0) return 0;
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % length;
}
