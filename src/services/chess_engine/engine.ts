import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { EvaluatedMove, HintLevels, MoveQuality, OpponentCharacter } from '@/src/types';
import { getBookReplies, lookupOpening } from './openings';
import {
  MATE_SCORE_BASE,
  parseUciMove,
  stockfishService,
} from './stockfishService';

/**
 * Piece values in centipawns
 */
const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

/**
 * Piece-square tables from White's perspective (a8..h1 index 0..63).
 */
const PAWN_PST = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 27, 27, 10,  5,  5,
   0,  0,  0, 24, 24,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const KNIGHT_PST = [
 -50,-40,-30,-30,-30,-30,-40,-50,
 -40,-20,  0,  0,  0,  0,-20,-40,
 -30,  0, 12, 16, 16, 12,  0,-30,
 -30,  5, 16, 22, 22, 16,  5,-30,
 -30,  0, 16, 22, 22, 16,  0,-30,
 -30,  5, 12, 16, 16, 12,  5,-30,
 -40,-20,  0,  5,  5,  0,-20,-40,
 -50,-40,-30,-30,-30,-30,-40,-50,
];

const BISHOP_PST = [
 -20,-10,-10,-10,-10,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  8, 12, 12,  8,  0,-10,
 -10,  6,  8, 12, 12,  8,  6,-10,
 -10,  0, 12, 12, 12, 12,  0,-10,
 -10, 10, 10, 10, 10, 10, 10,-10,
 -10,  5,  0,  0,  0,  0,  5,-10,
 -20,-10,-10,-10,-10,-10,-10,-20,
];

const ROOK_PST = [
   0,  0,  0,  0,  0,  0,  0,  0,
   5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
   0,  0,  0,  6,  6,  0,  0,  0,
];

const QUEEN_PST = [
 -20,-10,-10, -5, -5,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  5,  5,  5,  5,  0,-10,
  -5,  0,  5,  5,  5,  5,  0, -5,
   0,  0,  5,  5,  5,  5,  0, -5,
 -10,  5,  5,  5,  5,  5,  0,-10,
 -10,  0,  5,  0,  0,  0,  0,-10,
 -20,-10,-10, -5, -5,-10,-10,-20,
];

const KING_MID_PST = [
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -20,-30,-30,-40,-40,-30,-30,-20,
 -10,-20,-20,-20,-20,-20,-20,-10,
  20, 20,  0,  0,  0,  0, 20, 20,
  20, 32, 10,  0,  0, 10, 32, 20,
];

const PST: Record<PieceSymbol, number[]> = {
  p: PAWN_PST,
  n: KNIGHT_PST,
  b: BISHOP_PST,
  r: ROOK_PST,
  q: QUEEN_PST,
  k: KING_MID_PST,
};

const CENTER_SQUARES = new Set(['d4', 'e4', 'd5', 'e5']);
const EXT_CENTER = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'f4', 'c5', 'f5', 'c6', 'd6', 'e6', 'f6']);

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

/**
 * Static board evaluation in centipawns from WHITE's perspective.
 */
export function evaluatePositionCp(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -100000 : 100000;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial() || chess.isThreefoldRepetition()) {
    return 0;
  }

  let score = 0;
  const board = chess.board();
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = board[rank][file];
      if (!piece) continue;
      const idx = piece.color === 'w' ? rank * 8 + file : (7 - rank) * 8 + file;
      const base = PIECE_VALUES[piece.type] + PST[piece.type][idx];
      if (piece.color === 'w') {
        score += base;
        if (piece.type === 'b') whiteBishops++;
      } else {
        score -= base;
        if (piece.type === 'b') blackBishops++;
      }
    }
  }

  if (whiteBishops >= 2) score += 28;
  if (blackBishops >= 2) score -= 28;

  // Mild mobility reward for side to move
  const mobility = chess.moves().length * 2;
  score += chess.turn() === 'w' ? mobility : -mobility;

  return score;
}

function scoreMoveOrdering(move: Move): number {
  let s = 0;
  if (move.captured) s += 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece];
  if (move.promotion) s += PIECE_VALUES[move.promotion];
  if (move.san.includes('+')) s += 60;
  if (move.san.includes('#')) s += 50000;
  if (CENTER_SQUARES.has(move.to)) s += 25;
  if (move.flags.includes('k') || move.flags.includes('q')) s += 45;
  return s;
}

function negamax(chess: Chess, depth: number, alpha: number, beta: number, colorSign: number): number {
  if (chess.isGameOver()) {
    if (chess.isCheckmate()) {
      return -95000 - depth * 100;
    }
    return 0;
  }
  if (depth === 0) {
    return colorSign * evaluatePositionCp(chess);
  }

  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

  let best = -Infinity;
  for (const move of moves) {
    chess.move(move);
    const val = -negamax(chess, depth - 1, -beta, -alpha, -colorSign);
    chess.undo();
    if (val > best) best = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }
  return best;
}

export interface SearchResult {
  bestMove: Move | null;
  evalCp: number; // Always from White's perspective
  candidates: Array<{ move: Move; scoreCp: number }>; // From side-to-move's perspective
}

