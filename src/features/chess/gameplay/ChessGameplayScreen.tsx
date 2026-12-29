import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  ChevronLeft,
  Settings,
  Lightbulb,
  Undo2,
  RotateCcw,
  Flag,
  ChevronDown,
  ChevronUp,
  FlipVertical2,
  Pause,
  Play,
  X,
  Loader2,
} from 'lucide-react';
import { OPPONENT_CHARACTERS } from '@/src/services/chess_engine/data';
import {
  computeAccuracyFromMoves,
  evaluatePlayedMoveWithStockfish,
  formatEvalDisplay,
  generateProgressiveHintsWithStockfish,
  pickOpponentMoveWithStockfish,
} from '@/src/services/chess_engine/engine';
import { stockfishService } from '@/src/services/chess_engine/stockfishService';
import { Chessboard } from '@/src/features/chess/board/Chessboard';
import { EvaluationBadge } from '@/src/features/chess/evaluation/EvaluationBadge';
import { HintModal } from '@/src/features/chess/hints/HintModal';
import { ConfirmDialog } from '@/src/components/dialogs/ConfirmDialog';
import { useAppStore } from '@/src/store/useAppStore';
import { soundFx } from '@/src/services/audio/soundFx';
import type { ChessGameRecord, EvaluatedMove, HintLevels, MoveQuality } from '@/src/types';

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const ChessGameplayScreen: React.FC = () => {
  const { opponentId } = useParams<{ opponentId: string }>();
  const navigate = useNavigate();

  const opponent = useMemo(
    () => OPPONENT_CHARACTERS.find((c) => c.id === opponentId) ?? OPPONENT_CHARACTERS[0],
    [opponentId]
  );

  const prefs = useAppStore((s) => s.preferences);
  const profile = useAppStore((s) => s.profile);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const recordChessGame = useAppStore((s) => s.recordChessGame);

  const chessRef = useRef<Chess>(new Chess());
  const [fen, setFen] = useState(chessRef.current.fen());
  const [history, setHistory] = useState<EvaluatedMove[]>([]);
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [flipped, setFlipped] = useState(prefs.boardFlipped);
  const [commentaryExpanded, setCommentaryExpanded] = useState(true);
  const [gameFinished, setGameFinished] = useState(false);

  const baseSeconds = prefs.defaultTimeControlMin * 60;
  const [whiteSeconds, setWhiteSeconds] = useState(baseSeconds);
  const [blackSeconds, setBlackSeconds] = useState(baseSeconds);

  // Hints
  const [hintOpen, setHintOpen] = useState(false);
  const [hintData, setHintData] = useState<HintLevels | null>(null);
  const [hintLevel, setHintLevel] = useState<1 | 2 | 3>(1);
  const [isHintLoading, setIsHintLoading] = useState(false);
  const [activeHintHighlight, setActiveHintHighlight] = useState<{ from: string; to: string } | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);

  // Confirmations
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);

  const thinkTimerRef = useRef<number | null>(null);
  const sessionIdRef = useRef(0);
  const abortControllersRef = useRef<Set<AbortController>>(new Set());
  const historyRef = useRef<EvaluatedMove[]>([]);
  const moveTableScrollRef = useRef<HTMLDivElement | null>(null);
  const commentaryListScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  // Helper that atomically updates both historyRef and React state so async evaluations are never overwritten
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
    if (thinkTimerRef.current) {
      window.clearTimeout(thinkTimerRef.current);
      thinkTimerRef.current = null;
    }
    for (const controller of abortControllersRef.current) {
      controller.abort();
    }
    abortControllersRef.current.clear();
    stockfishService.stop();
  }, []);

  // Pre-warm Stockfish WASM worker on screen entry; cancel searches cleanly on unmount
  useEffect(() => {
    let active = true;
    stockfishService
      .init()
      .then(() => {
        if (active) {
          setEngineError(null);
          stockfishService.newGame().catch(() => {});
        }
      })
      .catch((err) => {
        if (active) {
          setEngineError(
            err instanceof Error ? err.message : 'Stockfish engine failed to load.'
          );
        }
      });
    return () => {
      active = false;
      cancelPendingEngineWork();
    };
  }, [cancelPendingEngineWork]);

  const finalizeGame = useCallback(
    (movesList: EvaluatedMove[], result: 'win' | 'loss' | 'draw', reason: string) => {
      if (gameFinished) return;
      setGameFinished(true);
      setIsThinking(false);
      if (thinkTimerRef.current) window.clearTimeout(thinkTimerRef.current);

      if (result === 'win') soundFx.victory(prefs.soundEnabled);
      else if (result === 'loss') soundFx.defeat(prefs.soundEnabled);

      const counts: Record<MoveQuality, number> = {
        BEST: 0,
        EXCELLENT: 0,
        GOOD: 0,
        BOOK: 0,
        INACCURACY: 0,
        MISTAKE: 0,
        BLUNDER: 0,
      };
      for (const m of movesList) {
        if (m.color === 'w') counts[m.quality]++;
      }

      const accuracy = computeAccuracyFromMoves(movesList, 'w');
      const missedOpportunities = movesList.filter(
        (m) => m.color === 'w' && (m.quality === 'MISTAKE' || m.quality === 'BLUNDER')
      ).length;

      const keyTakeaways: string[] = [];
      const improvements: string[] = [];

      if (result === 'win') {
        keyTakeaways.push(`Victory against ${opponent.name} (${opponent.difficulty})! ${reason}.`);
      } else if (result === 'loss') {
        keyTakeaways.push(`${opponent.name} won this round (${reason}). Review the key turning points.`);
      } else {
        keyTakeaways.push(`Solid draw against ${opponent.name} (${reason}).`);
      }

      if (counts.BEST + counts.EXCELLENT >= 4) {
        keyTakeaways.push(`You found ${counts.BEST} best moves and ${counts.EXCELLENT} excellent moves.`);
      }
      if (counts.BOOK > 0) {
        keyTakeaways.push(`Strong opening knowledge with ${counts.BOOK} recognized book moves.`);
      }
      if (counts.BLUNDER > 0) {
        improvements.push(`Double-check hanging pieces before moving — ${counts.BLUNDER} blunder(s) swung the evaluation.`);
      }
      if (counts.MISTAKE > 0) {
        improvements.push(`Review the ${counts.MISTAKE} mistake(s) in the move list to spot stronger alternatives.`);
      }
      if (improvements.length === 0) {
        improvements.push('Keep controlling the center, castling early, and looking for forcing tactics.');
      }

      const record: ChessGameRecord = {
        id: `game-${Date.now()}`,
        playedAt: new Date().toISOString(),
        opponentId: opponent.id,
        opponentName: opponent.name,
        playerColor: 'w',
        result,
        resultReason: reason,
        accuracy,
        counts,
        missedOpportunities,
        keyTakeaways,
        improvements,
        moves: movesList,
        pgn: chessRef.current.pgn(),
        engineName: stockfishService.getEngineName(),
        stockfishAnalyzed: false,
      };

      cancelPendingEngineWork();
      recordChessGame(record);
      window.setTimeout(() => {
        navigate('/chess/analysis');
      }, 650);
    },
    [cancelPendingEngineWork, gameFinished, navigate, opponent, prefs.soundEnabled, recordChessGame]
  );

  // Active game clock
  useEffect(() => {
    if (gameFinished || isPaused || history.length === 0) return;
    const id = window.setInterval(() => {
      const turn = chessRef.current.turn();
      if (turn === 'w') {
        setWhiteSeconds((prev) => {
          if (prev <= 1) {
            finalizeGame(historyRef.current, 'loss', 'Time expired');
            return 0;
          }
          return prev - 1;
        });
      } else {
        setBlackSeconds((prev) => {
          if (prev <= 1) {
            finalizeGame(historyRef.current, 'win', `${opponent.name} ran out of time`);
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [finalizeGame, gameFinished, history.length, isPaused, opponent.name]);

  useEffect(() => {
    return () => {
      if (thinkTimerRef.current) window.clearTimeout(thinkTimerRef.current);
    };
  }, []);

  const checkTerminalState = useCallback(
    (movesList: EvaluatedMove[]) => {
      const c = chessRef.current;
      if (c.isCheckmate()) {
        const winner = c.turn() === 'w' ? 'loss' : 'win';
        finalizeGame(movesList, winner, 'Checkmate');
        return true;
      }
      if (c.isStalemate()) {
        finalizeGame(movesList, 'draw', 'Stalemate');
        return true;
      }
      if (c.isThreefoldRepetition()) {
        finalizeGame(movesList, 'draw', 'Threefold repetition');
        return true;
      }
      if (c.isInsufficientMaterial()) {
        finalizeGame(movesList, 'draw', 'Insufficient material');
        return true;
      }
      if (c.isDraw()) {
        finalizeGame(movesList, 'draw', 'Draw by rule');
        return true;
      }
      return false;
    },
    [finalizeGame]
  );

  const scheduleComputerMove = useCallback(
    () => {
      const c = chessRef.current;
      if (c.isGameOver() || c.turn() !== 'b') return;
      setIsThinking(true);
      const mySession = sessionIdRef.current;
      const controller = registerController();

      const [minD, maxD] = opponent.thinkDelayMs;
      const startTime = Date.now();
      const fenBefore = c.fen();
      const sanHistoryBefore = historyRef.current.map((m) => m.san);

      pickOpponentMoveWithStockfish(fenBefore, opponent, controller.signal)
        .then((chosen) => {
          if (mySession !== sessionIdRef.current || controller.signal.aborted) {
            releaseController(controller);
            return;
          }
          if (!chosen) {
            releaseController(controller);
            setIsThinking(false);
            return;
          }

          const elapsed = Date.now() - startTime;
          const targetDelay = minD + Math.random() * (maxD - minD);
          const remaining = Math.max(0, targetDelay - elapsed);

          thinkTimerRef.current = window.setTimeout(() => {
            if (mySession !== sessionIdRef.current || controller.signal.aborted) {
              releaseController(controller);
              return;
            }
            const liveChess = chessRef.current;
            let applied;
            try {
              applied = liveChess.move({
                from: chosen.move.from,
                to: chosen.move.to,
                promotion: chosen.move.promotion,
              });
            } catch {
              applied = null;
            }
            if (!applied) {
              releaseController(controller);
              setIsThinking(false);
              return;
            }

            if (liveChess.isCheck()) soundFx.check(prefs.soundEnabled);
            else if (applied.captured) soundFx.capture(prefs.soundEnabled);
            else soundFx.move(prefs.soundEnabled);

            const plyNum = historyRef.current.length + 1;
            const sanHistoryAfter = [...sanHistoryBefore, applied.san];
            const placeholder: EvaluatedMove = {
              ply: plyNum,
              moveNumber: Math.ceil(plyNum / 2),
              color: applied.color,
              playerName: opponent.name,
              san: applied.san,
              from: applied.from,
              to: applied.to,
              fenBefore,
              fenAfter: liveChess.fen(),
              evalBeforeCp: chosen.evalCp,
              evalAfterCp: chosen.evalCp,
              cpLoss: 0,
              quality: 'GOOD',
              explanation: `${opponent.name} played ${applied.san} (${chosen.engineName}). Evaluating...`,
              mateAfter: chosen.mateIn,
              engineName: chosen.engineName,
            };

            const latestBase = applyHistoryUpdate((prev) => [...prev, placeholder]);
            setFen(liveChess.fen());
            setReviewPly(null);
            setIsThinking(false);

            const terminal = checkTerminalState(latestBase);
            if (!terminal) {
              evaluatePlayedMoveWithStockfish(
                fenBefore,
                applied,
                sanHistoryAfter,
                plyNum,
                opponent.name,
                { depth: 8, movetimeMs: 420, signal: controller.signal }
              )
                .then((evalRes) => {
                  if (!evalRes || mySession !== sessionIdRef.current) return;
                  applyHistoryUpdate((prev) =>
                    prev.map((m) => (m.ply === plyNum && m.fenAfter === evalRes.fenAfter ? evalRes : m))
                  );
                })
                .catch(() => {})
                .finally(() => releaseController(controller));
            } else {
              releaseController(controller);
            }
          }, remaining);
        })
        .catch((err) => {
          releaseController(controller);
          if (mySession !== sessionIdRef.current) return;
          setIsThinking(false);
          setEngineError(
            err instanceof Error ? err.message : 'Stockfish encountered an error while thinking.'
          );
        });
    },
    [applyHistoryUpdate, checkTerminalState, opponent, prefs.soundEnabled, registerController, releaseController]
  );

  const handlePlayerMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (gameFinished || isPaused || isThinking || reviewPly !== null) return false;
    const c = chessRef.current;
    if (c.turn() !== 'w') return false;

    const fenBefore = c.fen();
    let applied;
    try {
      applied = c.move({ from, to, promotion: promotion ?? 'q' });
    } catch {
      return false;
    }
    if (!applied) return false;

    cancelPendingEngineWork();
    const mySession = sessionIdRef.current;
    const controller = registerController();

    setActiveHintHighlight(null);
    setHintData(null);
    setHintLevel(1);
    setHintOpen(false);
    setIsHintLoading(false);

    if (c.isCheck()) soundFx.check(prefs.soundEnabled);
    else if (applied.captured) soundFx.capture(prefs.soundEnabled);
    else soundFx.move(prefs.soundEnabled);

    const plyNum = historyRef.current.length + 1;
    const sanHistoryAfter = [...historyRef.current.map((m) => m.san), applied.san];
    const placeholder: EvaluatedMove = {
      ply: plyNum,
      moveNumber: Math.ceil(plyNum / 2),
      color: applied.color,
      playerName: 'You',
      san: applied.san,
      from: applied.from,
      to: applied.to,
      fenBefore,
      fenAfter: c.fen(),
      evalBeforeCp: 0,
      evalAfterCp: 0,
      cpLoss: 0,
      quality: 'GOOD',
      explanation: c.isCheckmate()
        ? `Checkmate! ${applied.san} wins the game.`
        : 'Analyzing with Stockfish...',
      engineName: stockfishService.getEngineName(),
    };

    const updated = applyHistoryUpdate((prev) => [...prev, placeholder]);
    setFen(c.fen());
    setReviewPly(null);

    const isOver = checkTerminalState(updated);

    // Run Stockfish move evaluation asynchronously so board updates feel instantaneous
    if (!isOver) {
      evaluatePlayedMoveWithStockfish(
        fenBefore,
        applied,
        sanHistoryAfter,
        plyNum,
        'You',
        { depth: 9, movetimeMs: 480, signal: controller.signal }
      )
        .then((evalRes) => {
          if (!evalRes || mySession !== sessionIdRef.current) return;
          applyHistoryUpdate((prev) =>
            prev.map((m) => (m.ply === plyNum && m.fenAfter === evalRes.fenAfter ? evalRes : m))
          );
        })
        .catch(() => {})
        .finally(() => releaseController(controller));

      scheduleComputerMove();
    } else {
      releaseController(controller);
    }
    return true;
  };

  const handleOpenHint = async () => {
    if (
      gameFinished ||
      isThinking ||
      isHintLoading ||
      chessRef.current.turn() !== 'w' ||
      reviewPly !== null
    ) {
      return;
    }

    const mySession = sessionIdRef.current;
    const targetFen = chessRef.current.fen();
    const controller = registerController();
    setIsHintLoading(true);
    setEngineError(null);

    try {
      const hints = await generateProgressiveHintsWithStockfish(
        targetFen,
        historyRef.current.length,
        controller.signal
      );
      if (mySession !== sessionIdRef.current || chessRef.current.fen() !== targetFen || !hints) {
        return;
      }
      const legal = chessRef.current.moves({ verbose: true });
      const isLegal = legal.some(
        (m) => m.from === hints.bestMoveFrom && m.to === hints.bestMoveTo
      );
      setHintData(hints);
      setHintLevel(1);
      setActiveHintHighlight(
        isLegal ? { from: hints.bestMoveFrom, to: hints.bestMoveTo } : null
      );
      setHintOpen(true);
    } catch (err) {
      if (mySession === sessionIdRef.current) {
        setEngineError(
          err instanceof Error ? err.message : 'Stockfish could not compute a hint.'
        );
      }
    } finally {
      releaseController(controller);
      if (mySession === sessionIdRef.current) {
        setIsHintLoading(false);
      }
    }
  };

  const handleDismissHint = () => {
    setActiveHintHighlight(null);
    setHintData(null);
    setHintLevel(1);
    setHintOpen(false);
    setIsHintLoading(false);
  };

  const handleUndo = () => {
    if (gameFinished || history.length === 0) return;
    cancelPendingEngineWork();
    setIsThinking(false);
    handleDismissHint();

    const c = chessRef.current;
    // In computer mode, undo both the player's move and the computer's reply
    const pliesToUndo = c.turn() === 'w' && history.length >= 2 ? 2 : 1;
    for (let i = 0; i < pliesToUndo; i++) {
      c.undo();
    }
    const nextHistory = history.slice(0, -pliesToUndo);
    setHistory(nextHistory);
    historyRef.current = nextHistory;
    setFen(c.fen());
    setReviewPly(null);
  };

  const handleRestart = () => {
    cancelPendingEngineWork();
    chessRef.current = new Chess();
    setFen(chessRef.current.fen());
    setHistory([]);
    historyRef.current = [];
    setReviewPly(null);
    setIsThinking(false);
    setIsPaused(false);
    setGameFinished(false);
    setEngineError(null);
    handleDismissHint();
    setWhiteSeconds(baseSeconds);
    setBlackSeconds(baseSeconds);
    setConfirmRestart(false);
    stockfishService.newGame().catch(() => {});
  };

  const displayedMove =
    reviewPly !== null
      ? history[reviewPly - 1] ?? null
      : history[history.length - 1] ?? null;

  const displayedFen = reviewPly !== null ? displayedMove?.fenAfter ?? fen : fen;
  const displayedLastMove = displayedMove
    ? { from: displayedMove.from, to: displayedMove.to }
    : null;

  // Group moves into pairs for Move | Player | Computer chronological display
  const pairedMoves = useMemo(() => {
    const pairs: Array<{ moveNumber: number; white?: EvaluatedMove; black?: EvaluatedMove }> = [];
    for (let i = 0; i < history.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: history[i],
        black: history[i + 1],
      });
    }
    return pairs;
  }, [history]);

  const selectMoveForReview = useCallback(
    (ply: number) => {
      if (ply === historyRef.current.length) {
        setReviewPly(null);
      } else {
        setReviewPly(ply);
      }
    },
    []
  );

  // Keep newest moves visible when playing live without hijacking scroll while reviewing
  useEffect(() => {
    if (!commentaryExpanded || reviewPly !== null || history.length === 0) return;
    if (moveTableScrollRef.current) {
      moveTableScrollRef.current.scrollTop = moveTableScrollRef.current.scrollHeight;
    }
    if (commentaryListScrollRef.current) {
      commentaryListScrollRef.current.scrollTop = commentaryListScrollRef.current.scrollHeight;
    }
  }, [commentaryExpanded, history.length, reviewPly]);

  return (
    <div className="px-3 sm:px-4 pt-3 pb-6 max-w-md mx-auto lg:max-w-5xl min-h-screen flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between mb-2">
        <button
          type="button"
          onClick={() => navigate('/chess/opponents')}
          aria-label="Back to opponents"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="text-center">
          <h1 className="text-lg font-bold text-white leading-tight">Play Chess</h1>
          <p className="text-[11px] font-medium text-emerald-300">
            {isPaused ? 'Paused' : reviewPly !== null ? `Viewing Move ${Math.ceil(reviewPly / 2)}` : 'Live Game'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Open settings"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
        >
          <Settings className="w-5 h-5" />
        </button>
      </header>

      <div className="lg:grid lg:grid-cols-[minmax(0,460px)_1fr] lg:gap-6 lg:items-start">
        <div>
          {/* Opponent Bar */}
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#12163A] border border-indigo-400/25 px-3 py-2 mb-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={opponent.avatar}
                alt={opponent.name}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover object-top border border-violet-400/50 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">{opponent.name}</p>
                <p className="text-[11px] text-slate-300 truncate">
                  {isThinking ? 'Thinking...' : `(${opponent.difficulty})`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base font-bold text-white tabular-nums">
                {formatClock(blackSeconds)}
              </span>
            </div>
          </div>

          {/* Interactive 8x8 Chessboard */}
          <Chessboard
            fen={displayedFen}
            flipped={flipped}
            interactive={!gameFinished && !isPaused && !isThinking && reviewPly === null}
            showCoordinates={prefs.showCoordinates}
            showLegalMoves={prefs.showLegalMoves}
            lastMove={displayedLastMove}
            hintMove={reviewPly === null ? activeHintHighlight : null}
            playerColor="w"
            onMove={handlePlayerMove}
          />

          {/* Player Bar */}
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#12163A] border border-indigo-400/25 px-3 py-2 mt-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={profile.avatar}
                alt={profile.username}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover object-top border border-sky-400/60 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">You</p>
                <p className="text-[11px] text-slate-300">(White)</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                aria-label="Flip board"
                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
              >
                <FlipVertical2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                aria-label={isPaused ? 'Resume game' : 'Pause game'}
                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
              <span className="font-mono text-base font-bold text-white tabular-nums ml-1">
                {formatClock(whiteSeconds)}
              </span>
            </div>
          </div>
        </div>

        {/* Move Commentary + Controls (placed BELOW chessboard on mobile) */}
        <div className="mt-3 lg:mt-0 space-y-3">
          {engineError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-xs text-rose-100 flex items-center justify-between gap-2">
              <span className="truncate">{engineError}</span>
              <button
                type="button"
                onClick={() => setEngineError(null)}
                aria-label="Dismiss error"
                className="text-rose-200 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Dismissible Inline Visual Hint Banner (visible with board arrow) */}
          {hintData && activeHintHighlight && !hintOpen && reviewPly === null && (
            <div className="rounded-2xl bg-[#131845] border border-cyan-400/55 shadow-[0_0_20px_rgba(34,211,238,0.18)] p-3 flex items-start gap-2.5">
              <img
                src="/src/assets/images/hint_wizard_hd_1797961055233.jpg"
                alt="Hint wizard"
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover object-top border border-violet-400/50 shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-cyan-300">
                    Hint {hintLevel}/3 · {hintLevel === 3 ? hintData.bestMoveSan : `${hintData.bestMoveFrom} → ${hintData.bestMoveTo}`}
                  </span>
                  <button
                    type="button"
                    onClick={handleDismissHint}
                    aria-label="Dismiss hint"
                    className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-slate-100 leading-snug mt-1">
                  {hintLevel === 1
                    ? hintData.level1
                    : hintLevel === 2
                      ? hintData.level2
                      : hintData.level3}
                </p>
                <div className="flex items-center gap-2 mt-2">
                  {hintLevel < 3 && (
                    <button
                      type="button"
                      onClick={() => setHintLevel((lvl) => (lvl < 3 ? ((lvl + 1) as 2 | 3) : 3))}
                      className="text-[11px] font-semibold text-violet-200 hover:text-white underline cursor-pointer"
                    >
                      Show Next Hint
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setHintOpen(true)}
                    className="text-[11px] font-semibold text-sky-300 hover:text-sky-200 underline cursor-pointer"
                  >
                    Open Hint Panel
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Expandable Persistent Chronological Move Commentary Panel */}
          <section className="mm-card rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setCommentaryExpanded((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer border-b border-indigo-400/20"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-bold text-white">Move Commentary</span>
                {history.length > 0 && (
                  <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                    ({pairedMoves.length} {pairedMoves.length === 1 ? 'turn' : 'turns'})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {reviewPly !== null && (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setReviewPly(null);
                    }}
                    className="text-[11px] font-semibold text-sky-300 hover:text-sky-200 underline"
                  >
                    Return to Live
                  </span>
                )}
                {commentaryExpanded ? (
                  <ChevronUp className="w-4 h-4 text-slate-300" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-300" />
                )}
              </div>
            </button>

            {commentaryExpanded && (
              <div className="p-3 space-y-2.5">
                {pairedMoves.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">
                    Make your first move as White to build your persistent move history and Stockfish commentary.
                  </p>
                ) : (
                  <>
                    {/* Persistent Chronological Table: Move | Player | Computer */}
                    <div className="rounded-xl bg-[#0B102E] border border-indigo-400/25 overflow-hidden">
                      <div className="grid grid-cols-[44px_1fr_1fr] gap-1 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-indigo-400/20 bg-white/[0.03]">
                        <span>Move</span>
                        <span>Player</span>
                        <span>{opponent.name}</span>
                      </div>
                      <div
                        ref={moveTableScrollRef}
                        className="max-h-36 overflow-y-auto mm-scrollbar divide-y divide-indigo-400/10"
                      >
                        {pairedMoves.map((row) => (
                          <div
                            key={row.moveNumber}
                            className="grid grid-cols-[44px_1fr_1fr] gap-1 px-2 py-1 items-center text-xs font-mono tabular-nums"
                          >
                            <span className="text-slate-400 font-semibold pl-0.5">
                              {row.moveNumber}.
                            </span>
                            {row.white ? (
                              <button
                                type="button"
                                onClick={() => selectMoveForReview(row.white!.ply)}
                                aria-pressed={displayedMove?.ply === row.white.ply}
                                className={`flex items-center justify-between gap-1 text-left px-2 py-1 rounded-lg cursor-pointer transition-colors min-w-0 ${
                                  displayedMove?.ply === row.white.ply
                                    ? 'bg-violet-600/55 text-white font-bold border border-cyan-300/60 shadow-[0_0_10px_rgba(34,211,238,0.2)]'
                                    : 'bg-white/5 text-slate-100 hover:bg-white/10 border border-transparent'
                                }`}
                              >
                                <span className="truncate">{row.white.san}</span>
                                <span className="text-[10px] text-slate-300 shrink-0">
                                  {formatEvalDisplay(row.white.evalAfterCp, row.white.mateAfter)}
                                </span>
                              </button>
                            ) : (
                              <span className="px-2 py-1 text-slate-500">—</span>
                            )}
                            {row.black ? (
                              <button
                                type="button"
                                onClick={() => selectMoveForReview(row.black!.ply)}
                                aria-pressed={displayedMove?.ply === row.black.ply}
                                className={`flex items-center justify-between gap-1 text-left px-2 py-1 rounded-lg cursor-pointer transition-colors min-w-0 ${
                                  displayedMove?.ply === row.black.ply
                                    ? 'bg-violet-600/55 text-white font-bold border border-cyan-300/60 shadow-[0_0_10px_rgba(34,211,238,0.2)]'
                                    : 'bg-white/5 text-slate-100 hover:bg-white/10 border border-transparent'
                                }`}
                              >
                                <span className="truncate">{row.black.san}</span>
                                <span className="text-[10px] text-slate-300 shrink-0">
                                  {formatEvalDisplay(row.black.evalAfterCp, row.black.mateAfter)}
                                </span>
                              </button>
                            ) : (
                              <span className="px-2 py-1 text-[11px] font-sans text-slate-500 italic">
                                {isThinking && row.moveNumber === pairedMoves.length ? 'Thinking...' : '—'}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Full Persistent Chronological Commentary Feed (all moves stay visible!) */}
                    <div
                      ref={commentaryListScrollRef}
                      className="max-h-56 lg:max-h-72 overflow-y-auto mm-scrollbar pr-1 space-y-2"
                    >
                      {history.map((mv) => {
                        const isSelected = displayedMove?.ply === mv.ply;
                        const labelPrefix = mv.color === 'w' ? `${mv.moveNumber}.` : `${mv.moveNumber}...`;
                        const actorName = mv.color === 'w' ? 'Your move' : opponent.name;
                        const isAnalyzing =
                          mv.explanation.includes('Analyzing with Stockfish') ||
                          mv.explanation.includes('Evaluating...');
                        return (
                          <button
                            key={`${mv.ply}-${mv.san}`}
                            type="button"
                            onClick={() => selectMoveForReview(mv.ply)}
                            className={`w-full text-left rounded-xl p-2.5 border transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#171E4F] border-cyan-400/60 shadow-[0_0_14px_rgba(34,211,238,0.16)]'
                                : 'bg-[#0E1438] border-indigo-400/25 hover:border-violet-400/50 hover:bg-[#131A45]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-xs font-bold text-white truncate">
                                <span className="font-mono text-slate-400 mr-1">{labelPrefix}</span>
                                {actorName}:{' '}
                                <span className="font-mono text-sky-300">{mv.san}</span>
                                <span className="ml-1.5 font-mono text-[11px] text-slate-300 tabular-nums">
                                  {formatEvalDisplay(mv.evalAfterCp, mv.mateAfter)}
                                </span>
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isAnalyzing && (
                                  <Loader2 className="w-3 h-3 text-cyan-300 animate-spin" />
                                )}
                                <EvaluationBadge quality={mv.quality} compact />
                              </div>
                            </div>
                            <p className="text-xs text-slate-300 leading-snug">
                              {mv.explanation}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Bottom Control Row matching reference */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleOpenHint}
              disabled={gameFinished || isThinking || isHintLoading || chessRef.current.turn() !== 'w'}
              className="h-12 rounded-xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isHintLoading ? (
                <Loader2 className="w-4 h-4 text-cyan-200 animate-spin" />
              ) : (
                <Lightbulb className="w-4 h-4 text-amber-300" />
              )}
              {isHintLoading ? 'Thinking' : 'Hint'}
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0 || gameFinished}
              className="h-12 rounded-xl bg-[#1A204E] hover:bg-[#232B66] border border-indigo-400/35 text-slate-100 text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Undo2 className="w-4 h-4" />
              Undo
            </button>
            <button
              type="button"
              onClick={() => setConfirmRestart(true)}
              className="h-12 rounded-xl bg-[#1A204E] hover:bg-[#232B66] border border-indigo-400/35 text-slate-100 text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Restart
            </button>
          </div>

          <button
            type="button"
            onClick={() => setConfirmResign(true)}
            disabled={gameFinished}
            className="w-full h-10 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Flag className="w-3.5 h-3.5" />
            Resign Game
          </button>
        </div>
      </div>

      {/* Progressive Hint Modal */}
      <HintModal
        open={hintOpen}
        hint={hintData}
        unlockedLevel={hintLevel}
        onUnlockNext={() => setHintLevel((lvl) => (lvl < 3 ? ((lvl + 1) as 2 | 3) : 3))}
        onClose={() => {
          setHintOpen(false);
        }}
      />

      <ConfirmDialog
        open={confirmRestart}
        title="Restart Game?"
        message="Start a brand-new game against this opponent? Your current board progress will be cleared."
        confirmLabel="Restart"
        onCancel={() => setConfirmRestart(false)}
        onConfirm={handleRestart}
      />

      <ConfirmDialog
        open={confirmResign}
        title="Resign This Game?"
        message="Ending now will count as a loss and open your full game analysis summary."
        confirmLabel="Resign"
        destructive
        onCancel={() => setConfirmResign(false)}
        onConfirm={() => {
          setConfirmResign(false);
          finalizeGame(history, 'loss', 'You resigned');
        }}
      />
    </div>
  );
};
