import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Lightbulb,
  ArrowRight,
  Shuffle,
  Calendar,
  RotateCcw,
  SlidersHorizontal,
  Flame,
  BarChart3,
  ExternalLink,
  FlipVertical2,
  Loader2,
  XCircle,
} from 'lucide-react';
import { Chessboard } from '@/src/features/chess/board/Chessboard';
import { useAppStore } from '@/src/store/useAppStore';
import { soundFx } from '@/src/services/audio/soundFx';
import { markDailyChessComplete } from '@/src/services/daily/dailyChallenge';
import {
  DEFAULT_DIFFICULTY_RANGES,
  PUZZLE_THEMES,
  buildPuzzleHint,
  formatOpeningTag,
  formatThemeLabel,
  getPrimaryThemeLabel,
  initPuzzleSession,
  parseUci,
  type DifficultyRanges,
  type PuzzleDifficulty,
  type PuzzlePlaybackSession,
  type PuzzleProgressEntry,
  type PuzzleRecord,
  type PuzzleStatsSummary,
  type PuzzleStatusFilter,
} from '@/src/services/puzzles/types';
import {
  ensurePuzzleLibraryLoaded,
  filterPuzzlePool,
  getOrPickDailyPuzzle,
  loadDifficultyRanges,
  loadPuzzleProgressMap,
  loadPuzzleStats,
  pickNonRepeatingRandomPuzzle,
  recordPuzzleOutcome,
  saveDifficultyRanges,
  savePuzzleDifficultyPreference,
} from '@/src/services/puzzles/puzzleDb';

type DiffFilter = 'All' | PuzzleDifficulty;
type PuzzleStatus = 'setup' | 'playing' | 'opponent' | 'solved' | 'wrong';