/**
 * UCI-inspired local alpha-beta search adapter. Works completely offline.
 */
export function analyzePosition(fen: string, depth = 2): SearchResult {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) {
    return { bestMove: null, evalCp: evaluatePositionCp(chess), candidates: [] };
  }

  const colorSign = chess.turn() === 'w' ? 1 : -1;
  moves.sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

  const candidates: Array<{ move: Move; scoreCp: number }> = [];
  for (const move of moves) {
    chess.move(move);
    const scoreFromMover = -negamax(chess, Math.max(0, depth - 1), -Infinity, Infinity, -colorSign);
    chess.undo();
    candidates.push({ move, scoreCp: scoreFromMover });
  }

  candidates.sort((a, b) => b.scoreCp - a.scoreCp);
  const best = candidates[0];
  return {
    bestMove: best.move,
    evalCp: colorSign * best.scoreCp,
    candidates,
  };
}

/**
 * Chooses a computer opponent move tuned to Leo (Beginner), Raven (Intermediate), or Magnus (Advanced).
 */
export function pickOpponentMove(
  fen: string,
  opponent: OpponentCharacter,
  sanHistory: string[]
): Move | null {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;

  // Use real opening book during early moves for natural, varied play
  if (sanHistory.length < 7 && opponent.id !== 'leo') {
    const bookReplies = getBookReplies(sanHistory);
    const validBook = legal.filter((m) => bookReplies.includes(m.san));
    if (validBook.length > 0 && Math.random() < (opponent.id === 'magnus' ? 0.85 : 0.65)) {
      return validBook[Math.floor(Math.random() * validBook.length)];
    }
  }

  const { candidates } = analyzePosition(fen, opponent.searchDepth);
  if (candidates.length === 0) return legal[0];

  if (opponent.id === 'leo') {
    // Beginner-friendly: sometimes picks 2nd-5th candidate move so new players can win & learn
    if (candidates.length > 3 && Math.random() < opponent.blunderRate) {
      const pool = candidates.slice(1, Math.min(5, candidates.length));
      return pool[Math.floor(Math.random() * pool.length)].move;
    }
    const topPool = candidates.slice(0, Math.min(2, candidates.length));
    return topPool[Math.floor(Math.random() * topPool.length)].move;
  }

  if (opponent.id === 'raven') {
    if (candidates.length > 2 && Math.random() < opponent.blunderRate) {
      const pool = candidates.slice(1, Math.min(3, candidates.length));
      return pool[Math.floor(Math.random() * pool.length)].move;
    }
    return candidates[0].move;
  }

  // Magnus: always plays highest-scored move
  return candidates[0].move;
}

export function classifyMoveQuality(cpLoss: number, isBook: boolean, isBestExact: boolean): MoveQuality {
  if (isBook) return 'BOOK';
  if (isBestExact || cpLoss <= 18) return 'BEST';
  if (cpLoss <= 45) return 'EXCELLENT';
  if (cpLoss <= 95) return 'GOOD';
  if (cpLoss <= 180) return 'INACCURACY';
  if (cpLoss <= 340) return 'MISTAKE';
  return 'BLUNDER';
}

function buildMoveExplanation(
  move: Move,
  quality: MoveQuality,
  openingName: string | undefined,
  bestMoveSan: string | undefined,
  isCheck: boolean,
  isMate: boolean
): string {
  if (isMate) {
    return `Checkmate! ${move.san} delivers a decisive finish.`;
  }
  if (openingName) {
    return `Book theory — ${openingName}. Keeps strong structure and piece harmony.`;
  }
  if (quality === 'BLUNDER') {
    return bestMoveSan
      ? `Drops major material or safety. ${bestMoveSan} kept the position much safer.`
      : `Major setback in material or king safety.`;
  }
  if (quality === 'MISTAKE') {
    return bestMoveSan
      ? `Gives the opponent a clear edge. Consider ${bestMoveSan} instead.`
      : `Weakens your position slightly; watch tactical threats.`;
  }
  if (quality === 'INACCURACY') {
    return bestMoveSan
      ? `Playable, though ${bestMoveSan} was more accurate here.`
      : `Slightly imprecise compared to more active alternatives.`;
  }
  if (move.flags.includes('k') || move.flags.includes('q')) {
    return 'Secures the king with castling and connects your rooks.';
  }
  if (move.promotion) {
    return `Promotes a pawn to a ${PIECE_NAME[move.promotion]} for a massive advantage.`;
  }
  if (isCheck && move.captured) {
    return `Strong tactical blow! Captures the ${PIECE_NAME[move.captured]} with check.`;
  }
  if (isCheck) {
    return `Gives check and forces the opponent's king or defense to respond.`;
  }
  if (move.captured) {
    return `Captures the opponent's ${PIECE_NAME[move.captured]} to improve material balance.`;
  }
  if ((move.piece === 'n' || move.piece === 'b') && CENTER_SQUARES.has(move.to)) {
    return `Activates the ${PIECE_NAME[move.piece]} right in the center for maximum scope.`;
  }
  if (move.piece === 'n' || move.piece === 'b') {
    return `Develops a piece and controls key central squares.`;
  }
  if (move.piece === 'p' && CENTER_SQUARES.has(move.to)) {
    return `Fights for control of the center and opens diagonals for development.`;
  }
  if (EXT_CENTER.has(move.to)) {
    return `Improves piece coordination and reinforces central pressure.`;
  }
  return `Maintains a solid position and prepares future maneuvering.`;
}

