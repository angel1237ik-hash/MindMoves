import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  ChevronLeft,
  Settings,
  Undo2,
  RotateCcw,
  Flag,
  Handshake,
  FlipVertical2,
  ChevronDown,
  ChevronUp,
  Trophy,
  Loader2,
  Clock,
  Eye,
  Play,
  RotateCw,
  Box,
  Crosshair,
  Wind,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Wooden3DChessboard } from './Wooden3DChessboard';
import { WoodenChessPiece } from './WoodenChessPiece';
import {
  MatchReviewTransport,
  PostGameAccuracyCard,
  PostGameActionRow,
  buildMatchPgn,
  computePlayerQualitySummary,
  isMoveAnalyzed,
} from './MatchReviewBar';
import { EvaluationBadge } from '@/src/features/chess/evaluation/EvaluationBadge';
import { ConfirmDialog } from '@/src/components/dialogs/ConfirmDialog';
import {
  buildNeutralLiveMoveExplanation,
  evaluatePlayedMoveWithStockfish,
  formatEvalDisplay,
  generateProgressiveHintsWithStockfish,
} from '@/src/services/chess_engine/engine';
import { STARTING_FEN } from '@/src/services/firebase/onlineChessTypes';
import { stockfishService } from '@/src/services/chess_engine/stockfishService';
import { soundFx } from '@/src/services/audio/soundFx';
import { useAppStore } from '@/src/store/useAppStore';
import type { EvaluatedMove, HintLevels } from '@/src/types';
import {
  DEFAULT_LOCAL_CONFIG,
  computeCapturedPieces,
  formatChessClock,
  formatDuration,
  getTimeControl,
  resolveChessGameOver,
  type GameOverResolution,
  type TwoPlayerLocalConfig,
} from './types';

interface LocationState {
  config?: TwoPlayerLocalConfig;
}

