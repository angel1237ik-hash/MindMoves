import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import {
  Undo2,
  Redo2,
  FileText,
  Settings,
  Maximize2,
  Minimize2,
  Home,
  Clock,
  BadgeCheck,
  RotateCcw,
  Volume2,
  VolumeX,
  FlipVertical2,
  X,
  Trophy,
  Info,
  Eye,
} from 'lucide-react';
import { ThreeChessBoard } from './ThreeChessBoard';
import { pickArenaAiMove } from './ai';
import {
  computeCapturedPieces,
  resolveChessGameOver,
  type GameOverResolution,
} from '../two_player/types';
import { soundFx } from '@/src/services/audio/soundFx';
import { useAppStore } from '@/src/store/useAppStore';

import playerAvatarFallback from '@/src/assets/images/avatar_player_hd_1797961054611.jpg';
import aiAvatarImg from '@/src/assets/images/chess_bot_hd_1798177940547.jpg';
import stauntonWP from '@/src/assets/images/staunton_w_p.png';
import stauntonWN from '@/src/assets/images/staunton_w_n.png';
import stauntonWB from '@/src/assets/images/staunton_w_b.png';
import stauntonWR from '@/src/assets/images/staunton_w_r.png';
import stauntonWQ from '@/src/assets/images/staunton_w_q.png';
import stauntonBP from '@/src/assets/images/staunton_b_p.png';
import stauntonBN from '@/src/assets/images/staunton_b_n.png';
import stauntonBB from '@/src/assets/images/staunton_b_b.png';
import stauntonBR from '@/src/assets/images/staunton_b_r.png';
import stauntonBQ from '@/src/assets/images/staunton_b_q.png';

const WHITE_PIECE_ICONS: Partial<Record<PieceSymbol, string>> = {
  p: stauntonWP,
  n: stauntonWN,
  b: stauntonWB,
  r: stauntonWR,
  q: stauntonWQ,
};

const BLACK_PIECE_ICONS: Partial<Record<PieceSymbol, string>> = {
  p: stauntonBP,
  n: stauntonBN,
  b: stauntonBB,
  r: stauntonBR,
  q: stauntonBQ,
};

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_ORDER: Record<PieceSymbol, number> = {
  q: 0,
  r: 1,
  b: 2,
  n: 3,
  p: 4,
  k: 5,
};

const PROMO_LABELS: Record<PieceSymbol, string> = {
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
  p: 'Pawn',
  k: 'King',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

interface RedoMoveSpec {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}

interface HistoryEntry {
  san: string;
  from: string;
  to: string;
  color: 'w' | 'b';
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
}

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function sortPieces(pieces: PieceSymbol[]): PieceSymbol[] {
  return [...pieces].sort((a, b) => PIECE_ORDER[a] - PIECE_ORDER[b]);
}

function materialTotal(pieces: PieceSymbol[]): number {
  return pieces.reduce((acc, p) => acc + PIECE_VALUES[p], 0);
}

function buildHistoryList(chess: Chess): HistoryEntry[] {
  return chess.history({ verbose: true }).map((m: Move) => ({
    san: m.san,
    from: m.from,
    to: m.to,
    color: m.color,
    captured: m.captured,
    promotion: m.promotion,
  }));
}

/** Gold crown emblem matching the futuristic arena center crest */
const CrownEmblem: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 64 44" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="arenaCrownGrad" x1="0" y1="0" x2="0" y2="44" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFF0B2" />
        <stop offset="45%" stopColor="#F2C04B" />
        <stop offset="100%" stopColor="#A9741F" />
      </linearGradient>
    </defs>
    <path
      d="M11 33L7 14L22 23L32 7L42 23L57 14L53 33H11Z"
      fill="url(#arenaCrownGrad)"
      stroke="#FFE9A3"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    <rect x="11" y="36" width="42" height="4.5" rx="2" fill="url(#arenaCrownGrad)" />
    <circle cx="7" cy="12" r="2.7" fill="#FFF0B2" />
    <circle cx="32" cy="5" r="3" fill="#FFF3BF" />
    <circle cx="57" cy="12" r="2.7" fill="#FFF0B2" />
  </svg>
);

/** Gold chess knight emblem for the bottom status bar */
const KnightEmblem: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="arenaKnightGrad" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFF0B2" />
        <stop offset="55%" stopColor="#E6B441" />
        <stop offset="100%" stopColor="#A6721D" />
      </linearGradient>
    </defs>
    <path
      d="M9 30.5H27V27.2H9V30.5ZM11.3 25.5H24.9C24.9 21.8 25.2 18.2 23.6 14.3C22.4 11.4 20.4 9.5 18.2 8.2L18.5 4.8C15.9 5.5 13.7 7.1 12.1 9.1L8.9 13.5C8.5 14 8.5 14.8 9 15.3L10.9 17.2C11.4 17.7 12.2 17.7 12.8 17.3L15.4 15.5C15.2 17.6 13.3 19.6 11.9 21.6C11.3 22.5 11.2 24.1 11.3 25.5Z"
      fill="url(#arenaKnightGrad)"
    />
    <circle cx="14.2" cy="11.2" r="1.15" fill="#061229" />
  </svg>
);

const ARENA_OCT_BTN =
  'relative flex flex-col items-center justify-center rounded-[11px] border border-[#248BFF]/80 bg-[#07193A]/92 text-[#EAF6FF] shadow-[0_0_12px_rgba(24,132,255,0.28),inset_0_1px_0_rgba(148,216,255,0.34),inset_0_-2px_6px_rgba(0,0,0,0.45)] hover:border-[#62C5FF] hover:bg-[#0D2754] hover:shadow-[0_0_16px_rgba(56,176,255,0.52),inset_0_1px_0_rgba(190,235,255,0.5)] active:scale-95 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-[#248BFF]/60 disabled:hover:bg-[#07193A]/92 disabled:active:scale-100';