/**
 * Evaluates a played move using real engine search before and after the move.
 */
export function evaluatePlayedMove(
  fenBefore: string,
  moveObj: Move,
  sanHistoryAfter: string[],
  ply: number,
  playerName: string
): EvaluatedMove {
  const beforeAnalysis = analyzePosition(fenBefore, 2);
  const chessAfter = new Chess(fenBefore);
  chessAfter.move(moveObj.san);
  const fenAfter = chessAfter.fen();
  const afterEvalWhite = evaluatePositionCp(chessAfter);

  const moverSign = moveObj.color === 'w' ? 1 : -1;
  const bestCandidate = beforeAnalysis.candidates[0];
  const playedCandidate = beforeAnalysis.candidates.find(
    (c) => c.move.from === moveObj.from && c.move.to === moveObj.to && c.move.promotion === moveObj.promotion
  );

  const bestScoreForMover = bestCandidate ? bestCandidate.scoreCp : moverSign * afterEvalWhite;
  const playedScoreForMover = playedCandidate ? playedCandidate.scoreCp : moverSign * afterEvalWhite;
  const cpLoss = Math.max(0, Math.round(bestScoreForMover - playedScoreForMover));

  const opening = lookupOpening(sanHistoryAfter);
  const isBestExact = Boolean(
    bestCandidate &&
      bestCandidate.move.from === moveObj.from &&
      bestCandidate.move.to === moveObj.to
  );

  const quality = classifyMoveQuality(cpLoss, Boolean(opening), isBestExact);
  const explanation = buildMoveExplanation(
    moveObj,
    quality,
    opening?.name,
    bestCandidate?.move.san,
    chessAfter.isCheck(),
    chessAfter.isCheckmate()
  );

  return {
    ply,
    moveNumber: Math.ceil(ply / 2),
    color: moveObj.color,
    playerName,
    san: moveObj.san,
    from: moveObj.from,
    to: moveObj.to,
    fenBefore,
    fenAfter,
    evalBeforeCp: beforeAnalysis.evalCp,
    evalAfterCp: afterEvalWhite,
    cpLoss,
    quality,
    openingName: opening?.name,
    explanation,
    bestMoveSan: bestCandidate?.move.san,
  };
}

/**
 * Generates three progressive hint levels based on the actual current chess position.
 */
export function generateProgressiveHints(fen: string, plyCount: number): HintLevels | null {
  const analysis = analyzePosition(fen, 2);
  const best = analysis.bestMove;
  if (!best) return null;

  const pieceName = PIECE_NAME[best.piece];
  const targetFile = best.to[0];
  const targetRank = best.to[1];

  // Level 1: General strategic guidance (never reveals the move)
  let level1 = 'Look for active piece play, safe king positioning, and central control.';
  if (plyCount < 10) {
    level1 = 'Try developing your knight or bishop toward the center and prepare to castle safely.';
  } else if (best.captured) {
    level1 = 'Scan the board for undefended opponent pieces or favorable tactical exchanges.';
  } else if (best.san.includes('+') || best.san.includes('#')) {
    level1 = 'Check forcing candidate moves first — your opponent\'s king may be vulnerable.';
  } else if (plyCount > 36) {
    level1 = 'In the endgame, activate your king and push passed pawns carefully.';
  } else if (best.flags.includes('k') || best.flags.includes('q')) {
    level1 = 'Prioritize king safety right now before launching your next attack.';
  }

  // Level 2: Focus piece / board zone (still does not spoil the exact SAN move)
  let level2 = `Focus on your ${pieceName} on ${best.from}. Look at squares around the ${targetFile}-file.`;
  if (best.flags.includes('k') || best.flags.includes('q')) {
    level2 = `Focus on your king on ${best.from} — castling improves both safety and rook activity.`;
  } else if (best.captured) {
    level2 = `Your ${pieceName} on ${best.from} has a strong capture available near ${targetFile}${targetRank}.`;
  } else if (CENTER_SQUARES.has(best.to)) {
    level2 = `Look at moving your ${pieceName} on ${best.from} to contest one of the central squares.`;
  }

  // Level 3: Exact recommended candidate move
  const level3 = `Recommended move: ${best.san} (${best.from} to ${best.to}). ${
    best.san.includes('#')
      ? 'It delivers checkmate!'
      : best.captured
        ? `It wins material by capturing the ${PIECE_NAME[best.captured]}.`
        : best.san.includes('+')
          ? 'It checks the opponent king with strong initiative.'
          : 'It is the strongest evaluated move in this position.'
  }`;

  return {
    level1,
    level2,
    level3,
    bestMoveFrom: best.from,
    bestMoveTo: best.to,
    bestMoveSan: best.san,
  };
}