export const TwoPlayerGameplayScreen: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const prefs = useAppStore((s) => s.preferences);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);

  const config: TwoPlayerLocalConfig = useMemo(() => {
    const incoming = (location.state as LocationState | null)?.config;
    if (!incoming) return DEFAULT_LOCAL_CONFIG;
    return {
      ...DEFAULT_LOCAL_CONFIG,
      ...incoming,
      hintsEnabled: false,
      whiteName: incoming.whiteName?.trim() || 'Player 1',
      blackName: incoming.blackName?.trim() || 'Player 2',
    };
  }, [location.state]);

  const timeControl = useMemo(
    () => getTimeControl(config.timeControlId),
    [config.timeControlId]
  );
  const isUnlimited = timeControl.baseSeconds === 0;

  // Single authoritative chess.js game state
  const chessRef = useRef<Chess>(new Chess());
  const [fen, setFen] = useState(chessRef.current.fen());
  const [history, setHistory] = useState<EvaluatedMove[]>([]);
  const historyRef = useRef<EvaluatedMove[]>([]);
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(false);

  // Floating 3D camera & animation state (strictly visual — never alters chess coordinates)
  const [cameraYaw, setCameraYaw] = useState(0);
  const [perspectiveMode, setPerspectiveMode] = useState<'flat' | 'arena' | 'dramatic'>('arena');
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [lastCapture, setLastCapture] = useState<{
    square: string;
    type: PieceSymbol;
    color: 'w' | 'b';
    key: number;
  } | null>(null);
  const captureSeqRef = useRef(0);

  const perspectiveTilt =
    perspectiveMode === 'flat' ? 0 : perspectiveMode === 'dramatic' ? 36 : 22;

  // Clocks & match timer
  const [whiteSeconds, setWhiteSeconds] = useState(timeControl.baseSeconds);
  const [blackSeconds, setBlackSeconds] = useState(timeControl.baseSeconds);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Game Over & post-game review state
  const [gameOver, setGameOver] = useState<GameOverResolution | null>(null);
  const [endOverlayOpen, setEndOverlayOpen] = useState(false);
  const [drawOfferBy, setDrawOfferBy] = useState<'w' | 'b' | null>(null);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [showBestMoveArrow, setShowBestMoveArrow] = useState(false);
  const [analyzingAll, setAnalyzingAll] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [copiedReviewKind, setCopiedReviewKind] = useState<'pgn' | 'fen' | null>(null);

  // Commentary section toggle
  const [commentaryExpanded, setCommentaryExpanded] = useState(true);

  // Post-game-only progressive 3-level hints (strictly locked until match ends)
  const [reviewHintData, setReviewHintData] = useState<HintLevels | null>(null);
  const [reviewHintLevel, setReviewHintLevel] = useState<1 | 2 | 3>(1);
  const [reviewHintLoading, setReviewHintLoading] = useState(false);
  const [reviewHintFen, setReviewHintFen] = useState<string | null>(null);
  const [reviewHintError, setReviewHintError] = useState<string | null>(null);
  const autoAnalyzeTriggeredRef = useRef(false);

  // In-app dialogs
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);

  // Session & async engine lifecycle (mirrors persistent commentary safety pattern)
  const sessionIdRef = useRef(0);
  const abortControllersRef = useRef<Set<AbortController>>(new Set());
  const moveTableScrollRef = useRef<HTMLDivElement | null>(null);
  const commentaryListScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  const applyHistoryUpdate = useCallback(
    (updater: (prev: EvaluatedMove[]) => EvaluatedMove[]) => {
      const next = updater(historyRef.current);
      historyRef.current = next;
      setHistory(next);
      return next;
    },
    []
  );

  const registerController = useCallback(() => {
    const controller = new AbortController();
    abortControllersRef.current.add(controller);
    return controller;
  }, []);

  const releaseController = useCallback((controller: AbortController) => {
    abortControllersRef.current.delete(controller);
  }, []);

  const cancelPendingEngineWork = useCallback(() => {
    sessionIdRef.current += 1;
    for (const c of abortControllersRef.current) {
      c.abort();
    }
    abortControllersRef.current.clear();
    stockfishService.stop();
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingEngineWork();
    };
  }, [cancelPendingEngineWork]);

  useEffect(() => {
    if (!gameOver) return;
    stockfishService
      .init()
      .then(() => stockfishService.newGame().catch(() => {}))
      .catch(() => {});
  }, [gameOver]);

  const clearReviewHint = useCallback(() => {
    setReviewHintData(null);
    setReviewHintLevel(1);
    setReviewHintFen(null);
    setReviewHintError(null);
    setReviewHintLoading(false);
  }, []);

  const finishMatch = useCallback(
    (resolution: GameOverResolution) => {
      setGameOver((prev) => {
        if (prev) return prev;
        return resolution;
      });
      setEndOverlayOpen(true);
      setDrawOfferBy(null);
      clearReviewHint();
      if (resolution.winner === 'draw') {
        soundFx.capture(prefs.soundEnabled);
      } else {
        soundFx.victory(prefs.soundEnabled);
      }
    },
    [clearReviewHint, prefs.soundEnabled]
  );

  // Elapsed duration timer + live chess clock countdown
  useEffect(() => {
    if (gameOver || history.length === 0) return;

    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);

      if (isUnlimited) return;
      const activeTurn = chessRef.current.turn();
      if (activeTurn === 'w') {
        setWhiteSeconds((prev) => {
          if (prev <= 1) {
            finishMatch({
              winner: 'b',
              title: `${config.blackName} Wins!`,
              reason: 'Time Expired',
            });
            return 0;
          }
          return prev - 1;
        });
      } else {
        setBlackSeconds((prev) => {
          if (prev <= 1) {
            finishMatch({
              winner: 'w',
              title: `${config.whiteName} Wins!`,
              reason: 'Time Expired',
            });
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [config.blackName, config.whiteName, finishMatch, gameOver, history.length, isUnlimited]);

  // Auto-scroll move table & commentary feed as new moves arrive (only when live)
  useEffect(() => {
    if (reviewPly !== null || history.length === 0) return;
    if (moveTableScrollRef.current) {
      moveTableScrollRef.current.scrollTop = moveTableScrollRef.current.scrollHeight;
    }
    if (commentaryListScrollRef.current) {
      commentaryListScrollRef.current.scrollTop = commentaryListScrollRef.current.scrollHeight;
    }
  }, [history.length, reviewPly]);

  const isFinished = Boolean(gameOver);

  // Auto-replay moves in post-game review
  useEffect(() => {
    if (!isAutoPlaying || !isFinished) return;
    const id = window.setInterval(() => {
      setShowBestMoveArrow(false);
      setReviewPly((prev) => {
        const curr = prev === null ? history.length : prev;
        if (curr >= history.length) {
          setIsAutoPlaying(false);
          return history.length;
        }
        const next = curr + 1;
        if (next >= history.length) {
          setIsAutoPlaying(false);
        }
        return next;
      });
    }, 1150);
    return () => window.clearInterval(id);
  }, [history.length, isAutoPlaying, isFinished]);

  // Keyboard navigation in post-game review
  useEffect(() => {
    if (!isFinished || endOverlayOpen || confirmRestart || confirmResign) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const curr = reviewPly === null ? history.length : reviewPly;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setShowBestMoveArrow(false);
        setReviewPly(Math.max(0, curr - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setShowBestMoveArrow(false);
        setReviewPly(Math.min(history.length, curr + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setShowBestMoveArrow(false);
        setReviewPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setShowBestMoveArrow(false);
        setReviewPly(history.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmRestart, confirmResign, endOverlayOpen, history.length, isFinished, reviewPly]);

  // Active live state vs reviewed historical move
  const currentTurn: 'w' | 'b' = useMemo(() => {
    try {
      return new Chess(fen).turn();
    } catch {
      return 'w';
    }
  }, [fen]);

  const effectiveReviewPly = isFinished
    ? reviewPly === null
      ? history.length
      : reviewPly
    : reviewPly;

  const activeMoveEntry = useMemo(() => {
    if (effectiveReviewPly === 0) return null;
    if (effectiveReviewPly !== null) {
      return history.find((m) => m.ply === effectiveReviewPly) ?? null;
    }
    return history.length > 0 ? history[history.length - 1] : null;
  }, [effectiveReviewPly, history]);

  const showingBestArrowForMove = Boolean(
    isFinished &&
      showBestMoveArrow &&
      activeMoveEntry &&
      activeMoveEntry.bestMoveFrom &&
      activeMoveEntry.bestMoveTo &&
      (activeMoveEntry.bestMoveFrom !== activeMoveEntry.from ||
        activeMoveEntry.bestMoveTo !== activeMoveEntry.to) &&
      activeMoveEntry.quality !== 'BOOK' &&
      activeMoveEntry.quality !== 'BEST'
  );

  const showingHintBeforePosition = Boolean(
    isFinished &&
      reviewHintData &&
      reviewHintLevel >= 2 &&
      activeMoveEntry &&
      reviewHintFen === activeMoveEntry.fenBefore
  );

  const displayedFen = useMemo(() => {
    if ((showingBestArrowForMove || showingHintBeforePosition) && activeMoveEntry) {
      return activeMoveEntry.fenBefore;
    }
    if (effectiveReviewPly === 0) {
      return STARTING_FEN;
    }
    if (effectiveReviewPly !== null) {
      const found = history.find((m) => m.ply === effectiveReviewPly);
      if (found) return found.fenAfter;
    }
    return fen;
  }, [
    activeMoveEntry,
    effectiveReviewPly,
    fen,
    history,
    showingBestArrowForMove,
    showingHintBeforePosition,
  ]);

  const displayedLastMove = useMemo(() => {
    if (
      showingBestArrowForMove ||
      showingHintBeforePosition ||
      effectiveReviewPly === 0 ||
      !activeMoveEntry
    ) {
      return null;
    }
    return { from: activeMoveEntry.from, to: activeMoveEntry.to };
  }, [
    activeMoveEntry,
    effectiveReviewPly,
    showingBestArrowForMove,
    showingHintBeforePosition,
  ]);

  const capturedSummary = useMemo(
    () => computeCapturedPieces(displayedFen),
    [displayedFen]
  );

  // Paired chronological move turns for Move | White | Black table
  const moveRows = useMemo(() => {
    const rows: Array<{
      moveNumber: number;
      white?: EvaluatedMove;
      black?: EvaluatedMove;
    }> = [];
    for (const m of history) {
      const existing = rows[rows.length - 1];
      if (!existing || existing.moveNumber !== m.moveNumber) {
        rows.push({
          moveNumber: m.moveNumber,
          white: m.color === 'w' ? m : undefined,
          black: m.color === 'b' ? m : undefined,
        });
      } else if (m.color === 'w') {
        existing.white = m;
      } else {
        existing.black = m;
      }
    }
    return rows;
  }, [history]);

  // Best-move arrow & post-game hint arrow are strictly post-game only (never during live play)
  const boardHintArrow = useMemo(() => {
    if (!isFinished) return null;
    if (
      showingBestArrowForMove &&
      activeMoveEntry?.bestMoveFrom &&
      activeMoveEntry?.bestMoveTo
    ) {
      return {
        from: activeMoveEntry.bestMoveFrom,
        to: activeMoveEntry.bestMoveTo,
      };
    }
    if (
      reviewHintData &&
      reviewHintLevel >= 2 &&
      (showingHintBeforePosition || reviewHintFen === displayedFen)
    ) {
      return { from: reviewHintData.bestMoveFrom, to: reviewHintData.bestMoveTo };
    }
    return null;
  }, [
    activeMoveEntry,
    displayedFen,
    isFinished,
    reviewHintData,
    reviewHintFen,
    reviewHintLevel,
    showingBestArrowForMove,
    showingHintBeforePosition,
  ]);

  // Handle a player executing a legal move on the wooden board
  const handleMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      if (gameOver || reviewPly !== null) return false;
      const chess = chessRef.current;
      const fenBefore = chess.fen();
      const movingColor = chess.turn();
      const moverName = movingColor === 'w' ? config.whiteName : config.blackName;

      let moveObj;
      try {
        moveObj = chess.move({ from, to, promotion: promotion ?? 'q' });
      } catch {
        return false;
      }
      if (!moveObj) return false;

      // Apply clock increment to the player who just completed their move
      if (!isUnlimited && timeControl.incrementSeconds > 0) {
        if (movingColor === 'w') {
          setWhiteSeconds((prev) => prev + timeControl.incrementSeconds);
        } else {
          setBlackSeconds((prev) => prev + timeControl.incrementSeconds);
        }
      }

      const newFen = chess.fen();
      const ply = historyRef.current.length + 1;

      // Record factual move notation immediately without running live engine analysis (Fair Play)
      const recordedMove: EvaluatedMove = {
        ply,
        moveNumber: Math.ceil(ply / 2),
        color: movingColor,
        playerName: moverName,
        san: moveObj.san,
        from: moveObj.from,
        to: moveObj.to,
        fenBefore,
        fenAfter: newFen,
        evalBeforeCp: 0,
        evalAfterCp: 0,
        cpLoss: 0,
        quality: 'GOOD',
        explanation: buildNeutralLiveMoveExplanation(
          fenBefore,
          moveObj.from,
          moveObj.to,
          moveObj.promotion
        ),
      };

      applyHistoryUpdate((prev) => [...prev, recordedMove]);
      setFen(newFen);
      setDrawOfferBy(null);
      clearReviewHint();

      // Trigger smooth capture vanish animation on the exact captured square (including en passant!)
      if (moveObj.captured) {
        const isEnPassant = moveObj.flags.includes('e');
        const capSquare = isEnPassant
          ? `${moveObj.to[0]}${moveObj.from[1]}`
          : moveObj.to;
        const capColor: 'w' | 'b' = movingColor === 'w' ? 'b' : 'w';
        captureSeqRef.current += 1;
        setLastCapture({
          square: capSquare,
          type: moveObj.captured,
          color: capColor,
          key: captureSeqRef.current,
        });
      }

      if (chess.isCheckmate() || chess.isCheck()) {
        soundFx.check(prefs.soundEnabled);
      } else if (moveObj.captured) {
        soundFx.capture(prefs.soundEnabled);
      } else {
        soundFx.move(prefs.soundEnabled);
      }

      if (config.autoFlip && !chess.isGameOver()) {
        setFlipped(chess.turn() === 'b');
      }

      const resolved = resolveChessGameOver(chess, config.whiteName, config.blackName);
      if (resolved) {
        finishMatch(resolved);
      }

      return true;
    },
    [
      applyHistoryUpdate,
      clearReviewHint,
      config.autoFlip,
      config.blackName,
      config.whiteName,
      finishMatch,
      gameOver,
      isUnlimited,
      prefs.soundEnabled,
      reviewPly,
      timeControl.incrementSeconds,
    ]
  );

  // Post-game progressive hint for whichever review position is inspected (never runs during live match)
  const handleRequestReviewHint = useCallback(async () => {
    if (!isFinished) return;

    const targetFen = activeMoveEntry ? activeMoveEntry.fenBefore : displayedFen;
    const targetPly = activeMoveEntry ? Math.max(0, activeMoveEntry.ply - 1) : 0;

    if (reviewHintData && reviewHintFen === targetFen) {
      setReviewHintLevel((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : 3));
      return;
    }

    setShowBestMoveArrow(false);
    setReviewHintLevel(1);
    setReviewHintError(null);
    setReviewHintLoading(true);
    const sessionAtRequest = sessionIdRef.current;
    const controller = registerController();

    try {
      const res = await generateProgressiveHintsWithStockfish(
        targetFen,
        targetPly,
        controller.signal
      );
      releaseController(controller);
      if (sessionIdRef.current !== sessionAtRequest) return;
      if (!res) {
        setReviewHintError('No legal moves available from this position.');
      } else {
        setReviewHintData(res);
        setReviewHintFen(targetFen);
      }
    } catch {
      releaseController(controller);
      if (sessionIdRef.current !== sessionAtRequest) return;
      setReviewHintError('Stockfish hint engine is busy — try again in a moment.');
    } finally {
      if (sessionIdRef.current === sessionAtRequest) {
        setReviewHintLoading(false);
      }
    }
  }, [
    activeMoveEntry,
    displayedFen,
    isFinished,
    registerController,
    releaseController,
    reviewHintData,
    reviewHintFen,
  ]);

  // Casual Undo (local mode only when enabled)
  const handleUndo = useCallback(() => {
    if (!config.undoEnabled || gameOver || historyRef.current.length === 0) return;
    const undone = chessRef.current.undo();
    if (!undone) return;

    applyHistoryUpdate((prev) => prev.slice(0, -1));
    setFen(chessRef.current.fen());
    setReviewPly(null);
    setDrawOfferBy(null);
    setLastCapture(null);
    clearReviewHint();
    if (config.autoFlip) {
      setFlipped(chessRef.current.turn() === 'b');
    }
    soundFx.move(prefs.soundEnabled);
  }, [applyHistoryUpdate, clearReviewHint, config.autoFlip, config.undoEnabled, gameOver, prefs.soundEnabled]);

  const handleRestart = useCallback(() => {
    cancelPendingEngineWork();
    autoAnalyzeTriggeredRef.current = false;
    chessRef.current = new Chess();
    setFen(chessRef.current.fen());
    historyRef.current = [];
    setHistory([]);
    setReviewPly(null);
    setIsAutoPlaying(false);
    setShowBestMoveArrow(false);
    setAnalyzingAll(false);
    setAnalyzeProgress(null);
    setWhiteSeconds(timeControl.baseSeconds);
    setBlackSeconds(timeControl.baseSeconds);
    setElapsedSeconds(0);
    setGameOver(null);
    setEndOverlayOpen(false);
    setDrawOfferBy(null);
    setFlipped(false);
    setLastCapture(null);
    clearReviewHint();
    setConfirmRestart(false);
    stockfishService.newGame().catch(() => {});
  }, [cancelPendingEngineWork, clearReviewHint, timeControl.baseSeconds]);

  const analyzedMoveCount = useMemo(
    () => history.filter((m) => isMoveAnalyzed(m)).length,
    [history]
  );

  const handleAnalyzeAllMoves = useCallback(async () => {
    if (!gameOver || analyzingAll || historyRef.current.length === 0) return;
    const missing = historyRef.current.filter((m) => !isMoveAnalyzed(m));
    if (missing.length === 0) return;

    setAnalyzingAll(true);
    setAnalyzeProgress({ current: 0, total: missing.length });
    const sessionAtStart = sessionIdRef.current;
    const controller = registerController();

    try {
      const snapshot = [...historyRef.current];
      for (let i = 0; i < missing.length; i++) {
        if (controller.signal.aborted || sessionIdRef.current !== sessionAtStart) break;
        const m = missing[i];
        setAnalyzeProgress({ current: i + 1, total: missing.length });

        const chess = new Chess(m.fenBefore);
        let moveObj = null;
        try {
          moveObj = chess.move(m.san);
        } catch {
          moveObj = null;
        }
        if (!moveObj) continue;

        const sanHistory = snapshot.slice(0, m.ply).map((item) => item.san);
        const evaluated = await evaluatePlayedMoveWithStockfish(
          m.fenBefore,
          moveObj,
          sanHistory,
          m.ply,
          m.playerName,
          { signal: controller.signal }
        );
        if (evaluated && sessionIdRef.current === sessionAtStart) {
          applyHistoryUpdate((prev) =>
            prev.map((entry) => (entry.ply === m.ply ? evaluated : entry))
          );
        }
      }
    } catch {
      // Softly end batch analysis on interrupt
    } finally {
      releaseController(controller);
      if (sessionIdRef.current === sessionAtStart) {
        setAnalyzingAll(false);
        setAnalyzeProgress(null);
      }
    }
  }, [analyzingAll, applyHistoryUpdate, gameOver, registerController, releaseController]);

  // Automatically start Post-Game Stockfish Review once match ends
  useEffect(() => {
    if (!isFinished || history.length === 0) return;
    if (autoAnalyzeTriggeredRef.current) return;
    autoAnalyzeTriggeredRef.current = true;
    handleAnalyzeAllMoves();
  }, [handleAnalyzeAllMoves, history.length, isFinished]);

  // Clear post-game hint if user navigates to a different board position
  useEffect(() => {
    clearReviewHint();
  }, [clearReviewHint, effectiveReviewPly]);

  const handleCopyReviewText = useCallback(
    async (kind: 'pgn' | 'fen') => {
      const value =
        kind === 'pgn'
          ? buildMatchPgn(history, {
              whiteName: config.whiteName,
              blackName: config.blackName,
              eventName: 'MindMoves Local Two Player Match',
              winner: gameOver?.winner,
            })
          : displayedFen;
      try {
        await navigator.clipboard.writeText(value);
        setCopiedReviewKind(kind);
        window.setTimeout(() => setCopiedReviewKind(null), 2000);
      } catch {
        // Fallback: no alert
      }
    },
    [config.blackName, config.whiteName, displayedFen, gameOver?.winner, history]
  );

  const handleResignConfirm = useCallback(() => {
    const resigningColor = currentTurn;
    const winner: 'w' | 'b' = resigningColor === 'w' ? 'b' : 'w';
    const winnerName = winner === 'w' ? config.whiteName : config.blackName;
    const resigningName = resigningColor === 'w' ? config.whiteName : config.blackName;
    setConfirmResign(false);
    finishMatch({
      winner,
      title: `${winnerName} Wins!`,
      reason: `${resigningName} Resigned`,
    });
  }, [config.blackName, config.whiteName, currentTurn, finishMatch]);

  const handleOfferDraw = useCallback(() => {
    if (gameOver || history.length === 0) return;
    setDrawOfferBy(currentTurn);
  }, [currentTurn, gameOver, history.length]);

  const handleAcceptDraw = useCallback(() => {
    finishMatch({
      winner: 'draw',
      title: 'Draw',
      reason: 'Draw by Agreement',
    });
  }, [finishMatch]);

  // Render a single Player Information Panel
  const renderPlayerPanel = (color: 'w' | 'b') => {
    const isWhite = color === 'w';
    const name = isWhite ? config.whiteName : config.blackName;
    const avatar = isWhite ? config.whiteAvatar : config.blackAvatar;
    const seconds = isWhite ? whiteSeconds : blackSeconds;
    const isActive = !gameOver && reviewPly === null && currentTurn === color;
    const lowTime = !isUnlimited && seconds <= 30 && seconds > 0;
    const expired = !isUnlimited && seconds === 0;
    const capturedList = isWhite
      ? capturedSummary.capturedByWhite
      : capturedSummary.capturedByBlack;
    const adv = isWhite
      ? Math.max(0, capturedSummary.materialDelta)
      : Math.max(0, -capturedSummary.materialDelta);

    return (
      <div
        className={`rounded-2xl px-3 py-2.5 border transition-all ${
          isActive
            ? 'bg-[#171B46] border-cyan-400/70 shadow-[0_0_20px_rgba(34,211,238,0.22)]'
            : 'bg-[#111536]/90 border-indigo-400/20'
        }`}
      >
        <div className="flex items-center justify-between gap-2.5">
          {/* Avatar + Name + Captured Pieces */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="relative shrink-0">
              <img
                src={avatar}
                alt={name}
                className={`w-10 h-10 rounded-full object-cover object-top border-2 ${
                  isActive ? 'border-cyan-300' : 'border-indigo-400/35'
                }`}
              />
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#111536] ${
                  isWhite ? 'bg-[#F5E3C2]' : 'bg-[#4A2A15]'
                }`}
                title={isWhite ? 'White Pieces' : 'Black Pieces'}
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-sm font-bold text-white truncate">{name}</p>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-300 shrink-0">
                  {isWhite ? 'White' : 'Black'}
                </span>
                {isActive && (
                  <span className="inline-block w-2 h-2 rounded-full bg-cyan-300 animate-pulse shrink-0" />
                )}
              </div>

              {/* Captured pieces strip */}
              <div className="flex items-center gap-0.5 mt-0.5 min-h-[18px] flex-wrap">
                {capturedList.length === 0 ? (
                  <span className="text-[10px] text-slate-400">No captures yet</span>
                ) : (
                  <>
                    {capturedList.slice(0, 12).map((p, idx) => (
                      <div key={`${color}-cap-${p}-${idx}`} className="w-4 h-4 -mr-1">
                        <WoodenChessPiece type={p} color={isWhite ? 'b' : 'w'} variant="icon" />
                      </div>
                    ))}
                    {capturedList.length > 12 && (
                      <span className="text-[10px] text-slate-300 ml-1">
                        +{capturedList.length - 12}
                      </span>
                    )}
                    {adv > 0 && (
                      <span className="ml-2 text-[10px] font-bold text-amber-300">
                        +{adv}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Chess Clock */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`min-w-[68px] h-9 px-2.5 rounded-xl border flex items-center justify-center font-mono text-sm font-bold tabular-nums ${
                expired
                  ? 'bg-rose-600/30 border-rose-400 text-rose-200'
                  : lowTime && isActive
                    ? 'bg-rose-500/20 border-rose-400/70 text-rose-200 animate-pulse'
                    : isActive
                      ? 'bg-[#0C102B] border-cyan-400/60 text-cyan-200'
                      : 'bg-[#0C102B]/80 border-indigo-400/20 text-slate-300'
              }`}
            >
              {formatChessClock(seconds, isUnlimited)}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const topColor: 'w' | 'b' = flipped ? 'w' : 'b';
  const bottomColor: 'w' | 'b' = flipped ? 'b' : 'w';
  const activeTurnName = currentTurn === 'w' ? config.whiteName : config.blackName;
  const offererName = drawOfferBy === 'w' ? config.whiteName : config.blackName;
  const responderName = drawOfferBy === 'w' ? config.blackName : config.whiteName;

  return (
    <div className="px-3 sm:px-4 pt-2 sm:pt-3 pb-8 max-w-2xl md:max-w-3xl mx-auto lg:max-w-[1160px] xl:max-w-[1440px] 2xl:max-w-[1540px]">
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
        <button
          type="button"
          onClick={() => navigate('/chess/two-player')}
          aria-label="Back to Two Player setup"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="text-center min-w-0">
          <h1 className="text-base sm:text-lg font-bold text-white leading-tight truncate">
            Two Player Chess
          </h1>
          <p className="text-[11px] font-semibold text-cyan-300 truncate">
            {gameOver
              ? `${gameOver.title} · ${gameOver.reason}`
              : reviewPly !== null
                ? `Viewing Move ${Math.ceil(reviewPly / 2)}${
                    activeMoveEntry?.color === 'b' ? '…' : '.'
                  } ${activeMoveEntry?.san ?? ''}`
                : `${activeTurnName}'s Turn (${currentTurn === 'w' ? 'White' : 'Black'})`}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-label="Flip board"
            title="Flip board"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <FlipVertical2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Responsive Layout: Board Stack + Persistent Commentary Side Column on Desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,730px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,840px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,910px)_minmax(0,1fr)] gap-4 xl:gap-5 items-start">
        {/* Left / Primary Column: Player Panels + Wooden Board + Hint Card + Controls */}
        <div className="space-y-2 sm:space-y-2.5">
          {renderPlayerPanel(topColor)}

          {/* Review Banner when inspecting historical moves during live play */}
          {!isFinished && reviewPly !== null && (
            <div className="rounded-xl px-3 py-2 bg-amber-500/15 border border-amber-400/45 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Eye className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="text-xs font-semibold text-amber-100 truncate">
                  {reviewPly === 0
                    ? 'Inspecting Starting Position'
                    : `Inspecting move ${Math.ceil(reviewPly / 2)}${
                        activeMoveEntry?.color === 'b' ? '…' : '.'
                      } ${activeMoveEntry?.san ?? ''}`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReviewPly(null)}
                className="px-2.5 py-1 rounded-lg bg-amber-400/25 hover:bg-amber-400/40 text-amber-100 text-[11px] font-bold cursor-pointer shrink-0"
              >
                Return to Live
              </button>
            </div>
          )}

          {/* Futuristic 3D Chessboard (matches the approved 3D Arena board) */}
          <Wooden3DChessboard
            fen={displayedFen}
            flipped={flipped}
            interactive={!gameOver && reviewPly === null}
            showLegalMoves={prefs.showLegalMoves}
            lastMove={displayedLastMove}
            hintMove={boardHintArrow}
            enable3D={perspectiveMode !== 'flat'}
            cameraYaw={cameraYaw}
            perspectiveTilt={perspectiveTilt}
            reducedMotion={reducedMotion}
            theme="futuristic"
            onMove={handleMove}
          />

          {/* Compact 3D Camera & Perspective Toolbar (visual only — never alters moves) */}
          <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-2xl bg-[#101433]/90 border border-indigo-400/25">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCameraYaw((y) => Math.max(-45, y - 15))}
                disabled={perspectiveMode === 'flat' || cameraYaw <= -45}
                aria-label="Rotate board left"
                title="Rotate camera left"
                className="h-8 w-8 rounded-xl bg-white/5 hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCameraYaw((y) => Math.min(45, y + 15))}
                disabled={perspectiveMode === 'flat' || cameraYaw >= 45}
                aria-label="Rotate board right"
                title="Rotate camera right"
                className="h-8 w-8 rounded-xl bg-white/5 hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center text-slate-200 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCameraYaw(0);
                  setPerspectiveMode('arena');
                }}
                aria-label="Reset camera angle"
                title="Reset camera angle"
                className="h-8 px-2 rounded-xl bg-white/5 hover:bg-white/15 flex items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 text-cyan-300" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              {(['flat', 'arena', 'dramatic'] as const).map((modeKey) => {
                const active = perspectiveMode === modeKey;
                const label = modeKey === 'flat' ? '2D' : modeKey === 'arena' ? '3D' : 'Deep';
                return (
                  <button
                    key={modeKey}
                    type="button"
                    onClick={() => {
                      setPerspectiveMode(modeKey);
                      if (modeKey === 'flat') setCameraYaw(0);
                    }}
                    title={
                      modeKey === 'flat'
                        ? 'Flat overhead view'
                        : modeKey === 'arena'
                          ? 'Floating 3D arena angle'
                          : 'Dramatic deep 3D angle'
                    }
                    className={`h-8 px-2 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                      active
                        ? 'bg-cyan-500/25 border border-cyan-400/60 text-cyan-200'
                        : 'bg-white/5 border border-transparent text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {modeKey === 'arena' && <Box className="w-3 h-3" />}
                    {label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setReducedMotion((r) => !r)}
                aria-label={reducedMotion ? 'Enable floating motion' : 'Reduce motion'}
                title={reducedMotion ? 'Enable floating animation' : 'Reduce motion'}
                className={`h-8 px-2 rounded-xl border flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                  reducedMotion
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-white/5 border-transparent text-slate-300 hover:bg-white/10'
                }`}
              >
                <Wind className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{reducedMotion ? 'Still' : 'Float'}</span>
              </button>
            </div>
          </div>

          {renderPlayerPanel(bottomColor)}

          {/* Inline Draw Offer Banner */}
          {drawOfferBy && !gameOver && (
            <div className="mm-card rounded-2xl p-3 border border-amber-400/50 flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <Handshake className="w-4 h-4 text-amber-300 shrink-0" />
                <p className="text-xs sm:text-sm font-semibold text-white">
                  {offererName} offers a draw — {responderName}, accept?
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleAcceptDraw}
                  className="h-8 px-3 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/60 text-emerald-200 text-xs font-bold cursor-pointer"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => setDrawOfferBy(null)}
                  className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {isFinished ? (
            <>
              <MatchReviewTransport
                totalPlies={history.length}
                currentPly={effectiveReviewPly ?? history.length}
                activeMove={activeMoveEntry}
                isAutoPlaying={isAutoPlaying}
                showBestMoveArrow={showBestMoveArrow}
                postGameHint={{
                  data: reviewHintData,
                  level: reviewHintLevel,
                  loading: reviewHintLoading,
                  error: reviewHintError,
                }}
                onSelectPly={(ply) => {
                  setIsAutoPlaying(false);
                  setShowBestMoveArrow(false);
                  setReviewPly(ply);
                }}
                onToggleAutoPlay={() => {
                  setShowBestMoveArrow(false);
                  setIsAutoPlaying((playing) => {
                    if (!playing && (effectiveReviewPly ?? history.length) >= history.length) {
                      setReviewPly(0);
                    }
                    return !playing;
                  });
                }}
                onToggleBestMoveArrow={() => setShowBestMoveArrow((prev) => !prev)}
                onRequestReviewHint={handleRequestReviewHint}
                onSetReviewHintLevel={setReviewHintLevel}
                onClearReviewHint={clearReviewHint}
              />

              <PostGameActionRow
                analyzingAll={analyzingAll}
                analyzeProgress={analyzeProgress}
                allAnalyzed={history.length > 0 && analyzedMoveCount >= history.length}
                hasMoves={history.length > 0}
                copiedKind={copiedReviewKind}
                newMatchLabel="Play Again"
                onAnalyzeAll={handleAnalyzeAllMoves}
                onCopyPgn={() => handleCopyReviewText('pgn')}
                onCopyFen={() => handleCopyReviewText('fen')}
                onFlip={() => setFlipped((f) => !f)}
                onOpenSummary={() => setEndOverlayOpen(true)}
                onNewMatch={handleRestart}
              />
            </>
          ) : (
            /* Live Game Controls Row */
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              <button
                type="button"
                disabled={!config.undoEnabled || history.length === 0 || Boolean(gameOver)}
                onClick={handleUndo}
                title={
                  config.undoEnabled ? 'Undo last move' : 'Undo is disabled for this match'
                }
                className="h-11 rounded-xl bg-[#14183B] hover:bg-[#1C2252] disabled:opacity-40 disabled:cursor-not-allowed border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <Undo2 className="w-4 h-4" />
                Undo
              </button>
              <button
                type="button"
                disabled={history.length === 0 || Boolean(gameOver)}
                onClick={handleOfferDraw}
                className="h-11 rounded-xl bg-[#14183B] hover:bg-[#1C2252] disabled:opacity-40 disabled:cursor-not-allowed border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <Handshake className="w-4 h-4" />
                Draw
              </button>
              <button
                type="button"
                disabled={Boolean(gameOver)}
                onClick={() => setConfirmResign(true)}
                className="h-11 rounded-xl bg-[#14183B] hover:bg-rose-900/40 disabled:opacity-40 disabled:cursor-not-allowed border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-rose-200 cursor-pointer"
              >
                <Flag className="w-4 h-4" />
                Resign
              </button>
              <button
                type="button"
                onClick={() => setConfirmRestart(true)}
                className="h-11 rounded-xl bg-[#14183B] hover:bg-[#1C2252] border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Restart
              </button>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="h-11 rounded-xl bg-[#14183B] hover:bg-[#1C2252] border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <FlipVertical2 className="w-4 h-4" />
                Flip
              </button>
            </div>
          )}
        </div>

        {/* Right / Secondary Column: Persistent Chronological Move Commentary */}
        <section className="mm-card rounded-3xl overflow-hidden flex flex-col">
          <button
            type="button"
            onClick={() => setCommentaryExpanded((e) => !e)}
            className="w-full px-4 py-3 flex items-center justify-between border-b border-indigo-400/20 cursor-pointer hover:bg-white/5"
          >
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-white">
                {isFinished ? 'Post-Game Move Analysis' : 'Match Move Log'}
              </h2>
              <span className="text-[11px] font-semibold text-slate-400">
                ({history.length} {history.length === 1 ? 'move' : 'moves'})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-300 font-mono">
                <Clock className="w-3 h-3" />
                {formatDuration(elapsedSeconds)}
              </span>
              {commentaryExpanded ? (
                <ChevronUp className="w-4 h-4 text-slate-300" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-300" />
              )}
            </div>
          </button>

          {commentaryExpanded && (
            <div className="p-3.5 space-y-3">
              {isFinished && history.length > 0 && (
                <PostGameAccuracyCard
                  moves={history}
                  whiteName={config.whiteName}
                  blackName={config.blackName}
                  analyzedCount={analyzedMoveCount}
                  analyzingAll={analyzingAll}
                  analyzeProgress={analyzeProgress}
                  onAnalyzeAll={handleAnalyzeAllMoves}
                  onJumpToPly={(ply) => {
                    setIsAutoPlaying(false);
                    setShowBestMoveArrow(false);
                    setReviewPly(ply);
                  }}
                />
              )}

              {/* Paired Chronological Table: Move | White | Black */}
              <div>
                <div className="grid grid-cols-[54px_1fr_1fr] gap-1 px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-indigo-400/15">
                  <span>Move</span>
                  <span className="truncate">{config.whiteName}</span>
                  <span className="truncate">{config.blackName}</span>
                </div>

                <div
                  ref={moveTableScrollRef}
                  className="max-h-44 overflow-y-auto mm-scrollbar divide-y divide-indigo-400/10"
                >
                  {moveRows.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-4">
                      Make the first move on the wooden board to start the match log.
                    </p>
                  ) : (
                    moveRows.map((row) => {
                      const whiteSelected =
                        effectiveReviewPly === row.white?.ply ||
                        (effectiveReviewPly === null &&
                          history[history.length - 1]?.ply === row.white?.ply);
                      const blackSelected =
                        effectiveReviewPly === row.black?.ply ||
                        (effectiveReviewPly === null &&
                          history[history.length - 1]?.ply === row.black?.ply);

                      return (
                        <div
                          key={row.moveNumber}
                          className="grid grid-cols-[54px_1fr_1fr] gap-1 items-center py-1 px-1"
                        >
                          <span className="text-xs font-mono text-slate-400 pl-1">
                            {row.moveNumber}.
                          </span>
                          {row.white ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsAutoPlaying(false);
                                setShowBestMoveArrow(false);
                                setReviewPly(row.white!.ply);
                              }}
                              className={`text-left px-2 py-1 rounded-lg text-xs font-bold font-mono cursor-pointer transition-colors ${
                                whiteSelected
                                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                                  : 'text-slate-100 hover:bg-white/10 border border-transparent'
                              }`}
                            >
                              {row.white.san}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-600 px-2">—</span>
                          )}
                          {row.black ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsAutoPlaying(false);
                                setShowBestMoveArrow(false);
                                setReviewPly(row.black!.ply);
                              }}
                              className={`text-left px-2 py-1 rounded-lg text-xs font-bold font-mono cursor-pointer transition-colors ${
                                blackSelected
                                  ? 'bg-violet-500/30 text-violet-100 border border-violet-400/55'
                                  : 'text-slate-100 hover:bg-white/10 border border-transparent'
                              }`}
                            >
                              {row.black.san}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-600 px-2">…</span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Persistent Move Feed: Neutral during live play, full Stockfish analysis after game ends */}
              <div className="pt-2 border-t border-indigo-400/15">
                {!isFinished && (
                  <div className="mb-2.5 rounded-xl bg-emerald-950/35 border border-emerald-400/30 px-3 py-2 flex items-center gap-2 text-[11px] text-emerald-100">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>
                      Fair Play: Engine analysis &amp; better-move hints unlock automatically in Post-Game Review.
                    </span>
                  </div>
                )}
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  {isFinished
                    ? 'Move-by-Move Analysis (Click any move to inspect)'
                    : 'Played Moves (Click any move to inspect position)'}
                </p>
                <div
                  ref={commentaryListScrollRef}
                  className="max-h-72 lg:max-h-[420px] overflow-y-auto mm-scrollbar space-y-2 pr-1"
                >
                  {history.length === 0 ? (
                    <div className="rounded-2xl bg-[#0D1230] border border-indigo-400/15 p-3 text-xs text-slate-400">
                      Every move played by {config.whiteName} and {config.blackName} stays
                      recorded here cleanly. Full engine review begins once the match finishes.
                    </div>
                  ) : (
                    history.map((m) => {
                      const isSelected =
                        effectiveReviewPly === m.ply ||
                        (effectiveReviewPly === null &&
                          history[history.length - 1]?.ply === m.ply);
                      const analyzed = isFinished && isMoveAnalyzed(m);
                      const showBetterLine = Boolean(
                        isFinished &&
                          analyzed &&
                          m.bestMoveSan &&
                          m.betterMoveReason &&
                          m.quality !== 'BEST' &&
                          m.quality !== 'BOOK' &&
                          (m.quality === 'INACCURACY' ||
                            m.quality === 'MISTAKE' ||
                            m.quality === 'BLUNDER' ||
                            m.cpLoss >= 25)
                      );

                      return (
                        <button
                          key={`card-${m.ply}`}
                          type="button"
                          onClick={() => {
                            setIsAutoPlaying(false);
                            setShowBestMoveArrow(false);
                            setReviewPly(m.ply);
                          }}
                          className={`w-full text-left rounded-2xl p-2.5 border cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-[#1A1F50] border-cyan-400/60 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                              : 'bg-[#0E1333] border-indigo-400/20 hover:border-indigo-400/45'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-mono text-slate-400 shrink-0">
                                {m.moveNumber}
                                {m.color === 'w' ? '.' : '…'}
                              </span>
                              <span className="text-xs font-bold text-white truncate">
                                {m.playerName}:
                              </span>
                              <span className="text-xs font-bold font-mono text-cyan-300 shrink-0">
                                {m.san}
                              </span>
                              {isFinished && analyzed && (
                                <span className="text-[11px] font-mono text-slate-300 shrink-0 tabular-nums">
                                  {formatEvalDisplay(m.evalAfterCp, m.mateAfter)}
                                </span>
                              )}
                            </div>
                            {isFinished &&
                              (analyzed ? (
                                <EvaluationBadge quality={m.quality} compact />
                              ) : (
                                <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin shrink-0" />
                              ))}
                          </div>
                          <p className="text-xs text-slate-300 mt-1 leading-snug">
                            {m.explanation}
                          </p>
                          {showBetterLine && (
                            <p className="text-[11px] text-cyan-200 mt-1.5 leading-snug flex items-start gap-1">
                              <Sparkles className="w-3 h-3 text-cyan-300 shrink-0 mt-0.5" />
                              <span>
                                Stronger was <strong className="font-mono">{m.bestMoveSan}</strong>:{' '}
                                {m.betterMoveReason}
                              </span>
                            </p>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* End Game Summary Overlay */}
      {gameOver && endOverlayOpen && (
        <div className="fixed inset-0 z-50 bg-[#050816]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md mm-card rounded-3xl p-5 border border-indigo-400/40 shadow-[0_24px_60px_rgba(0,0,0,0.8)] max-h-[90vh] overflow-y-auto mm-scrollbar">
            <div className="flex flex-col items-center text-center mb-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center mb-2.5">
                <Trophy className="w-7 h-7 text-amber-300" />
              </div>
              <h2 className="text-2xl font-extrabold text-white tracking-tight">
                {gameOver.title}
              </h2>
              <p className="text-sm font-semibold text-cyan-300 mt-0.5">
                {gameOver.reason}
              </p>
            </div>

            {/* Stats Row */}
            <div className="grid grid-cols-2 gap-2.5 mb-3">
              <div className="rounded-2xl bg-[#0D1230] border border-indigo-400/20 p-3 text-center">
                <p className="text-[11px] text-slate-400 font-semibold">Game Duration</p>
                <p className="text-base font-bold text-white font-mono mt-0.5">
                  {formatDuration(elapsedSeconds)}
                </p>
              </div>
              <div className="rounded-2xl bg-[#0D1230] border border-indigo-400/20 p-3 text-center">
                <p className="text-[11px] text-slate-400 font-semibold">Total Moves</p>
                <p className="text-base font-bold text-white font-mono mt-0.5">
                  {Math.ceil(history.length / 2)} ({history.length} plies)
                </p>
              </div>
            </div>

            {history.length > 0 && (() => {
              const whiteStats = computePlayerQualitySummary(history, 'w');
              const blackStats = computePlayerQualitySummary(history, 'b');
              const ready = analyzedMoveCount >= history.length;
              return (
                <div className="rounded-2xl bg-[#0D1230] border border-cyan-400/25 p-3 mb-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-cyan-300">Post-Game Move Analysis</span>
                    {analyzingAll || !ready ? (
                      <span className="inline-flex items-center gap-1 text-slate-300 tabular-nums">
                        <Loader2 className="w-3 h-3 animate-spin text-cyan-300" />
                        {analyzeProgress
                          ? `${analyzeProgress.current}/${analyzeProgress.total}`
                          : 'Starting…'}
                      </span>
                    ) : (
                      <span className="text-emerald-300 font-semibold">Complete</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-[#131942] border border-cyan-400/20 p-2.5 text-center">
                      <p className="text-[11px] text-slate-300 truncate">{config.whiteName}</p>
                      <p className="text-base font-extrabold text-cyan-200 font-mono tabular-nums mt-0.5">
                        {ready ? `${whiteStats.accuracy}%` : '…'}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                        {whiteStats.strong} Strong · {whiteStats.inaccuracies} Inacc ·{' '}
                        {whiteStats.mistakes + whiteStats.blunders} Errors
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#131942] border border-violet-400/20 p-2.5 text-center">
                      <p className="text-[11px] text-slate-300 truncate">{config.blackName}</p>
                      <p className="text-base font-extrabold text-violet-200 font-mono tabular-nums mt-0.5">
                        {ready ? `${blackStats.accuracy}%` : '…'}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                        {blackStats.strong} Strong · {blackStats.inaccuracies} Inacc ·{' '}
                        {blackStats.mistakes + blackStats.blunders} Errors
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Captured Pieces Summary */}
            <div className="rounded-2xl bg-[#0D1230] border border-indigo-400/20 p-3 mb-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200 truncate">
                  {config.whiteName} captured:
                </span>
                <div className="flex items-center gap-0.5 flex-wrap justify-end">
                  {capturedSummary.capturedByWhite.length === 0 ? (
                    <span className="text-[11px] text-slate-500">None</span>
                  ) : (
                    capturedSummary.capturedByWhite.map((p, idx) => (
                      <div key={`end-w-${p}-${idx}`} className="w-4 h-4">
                        <WoodenChessPiece type={p} color="b" variant="icon" />
                      </div>
                    ))
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200 truncate">
                  {config.blackName} captured:
                </span>
                <div className="flex items-center gap-0.5 flex-wrap justify-end">
                  {capturedSummary.capturedByBlack.length === 0 ? (
                    <span className="text-[11px] text-slate-500">None</span>
                  ) : (
                    capturedSummary.capturedByBlack.map((p, idx) => (
                      <div key={`end-b-${p}-${idx}`} className="w-4 h-4">
                        <WoodenChessPiece type={p} color="w" variant="icon" />
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Move History Preview */}
            {moveRows.length > 0 && (
              <div className="rounded-2xl bg-[#0D1230] border border-indigo-400/20 p-3 mb-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Move History
                </p>
                <div className="max-h-28 overflow-y-auto mm-scrollbar text-xs font-mono text-slate-200 leading-relaxed">
                  {moveRows.map((r) => (
                    <span key={`sum-${r.moveNumber}`} className="inline-block mr-3">
                      <span className="text-slate-400">{r.moveNumber}.</span>{' '}
                      {r.white?.san ?? '…'} {r.black?.san ?? ''}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="space-y-2">
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setEndOverlayOpen(false);
                    setIsAutoPlaying(false);
                    setShowBestMoveArrow(false);
                    const firstIssue = history.find(
                      (m) =>
                        m.quality === 'BLUNDER' ||
                        m.quality === 'MISTAKE' ||
                        m.quality === 'INACCURACY'
                    );
                    setReviewPly(firstIssue ? firstIssue.ply : history[0].ply);
                  }}
                  className="w-full h-11 rounded-2xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  Review Game &amp; Move Analysis
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleRestart}
                  className="h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-white" />
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/chess')}
                  className="h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-indigo-400/25 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Chess Academy
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmRestart}
        title="Restart Match?"
        message="This will clear the current move history, reset both clocks, and start a fresh two-player game."
        confirmLabel="Restart"
        destructive
        onConfirm={handleRestart}
        onCancel={() => setConfirmRestart(false)}
      />

      <ConfirmDialog
        open={confirmResign}
        title={`Resign for ${activeTurnName}?`}
        message={`${activeTurnName} (${currentTurn === 'w' ? 'White' : 'Black'}) will forfeit this game and ${
          currentTurn === 'w' ? config.blackName : config.whiteName
        } will win.`}
        confirmLabel="Resign"
        destructive
        onConfirm={handleResignConfirm}
        onCancel={() => setConfirmResign(false)}
      />
    </div>
  );
};
