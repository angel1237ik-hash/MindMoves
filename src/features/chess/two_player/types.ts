import { Chess, type PieceSymbol } from 'chess.js';

export type TwoPlayerMode = 'local' | 'online';

export type TimeControlId = '3+0' | '3+2' | '5+0' | '5+3' | '10+0' | 'unlimited';

export interface TimeControlOption {
  id: TimeControlId;
  label: string;
  shortLabel: string;
  baseSeconds: number; // 0 for unlimited
  incrementSeconds: number;
  description: string;
}

export const TIME_CONTROL_OPTIONS: TimeControlOption[] = [
  {
    id: '3+0',
    label: '3 min',
    shortLabel: '3 min',
    baseSeconds: 180,
    incrementSeconds: 0,
    description: 'Fast blitz',
  },
  {
    id: '3+2',
    label: '3 + 2',
    shortLabel: '3+2',
    baseSeconds: 180,
    incrementSeconds: 2,
    description: 'Blitz with 2s increment',
  },
  {
    id: '5+0',
    label: '5 min',
    shortLabel: '5 min',
    baseSeconds: 300,
    incrementSeconds: 0,
    description: 'Classic blitz',
  },
  {
    id: '5+3',
    label: '5 + 3',
    shortLabel: '5+3',
    baseSeconds: 300,
    incrementSeconds: 3,
    description: 'Blitz with 3s increment',
  },
  {
    id: '10+0',
    label: '10 min',
    shortLabel: '10 min',
    baseSeconds: 600,
    incrementSeconds: 0,
    description: 'Rapid chess',
  },
  {
    id: 'unlimited',
    label: 'Unlimited',
    shortLabel: '∞',
    baseSeconds: 0,
    incrementSeconds: 0,
    description: 'No clock limit',
  },
];

export interface TwoPlayerAvatarOption {
  id: string;
  label: string;
  src: string;
}

export const TWO_PLAYER_AVATARS: TwoPlayerAvatarOption[] = [
  {
    id: 'player',
    label: 'Champion',
    src: '/src/assets/images/avatar_player_hd_1797961054611.jpg',
  },
  {
    id: 'wizard',
    label: 'Tactician',
    src: '/src/assets/images/hint_wizard_hd_1797961055233.jpg',
  },
  {
    id: 'leo',
    label: 'Leo',
    src: '/src/assets/images/char_leo_hd_1797961053090.jpg',
  },
  {
    id: 'raven',
    label: 'Raven',
    src: '/src/assets/images/char_raven_hd_1797961054330.jpg',
  },
  {
    id: 'magnus',
    label: 'Magnus',
    src: '/src/assets/images/char_magnus_hd_1797961055339.jpg',
  },
];

export interface TwoPlayerLocalConfig {
  mode: 'local';
  whiteName: string;
  blackName: string;
  whiteAvatar: string;
  blackAvatar: string;
  timeControlId: TimeControlId;
  hintsEnabled: boolean;
  undoEnabled: boolean;
  autoFlip: boolean;
}

export const DEFAULT_LOCAL_CONFIG: TwoPlayerLocalConfig = {
  mode: 'local',
  whiteName: 'Player 1',
  blackName: 'Player 2',
  whiteAvatar: TWO_PLAYER_AVATARS[0].src,
  blackAvatar: TWO_PLAYER_AVATARS[1].src,
  timeControlId: '10+0',
  hintsEnabled: false,
  undoEnabled: true,
  autoFlip: false,
};

export function getTimeControl(id: TimeControlId): TimeControlOption {
  return TIME_CONTROL_OPTIONS.find((opt) => opt.id === id) ?? TIME_CONTROL_OPTIONS[4];
}

export function formatChessClock(totalSeconds: number, unlimited = false): string {
  if (unlimited) return '∞';
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export interface CapturedSummary {
  /** Black pieces captured by White */
  capturedByWhite: PieceSymbol[];
  /** White pieces captured by Black */
  capturedByBlack: PieceSymbol[];
  /** Positive means White leads in material; negative means Black leads */
  materialDelta: number;
}

const STANDARD_COUNTS: Record<Exclude<PieceSymbol, 'k'>, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const MATERIAL_ORDER: Array<Exclude<PieceSymbol, 'k'>> = ['q', 'r', 'b', 'n', 'p'];

const MATERIAL_VALUE: Record<Exclude<PieceSymbol, 'k'>, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
};

/**
 * Computes captured pieces directly from current board state vs standard starting material.
 * Correctly accounts for pawn promotions and works cleanly at any historical FEN during review.
 */
export function computeCapturedPieces(fen: string): CapturedSummary {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return { capturedByWhite: [], capturedByBlack: [], materialDelta: 0 };
  }

  const remainingW: Record<Exclude<PieceSymbol, 'k'>, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  const remainingB: Record<Exclude<PieceSymbol, 'k'>, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };

  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece || piece.type === 'k') continue;
      if (piece.color === 'w') remainingW[piece.type]++;
      else remainingB[piece.type]++;
    }
  }

  const capturedByWhite: PieceSymbol[] = [];
  const capturedByBlack: PieceSymbol[] = [];
  let materialW = 0;
  let materialB = 0;

  for (const type of MATERIAL_ORDER) {
    materialW += remainingW[type] * MATERIAL_VALUE[type];
    materialB += remainingB[type] * MATERIAL_VALUE[type];

    const missingB = Math.max(0, STANDARD_COUNTS[type] - remainingB[type]);
    for (let i = 0; i < missingB; i++) capturedByWhite.push(type);

    const missingW = Math.max(0, STANDARD_COUNTS[type] - remainingW[type]);
    for (let i = 0; i < missingW; i++) capturedByBlack.push(type);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    materialDelta: materialW - materialB,
  };
}

export interface GameOverResolution {
  winner: 'w' | 'b' | 'draw';
  title: string;
  reason: string;
}

export function resolveChessGameOver(
  chess: Chess,
  whiteName: string,
  blackName: string
): GameOverResolution | null {
  if (!chess.isGameOver()) return null;

  if (chess.isCheckmate()) {
    const winner: 'w' | 'b' = chess.turn() === 'w' ? 'b' : 'w';
    return {
      winner,
      title: winner === 'w' ? `${whiteName} Wins!` : `${blackName} Wins!`,
      reason: 'Checkmate',
    };
  }
  if (chess.isStalemate()) {
    return { winner: 'draw', title: 'Draw', reason: 'Stalemate' };
  }
  if (chess.isThreefoldRepetition()) {
    return { winner: 'draw', title: 'Draw', reason: 'Threefold Repetition' };
  }
  if (chess.isInsufficientMaterial()) {
    return { winner: 'draw', title: 'Draw', reason: 'Insufficient Material' };
  }
  if (chess.isDraw()) {
    return { winner: 'draw', title: 'Draw', reason: '50-Move Rule' };
  }
  return { winner: 'draw', title: 'Draw', reason: 'Game Ended' };
}