/**
 * Computes player accuracy percentage from centipawn losses (chess.com-inspired logistic curve).
 */
export function computeAccuracyFromMoves(moves: EvaluatedMove[], color: 'w' | 'b'): number {
  const playerMoves = moves.filter((m) => m.color === color);
  if (playerMoves.length === 0) return 100;
  const avgScore =
    playerMoves.reduce((sum, m) => {
      if (m.quality === 'BOOK' || m.quality === 'BEST') return sum + 100;
      const moveAcc = 103.1668 * Math.exp(-0.0085 * m.cpLoss) - 3.1669;
      return sum + Math.max(15, Math.min(100, moveAcc));
    }, 0) / playerMoves.length;
  return Math.round(Math.max(10, Math.min(100, avgScore)));
}

export function getLegalDestinations(chess: Chess, square: Square): Square[] {
  return chess.moves({ square, verbose: true }).map((m) => m.to);
}

/**
 * ---------------------------------------------------------------------------
 * REAL STOCKFISH 19 LITE WASM INTEGRATION (Asynchronous UCI Web Worker)
 * ---------------------------------------------------------------------------
 */

const ANALYSIS_DEPTH = 10;
const ANALYSIS_MOVETIME_MS = 650;
const HINT_DEPTH = 12;
const HINT_MOVETIME_MS = 950;
const POST_GAME_DEPTH = 11;
const POST_GAME_MOVETIME_MS = 700;