export const ChessArena3DScreen: React.FC = () => {
  const navigate = useNavigate();
  const profile = useAppStore((s) => s.profile);
  const prefs = useAppStore((s) => s.preferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);

  const chessRef = useRef<Chess>(new Chess());
  const redoStackRef = useRef<RedoMoveSpec[][]>([]);
  const aiTimerRef = useRef<number | null>(null);
  const historyEndRef = useRef<HTMLDivElement | null>(null);
  const historyDesktopEndRef = useRef<HTMLDivElement | null>(null);

  const [fen, setFen] = useState(() => chessRef.current.fen());
  const [historyMoves, setHistoryMoves] = useState<HistoryEntry[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [aiLevel, setAiLevel] = useState<number>(9);
  const [aiThinking, setAiThinking] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [desktopPanelsOpen, setDesktopPanelsOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [gameOver, setGameOver] = useState<GameOverResolution | null>(null);
  const [gameOverDismissed, setGameOverDismissed] = useState(false);
  const [pendingPromo, setPendingPromo] = useState<{ from: Square; to: Square } | null>(null);
  const [moveCount, setMoveCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [avatarSrc, setAvatarSrc] = useState<string>(profile.avatar || playerAvatarFallback);

  const [whiteElapsed, setWhiteElapsed] = useState(0);
  const [blackElapsed, setBlackElapsed] = useState(0);
  const [moveElapsed, setMoveElapsed] = useState(0);

  useEffect(() => {
    setAvatarSrc(profile.avatar || playerAvatarFallback);
  }, [profile.avatar]);

  const playerName = (profile.username || 'Player').slice(0, 18);

  const checkGameEnd = useCallback(
    (chess: Chess) => {
      const res = resolveChessGameOver(chess, playerName, `AI Level ${aiLevel}`);
      if (res) {
        setGameOver(res);
        setGameOverDismissed(false);
        setAiThinking(false);
        if (res.winner === 'w') soundFx.victory(prefs.soundEnabled);
        else if (res.winner === 'b') soundFx.defeat(prefs.soundEnabled);
        else soundFx.capture(prefs.soundEnabled);
        return true;
      }
      return false;
    },
    [aiLevel, playerName, prefs.soundEnabled]
  );

  // Sync fullscreen status with browser
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Auto-scroll move history to latest move
  useEffect(() => {
    if (historyOpen) {
      historyEndRef.current?.scrollIntoView({ block: 'nearest' });
    }
    if (desktopPanelsOpen) {
      historyDesktopEndRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [historyOpen, desktopPanelsOpen, historyMoves.length]);

  // Tick game & per-move clocks smoothly every second
  useEffect(() => {
    if (gameOver || settingsOpen || moveCount === 0) return;
    const id = window.setInterval(() => {
      setMoveElapsed((s) => s + 1);
      if (chessRef.current.turn() === 'w') {
        setWhiteElapsed((s) => s + 1);
      } else {
        setBlackElapsed((s) => s + 1);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [gameOver, settingsOpen, moveCount]);

  useEffect(() => {
    return () => {
      if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
    };
  }, []);

  const triggerAiReply = useCallback(
    (expectedFen: string, level: number) => {
      setAiThinking(true);
      if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = window.setTimeout(() => {
        const chess = chessRef.current;
        if (chess.fen() !== expectedFen || chess.isGameOver() || chess.turn() !== 'b') {
          setAiThinking(false);
          return;
        }
        const move = pickArenaAiMove(expectedFen, level);
        if (!move) {
          setAiThinking(false);
          return;
        }
        const applied = chess.move({
          from: move.from,
          to: move.to,
          promotion: move.promotion,
        });
        if (!applied) {
          setAiThinking(false);
          return;
        }
        if (chess.isCheck()) soundFx.check(prefs.soundEnabled);
        else if (applied.captured) soundFx.capture(prefs.soundEnabled);
        else soundFx.move(prefs.soundEnabled);

        setFen(chess.fen());
        setHistoryMoves(buildHistoryList(chess));
        setLastMove({ from: applied.from, to: applied.to });
        setMoveCount(chess.history().length);
        setMoveElapsed(0);
        setAiThinking(false);
        checkGameEnd(chess);
      }, 380);
    },
    [checkGameEnd, prefs.soundEnabled]
  );

  const executePlayerMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol) => {
      const chess = chessRef.current;
      let applied: Move | null = null;
      try {
        applied = chess.move({ from, to, promotion: promotion ?? 'q' });
      } catch {
        return;
      }
      if (!applied) return;

      // Clear redo stack on any new branch move
      redoStackRef.current = [];
      setRedoCount(0);

      if (chess.isCheck()) soundFx.check(prefs.soundEnabled);
      else if (applied.captured) soundFx.capture(prefs.soundEnabled);
      else soundFx.move(prefs.soundEnabled);

      const nextFen = chess.fen();
      setFen(nextFen);
      setHistoryMoves(buildHistoryList(chess));
      setLastMove({ from: applied.from, to: applied.to });
      setSelectedSquare(null);
      setPendingPromo(null);
      setMoveCount(chess.history().length);
      setMoveElapsed(0);

      if (!checkGameEnd(chess)) {
        triggerAiReply(nextFen, aiLevel);
      }
    },
    [aiLevel, checkGameEnd, prefs.soundEnabled, triggerAiReply]
  );

  const legalTargets = useMemo(() => {
    const map = new Map<string, boolean>();
    if (!selectedSquare) return map;
    try {
      const chess = new Chess(fen);
      const moves = chess.moves({ square: selectedSquare, verbose: true });
      for (const m of moves) {
        map.set(m.to, Boolean(m.captured));
      }
    } catch {
      return map;
    }
    return map;
  }, [fen, selectedSquare]);

  const checkedKingSquare = useMemo(() => {
    try {
      const chess = new Chess(fen);
      if (!chess.isCheck()) return null;
      const turn = chess.turn();
      const board = chess.board();
      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          const p = board[r][f];
          if (p && p.type === 'k' && p.color === turn) {
            return `${FILES[f]}${8 - r}` as Square;
          }
        }
      }
    } catch {
      return null;
    }
    return null;
  }, [fen]);

  const captured = useMemo(() => computeCapturedPieces(fen), [fen]);
  const sortedCapturedBlack = useMemo(
    () => sortPieces(captured.capturedByWhite),
    [captured.capturedByWhite]
  );
  const sortedCapturedWhite = useMemo(
    () => sortPieces(captured.capturedByBlack),
    [captured.capturedByBlack]
  );
  const materialDiff = useMemo(
    () => materialTotal(captured.capturedByWhite) - materialTotal(captured.capturedByBlack),
    [captured.capturedByBlack, captured.capturedByWhite]
  );

  const pairedHistory = useMemo(() => {
    const pairs: Array<{
      num: number;
      white?: HistoryEntry;
      black?: HistoryEntry;
      whiteIdx: number;
      blackIdx: number;
    }> = [];
    for (let i = 0; i < historyMoves.length; i += 2) {
      pairs.push({
        num: Math.floor(i / 2) + 1,
        white: historyMoves[i],
        black: historyMoves[i + 1],
        whiteIdx: i,
        blackIdx: i + 1,
      });
    }
    return pairs;
  }, [historyMoves]);

  const handleSquareTap = useCallback(
    (sq: Square) => {
      if (gameOver || aiThinking || pendingPromo || settingsOpen) return;
      const chess = chessRef.current;
      if (chess.turn() !== 'w') return;

      if (selectedSquare && selectedSquare !== sq) {
        const moves = chess.moves({ square: selectedSquare, verbose: true });
        const matches = moves.filter((m) => m.to === sq);
        if (matches.length > 0) {
          const needsPromo = matches.some((m) => Boolean(m.promotion));
          if (needsPromo) {
            setPendingPromo({ from: selectedSquare, to: sq });
          } else {
            executePlayerMove(selectedSquare, sq);
          }
          return;
        }
      }

      if (selectedSquare === sq) {
        setSelectedSquare(null);
        return;
      }

      const piece = chess.get(sq);
      if (piece && piece.color === 'w') {
        soundFx.select(prefs.soundEnabled);
        setSelectedSquare(sq);
      } else {
        setSelectedSquare(null);
      }
    },
    [aiThinking, executePlayerMove, gameOver, pendingPromo, prefs.soundEnabled, selectedSquare, settingsOpen]
  );

  const handleDirectMove = useCallback(
    (from: Square, to: Square): boolean => {
      if (gameOver || aiThinking || pendingPromo || settingsOpen) return false;
      const chess = chessRef.current;
      if (chess.turn() !== 'w') return false;
      const piece = chess.get(from);
      if (!piece || piece.color !== 'w') return false;
      const moves = chess.moves({ square: from, verbose: true });
      const matches = moves.filter((m) => m.to === to);
      if (matches.length === 0) return false;
      if (matches.some((m) => Boolean(m.promotion))) {
        setPendingPromo({ from, to });
        return true;
      }
      executePlayerMove(from, to);
      return true;
    },
    [aiThinking, executePlayerMove, gameOver, pendingPromo, settingsOpen]
  );

  const handleUndo = () => {
    const chess = chessRef.current;
    if (chess.history().length === 0) return;

    if (aiTimerRef.current) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    setAiThinking(false);
    setSelectedSquare(null);
    setPendingPromo(null);
    setGameOver(null);
    setGameOverDismissed(false);

    // Undo AI reply + player move when possible so it lands cleanly on White's turn
    const pliesToUndo = chess.turn() === 'w' && chess.history().length >= 2 ? 2 : 1;
    const undoneMoves: RedoMoveSpec[] = [];
    for (let i = 0; i < pliesToUndo; i++) {
      const m = chess.undo();
      if (m) {
        undoneMoves.unshift({
          from: m.from,
          to: m.to,
          promotion: m.promotion,
        });
      }
    }
    if (undoneMoves.length > 0) {
      redoStackRef.current.push(undoneMoves);
      setRedoCount(redoStackRef.current.length);
      soundFx.move(prefs.soundEnabled);
    }

    const hist = buildHistoryList(chess);
    const prevLast = hist.length > 0 ? hist[hist.length - 1] : null;
    setFen(chess.fen());
    setHistoryMoves(hist);
    setLastMove(prevLast ? { from: prevLast.from, to: prevLast.to } : null);
    setMoveCount(hist.length);
    setMoveElapsed(0);
  };

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;

    if (aiTimerRef.current) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    setAiThinking(false);
    setSelectedSquare(null);
    setPendingPromo(null);

    const bundle = redoStackRef.current.pop();
    setRedoCount(redoStackRef.current.length);
    if (!bundle || bundle.length === 0) return;

    const chess = chessRef.current;
    let lastApplied: Move | null = null;
    for (const spec of bundle) {
      try {
        const res = chess.move({
          from: spec.from,
          to: spec.to,
          promotion: spec.promotion,
        });
        if (res) lastApplied = res;
      } catch {
        break;
      }
    }

    if (!lastApplied) return;

    if (chess.isCheck()) soundFx.check(prefs.soundEnabled);
    else if (lastApplied.captured) soundFx.capture(prefs.soundEnabled);
    else soundFx.move(prefs.soundEnabled);

    const nextFen = chess.fen();
    const hist = buildHistoryList(chess);
    setFen(nextFen);
    setHistoryMoves(hist);
    setLastMove({ from: lastApplied.from, to: lastApplied.to });
    setMoveCount(hist.length);
    setMoveElapsed(0);

    if (!checkGameEnd(chess) && chess.turn() === 'b') {
      triggerAiReply(nextFen, aiLevel);
    }
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by sandboxed iframe policies; ignore silently
    }
  };

  const handleNewGame = (nextLevel?: number) => {
    if (aiTimerRef.current) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    if (nextLevel !== undefined) setAiLevel(nextLevel);
    chessRef.current = new Chess();
    redoStackRef.current = [];
    setRedoCount(0);
    setFen(chessRef.current.fen());
    setHistoryMoves([]);
    setSelectedSquare(null);
    setLastMove(null);
    setPendingPromo(null);
    setGameOver(null);
    setGameOverDismissed(false);
    setAiThinking(false);
    setMoveCount(0);
    setWhiteElapsed(0);
    setBlackElapsed(0);
    setMoveElapsed(0);
    setSettingsOpen(false);
  };

  const isWhiteTurn = !gameOver && !aiThinking && chessRef.current.turn() === 'w';
  const isCheck = Boolean(checkedKingSquare) && !gameOver;

  const statusMeta = useMemo(() => {
    if (gameOver) {
      const reason = gameOver.reason.toLowerCase();
      if (reason.includes('checkmate')) {
        return { label: 'CHECKMATE', tone: 'gold' as const, icon: 'trophy' as const };
      }
      if (reason.includes('stalemate')) {
        return { label: 'STALEMATE', tone: 'gold' as const, icon: 'trophy' as const };
      }
      if (reason.includes('draw') || reason.includes('repetition') || reason.includes('insufficient')) {
        return { label: 'DRAW', tone: 'gold' as const, icon: 'trophy' as const };
      }
      return { label: 'GAME OVER', tone: 'gold' as const, icon: 'trophy' as const };
    }
    if (isCheck) {
      return { label: 'CHECK', tone: 'check' as const, icon: 'knight' as const };
    }
    if (aiThinking || chessRef.current.turn() === 'b') {
      return { label: "OPPONENT'S TURN", tone: 'blue' as const, icon: 'knight' as const };
    }
    return { label: 'YOUR MOVE', tone: 'gold' as const, icon: 'knight' as const };
  }, [aiThinking, gameOver, isCheck, fen]);

  return (
    <div
      className="fixed inset-0 bg-[#030918] flex flex-col overflow-hidden select-none text-[#F4F8FF]"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      {/* Seamless Edge-to-Edge Futuristic Midnight-Navy Arena Backdrop */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 68% 60% at 50% 50%, #0B1428 0%, #060D1D 58%, #030712 100%)',
          }}
        />
        <div
          className="absolute -left-24 top-1/4 w-[44vw] h-[55vh] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(24,116,232,0.22) 0%, rgba(12,62,148,0.06) 52%, transparent 72%)',
          }}
        />
        <div
          className="absolute -right-24 top-1/4 w-[44vw] h-[55vh] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(24,116,232,0.22) 0%, rgba(12,62,148,0.06) 52%, transparent 72%)',
          }}
        />
        <div
          className="absolute left-1/2 -translate-x-1/2 top-0 w-[40vw] h-[22vh]"
          style={{
            background:
              'radial-gradient(ellipse, rgba(235,180,68,0.16) 0%, rgba(180,126,38,0.04) 55%, transparent 76%)',
          }}
        />
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full opacity-75"
        >
          <path
            d="M -60 190 Q 720 120 1500 190"
            fill="none"
            stroke="rgba(64,164,255,0.26)"
            strokeWidth="2.5"
          />
          <path
            d="M -60 795 Q 720 875 1500 795"
            fill="none"
            stroke="rgba(54,158,255,0.34)"
            strokeWidth="3"
          />
          <path
            d="M -60 818 Q 720 895 1500 818"
            fill="none"
            stroke="rgba(26,104,214,0.18)"
            strokeWidth="8"
          />
        </svg>
      </div>

      {/* ==================== TOP HUD: PLAYER PANELS + GOLD CROWN CREST ==================== */}
      <header className="relative z-20 shrink-0 pt-1.5 sm:pt-2 pb-0.5 px-2.5 sm:px-4 lg:px-5 xl:px-6 flex items-center justify-between gap-2 sm:gap-3">
        {/* LEFT: Human Player Panel (Electric-Blue Illuminated Border) */}
        <div className="relative flex-1 min-w-0 max-w-[320px] sm:max-w-[375px] lg:max-w-[420px]">
          <svg
            viewBox="0 0 440 74"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full z-10 overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="leftPanelStroke" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isWhiteTurn ? '#6FE2FF' : '#3594EE'} />
                <stop offset="55%" stopColor={isWhiteTurn ? '#249BFF' : '#1E6BC4'} />
                <stop offset="100%" stopColor={isWhiteTurn ? '#57CEFF' : '#2172C9'} />
              </linearGradient>
            </defs>
            <path
              d="M 28 1 L 420 1 L 439 24 L 439 50 L 420 73 L 28 73 A 34 34 0 0 1 28 1 Z"
              fill="rgba(5,18,43,0.92)"
              stroke="url(#leftPanelStroke)"
              strokeWidth={isWhiteTurn ? 2.1 : 1.5}
            />
          </svg>
          <div
            className={`relative z-20 h-[56px] sm:h-[64px] md:h-[68px] flex items-center gap-2 sm:gap-3 pl-2 pr-4 sm:pl-2.5 sm:pr-5 rounded-full transition-shadow duration-300 ${
              isWhiteTurn
                ? 'shadow-[0_0_20px_rgba(32,148,255,0.36)]'
                : 'shadow-[0_0_10px_rgba(20,104,210,0.18)]'
            }`}
          >
            <div
              className={`relative w-10 h-10 sm:w-12 sm:h-12 md:w-[52px] md:h-[52px] rounded-full p-[2px] shrink-0 ${
                isWhiteTurn
                  ? 'bg-gradient-to-b from-[#7EE0FF] via-[#1C98FF] to-[#0A4A9E] shadow-[0_0_12px_rgba(45,170,255,0.58)]'
                  : 'bg-gradient-to-b from-[#459BFF] to-[#0C356E]'
              }`}
            >
              <img
                src={avatarSrc}
                alt={playerName}
                onError={() => setAvatarSrc(playerAvatarFallback)}
                className="w-full h-full rounded-full object-cover bg-[#0A1D42]"
              />
            </div>

            <div className="min-w-0 flex-1 flex flex-col justify-center">
              <div className="flex items-center gap-1 min-w-0">
                <span
                  className="text-xs sm:text-[14px] md:text-[15px] font-bold text-[#F3F8FF] tracking-wide truncate"
                  style={{ fontFamily: "'Outfit', sans-serif" }}
                >
                  {playerName}
                </span>
                <BadgeCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#2DA4FF] shrink-0 fill-[#2DA4FF]/20" />
              </div>
              <div className="flex items-center gap-1 sm:gap-1.5 mt-0.5 text-[#E8F4FF]">
                <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#88D2FF] shrink-0" />
                <span className="font-mono text-xs sm:text-[15px] font-bold tabular-nums tracking-wider leading-none">
                  {formatClock(whiteElapsed)}
                </span>
              </div>
            </div>

            <div className="hidden sm:flex items-center pl-3 border-l border-[#2B7AE2]/50 h-8 sm:h-9 shrink-0">
              <div className="flex flex-col items-center justify-center leading-tight">
                <span className="text-[9px] font-semibold uppercase tracking-wider text-[#95CBFF]">
                  Move
                </span>
                <span className="font-mono text-xs sm:text-sm font-bold text-[#44C7FF] tabular-nums tracking-wide">
                  +{formatClock(moveElapsed)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* CENTER: Gold Wing Lines + Crown Emblem */}
        <div className="hidden md:flex items-center justify-center flex-1 max-w-[300px] px-2 gap-2">
          <div className="flex-1 flex items-center justify-end gap-1.5">
            <div className="h-[1.5px] flex-1 bg-gradient-to-r from-transparent via-[#B98629] to-[#F3CA62]" />
            <span className="w-1.5 h-1.5 rotate-45 bg-[#FFE393] shadow-[0_0_8px_rgba(255,212,96,0.85)]" />
          </div>
          <CrownEmblem className="w-11 h-7 lg:w-12 lg:h-8 shrink-0 drop-shadow-[0_0_10px_rgba(244,193,65,0.52)]" />
          <div className="flex-1 flex items-center justify-start gap-1.5">
            <span className="w-1.5 h-1.5 rotate-45 bg-[#FFE393] shadow-[0_0_8px_rgba(255,212,96,0.85)]" />
            <div className="h-[1.5px] flex-1 bg-gradient-to-l from-transparent via-[#B98629] to-[#F3CA62]" />
          </div>
        </div>

        {/* RIGHT: AI Opponent Panel (Gold Illuminated Border) */}
        <div className="relative flex-1 min-w-0 max-w-[320px] sm:max-w-[375px] lg:max-w-[420px] flex justify-end">
          <svg
            viewBox="0 0 440 74"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full z-10 overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="rightPanelStroke" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={aiThinking ? '#FFE694' : '#B9882D'} />
                <stop offset="55%" stopColor={aiThinking ? '#F5C44F' : '#D9AA43'} />
                <stop offset="100%" stopColor={aiThinking ? '#FFF0B8' : '#EBC15D'} />
              </linearGradient>
            </defs>
            <path
              d="M 20 1 L 412 1 A 34 34 0 0 1 412 73 L 20 73 L 1 50 L 1 24 Z"
              fill="rgba(7,17,39,0.92)"
              stroke="url(#rightPanelStroke)"
              strokeWidth={aiThinking ? 2.1 : 1.5}
            />
          </svg>
          <div
            className={`relative z-20 w-full h-[56px] sm:h-[64px] md:h-[68px] flex items-center justify-end gap-2 sm:gap-3 pl-4 pr-2 sm:pl-5 sm:pr-2.5 rounded-full transition-shadow duration-300 ${
              aiThinking
                ? 'shadow-[0_0_20px_rgba(246,196,74,0.38)]'
                : 'shadow-[0_0_10px_rgba(218,165,48,0.18)]'
            }`}
          >
            <div className="min-w-0 flex-1 flex flex-col items-end justify-center">
              <div className="flex items-center gap-1.5 min-w-0">
                {aiThinking && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E5C879] shrink-0" />
                )}
                <span
                  className="text-xs sm:text-[14px] md:text-[15px] font-bold text-[#FFF6DE] tracking-wide truncate"
                  style={{ fontFamily: "'Outfit', sans-serif" }}
                >
                  AI Level {aiLevel}
                </span>
              </div>
              <div className="flex items-center gap-1 sm:gap-1.5 mt-0.5 text-[#FCEFCC]">
                <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#F0C35B] shrink-0" />
                <span className="font-mono text-xs sm:text-[15px] font-bold tabular-nums tracking-wider leading-none">
                  {formatClock(blackElapsed)}
                </span>
              </div>
            </div>

            <div
              className={`relative w-10 h-10 sm:w-12 sm:h-12 md:w-[52px] md:h-[52px] rounded-full p-[2px] shrink-0 ${
                aiThinking
                  ? 'bg-gradient-to-b from-[#FFF0B5] via-[#E5AF3A] to-[#8C5F13] shadow-[0_0_14px_rgba(248,200,72,0.62)]'
                  : 'bg-gradient-to-b from-[#E8BD5A] to-[#7D5714]'
              }`}
            >
              <img
                src={aiAvatarImg}
                alt={`AI Level ${aiLevel}`}
                className="w-full h-full rounded-full object-cover bg-[#0A1934]"
              />
            </div>
          </div>
        </div>
      </header>

      {/* ==================== MAIN SYMMETRICAL 3-COLUMN ARENA ==================== */}
      <main className="relative z-10 flex-1 min-h-0 w-full flex items-center justify-between gap-1.5 lg:gap-2 xl:gap-2.5 px-1 sm:px-3 lg:px-4 xl:px-6 overflow-hidden">
        {/* LEFT: Vertical Controls Rail (Desktop/Laptop) */}
        <div className="hidden lg:flex flex-col justify-center gap-2.5 xl:gap-3 shrink-0 w-[56px] xl:w-[62px]">
          <button
            type="button"
            onClick={handleUndo}
            disabled={moveCount === 0}
            title="Undo Move"
            aria-label="Undo last move"
            className={`${ARENA_OCT_BTN} w-full h-[64px] xl:h-[70px] gap-1`}
          >
            <Undo2 className="w-5 h-5 xl:w-6 xl:h-6 text-[#F2F8FF] stroke-[2.2]" />
            <span className="text-[10px] xl:text-[11px] font-semibold tracking-wide text-[#DCEBFF]">
              Undo
            </span>
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={redoCount === 0}
            title="Redo Move"
            aria-label="Redo move"
            className={`${ARENA_OCT_BTN} w-full h-[64px] xl:h-[70px] gap-1`}
          >
            <Redo2 className="w-5 h-5 xl:w-6 xl:h-6 text-[#F2F8FF] stroke-[2.2]" />
            <span className="text-[10px] xl:text-[11px] font-semibold tracking-wide text-[#DCEBFF]">
              Redo
            </span>
          </button>

          <button
            type="button"
            onClick={() => setDesktopPanelsOpen((v) => !v)}
            title={desktopPanelsOpen ? 'Hide Side Panels' : 'Show Side Panels'}
            aria-label={desktopPanelsOpen ? 'Hide side panels' : 'Show side panels'}
            aria-pressed={desktopPanelsOpen}
            className={`${ARENA_OCT_BTN} w-full h-[70px] xl:h-[76px] gap-1 ${
              desktopPanelsOpen
                ? '!border-[#E8BB4C]/85 !bg-[#0C2147]'
                : ''
            }`}
          >
            <FileText className="w-5 h-5 xl:w-6 xl:h-6 text-[#F2F8FF] stroke-[2.1]" />
            <span className="text-[9.5px] xl:text-[10.5px] font-semibold leading-[1.12] text-center text-[#DCEBFF]">
              Move
              <br />
              History
            </span>
          </button>
        </div>

        {/* LEFT SIDE PANEL: Move History & Captured Opponent Pieces (Desktop/Laptop) */}
        {desktopPanelsOpen && (
          <aside className="hidden lg:flex flex-col shrink-0 w-[150px] xl:w-[176px] 2xl:w-[198px] h-[calc(100%-8px)] max-h-[600px] rounded-xl border border-[#2C95FF]/78 bg-[#05122B]/88 shadow-[0_0_20px_rgba(24,132,255,0.22),inset_0_1px_0_rgba(148,216,255,0.24)] overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-[#1E60B3]/50 bg-[#081B3E] shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <FileText className="w-3.5 h-3.5 text-[#55BDFF] shrink-0" />
                <h2
                  className="text-xs xl:text-[13px] font-bold tracking-wide text-[#F3F8FF] truncate"
                  style={{ fontFamily: "'Outfit', sans-serif" }}
                >
                  Move History
                </h2>
              </div>
              <span className="text-[10px] font-mono text-[#86CEFF] bg-[#0B2858] px-1.5 py-0.5 rounded shrink-0 tabular-nums">
                {Math.ceil(historyMoves.length / 2)}
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-2 py-1.5 space-y-0.5">
              {pairedHistory.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-3 text-[#7EAAD8]">
                  <p className="text-[11px] font-semibold text-[#A3C7EC]">Ready to Play</p>
                  <p className="text-[10.5px] text-[#5C86B8] mt-1 leading-relaxed">
                    Tap any white piece to see legal moves and record notation here.
                  </p>
                </div>
              ) : (
                pairedHistory.map((row) => (
                  <div
                    key={row.num}
                    className="grid grid-cols-[24px_1fr_1fr] items-center gap-1 rounded px-1.5 py-1 text-[11px] xl:text-xs font-mono hover:bg-[#0D2650]/70"
                  >
                    <span className="text-[#6E9AC9] tabular-nums">{row.num}.</span>
                    <span
                      className={`px-1 py-0.5 rounded truncate ${
                        row.whiteIdx === historyMoves.length - 1
                          ? 'bg-[#1764BA]/55 text-white border border-[#4CB6FF]/60 font-bold'
                          : 'text-[#EBF5FF]'
                      }`}
                    >
                      {row.white?.san ?? ''}
                    </span>
                    <span
                      className={`px-1 py-0.5 rounded truncate ${
                        row.black && row.blackIdx === historyMoves.length - 1
                          ? 'bg-[#B58221]/38 text-[#FFE8A8] border border-[#EBC15B]/55 font-bold'
                          : 'text-[#CBDFF5]'
                      }`}
                    >
                      {row.black?.san ?? ''}
                    </span>
                  </div>
                ))
              )}
              <div ref={historyDesktopEndRef} />
            </div>

            {/* Captured Black Pieces (Captured by You) */}
            <div className="px-3 py-2 border-t border-[#1E60B3]/50 bg-[#071836] shrink-0">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[9.5px] xl:text-[10px] font-bold uppercase tracking-wider text-[#8CC3FA]">
                  Captured by You
                </span>
                <span className="text-[10px] font-mono font-bold text-[#FFD56B] tabular-nums">
                  {materialDiff > 0 ? `+${materialDiff}` : `${sortedCapturedBlack.length}`}
                </span>
              </div>
              {sortedCapturedBlack.length === 0 ? (
                <p className="text-[10.5px] text-[#5B86B8]">No captures yet</p>
              ) : (
                <div className="flex flex-wrap items-center gap-0.5 min-h-[22px]">
                  {sortedCapturedBlack.map((p, idx) => (
                    <img
                      key={`${p}-${idx}`}
                      src={BLACK_PIECE_ICONS[p]}
                      alt={PROMO_LABELS[p]}
                      className="w-[18px] h-[18px] xl:w-5 xl:h-5 object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                    />
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* CENTER: Dead-Centered Interactive 3D Chessboard */}
        <div className="relative flex-1 min-w-0 h-full min-h-[340px] sm:min-h-[420px]">
          <ThreeChessBoard
            fen={fen}
            selectedSquare={selectedSquare}
            legalTargets={legalTargets}
            lastMove={lastMove}
            checkedKingSquare={checkedKingSquare}
            capturedBlack={captured.capturedByWhite}
            capturedWhite={captured.capturedByBlack}
            interactive={!gameOver && !aiThinking && !pendingPromo && !settingsOpen}
            allowedColor="w"
            onDirectMove={handleDirectMove}
            onSquareTap={handleSquareTap}
            flipped={flipped}
            cameraTiltDeg={61}
            showSideTrays={false}
            transparentBackdrop={true}
            theme="futuristic"
          />
        </div>

        {/* RIGHT SIDE PANEL: Captured White Pieces, Live Match Info & Quick Actions */}
        {desktopPanelsOpen && (
          <aside className="hidden lg:flex flex-col shrink-0 w-[150px] xl:w-[176px] 2xl:w-[198px] h-[calc(100%-8px)] max-h-[600px] rounded-xl border border-[#2C95FF]/78 bg-[#05122B]/88 shadow-[0_0_20px_rgba(24,132,255,0.22),inset_0_1px_0_rgba(148,216,255,0.24)] overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-[#1E60B3]/50 bg-[#081B3E] shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <Info className="w-3.5 h-3.5 text-[#F2C354] shrink-0" />
                <h2
                  className="text-xs xl:text-[13px] font-bold tracking-wide text-[#F3F8FF] truncate"
                  style={{ fontFamily: "'Outfit', sans-serif" }}
                >
                  Match Info
                </h2>
              </div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F2C964] shrink-0">
                Lv.{aiLevel}
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 xl:p-3 space-y-2.5 flex flex-col">
              {/* Compact 2x2 stats */}
              <div className="grid grid-cols-2 gap-1.5 xl:gap-2">
                <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] px-2 py-1.5 xl:p-2">
                  <p className="text-[9px] uppercase tracking-wider text-[#79AEE6]">Turn</p>
                  <p className="text-[11px] xl:text-xs font-bold text-[#F3F8FF] mt-0.5 truncate">
                    {gameOver ? 'Ended' : isWhiteTurn ? 'White' : 'Black'}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] px-2 py-1.5 xl:p-2">
                  <p className="text-[9px] uppercase tracking-wider text-[#79AEE6]">Plies</p>
                  <p className="font-mono text-[11px] xl:text-xs font-bold text-[#F3F8FF] mt-0.5 tabular-nums">
                    {moveCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] px-2 py-1.5 xl:p-2">
                  <p className="text-[9px] uppercase tracking-wider text-[#79AEE6]">Material</p>
                  <p className="font-mono text-[11px] xl:text-xs font-bold mt-0.5 tabular-nums truncate">
                    {materialDiff === 0 ? (
                      <span className="text-[#CBDFF5]">Even</span>
                    ) : materialDiff > 0 ? (
                      <span className="text-[#4CC9FF]">+{materialDiff} You</span>
                    ) : (
                      <span className="text-[#FFD56B]">+{Math.abs(materialDiff)} AI</span>
                    )}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] px-2 py-1.5 xl:p-2">
                  <p className="text-[9px] uppercase tracking-wider text-[#79AEE6]">View</p>
                  <p className="text-[11px] xl:text-xs font-bold text-[#F3F8FF] mt-0.5 truncate">
                    {flipped ? 'Black' : 'White'}
                  </p>
                </div>
              </div>

              {/* Captured White Pieces (Captured by AI) */}
              <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] p-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#F2C964]">
                    Captured by AI
                  </span>
                  <span className="text-[10px] font-mono font-bold text-[#F2C964] tabular-nums">
                    {materialDiff < 0 ? `+${Math.abs(materialDiff)}` : `${sortedCapturedWhite.length}`}
                  </span>
                </div>
                {sortedCapturedWhite.length === 0 ? (
                  <p className="text-[10.5px] text-[#5B86B8]">No captures yet</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-0.5 min-h-[20px]">
                    {sortedCapturedWhite.map((p, idx) => (
                      <img
                        key={`${p}-${idx}`}
                        src={WHITE_PIECE_ICONS[p]}
                        alt={PROMO_LABELS[p]}
                        className="w-[18px] h-[18px] xl:w-5 xl:h-5 object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Last Move readout */}
              <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] p-2 flex items-center justify-between">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#79AEE6]">
                  Last Move
                </span>
                <span className="font-mono text-xs font-bold text-[#62C5FF] tabular-nums">
                  {historyMoves.length > 0 ? historyMoves[historyMoves.length - 1].san : '—'}
                </span>
              </div>

              {/* Quick Move Timer chip */}
              <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] p-2 flex items-center justify-between">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#79AEE6]">
                  Move Time
                </span>
                <span className="font-mono text-xs font-bold text-[#EBF5FF] tabular-nums">
                  +{formatClock(moveElapsed)}
                </span>
              </div>
            </div>

            {/* Compact Quick Controls Footer */}
            <div className="p-2.5 border-t border-[#1E60B3]/50 bg-[#071836] space-y-1.5 shrink-0">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => updatePreferences({ soundEnabled: !prefs.soundEnabled })}
                  className={`${ARENA_OCT_BTN} h-8 rounded-lg flex-row gap-1 text-[10.5px] font-bold`}
                  title="Toggle sound effects"
                >
                  {prefs.soundEnabled ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-[#FFD56B]" /> Sound
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-[#7EAAD8]" /> Muted
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className={`${ARENA_OCT_BTN} h-8 rounded-lg flex-row gap-1 text-[10.5px] font-bold ${
                    flipped ? '!border-[#FFD36A]' : ''
                  }`}
                  title="Flip board perspective"
                >
                  <FlipVertical2 className="w-3.5 h-3.5 text-[#6BC5FF]" /> Flip
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleNewGame(aiLevel)}
                className="w-full h-8 rounded-lg border border-[#EBC05A] bg-gradient-to-b from-[#F4CA64] to-[#C88E26] text-[#091224] text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110 active:scale-95 transition-all"
              >
                <RotateCcw className="w-3.5 h-3.5" /> New Game
              </button>
            </div>
          </aside>
        )}

        {/* RIGHT: Vertical Controls Rail (Desktop/Laptop) */}
        <div className="hidden lg:flex flex-col justify-center gap-2.5 xl:gap-3 shrink-0 w-[56px] xl:w-[62px]">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Settings"
            aria-label="Open settings"
            className={`${ARENA_OCT_BTN} w-full h-[64px] xl:h-[70px] gap-1`}
          >
            <Settings className="w-5 h-5 xl:w-6 xl:h-6 text-[#F2F8FF] stroke-[2.1]" />
            <span className="text-[10px] xl:text-[11px] font-semibold tracking-wide text-[#DCEBFF]">
              Settings
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className={`${ARENA_OCT_BTN} w-full h-[64px] xl:h-[70px] gap-1`}
          >
            {isFullscreen ? (
              <Minimize2 className="w-5 h-5 xl:w-6 xl:h-6 text-[#F2F8FF] stroke-[2.1]" />
            ) : (
              <Maximize2 className="w-5 h-5 xl:w-6 xl:h-6 text-[#F2F8FF] stroke-[2.1]" />
            )}
            <span className="text-[9.5px] xl:text-[10.5px] font-semibold tracking-wide text-[#DCEBFF]">
              {isFullscreen ? 'Exit Full' : 'Fullscreen'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/chess')}
            title="Home"
            aria-label="Return to Chess Academy"
            className={`${ARENA_OCT_BTN} w-full h-[64px] xl:h-[70px] gap-1`}
          >
            <Home className="w-5 h-5 xl:w-6 xl:h-6 text-[#F2F8FF] stroke-[2.1]" />
            <span className="text-[10px] xl:text-[11px] font-semibold tracking-wide text-[#DCEBFF]">
              Home
            </span>
          </button>
        </div>
      </main>

      {/* ==================== MOBILE & TABLET COMPACT ACTION BAR ==================== */}
      <div className="lg:hidden relative z-20 shrink-0 px-2 pb-1.5 flex items-center justify-center">
        <div className="flex items-center gap-1.5 sm:gap-2 px-2 py-1 rounded-xl border border-[#248BFF]/70 bg-[#05122B]/94 shadow-[0_0_14px_rgba(24,132,255,0.24)] max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={handleUndo}
            disabled={moveCount === 0}
            aria-label="Undo last move"
            className={`${ARENA_OCT_BTN} w-10 h-10 sm:w-11 sm:h-11 rounded-lg shrink-0`}
          >
            <Undo2 className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoCount === 0}
            aria-label="Redo move"
            className={`${ARENA_OCT_BTN} w-10 h-10 sm:w-11 sm:h-11 rounded-lg shrink-0`}
          >
            <Redo2 className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setHistoryOpen((v) => !v);
              if (!historyOpen) setDetailsOpen(false);
            }}
            aria-label="Toggle move history"
            className={`${ARENA_OCT_BTN} w-10 h-10 sm:w-11 sm:h-11 rounded-lg shrink-0 ${
              historyOpen ? '!border-[#FFD36A] !bg-[#0E254E]' : ''
            }`}
          >
            <FileText className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setDetailsOpen((v) => !v);
              if (!detailsOpen) setHistoryOpen(false);
            }}
            aria-label="Toggle match details"
            className={`${ARENA_OCT_BTN} w-10 h-10 sm:w-11 sm:h-11 rounded-lg shrink-0 ${
              detailsOpen ? '!border-[#FFD36A] !bg-[#0E254E]' : ''
            }`}
          >
            <Info className="w-[18px] h-[18px] sm:w-5 sm:h-5 text-[#86CEFF]" />
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
            className={`${ARENA_OCT_BTN} w-10 h-10 sm:w-11 sm:h-11 rounded-lg shrink-0`}
          >
            <Settings className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className={`${ARENA_OCT_BTN} w-10 h-10 sm:w-11 sm:h-11 rounded-lg shrink-0`}
          >
            {isFullscreen ? (
              <Minimize2 className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
            ) : (
              <Maximize2 className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => navigate('/chess')}
            aria-label="Return to Chess Academy"
            className={`${ARENA_OCT_BTN} w-10 h-10 sm:w-11 sm:h-11 rounded-lg shrink-0`}
          >
            <Home className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
          </button>
        </div>
      </div>

      {/* ==================== BOTTOM GAME STATUS INDICATOR ==================== */}
      <footer className="relative z-20 shrink-0 pb-1.5 sm:pb-2 pt-0.5 px-2.5 sm:px-4 lg:px-5 xl:px-6 flex items-center justify-center gap-2 sm:gap-3">
        <div className="hidden sm:flex flex-1 max-w-[320px] h-[1.5px] bg-gradient-to-r from-transparent via-[#B98629]/80 to-[#F3CA62]" />

        <button
          type="button"
          onClick={() => {
            if (gameOver) setGameOverDismissed(false);
          }}
          className={`relative h-[38px] sm:h-[42px] min-w-[208px] sm:min-w-[268px] px-7 sm:px-9 flex items-center justify-center gap-2.5 transition-all ${
            gameOver ? 'cursor-pointer hover:brightness-110' : 'cursor-default'
          }`}
        >
          <svg
            viewBox="0 0 320 46"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
            aria-hidden="true"
          >
            <polygon
              points="20,1 300,1 319,23 300,45 20,45 1,23"
              fill="rgba(5,17,40,0.95)"
              stroke={
                statusMeta.tone === 'check'
                  ? '#D95A5A'
                  : statusMeta.tone === 'blue'
                    ? '#4DA9E8'
                    : '#D9B65F'
              }
              strokeWidth="1.8"
            />
          </svg>
          <span className="relative z-10 flex items-center gap-2">
            {statusMeta.icon === 'trophy' ? (
              <Trophy className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-[#E5C879] shrink-0" />
            ) : (
              <KnightEmblem className="w-5 h-5 shrink-0 drop-shadow-[0_0_6px_rgba(217,182,95,0.45)]" />
            )}
            <span
              className={`text-xs sm:text-sm font-extrabold tracking-[0.14em] uppercase leading-none ${
                statusMeta.tone === 'check'
                  ? 'text-[#F29E9E]'
                  : statusMeta.tone === 'blue'
                    ? 'text-[#80CFFF]'
                    : 'text-[#F1EFE7]'
              }`}
              style={{ fontFamily: "'Outfit', sans-serif" }}
            >
              {statusMeta.label}
            </span>
            {!gameOver && (
              <span
                className={`w-1.5 h-1.5 rotate-45 shrink-0 ${
                  statusMeta.tone === 'check'
                    ? 'bg-[#D95A5A]'
                    : statusMeta.tone === 'blue'
                      ? 'bg-[#80CFFF]'
                      : 'bg-[#D9B65F]'
                }`}
              />
            )}
          </span>
        </button>

        <div className="hidden sm:flex flex-1 max-w-[320px] h-[1.5px] bg-gradient-to-l from-transparent via-[#B98629]/80 to-[#F3CA62]" />
      </footer>

      {/* ==================== MOBILE/TABLET DRAWER: MOVE HISTORY ==================== */}
      {historyOpen && (
        <div className="lg:hidden fixed inset-0 z-30 bg-[#020714]/60 flex items-end sm:items-center justify-center p-3">
          <aside className="w-full max-w-sm max-h-[72vh] flex flex-col rounded-2xl border border-[#2C95FF]/85 bg-[#05122B] shadow-[0_0_28px_rgba(24,132,255,0.34)] overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#1E60B3]/50 bg-[#081C40]">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#55BDFF]" />
                <h2
                  className="text-sm font-bold tracking-wide text-[#F3F8FF]"
                  style={{ fontFamily: "'Outfit', sans-serif" }}
                >
                  Move History
                </h2>
                <span className="text-[11px] font-mono text-[#7DC6FF] bg-[#0B2858] px-1.5 py-0.5 rounded">
                  {historyMoves.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="Close move history"
                className="p-1 text-[#8DC3F8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-[160px] overflow-y-auto px-2.5 py-2 space-y-0.5">
              {pairedHistory.length === 0 ? (
                <div className="h-36 flex flex-col items-center justify-center text-center px-4 text-[#7EAAD8]">
                  <p className="text-xs font-medium">No moves played yet.</p>
                </div>
              ) : (
                pairedHistory.map((row) => (
                  <div
                    key={row.num}
                    className="grid grid-cols-[30px_1fr_1fr] items-center gap-1 rounded px-2 py-1 text-xs font-mono"
                  >
                    <span className="text-[#6E9AC9] tabular-nums">{row.num}.</span>
                    <span
                      className={`px-1.5 py-0.5 rounded truncate ${
                        row.whiteIdx === historyMoves.length - 1
                          ? 'bg-[#1764BA]/55 text-white border border-[#4CB6FF]/60 font-bold'
                          : 'text-[#EBF5FF]'
                      }`}
                    >
                      {row.white?.san ?? ''}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded truncate ${
                        row.black && row.blackIdx === historyMoves.length - 1
                          ? 'bg-[#B58221]/40 text-[#FFE8A8] border border-[#EBC15B]/60 font-bold'
                          : 'text-[#CBDFF5]'
                      }`}
                    >
                      {row.black?.san ?? ''}
                    </span>
                  </div>
                ))
              )}
              <div ref={historyEndRef} />
            </div>
            <div className="px-3.5 py-2.5 border-t border-[#1E60B3]/50 bg-[#07193A]">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#8CC3FA]">
                  Captured by You
                </span>
                {materialDiff > 0 && (
                  <span className="text-[11px] font-mono font-bold text-[#FFD56B]">
                    +{materialDiff}
                  </span>
                )}
              </div>
              {sortedCapturedBlack.length === 0 ? (
                <p className="text-[11px] text-[#5B86B8]">None yet</p>
              ) : (
                <div className="flex flex-wrap items-center gap-1">
                  {sortedCapturedBlack.map((p, idx) => (
                    <img
                      key={`${p}-${idx}`}
                      src={BLACK_PIECE_ICONS[p]}
                      alt={PROMO_LABELS[p]}
                      className="w-5 h-5 object-contain"
                    />
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ==================== MOBILE/TABLET DRAWER: MATCH INFO ==================== */}
      {detailsOpen && (
        <div className="lg:hidden fixed inset-0 z-30 bg-[#020714]/60 flex items-end sm:items-center justify-center p-3">
          <aside className="w-full max-w-sm max-h-[72vh] flex flex-col rounded-2xl border border-[#2C95FF]/85 bg-[#05122B] shadow-[0_0_28px_rgba(24,132,255,0.34)] overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#1E60B3]/50 bg-[#081C40]">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#F2C354]" />
                <h2
                  className="text-sm font-bold tracking-wide text-[#F3F8FF]"
                  style={{ fontFamily: "'Outfit', sans-serif" }}
                >
                  Match Info
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                aria-label="Close match details"
                className="p-1 text-[#8DC3F8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3.5 space-y-3 text-xs overflow-y-auto">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[#79AEE6]">Opponent</p>
                  <p className="font-bold text-[#FFE39A] mt-0.5">AI Level {aiLevel}</p>
                </div>
                <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[#79AEE6]">Plies</p>
                  <p className="font-mono font-bold text-[#F3F8FF] mt-0.5 tabular-nums">
                    {moveCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[#79AEE6]">Material</p>
                  <p className="font-mono font-bold mt-0.5 tabular-nums">
                    {materialDiff === 0
                      ? 'Even'
                      : materialDiff > 0
                        ? `+${materialDiff} You`
                        : `+${Math.abs(materialDiff)} AI`}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[#79AEE6]">Move Time</p>
                  <p className="font-mono font-bold text-[#44C7FF] mt-0.5 tabular-nums">
                    +{formatClock(moveElapsed)}
                  </p>
                </div>
              </div>
              <div className="rounded-lg border border-[#1E56A3]/50 bg-[#081A3B] p-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#F2C964] block mb-1">
                  Captured by AI
                </span>
                {sortedCapturedWhite.length === 0 ? (
                  <p className="text-[11px] text-[#5B86B8]">None yet</p>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {sortedCapturedWhite.map((p, idx) => (
                      <img
                        key={`${p}-${idx}`}
                        src={WHITE_PIECE_ICONS[p]}
                        alt={PROMO_LABELS[p]}
                        className="w-5 h-5 object-contain"
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ==================== MODALS ==================== */}
      <div className="contents">

        {/* ==================== PAWN PROMOTION PICKER ==================== */}
        {pendingPromo && (
          <div className="absolute inset-0 z-40 bg-[#020714]/78 flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-2xl border-[1.5px] border-[#E8BB4C] bg-[#06132C] p-5 shadow-[0_0_32px_rgba(242,188,62,0.28)] space-y-4 text-center">
              <h2
                className="text-lg font-extrabold tracking-wide text-[#FFE9A6]"
                style={{ fontFamily: "'Outfit', sans-serif" }}
              >
                Promote Pawn
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => executePlayerMove(pendingPromo.from, pendingPromo.to, p)}
                    className={`${ARENA_OCT_BTN} h-16 gap-1`}
                  >
                    <img
                      src={WHITE_PIECE_ICONS[p]}
                      alt={PROMO_LABELS[p]}
                      className="w-7 h-7 object-contain"
                    />
                    <span className="text-xs font-bold text-[#F3F8FF]">{PROMO_LABELS[p]}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingPromo(null);
                  setSelectedSquare(null);
                }}
                className="text-xs font-semibold text-[#8DB9EA] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* ==================== SETTINGS MODAL ==================== */}
        {settingsOpen && (
          <div className="absolute inset-0 z-40 bg-[#020714]/78 flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl border-[1.5px] border-[#2C95FF] bg-[#06132C] p-5 shadow-[0_0_34px_rgba(28,136,255,0.34)] space-y-4">
              <div className="flex items-center justify-between border-b border-[#1A4E94]/50 pb-3">
                <div className="flex items-center gap-2">
                  <Settings className="w-5 h-5 text-[#F2C354]" />
                  <h2
                    className="text-base font-extrabold tracking-wide text-[#F3F8FF]"
                    style={{ fontFamily: "'Outfit', sans-serif" }}
                  >
                    Arena Settings
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Close settings"
                  className="p-1 text-[#8DC3F8] hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#A7CEF5] mb-2">
                  AI Difficulty — <span className="text-[#FFD56B]">Level {aiLevel}</span>
                </p>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => {
                    const active = lvl === aiLevel;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setAiLevel(lvl)}
                        className={`h-9 rounded-lg text-xs font-bold border cursor-pointer transition-all ${
                          active
                            ? 'bg-gradient-to-b from-[#F4CA64] to-[#C88E26] text-[#091224] border-[#FFF0B8] shadow-[0_0_12px_rgba(244,198,74,0.45)]'
                            : 'bg-[#081D42] text-[#DCEBFF] border-[#1F5EB0]/60 hover:border-[#4DB6FF]'
                        }`}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => updatePreferences({ soundEnabled: !prefs.soundEnabled })}
                  className={`${ARENA_OCT_BTN} h-11 flex-row gap-2 text-xs font-bold`}
                >
                  {prefs.soundEnabled ? (
                    <>
                      <Volume2 className="w-4 h-4 text-[#FFD56B]" /> Sound On
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-4 h-4 text-[#7EAAD8]" /> Sound Muted
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className={`${ARENA_OCT_BTN} h-11 flex-row gap-2 text-xs font-bold ${
                    flipped ? '!border-[#FFD36A]' : ''
                  }`}
                >
                  <FlipVertical2 className="w-4 h-4 text-[#6BC5FF]" /> Flip Board
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleNewGame(aiLevel)}
                  className="h-11 rounded-xl border border-[#FFE393] bg-gradient-to-b from-[#F4CA64] to-[#C88E26] text-[#091224] text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110 active:scale-95 transition-all"
                >
                  <RotateCcw className="w-4 h-4" /> New Game
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/chess')}
                  className={`${ARENA_OCT_BTN} h-11 flex-row gap-1.5 text-sm font-bold`}
                >
                  <Home className="w-4 h-4" /> Exit
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== GAME OVER MODAL ==================== */}
        {gameOver && !gameOverDismissed && (
          <div className="absolute inset-0 z-40 bg-[#050C1C]/82 flex items-center justify-center p-4 transition-opacity duration-300">
            <div className="w-full max-w-sm rounded-2xl border-[1.5px] border-[#D9B65F] bg-[#0B1730] p-6 shadow-[0_12px_44px_rgba(0,0,0,0.6),0_0_28px_rgba(217,182,95,0.22)] text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl border border-[#D9B65F]/75 bg-[#101C35] flex items-center justify-center shadow-[0_0_16px_rgba(217,182,95,0.24)]">
                <Trophy className="w-8 h-8 text-[#E5C879]" />
              </div>

              <div>
                <h2
                  className="text-2xl font-extrabold text-[#FFF6DC] tracking-wide"
                  style={{ fontFamily: "'Outfit', sans-serif" }}
                >
                  {gameOver.title}
                </h2>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#62C5FF] mt-1">
                  {gameOver.reason}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-[#1E56A3]/60 bg-[#081A3B] p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[#79AEE6]">Moves</p>
                  <p className="font-mono text-sm font-bold text-[#F3F8FF] mt-0.5 tabular-nums">
                    {Math.ceil(moveCount / 2)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#1E56A3]/60 bg-[#081A3B] p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[#79AEE6]">Your Time</p>
                  <p className="font-mono text-sm font-bold text-[#62C5FF] mt-0.5 tabular-nums">
                    {formatClock(whiteElapsed)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#1E56A3]/60 bg-[#081A3B] p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[#79AEE6]">AI Time</p>
                  <p className="font-mono text-sm font-bold text-[#FFD56B] mt-0.5 tabular-nums">
                    {formatClock(blackElapsed)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleNewGame(aiLevel)}
                className="w-full h-11 rounded-xl border border-[#FFE393] bg-gradient-to-b from-[#F4CA64] to-[#C88E26] text-[#091224] text-sm font-extrabold cursor-pointer hover:brightness-110 active:scale-95 transition-all"
              >
                Play Again
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={moveCount === 0}
                  className={`${ARENA_OCT_BTN} h-10 flex-row gap-1.5 text-xs font-bold`}
                >
                  <Undo2 className="w-3.5 h-3.5" /> Undo Move
                </button>
                <button
                  type="button"
                  onClick={() => setGameOverDismissed(true)}
                  className={`${ARENA_OCT_BTN} h-10 flex-row gap-1.5 text-xs font-bold`}
                >
                  <Eye className="w-3.5 h-3.5" /> View Board
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
