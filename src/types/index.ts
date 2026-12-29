export type OpponentId = 'leo' | 'raven' | 'magnus';

export interface StockfishStrengthConfig {
  skillLevel: number;
  limitStrength: boolean;
  elo?: number;
  depth: number;
  movetimeMs: number;
}

export interface OpponentCharacter {
  id: OpponentId;
  name: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  badgeClass: string;
  ratingLabel: string;
  description: string;
  personality: string;
  features: string[];
  avatar: string;
  introMessage: string;
  searchDepth: number;
  blunderRate: number;
  thinkDelayMs: [number, number];
  stockfish: StockfishStrengthConfig;
}

export type MoveQuality =
  | 'BEST'
  | 'EXCELLENT'
  | 'GOOD'
  | 'BOOK'
  | 'INACCURACY'
  | 'MISTAKE'
  | 'BLUNDER';

export interface EvaluatedMove {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  playerName: string;
  san: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  evalBeforeCp: number;
  evalAfterCp: number;
  cpLoss: number;
  quality: MoveQuality;
  openingName?: string;
  explanation: string;
  bestMoveSan?: string;
  bestMoveFrom?: string;
  bestMoveTo?: string;
  betterMoveReason?: string;
  mateBefore?: number | null;
  mateAfter?: number | null;
  engineName?: string;
}

export interface HintLevels {
  level1: string;
  level2: string;
  level3: string;
  bestMoveFrom: string;
  bestMoveTo: string;
  bestMoveSan: string;
  promotion?: string;
  evalCp?: number;
  mateIn?: number | null;
  engineName?: string;
}

export interface ChessGameRecord {
  id: string;
  playedAt: string;
  opponentId: OpponentId;
  opponentName: string;
  playerColor: 'w' | 'b';
  result: 'win' | 'loss' | 'draw';
  resultReason: string;
  accuracy: number;
  counts: Record<MoveQuality, number>;
  missedOpportunities: number;
  keyTakeaways: string[];
  improvements: string[];
  moves: EvaluatedMove[];
  pgn: string;
  engineName?: string;
  stockfishAnalyzed?: boolean;
}

export interface ChessLessonStep {
  title: string;
  instruction: string;
  fen: string;
  highlightSquares?: string[];
  expectedMove?: { from: string; to: string };
  hintText?: string;
  explanation: string;
}

export interface ChessLesson {
  id: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  title: string;
  summary: string;
  durationMin: number;
  steps: ChessLessonStep[];
}

export interface ChessPuzzle {
  id: string;
  category: 'daily' | 'tactics' | 'checkmate' | 'best-move' | 'opening' | 'endgame';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  title: string;
  prompt: string;
  fen: string;
  solutionSan: string[];
  solutionMoves: Array<{ from: string; to: string }>;
  hint: string;
  explanation: string;
}

export interface CubeLesson {
  id: string;
  order: number;
  tier: 'basics' | 'method' | 'advanced';
  title: string;
  summary: string;
  durationMin: number;
  explanation: string;
  demoMoves: string[];
  practicePrompt: string;
  practiceAlgorithm: string;
  steps: string[];
}

export interface CubeSolveRecord {
  id: string;
  solvedAt: string;
  timeMs: number;
  movesCount: number;
  scramble: string;
  assisted: boolean;
  puzzleId?: string;
}

export interface Achievement {
  id: string;
  category: 'chess' | 'cube';
  title: string;
  description: string;
  target: number;
  progress: number;
  unlocked: boolean;
  unlockedAt?: string;
}

export interface UserProfile {
  username: string;
  avatar: string;
  levelLabel: string;
  xp: number;
  dailyChessGoal: number;
  dailyCubeGoal: number;
  isGuest: boolean;
  email?: string;
}

export interface AppPreferences {
  soundEnabled: boolean;
  hapticsEnabled?: boolean;
  boardFlipped: boolean;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  defaultTimeControlMin: number;
  cubeSpeedMs: number;
}