export function formatEvalDisplay(evalCp: number, mateIn?: number | null): string {
  if (typeof mateIn === 'number') {
    if (mateIn === 0) return '#';
    return mateIn > 0 ? `+M${mateIn}` : `-M${Math.abs(mateIn)}`;
  }
  if (Math.abs(evalCp) >= MATE_SCORE_BASE) {
    return evalCp > 0 ? '+M' : '-M';
  }
  const pawns = evalCp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Resolves a UCI move string (including castling, en passant, promotions) against legal chess.js moves.
 */
function resolveLegalMoveFromUci(fen: string, uci: string | null | undefined): Move | null {
  const parsed = parseUciMove(uci);
  if (!parsed) return null;
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  const exact = legal.find(
    (m) =>
      m.from === parsed.from &&
      m.to === parsed.to &&
      (parsed.promotion ? m.promotion === parsed.promotion : !m.promotion)
  );
  if (exact) return exact;
  return legal.find((m) => m.from === parsed.from && m.to === parsed.to) ?? null;
}

/**
 * Selects a real move directly from Stockfish 19 Lite WASM tuned to Leo, Raven, or Magnus.
 */
export async function pickOpponentMoveWithStockfish(
  fen: string,
  opponent: OpponentCharacter,
  signal?: AbortSignal
): Promise<{ move: Move; engineName: string; evalCp: number; mateIn: number | null } | null> {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;

  const res = await stockfishService.analyzeFen(fen, {
    skillLevel: opponent.stockfish.skillLevel,
    limitStrength: opponent.stockfish.limitStrength,
    elo: opponent.stockfish.elo,
    depth: opponent.stockfish.depth,
    movetimeMs: opponent.stockfish.movetimeMs,
    signal,
  });

  if (res.aborted) return null;

  const resolved =
    resolveLegalMoveFromUci(fen, res.bestMoveUci) ??
    resolveLegalMoveFromUci(fen, res.lines[0]?.pv[0]);

  if (!resolved) {
    // Only if Stockfish returned (none) on a non-terminal position, avoid hanging game state
    return null;
  }

  return {
    move: resolved,
    engineName: res.engineName,
    evalCp: res.evalCp,
    mateIn: res.mateIn,
  };
}

/**
 * Formats a factual, non-analytical description of a chess move using only board rules.
 * Safe for live multiplayer matches because it never reveals evaluations or suggestions.
 */
export function buildNeutralLiveMoveExplanation(
  fenBefore: string,
  from: string,
  to: string,
  promotion?: string
): string {
  try {
    const chess = new Chess(fenBefore);
    const move = chess.move({
      from: from as Square,
      to: to as Square,
      promotion: (promotion || undefined) as PieceSymbol | undefined,
    });
    if (!move) return 'Move recorded.';
    if (chess.isCheckmate()) return `Played ${move.san} — checkmate.`;
    if (move.flags.includes('k')) return 'Castled kingside.';
    if (move.flags.includes('q')) return 'Castled queenside.';
    if (move.flags.includes('e')) return `Captured en passant on ${move.to}.`;
    if (move.promotion) {
      return `Promoted pawn on ${move.to} to ${PIECE_NAME[move.promotion]}.`;
    }
    if (chess.isCheck() && move.captured) {
      return `Captured ${PIECE_NAME[move.captured]} on ${move.to} with check.`;
    }
    if (chess.isCheck()) return `Moved ${PIECE_NAME[move.piece]} to ${move.to} with check.`;
    if (move.captured) return `Captured ${PIECE_NAME[move.captured]} on ${move.to}.`;
    return `Moved ${PIECE_NAME[move.piece]} from ${move.from} to ${move.to}.`;
  } catch {
    return 'Move recorded.';
  }
}

/**
 * Explains in plain chess terms why Stockfish's recommended alternative move was stronger.
 */
function buildBetterMoveReason(
  fenBefore: string,
  playedMove: Move,
  bestMove: Move | null,
  cpLoss: number,
  mateBefore: number | null,
  mateAfter: number | null
): string | undefined {
  if (!bestMove) return undefined;
  const sameMove =
    bestMove.from === playedMove.from &&
    bestMove.to === playedMove.to &&
    bestMove.promotion === playedMove.promotion;
  if (sameMove) return undefined;

  const moverSign = playedMove.color === 'w' ? 1 : -1;
  const walkedIntoMate =
    typeof mateAfter === 'number' &&
    mateAfter !== 0 &&
    mateAfter * moverSign < 0 &&
    !(typeof mateBefore === 'number' && mateBefore * moverSign < 0);
  const missedForcedMate =
    typeof mateBefore === 'number' &&
    mateBefore !== 0 &&
    mateBefore * moverSign > 0 &&
    !(typeof mateAfter === 'number' && mateAfter * moverSign > 0);

  if (bestMove.san.includes('#')) {
    return `${bestMove.san} delivered immediate checkmate.`;
  }
  if (missedForcedMate && mateBefore !== null) {
    const n = Math.abs(mateBefore);
    return `${bestMove.san} started a forced checkmate in ${n} move${n === 1 ? '' : 's'}.`;
  }
  if (walkedIntoMate && mateAfter !== null) {
    return `${bestMove.san} defended the king and avoided the forced checkmate threat.`;
  }

  const reasons: string[] = [];

  if (bestMove.promotion) {
    reasons.push(`promotes a pawn into a ${PIECE_NAME[bestMove.promotion]}`);
  } else if (bestMove.flags.includes('k') || bestMove.flags.includes('q')) {
    reasons.push('castles the king to safety and brings a rook into play');
  } else if (bestMove.captured && bestMove.san.includes('+')) {
    reasons.push(`captures the ${PIECE_NAME[bestMove.captured]} with check`);
  } else if (bestMove.captured) {
    const bestCapVal = PIECE_VALUES[bestMove.captured];
    const playedCapVal = playedMove.captured ? PIECE_VALUES[playedMove.captured] : 0;
    if (bestCapVal > playedCapVal) {
      reasons.push(`wins a ${PIECE_NAME[bestMove.captured]} (${bestMove.to}) to gain material`);
    } else {
      reasons.push(`makes a cleaner capture on ${bestMove.to} (${PIECE_NAME[bestMove.captured]})`);
    }
  } else if (bestMove.san.includes('+')) {
    reasons.push('gives check and seizes the initiative');
  }

  // Inspect whether the played move stepped onto a square attacked by a lower-value piece or left a piece hanging
  try {
    const probeAfterPlayed = new Chess(fenBefore);
    const appliedPlayed = probeAfterPlayed.move(playedMove.san);
    if (appliedPlayed) {
      const oppReplies = probeAfterPlayed.moves({ verbose: true });
      const oppCapOfMovedPiece = oppReplies.find(
        (m) => m.to === appliedPlayed.to && Boolean(m.captured)
      );
      if (
        oppCapOfMovedPiece &&
        PIECE_VALUES[appliedPlayed.piece] > PIECE_VALUES[oppCapOfMovedPiece.piece] &&
        cpLoss >= 120
      ) {
        reasons.push(
          `keeps your ${PIECE_NAME[playedMove.piece]} out of danger instead of losing material on ${appliedPlayed.to}`
        );
      } else if (
        oppCapOfMovedPiece &&
        !appliedPlayed.captured &&
        cpLoss >= 140
      ) {
        reasons.push(`avoids placing your ${PIECE_NAME[playedMove.piece]} on an undefended square`);
      }
    }
  } catch {
    // Ignore probe errors on edge FENs
  }

  if (reasons.length === 0) {
    if ((bestMove.piece === 'n' || bestMove.piece === 'b') && CENTER_SQUARES.has(bestMove.to)) {
      reasons.push(`activates the ${PIECE_NAME[bestMove.piece]} on central square ${bestMove.to}`);
    } else if (bestMove.piece === 'n' || bestMove.piece === 'b') {
      reasons.push(`develops your ${PIECE_NAME[bestMove.piece]} to a more active square (${bestMove.to})`);
    } else if (bestMove.piece === 'p' && CENTER_SQUARES.has(bestMove.to)) {
      reasons.push(`claims central space on ${bestMove.to}`);
    } else if (bestMove.piece === 'r') {
      reasons.push(`activates the rook along an open or semi-open file (${bestMove.to})`);
    } else if (bestMove.piece === 'q') {
      reasons.push(`repositions the queen to ${bestMove.to} with stronger pressure`);
    } else {
      reasons.push('improves piece coordination and position control');
    }
  }

  const pawnsSwing = (cpLoss / 100).toFixed(1);
  const swingText =
    cpLoss >= 60 ? ` (saves about ${pawnsSwing} pawns of advantage)` : '';
  const lead = reasons[0].charAt(0).toUpperCase() + reasons[0].slice(1);
  const extra = reasons.length > 1 ? ` and ${reasons[1]}` : '';
  return `${lead}${extra}${swingText}.`;
}

function buildStockfishExplanation(
  move: Move,
  quality: MoveQuality,
  openingName: string | undefined,
  bestMoveSan: string | undefined,
  betterMoveReason: string | undefined,
  isCheck: boolean,
  isMate: boolean,
  mateAfter: number | null,
  mateBefore: number | null
): string {
  if (isMate) {
    return `Checkmate! ${move.san} finishes the game decisively.`;
  }
  const moverSign = move.color === 'w' ? 1 : -1;
  const walkedIntoMate =
    typeof mateAfter === 'number' &&
    mateAfter !== 0 &&
    mateAfter * moverSign < 0 &&
    !(typeof mateBefore === 'number' && mateBefore * moverSign < 0);
  const missedForcedMate =
    typeof mateBefore === 'number' &&
    mateBefore !== 0 &&
    mateBefore * moverSign > 0 &&
    !(typeof mateAfter === 'number' && mateAfter * moverSign > 0);

  if (walkedIntoMate && mateAfter !== null) {
    const inN = Math.abs(mateAfter);
    return `Allows forced checkmate in ${inN} move${inN === 1 ? '' : 's'}!${bestMoveSan ? ` ${bestMoveSan} avoided the mate.` : ''}`;
  }
  if (missedForcedMate) {
    return bestMoveSan
      ? `Missed a forced checkmate! ${bestMoveSan} started the mating sequence.`
      : 'Missed a forced checkmate opportunity.';
  }
  if (openingName) {
    return `Book theory — ${openingName}. Solid opening development.`;
  }
  if (quality === 'BLUNDER') {
    return bestMoveSan
      ? `Blunder — swings the evaluation sharply. ${bestMoveSan} was much stronger${betterMoveReason ? `: ${betterMoveReason.charAt(0).toLowerCase()}${betterMoveReason.slice(1)}` : '.'}`
      : 'Blunder — drops decisive material or king safety.';
  }
  if (quality === 'MISTAKE') {
    return bestMoveSan
      ? `Mistake — gives away an advantage. ${bestMoveSan} was stronger${betterMoveReason ? `: ${betterMoveReason.charAt(0).toLowerCase()}${betterMoveReason.slice(1)}` : '.'}`
      : 'Mistake — weakens your position significantly.';
  }
  if (quality === 'INACCURACY') {
    return bestMoveSan
      ? `Inaccuracy — playable, though ${bestMoveSan} was stronger${betterMoveReason ? `: ${betterMoveReason.charAt(0).toLowerCase()}${betterMoveReason.slice(1)}` : '.'}`
      : 'Slightly imprecise compared to stronger continuations.';
  }
  if (move.flags.includes('e')) {
    return 'En passant capture! Removes the advancing pawn diagonally to open lines.';
  }
  if (move.flags.includes('k') || move.flags.includes('q')) {
    return 'Castles to safeguard your king and connect the rooks.';
  }
  if (move.promotion) {
    return `Promotes the pawn to a ${PIECE_NAME[move.promotion]} for a decisive material boost.`;
  }
  if (isCheck && move.captured) {
    return `Strong forcing blow — captures the ${PIECE_NAME[move.captured]} with check!`;
  }
  if (isCheck) {
    return 'Gives check and forces the opponent to respond.';
  }
  if (move.captured) {
    return `Captures the opponent's ${PIECE_NAME[move.captured]} to improve material balance.`;
  }
  if ((move.piece === 'n' || move.piece === 'b') && CENTER_SQUARES.has(move.to)) {
    return `Places the ${PIECE_NAME[move.piece]} actively in the center.`;
  }
  if (move.piece === 'n' || move.piece === 'b') {
    return 'Develops a piece toward active squares and improves coordination.';
  }
  if (move.piece === 'p' && CENTER_SQUARES.has(move.to)) {
    return 'Stakes a claim in the center and opens diagonals.';
  }
  if (typeof mateAfter === 'number' && mateAfter !== 0 && mateAfter * moverSign > 0) {
    const inN = Math.abs(mateAfter);
    return `Forcing attack — Stockfish sees mate in ${inN} move${inN === 1 ? '' : 's'}!`;
  }
  return quality === 'BEST'
    ? 'Best move — maintains the strongest evaluation in this position.'
    : quality === 'EXCELLENT'
      ? 'Excellent move — keeps tight control of the position.'
      : 'Good, solid move according to Stockfish evaluation.';
}

/**
 * Evaluates a played move using full-strength Stockfish 19 Lite WASM before & after the move.
 */
export async function evaluatePlayedMoveWithStockfish(
  fenBefore: string,
  moveObj: Move,
  sanHistoryAfter: string[],
  ply: number,
  playerName: string,
  options?: { depth?: number; movetimeMs?: number; signal?: AbortSignal }
): Promise<EvaluatedMove | null> {
  const depth = options?.depth ?? ANALYSIS_DEPTH;
  const movetimeMs = options?.movetimeMs ?? ANALYSIS_MOVETIME_MS;

  const beforeRes = await stockfishService.analyzeFen(fenBefore, {
    skillLevel: 20,
    limitStrength: false,
    depth,
    movetimeMs,
    signal: options?.signal,
  });
  if (beforeRes.aborted) return null;

  const chessAfter = new Chess(fenBefore);
  chessAfter.move(moveObj.san);
  const fenAfter = chessAfter.fen();

  const afterRes = await stockfishService.analyzeFen(fenAfter, {
    skillLevel: 20,
    limitStrength: false,
    depth,
    movetimeMs,
    signal: options?.signal,
  });
  if (afterRes.aborted) return null;

  const moverSign = moveObj.color === 'w' ? 1 : -1;
  const bestMove = resolveLegalMoveFromUci(fenBefore, beforeRes.bestMoveUci);

  const isBestExact = Boolean(
    bestMove && bestMove.from === moveObj.from && bestMove.to === moveObj.to
  );

  // If player moved into forced mate from non-mate, treat as sharp blunder
  const walkedIntoMate =
    typeof afterRes.mateIn === 'number' &&
    afterRes.mateIn !== 0 &&
    afterRes.mateIn * moverSign < 0 &&
    !(typeof beforeRes.mateIn === 'number' && beforeRes.mateIn * moverSign < 0);

  const rawCpLoss = moverSign * (beforeRes.evalCp - afterRes.evalCp);
  const cpLoss = isBestExact
    ? 0
    : walkedIntoMate
      ? Math.max(450, Math.round(rawCpLoss))
      : Math.max(0, Math.round(Math.min(2500, rawCpLoss)));

  const opening = lookupOpening(sanHistoryAfter);
  const quality = chessAfter.isCheckmate()
    ? 'BEST'
    : classifyMoveQuality(cpLoss, Boolean(opening), isBestExact);

  const betterMoveReason =
    quality === 'INACCURACY' ||
    quality === 'MISTAKE' ||
    quality === 'BLUNDER' ||
    (!isBestExact && quality !== 'BOOK' && cpLoss >= 25)
      ? buildBetterMoveReason(
          fenBefore,
          moveObj,
          bestMove,
          cpLoss,
          beforeRes.mateIn,
          afterRes.mateIn
        )
      : undefined;

  const explanation = buildStockfishExplanation(
    moveObj,
    quality,
    opening?.name,
    bestMove?.san,
    betterMoveReason,
    chessAfter.isCheck(),
    chessAfter.isCheckmate(),
    afterRes.mateIn,
    beforeRes.mateIn
  );

  return {
    ply,
    moveNumber: Math.ceil(ply / 2),
    color: moveObj.color,
    playerName,
    san: moveObj.san,
    from: moveObj.from,
    to: moveObj.to,
    fenBefore,
    fenAfter,
    evalBeforeCp: beforeRes.evalCp,
    evalAfterCp: afterRes.evalCp,
    cpLoss,
    quality,
    openingName: opening?.name,
    explanation,
    bestMoveSan: bestMove?.san,
    bestMoveFrom: bestMove?.from,
    bestMoveTo: bestMove?.to,
    betterMoveReason,
    mateBefore: beforeRes.mateIn,
    mateAfter: afterRes.mateIn,
    engineName: beforeRes.engineName,
  };
}

/**
 * Generates three progressive hints directly from full-strength Stockfish 19 Lite WASM analysis.
 */
export async function generateProgressiveHintsWithStockfish(
  fen: string,
  plyCount: number,
  signal?: AbortSignal
): Promise<HintLevels | null> {
  const res = await stockfishService.analyzeFen(fen, {
    skillLevel: 20,
    limitStrength: false,
    depth: HINT_DEPTH,
    movetimeMs: HINT_MOVETIME_MS,
    signal,
  });
  if (res.aborted) return null;

  const best =
    resolveLegalMoveFromUci(fen, res.bestMoveUci) ??
    resolveLegalMoveFromUci(fen, res.lines[0]?.pv[0]);
  if (!best) return null;

  const pieceName = PIECE_NAME[best.piece];
  const targetFile = best.to[0];
  const targetRank = best.to[1];
  const chess = new Chess(fen);
  const sideSign = chess.turn() === 'w' ? 1 : -1;
  const seesMateForUs =
    typeof res.mateIn === 'number' && res.mateIn !== 0 && res.mateIn * sideSign > 0;

  let level1 = 'Look for active piece play, safe king positioning, and central control.';
  if (seesMateForUs) {
    level1 = 'There is a forcing checkmate sequence! Check captures and checks first.';
  } else if (plyCount < 10) {
    level1 = 'Try developing a knight or bishop toward the center and prepare to castle safely.';
  } else if (best.flags.includes('e')) {
    level1 = 'Watch for special pawn captures — en passant may be available here.';
  } else if (best.promotion) {
    level1 = 'Push your passed pawn forward to promote into a powerful piece!';
  } else if (best.captured) {
    level1 = 'Scan the board for undefended opponent pieces or favorable tactical exchanges.';
  } else if (best.san.includes('+') || best.san.includes('#')) {
    level1 = 'Check forcing candidate moves first — your opponent\'s king is vulnerable.';
  } else if (plyCount > 36) {
    level1 = 'In the endgame, activate your king and push passed pawns carefully.';
  } else if (best.flags.includes('k') || best.flags.includes('q')) {
    level1 = 'Prioritize king safety right now before launching your next attack.';
  }

  let level2 = `Focus on your ${pieceName} on ${best.from}. Look at squares around the ${targetFile}-file.`;
  if (best.flags.includes('k') || best.flags.includes('q')) {
    level2 = `Focus on your king on ${best.from} — castling improves both safety and rook activity.`;
  } else if (best.flags.includes('e')) {
    level2 = `Your pawn on ${best.from} can capture en passant on ${best.to}!`;
  } else if (best.promotion) {
    level2 = `Your pawn on ${best.from} can promote by moving to ${best.to}.`;
  } else if (best.captured) {
    level2 = `Your ${pieceName} on ${best.from} has a strong capture available near ${targetFile}${targetRank}.`;
  } else if (CENTER_SQUARES.has(best.to)) {
    level2 = `Look at moving your ${pieceName} on ${best.from} to contest one of the central squares.`;
  }

  const evalText = formatEvalDisplay(res.evalCp, res.mateIn);
  const level3 = `Stockfish recommends: ${best.san} (${best.from} to ${best.to}) [${evalText}]. ${
    best.san.includes('#')
      ? 'It delivers checkmate!'
      : seesMateForUs && res.mateIn !== null
        ? `Forces mate in ${Math.abs(res.mateIn)} move${Math.abs(res.mateIn) === 1 ? '' : 's'}!`
        : best.flags.includes('e')
          ? 'En passant capture wins a key pawn and opens lines.'
          : best.promotion
            ? `Promotes to a ${PIECE_NAME[best.promotion]}!`
            : best.captured
              ? `It wins material by capturing the ${PIECE_NAME[best.captured]}.`
              : best.san.includes('+')
                ? 'It checks the opponent king with strong initiative.'
                : 'It is the strongest evaluated move in this position.'
  }`;

  return {
    level1,
    level2,
    level3,
    bestMoveFrom: best.from,
    bestMoveTo: best.to,
    bestMoveSan: best.san,
    promotion: best.promotion,
    evalCp: res.evalCp,
    mateIn: res.mateIn,
    engineName: res.engineName,
  };
}

/**
 * Performs deep move-by-move post-game analysis with Stockfish 19 Lite WASM.
 */
export async function analyzeFullGameWithStockfish(
  moves: EvaluatedMove[],
  playerColor: 'w' | 'b',
  onProgress?: (current: number, total: number) => void,
  signal?: AbortSignal
): Promise<{
  moves: EvaluatedMove[];
  counts: Record<MoveQuality, number>;
  accuracy: number;
  missedOpportunities: number;
  engineName: string;
} | null> {
  const analyzed: EvaluatedMove[] = [];
  const sanRunning: string[] = [];
  let engineName = stockfishService.getEngineName();

  for (let i = 0; i < moves.length; i++) {
    if (signal?.aborted) return null;
    const m = moves[i];
    sanRunning.push(m.san);
    onProgress?.(i + 1, moves.length);

    const chess = new Chess(m.fenBefore);
    let moveObj: Move | null = null;
    try {
      moveObj = chess.move(m.san);
    } catch {
      moveObj = null;
    }

    if (!moveObj) {
      analyzed.push(m);
      continue;
    }

    const updated = await evaluatePlayedMoveWithStockfish(
      m.fenBefore,
      moveObj,
      [...sanRunning],
      m.ply,
      m.playerName,
      { depth: POST_GAME_DEPTH, movetimeMs: POST_GAME_MOVETIME_MS, signal }
    );
    if (!updated) return null;
    if (updated.engineName) engineName = updated.engineName;
    analyzed.push(updated);
  }

  const counts: Record<MoveQuality, number> = {
    BEST: 0,
    EXCELLENT: 0,
    GOOD: 0,
    BOOK: 0,
    INACCURACY: 0,
    MISTAKE: 0,
    BLUNDER: 0,
  };
  for (const m of analyzed) {
    if (m.color === playerColor) counts[m.quality]++;
  }

  const accuracy = computeAccuracyFromMoves(analyzed, playerColor);
  const missedOpportunities = analyzed.filter(
    (m) => m.color === playerColor && (m.quality === 'MISTAKE' || m.quality === 'BLUNDER')
  ).length;

  return { moves: analyzed, counts, accuracy, missedOpportunities, engineName };
}