export const ChessPracticeScreen: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const wantsDaily = searchParams.get('daily') === '1';
  const markPuzzleSolved = useAppStore((s) => s.markPuzzleSolved);
  const addXp = useAppStore((s) => s.addXp);
  const soundEnabled = useAppStore((s) => s.preferences.soundEnabled);
  const showCoords = useAppStore((s) => s.preferences.showCoordinates);
  const showLegal = useAppStore((s) => s.preferences.showLegalMoves);

  // Dataset & persistent IndexedDB state
  const [loading, setLoading] = useState(true);
  const [allPuzzles, setAllPuzzles] = useState<PuzzleRecord[]>([]);
  const [progressMap, setProgressMap] = useState<Map<string, PuzzleProgressEntry>>(
    () => new Map()
  );
  const [stats, setStats] = useState<PuzzleStatsSummary>({
    key: 'main',
    totalAttempted: 0,
    totalSolved: 0,
    totalIncorrectAttempts: 0,
    currentDifficulty: 'All',
    themeActivity: {},
    dailyStreak: 0,
    lastDailySolvedDate: null,
    lastPlayedIds: [],
  });
  const [ranges, setRanges] = useState<DifficultyRanges>(DEFAULT_DIFFICULTY_RANGES);

  // Filters
  const [diff, setDiff] = useState<DiffFilter>('All');
  const [theme, setTheme] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<PuzzleStatusFilter>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);

  // Active puzzle session & navigation history
  const [dailyPuzzleId, setDailyPuzzleId] = useState<string | null>(null);
  const [activePuzzle, setActivePuzzle] = useState<PuzzleRecord | null>(null);
  const [navHistory, setNavHistory] = useState<PuzzleRecord[]>([]);
  const [navCursor, setNavCursor] = useState(-1);
  const [seenSessionIds, setSeenSessionIds] = useState<Set<string>>(() => new Set());

  // Live chess.js playback state
  const sessionRef = useRef<PuzzlePlaybackSession | null>(null);
  const chessRef = useRef<Chess>(new Chess());
  const [boardFen, setBoardFen] = useState<string>(chessRef.current.fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [userColor, setUserColor] = useState<'w' | 'b'>('w');
  const [flipped, setFlipped] = useState(false);
  const [status, setStatus] = useState<PuzzleStatus>('playing');
  const [wrongCountThisPuzzle, setWrongCountThisPuzzle] = useState(0);

  // Progressive 3-level Hint state (0 = hidden, 1 = theme, 2 = piece/area, 3 = arrow + move)
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2 | 3>(0);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  // Filtered pool derived from difficulty, theme, status, and configurable ranges
  const filteredPool = useMemo(
    () =>
      filterPuzzlePool(allPuzzles, progressMap, {
        difficulty: diff,
        theme,
        status: statusFilter,
        ranges,
      }),
    [allPuzzles, diff, progressMap, ranges, statusFilter, theme]
  );

  // Theme counts across all loaded puzzles for quick badge display
  const themeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of allPuzzles) {
      for (const t of p.themes) {
        counts[t] = (counts[t] ?? 0) + 1;
      }
    }
    return counts;
  }, [allPuzzles]);

  // Load a specific puzzle and auto-play the opponent's initial setup move for Lichess puzzles
  const loadPuzzle = useCallback(
    (puzzle: PuzzleRecord, options?: { pushHistory?: boolean; isAlreadyInHistoryIdx?: number }) => {
      clearTimers();
      const session = initPuzzleSession(puzzle);
      if (!session) return;

      sessionRef.current = session;
      setActivePuzzle(puzzle);
      setHintLevel(0);
      setWrongCountThisPuzzle(0);
      setUserColor(session.userColor);
      setFlipped(session.userColor === 'b');
      setStepIndex(session.startStepIndex);

      if (options?.isAlreadyInHistoryIdx !== undefined) {
        setNavCursor(options.isAlreadyInHistoryIdx);
      } else if (options?.pushHistory !== false) {
        setNavHistory((prev) => {
          const base = prev.slice(0, navCursor + 1);
          if (base[base.length - 1]?.id === puzzle.id) return base;
          const next = [...base, puzzle].slice(-60);
          setNavCursor(next.length - 1);
          return next;
        });
      }

      setSeenSessionIds((prev) => {
        const next = new Set(prev);
        next.add(puzzle.id);
        return next;
      });

      if (puzzle.hasSetupMove && session.setupMove) {
        // First briefly show position BEFORE opponent setup move, then animate setup move!
        chessRef.current = new Chess(puzzle.fen);
        setBoardFen(puzzle.fen);
        setLastMove(null);
        setStatus('setup');

        const setup = session.setupMove;
        const tid = window.setTimeout(() => {
          chessRef.current = new Chess(session.fenAfterSetup);
          setBoardFen(session.fenAfterSetup);
          setLastMove({ from: setup.from, to: setup.to });
          setStatus('playing');
          soundFx.move(soundEnabled);
        }, 380);
        timersRef.current.push(tid);
      } else {
        chessRef.current = new Chess(session.fenAfterSetup);
        setBoardFen(session.fenAfterSetup);
        setLastMove(null);
        setStatus('playing');
      }
    },
    [clearTimers, navCursor, soundEnabled]
  );

  // Hydrate puzzle library, daily puzzle, saved progress, stats & ranges from IndexedDB once
  useEffect(() => {
    let active = true;
    (async () => {
      const [puzzles, pMap, loadedStats, loadedRanges] = await Promise.all([
        ensurePuzzleLibraryLoaded(),
        loadPuzzleProgressMap(),
        loadPuzzleStats(),
        loadDifficultyRanges(),
      ]);
      if (!active) return;

      const daily = await getOrPickDailyPuzzle(puzzles);
      if (!active) return;

      setAllPuzzles(puzzles);
      setProgressMap(pMap);
      setStats(loadedStats);
      setRanges(loadedRanges);
      setDiff(loadedStats.currentDifficulty ?? 'All');
      setDailyPuzzleId(daily?.id ?? null);
      setSeenSessionIds(new Set(loadedStats.lastPlayedIds));

      const initialPool = filterPuzzlePool(puzzles, pMap, {
        difficulty: loadedStats.currentDifficulty ?? 'All',
        theme: 'all',
        status: 'unsolved',
        ranges: loadedRanges,
      });
      const starter =
        (wantsDaily ? daily : null) ??
        daily ??
        pickNonRepeatingRandomPuzzle(
          initialPool.length > 0 ? initialPool : puzzles,
          new Set(loadedStats.lastPlayedIds)
        ) ??
        puzzles[0];

      if (starter) {
        loadPuzzle(starter, { pushHistory: false });
        setNavHistory([starter]);
        setNavCursor(0);
      }
      setLoading(false);
    })();

    return () => {
      active = false;
    };
    // Run only once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build active 3-level hint from current expected solution move
  const currentHint = useMemo(() => {
    const session = sessionRef.current;
    if (!activePuzzle || !session || status === 'solved' || status === 'setup') return null;
    const expectedUci = session.uciList[stepIndex];
    if (!expectedUci) return null;
    return buildPuzzleHint(activePuzzle, boardFen, expectedUci);
  }, [activePuzzle, boardFen, status, stepIndex]);

  const hintArrowMove =
    hintLevel === 3 && currentHint
      ? { from: currentHint.from, to: currentHint.to }
      : null;

  const hintHighlightSquares =
    hintLevel === 2 && currentHint ? [currentHint.from] : [];

  // Record persistent outcome & sync MindMoves store achievements/XP
  const persistOutcome = useCallback(
    async (puzzle: PuzzleRecord, outcome: 'solved' | 'wrong', hintsUsedCount: number) => {
      const isDaily = puzzle.id === dailyPuzzleId;
      const result = await recordPuzzleOutcome(puzzle, outcome, hintsUsedCount, isDaily);
      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(puzzle.id, result.progressEntry);
        return next;
      });
      setStats(result.stats);
      if (outcome === 'solved') {
        markPuzzleSolved(puzzle.id);
        if (isDaily) {
          const dailyRes = markDailyChessComplete();
          if (dailyRes.newlyCompleted) {
            addXp(
              dailyRes.xpAwarded,
              dailyRes.bothJustCompleted
                ? `Daily Duo Complete! +${dailyRes.xpAwarded} XP`
                : `Daily Chess Complete! +${dailyRes.xpAwarded} XP`
            );
          }
        }
      }
    },
    [addXp, dailyPuzzleId, markPuzzleSolved]
  );

  // Execute user's move with strict chess.js & solution-sequence validation
  const handleMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol) => {
      const session = sessionRef.current;
      const puzzle = activePuzzle;
      if (!session || !puzzle || (status !== 'playing' && status !== 'wrong')) return false;

      const expectedUci = session.uciList[stepIndex];
      const expected = expectedUci ? parseUci(expectedUci) : null;
      if (!expected) return false;

      // Test legality strictly against current board FEN
      const testChess = new Chess(chessRef.current.fen());
      let played;
      try {
        played = testChess.move({ from, to, promotion: promotion ?? 'q' });
      } catch {
        return false;
      }
      if (!played) return false;

      // Check exact match (including promotion piece!) or legacy alt solutions / checkmate finish
      const isExact =
        from === expected.from &&
        to === expected.to &&
        (!expected.promotion || played.promotion === expected.promotion);

      const isLegacyAlt =
        Boolean(puzzle.altSolutionMoves?.some((m) => m.from === from && m.to === to));

      const isAlternateMateFinish =
        stepIndex === session.uciList.length - 1 && testChess.isCheckmate();

      if (!isExact && !isLegacyAlt && !isAlternateMateFinish) {
        soundFx.error(soundEnabled);
        setStatus('wrong');
        setWrongCountThisPuzzle((w) => w + 1);
        persistOutcome(puzzle, 'wrong', hintLevel);
        return false;
      }

      // Apply correct user move
      chessRef.current = testChess;
      setBoardFen(testChess.fen());
      setLastMove({ from: played.from, to: played.to });
      setHintLevel(0);

      const nextIndex = stepIndex + 1;

      if (nextIndex >= session.uciList.length || testChess.isCheckmate()) {
        soundFx.success(soundEnabled);
        setStatus('solved');
        setStepIndex(nextIndex);
        persistOutcome(puzzle, 'solved', hintLevel);
        return true;
      }

      // Multi-move puzzle: play opponent's forced reply automatically after a short beat!
      soundFx.move(soundEnabled);
      setStatus('opponent');
      setStepIndex(nextIndex);

      const replyUci = session.uciList[nextIndex];
      const replyParsed = replyUci ? parseUci(replyUci) : null;
      if (!replyParsed) {
        soundFx.success(soundEnabled);
        setStatus('solved');
        persistOutcome(puzzle, 'solved', hintLevel);
        return true;
      }

      const tid = window.setTimeout(() => {
        const afterReply = new Chess(chessRef.current.fen());
        try {
          const replyMove = afterReply.move({
            from: replyParsed.from,
            to: replyParsed.to,
            promotion: replyParsed.promotion,
          });
          if (!replyMove) {
            setStatus('solved');
            persistOutcome(puzzle, 'solved', hintLevel);
            return;
          }
          chessRef.current = afterReply;
          setBoardFen(afterReply.fen());
          setLastMove({ from: replyMove.from, to: replyMove.to });
          const afterIndex = nextIndex + 1;
          setStepIndex(afterIndex);

          if (afterIndex >= session.uciList.length) {
            soundFx.success(soundEnabled);
            setStatus('solved');
            persistOutcome(puzzle, 'solved', hintLevel);
          } else {
            soundFx.move(soundEnabled);
            setStatus('playing');
          }
        } catch {
          setStatus('solved');
          persistOutcome(puzzle, 'solved', hintLevel);
        }
      }, 430);
      timersRef.current.push(tid);
      return true;
    },
    [activePuzzle, hintLevel, persistOutcome, soundEnabled, status, stepIndex]
  );

  // Pick next / random / previous / daily puzzle
  const handlePickNext = useCallback(
    (overridePool?: PuzzleRecord[]) => {
      const pool = overridePool ?? filteredPool;
      const effectivePool = pool.length > 0 ? pool : allPuzzles;
      const picked = pickNonRepeatingRandomPuzzle(
        effectivePool,
        seenSessionIds,
        activePuzzle?.id
      );
      if (picked) {
        // Reset session exhaustion tracker once every puzzle in the filtered pool has been seen
        if (
          effectivePool.length > 1 &&
          effectivePool.every((p) => seenSessionIds.has(p.id) || p.id === picked.id)
        ) {
          setSeenSessionIds(new Set([picked.id]));
        }
        loadPuzzle(picked);
      }
    },
    [activePuzzle?.id, allPuzzles, filteredPool, loadPuzzle, seenSessionIds]
  );

  const handlePrevious = useCallback(() => {
    if (navCursor <= 0) return;
    const prevIdx = navCursor - 1;
    const target = navHistory[prevIdx];
    if (target) loadPuzzle(target, { isAlreadyInHistoryIdx: prevIdx });
  }, [loadPuzzle, navCursor, navHistory]);

  const handleDailyPuzzle = useCallback(() => {
    const daily = allPuzzles.find((p) => p.id === dailyPuzzleId);
    if (daily) loadPuzzle(daily);
  }, [allPuzzles, dailyPuzzleId, loadPuzzle]);

  const handleRetry = useCallback(() => {
    if (activePuzzle) loadPuzzle(activePuzzle, { pushHistory: false });
  }, [activePuzzle, loadPuzzle]);

  const handleDifficultyChange = useCallback(
    (nextDiff: DiffFilter) => {
      setDiff(nextDiff);
      savePuzzleDifficultyPreference(nextDiff);
      setStats((s) => ({ ...s, currentDifficulty: nextDiff }));
      const nextPool = filterPuzzlePool(allPuzzles, progressMap, {
        difficulty: nextDiff,
        theme,
        status: statusFilter,
        ranges,
      });
      if (nextPool.length > 0) {
        const picked = pickNonRepeatingRandomPuzzle(
          nextPool,
          seenSessionIds,
          activePuzzle?.id
        );
        if (picked) loadPuzzle(picked);
      }
    },
    [activePuzzle?.id, allPuzzles, loadPuzzle, progressMap, ranges, seenSessionIds, statusFilter, theme]
  );

  const handleThemeChange = useCallback(
    (nextTheme: string) => {
      setTheme(nextTheme);
      const nextPool = filterPuzzlePool(allPuzzles, progressMap, {
        difficulty: diff,
        theme: nextTheme,
        status: statusFilter,
        ranges,
      });
      if (nextPool.length > 0) {
        const picked = pickNonRepeatingRandomPuzzle(
          nextPool,
          seenSessionIds,
          activePuzzle?.id
        );
        if (picked) loadPuzzle(picked);
      }
    },
    [activePuzzle?.id, allPuzzles, diff, loadPuzzle, progressMap, ranges, seenSessionIds, statusFilter]
  );

  const handleStatusChange = useCallback(
    (nextStatus: PuzzleStatusFilter) => {
      setStatusFilter(nextStatus);
      const nextPool = filterPuzzlePool(allPuzzles, progressMap, {
        difficulty: diff,
        theme,
        status: nextStatus,
        ranges,
      });
      if (nextPool.length > 0) {
        const picked = pickNonRepeatingRandomPuzzle(
          nextPool,
          seenSessionIds,
          activePuzzle?.id
        );
        if (picked) loadPuzzle(picked);
      }
    },
    [activePuzzle?.id, allPuzzles, diff, loadPuzzle, progressMap, ranges, seenSessionIds, theme]
  );

  const handleRangeUpdate = useCallback(
    (field: 'begMax' | 'intMax', value: number) => {
      setRanges((prev) => {
        const begMax =
          field === 'begMax'
            ? Math.max(600, Math.min(prev.Intermediate[1] - 100, value))
            : prev.Beginner[1];
        const intMax =
          field === 'intMax'
            ? Math.max(begMax + 100, Math.min(2600, value))
            : prev.Intermediate[1];
        const updated: DifficultyRanges = {
          Beginner: [400, begMax],
          Intermediate: [begMax + 1, intMax],
          Advanced: [intMax + 1, 9999],
        };
        saveDifficultyRanges(updated);
        return updated;
      });
    },
    []
  );

  // Derived analytics
  const totalSolved = stats.totalSolved;
  const totalPuzzles = allPuzzles.length;
  const completionPct =
    totalPuzzles > 0 ? ((totalSolved / totalPuzzles) * 100).toFixed(1) : '0.0';
  const totalAttemptsAll = stats.totalSolved + stats.totalIncorrectAttempts;
  const accuracyPct =
    totalAttemptsAll > 0 ? Math.round((stats.totalSolved / totalAttemptsAll) * 100) : 0;

  const favouriteThemes = useMemo(() => {
    const allowed = new Set(PUZZLE_THEMES.map((t) => t.id));
    return Object.entries(stats.themeActivity)
      .filter(([id]) => allowed.has(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, count]) => ({ id, label: formatThemeLabel(id), count }));
  }, [stats.themeActivity]);

  const activeEntry = activePuzzle ? progressMap.get(activePuzzle.id) : undefined;
  const isSolvedEver = activeEntry?.status === 'solved';
  const openingLabel = activePuzzle ? formatOpeningTag(activePuzzle.opening) : null;
  const movesRemaining = useMemo(() => {
    const session = sessionRef.current;
    if (!session) return 1;
    return Math.max(1, Math.ceil((session.uciList.length - stepIndex) / 2));
  }, [stepIndex]);

  if (loading) {
    return (
      <div className="px-4 pt-16 pb-24 max-w-md mx-auto text-center">
        <Loader2 className="w-8 h-8 text-violet-400 animate-spin mx-auto mb-3" />
        <p className="text-sm font-semibold text-white">Loading 5,000+ Lichess Puzzles…</p>
        <p className="text-xs text-slate-400 mt-1">
          Preparing offline puzzle database on your device
        </p>
      </div>
    );
  }

  return (
    <div className="px-3.5 sm:px-4 pt-3.5 pb-28 max-w-md mx-auto lg:max-w-5xl">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 mb-3">
        <button
          type="button"
          onClick={() => navigate('/chess')}
          aria-label="Back to Chess Academy"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="text-center min-w-0">
          <h1 className="text-lg font-bold text-white leading-tight">Practice Chess</h1>
          <p className="text-[11px] text-slate-300 tabular-nums truncate">
            Solved {totalSolved} / {totalPuzzles.toLocaleString()} · {completionPct}%
            {stats.dailyStreak > 0 ? ` · ${stats.dailyStreak}d streak` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          aria-label="Flip board"
          title="Flip board"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
        >
          <FlipVertical2 className="w-4 h-4" />
        </button>
      </header>

      {/* Quick Action Bar: Daily / Random / Filters / Stats */}
      <div className="grid grid-cols-4 gap-1.5 mb-3">
        <button
          type="button"
          onClick={handleDailyPuzzle}
          className={`h-9 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-all ${
            activePuzzle?.id === dailyPuzzleId
              ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
              : 'bg-[#121638] border-indigo-400/25 text-slate-200 hover:bg-white/10'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          Daily
        </button>
        <button
          type="button"
          onClick={() => handlePickNext()}
          className="h-9 rounded-xl bg-[#121638] hover:bg-white/10 border border-indigo-400/25 text-[11px] font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
        >
          <Shuffle className="w-3.5 h-3.5 text-cyan-300" />
          Random
        </button>
        <button
          type="button"
          onClick={() => setFiltersOpen((o) => !o)}
          className={`h-9 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-all ${
            filtersOpen || theme !== 'all' || statusFilter !== 'all'
              ? 'bg-violet-500/25 border-violet-400/60 text-violet-100'
              : 'bg-[#121638] border-indigo-400/25 text-slate-200 hover:bg-white/10'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Filters
        </button>
        <button
          type="button"
          onClick={() => setStatsOpen((o) => !o)}
          className={`h-9 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-all ${
            statsOpen
              ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100'
              : 'bg-[#121638] border-indigo-400/25 text-slate-200 hover:bg-white/10'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          Stats
        </button>
      </div>

      {/* Difficulty Selector (Preserved MindMoves Segmented Bar) */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[#121638] border border-indigo-400/25 mb-3">
        {(['All', 'Beginner', 'Intermediate', 'Advanced'] as DiffFilter[]).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => handleDifficultyChange(d)}
            className={`h-9 rounded-xl text-[11px] font-semibold cursor-pointer transition-all ${
              diff === d ? 'mm-btn-primary text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            {d}
          </button>
        ))}
      </div>

      {/* Collapsible Theme, Status & Adjustable Rating Range Panel */}
      {filtersOpen && (
        <div className="mm-card rounded-2xl p-3.5 mb-3.5 space-y-3 border border-violet-400/40">
          {/* Status filter */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Puzzle Status ({filteredPool.length.toLocaleString()} matching)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'unsolved', label: 'Unsolved' },
                  { id: 'completed', label: 'Completed' },
                  { id: 'incorrect', label: 'Incorrect' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleStatusChange(s.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                    statusFilter === s.id
                      ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                      : 'bg-[#0C102B] border-indigo-400/20 text-slate-300 hover:border-indigo-400/50'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* 13 Tactical Themes */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Tactical Themes
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleThemeChange('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                  theme === 'all'
                    ? 'bg-violet-500/35 border-violet-300 text-white'
                    : 'bg-[#0C102B] border-indigo-400/20 text-slate-300 hover:border-indigo-400/50'
                }`}
              >
                All Themes
              </button>
              {PUZZLE_THEMES.map((t) => {
                const count = themeCounts[t.id] ?? 0;
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleThemeChange(t.id)}
                    title={t.description}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-violet-500/35 border-violet-300 text-white'
                        : 'bg-[#0C102B] border-indigo-400/20 text-slate-300 hover:border-indigo-400/50'
                    }`}
                  >
                    {t.label}{' '}
                    <span className="text-[10px] text-slate-400 font-mono">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Adjustable Rating Thresholds */}
          <div className="pt-2 border-t border-indigo-400/15">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Rating Ranges (Adjustable)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
              <label className="rounded-xl bg-[#0C102B] border border-indigo-400/20 p-2 flex flex-col gap-1">
                <span className="text-emerald-300 font-semibold">
                  Beginner: 400–{ranges.Beginner[1]}
                </span>
                <input
                  type="range"
                  min={800}
                  max={1400}
                  step={50}
                  value={ranges.Beginner[1]}
                  onChange={(e) => handleRangeUpdate('begMax', Number(e.target.value))}
                  className="accent-emerald-400"
                />
              </label>
              <label className="rounded-xl bg-[#0C102B] border border-indigo-400/20 p-2 flex flex-col gap-1">
                <span className="text-sky-300 font-semibold">
                  Intermediate: {ranges.Intermediate[0]}–{ranges.Intermediate[1]}
                </span>
                <input
                  type="range"
                  min={1450}
                  max={2200}
                  step={50}
                  value={ranges.Intermediate[1]}
                  onChange={(e) => handleRangeUpdate('intMax', Number(e.target.value))}
                  className="accent-sky-400"
                />
              </label>
              <div className="rounded-xl bg-[#0C102B] border border-indigo-400/20 p-2 flex items-center">
                <span className="text-rose-300 font-semibold">
                  Advanced: {ranges.Advanced[0]}+
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Progress Tracking Stats Dashboard */}
      {statsOpen && (
        <div className="mm-card rounded-2xl p-3.5 mb-3.5 border border-cyan-400/35 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-[#0C102B] border border-indigo-400/20 p-2">
              <p className="text-[10px] text-slate-400 font-semibold">Attempted</p>
              <p className="text-base font-bold text-white font-mono">
                {stats.totalAttempted}
              </p>
            </div>
            <div className="rounded-xl bg-[#0C102B] border border-indigo-400/20 p-2">
              <p className="text-[10px] text-slate-400 font-semibold">Solved</p>
              <p className="text-base font-bold text-emerald-300 font-mono">
                {stats.totalSolved}{' '}
                <span className="text-[10px] text-slate-400">({completionPct}%)</span>
              </p>
            </div>
            <div className="rounded-xl bg-[#0C102B] border border-indigo-400/20 p-2">
              <p className="text-[10px] text-slate-400 font-semibold">Accuracy</p>
              <p className="text-base font-bold text-cyan-300 font-mono">{accuracyPct}%</p>
            </div>
            <div className="rounded-xl bg-[#0C102B] border border-indigo-400/20 p-2">
              <p className="text-[10px] text-slate-400 font-semibold">Daily Streak</p>
              <p className="text-base font-bold text-amber-300 font-mono flex items-center justify-center gap-1">
                <Flame className="w-3.5 h-3.5" />
                {stats.dailyStreak}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <span>
              Incorrect attempts:{' '}
              <strong className="text-rose-300 font-mono">
                {stats.totalIncorrectAttempts}
              </strong>
            </span>
            <span>
              Current filter:{' '}
              <strong className="text-violet-200">
                {diff}
                {theme !== 'all' ? ` · ${formatThemeLabel(theme)}` : ''}
              </strong>
            </span>
          </div>

          {favouriteThemes.length > 0 && (
            <div className="pt-2 border-t border-indigo-400/15">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Favourite Themes
              </p>
              <div className="flex flex-wrap gap-1.5">
                {favouriteThemes.map((t) => (
                  <span
                    key={t.id}
                    className="px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/40 text-[11px] text-violet-100 font-semibold"
                  >
                    {t.label} ({t.count})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Board + Controls Layout */}
      {filteredPool.length === 0 ? (
        <div className="mm-card rounded-3xl p-6 text-center space-y-3">
          <p className="text-sm font-bold text-white">No puzzles match those filters yet.</p>
          <p className="text-xs text-slate-300">
            Try switching Status back to &ldquo;All&rdquo; or selecting another tactical theme.
          </p>
          <button
            type="button"
            onClick={() => {
              setTheme('all');
              setStatusFilter('all');
              setDiff('All');
            }}
            className="h-10 px-4 rounded-xl mm-btn-primary text-white text-xs font-bold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        activePuzzle && (
          <div className="lg:grid lg:grid-cols-[minmax(0,440px)_1fr] lg:gap-6 lg:items-start">
            <Chessboard
              fen={boardFen}
              flipped={flipped}
              interactive={status === 'playing' || status === 'wrong'}
              showCoordinates={showCoords}
              showLegalMoves={showLegal}
              lastMove={lastMove}
              highlightSquares={hintHighlightSquares}
              hintMove={hintArrowMove}
              playerColor={userColor}
              onMove={handleMove}
            />

            <div className="mt-4 lg:mt-0 space-y-3">
              {/* Puzzle Card */}
              <div className="mm-card rounded-2xl p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-bold text-violet-300 uppercase tracking-wide">
                        {activePuzzle.id === dailyPuzzleId ? 'Daily Puzzle · ' : ''}
                        {activePuzzle.difficulty}
                      </span>
                      <span className="text-[11px] font-mono text-cyan-300 font-bold">
                        ★ {activePuzzle.rating}
                      </span>
                      {activePuzzle.pop > 0 && (
                        <span className="text-[10px] text-slate-400">
                          Pop {activePuzzle.pop}%
                        </span>
                      )}
                    </div>

                    <h2 className="text-base sm:text-lg font-bold text-white mt-0.5 leading-snug">
                      {activePuzzle.title ??
                        `${getPrimaryThemeLabel(activePuzzle.themes)} Puzzle`}
                    </h2>
                  </div>

                  {isSolvedEver && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  )}
                </div>

                {/* Turn Indicator & Multi-move Guidance */}
                <p className="text-sm text-slate-200 mt-1.5 flex items-center gap-2">
                  <span
                    className={`w-3.5 h-3.5 rounded-full border shrink-0 ${
                      userColor === 'w'
                        ? 'bg-slate-100 border-slate-400'
                        : 'bg-slate-900 border-slate-400'
                    }`}
                  />
                  {status === 'setup' ? (
                    <span>Opponent is making the setup move…</span>
                  ) : status === 'opponent' ? (
                    <span>Great move! Waiting for opponent&apos;s reply…</span>
                  ) : (
                    <span>
                      <strong>{userColor === 'w' ? 'White' : 'Black'} to move</strong> — find
                      the best move
                      {movesRemaining > 1 ? ` (${movesRemaining} moves left)` : ''}
                    </span>
                  )}
                </p>

                {/* Opening Tag & Theme Pills (shown after solving or as clue when Theme Hint unlocked) */}
                {(status === 'solved' || hintLevel >= 1 || openingLabel) && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {openingLabel && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/35 text-[10px] font-semibold text-indigo-200">
                        {openingLabel}
                      </span>
                    )}
                    {(status === 'solved' || hintLevel >= 1) &&
                      activePuzzle.themes.slice(0, 4).map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/35 text-[10px] font-semibold text-violet-200"
                        >
                          {formatThemeLabel(t)}
                        </span>
                      ))}
                  </div>
                )}

                {/* Progressive 3-Level Hint Display */}
                {hintLevel > 0 && currentHint && status !== 'solved' && (
                  <div className="mt-3 rounded-xl bg-violet-500/18 border border-violet-400/45 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-cyan-200 uppercase tracking-wide">
                        Hint Level {hintLevel} / 3
                      </span>
                      <div className="flex gap-1">
                        {([1, 2, 3] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setHintLevel(lvl)}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                              hintLevel === lvl
                                ? 'bg-violet-500 text-white'
                                : 'bg-white/10 text-slate-300 hover:bg-white/20'
                            }`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-xs text-violet-100 leading-relaxed">
                      {hintLevel === 1
                        ? currentHint.level1
                        : hintLevel === 2
                          ? currentHint.level2
                          : currentHint.level3}
                    </p>
                  </div>
                )}

                {/* Solved Banner */}
                {status === 'solved' && (
                  <div className="mt-3 rounded-xl bg-emerald-500/20 border border-emerald-400/45 p-3 text-xs text-emerald-100 leading-relaxed space-y-1.5">
                    <p className="font-bold flex items-center gap-1.5 text-emerald-200">
                      <CheckCircle2 className="w-4 h-4" />
                      Puzzle Solved!
                      {wrongCountThisPuzzle === 0 && hintLevel === 0 ? ' (First try!)' : ''}
                    </p>
                    <p>
                      {activePuzzle.explanation ??
                        `Well played! You solved this ${getPrimaryThemeLabel(
                          activePuzzle.themes
                        ).toLowerCase()} tactic accurately.`}
                    </p>
                    {activePuzzle.url && (
                      <a
                        href={activePuzzle.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
                      >
                        View original game on Lichess
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                {/* Wrong Move Banner */}
                {status === 'wrong' && (
                  <div className="mt-3 rounded-xl bg-rose-500/18 border border-rose-400/45 p-2.5 text-xs text-rose-100 flex items-center gap-2">
                    <XCircle className="w-4 h-4 text-rose-300 shrink-0" />
                    <span>
                      Not the best move. Try again or tap <strong>Hint</strong> for a clue!
                    </span>
                  </div>
                )}
              </div>

              {/* Action Controls */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  disabled={navCursor <= 0}
                  onClick={handlePrevious}
                  className="h-11 rounded-xl bg-white/8 hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed border border-indigo-400/25 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Prev
                </button>
                <button
                  type="button"
                  onClick={handleRetry}
                  className="h-11 rounded-xl bg-white/8 hover:bg-white/15 border border-indigo-400/25 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry
                </button>
                {status !== 'solved' ? (
                  <button
                    type="button"
                    disabled={status === 'setup' || status === 'opponent'}
                    onClick={() =>
                      setHintLevel((lvl) => (lvl < 3 ? ((lvl + 1) as 1 | 2 | 3) : 3))
                    }
                    className="h-11 rounded-xl bg-violet-500/25 hover:bg-violet-500/35 disabled:opacity-40 border border-violet-400/50 text-violet-100 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Lightbulb className="w-4 h-4 text-amber-300" />
                    {hintLevel === 0 ? 'Hint' : hintLevel < 3 ? `Hint ${hintLevel + 1}` : 'Hint 3/3'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handlePickNext()}
                    className="h-11 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-100 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    Another
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handlePickNext()}
                  className="h-11 rounded-xl mm-btn-primary text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  Next
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Dataset metadata & CC0 Courtesy Attribution */}
              <div className="rounded-xl bg-[#0D112C]/80 border border-indigo-400/15 px-3 py-2 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span>
                  Pool: <strong className="text-slate-200">{filteredPool.length.toLocaleString()}</strong>{' '}
                  puzzles · ID <span className="font-mono text-slate-300">{activePuzzle.id}</span>
                </span>
                <span className="text-right">
                  {activePuzzle.source === 'lichess' ? (
                    <a
                      href="https://database.lichess.org/#puzzles"
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-cyan-300 transition-colors inline-flex items-center gap-0.5"
                    >
                      Lichess DB (CC0)
                      <ChevronRight className="w-3 h-3" />
                    </a>
                  ) : (
                    'MindMoves Classic'
                  )}
                </span>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
};
