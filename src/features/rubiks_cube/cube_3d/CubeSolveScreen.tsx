import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  RotateCcw,
  RotateCw,
  Repeat2,
  Lightbulb,
  Shuffle,
  Wand2,
  CheckCircle2,
  Hand,
  X,
  Undo2,
  Redo2,
  SlidersHorizontal,
} from 'lucide-react';
import { type CubeMove } from '@/src/services/cube_engine/cubeState';
import {
  CUBE_FINISHES,
  PUZZLE_LIST,
  type AnyCubeMove,
  type CubeFinishId,
  type CubieNState,
  type PuzzleId,
  type PyraminxMove,
  type PyraminxSticker,
  applyAnyCubeMove,
  applyPyraminxMove,
  areCubeStatesEqual,
  arePyraStatesEqual,
  computeAnyCubeSolution,
  computePyraminxSolution,
  createSolvedNCube,
  createSolvedPyraminx,
  describeAnyMove,
  generatePyraminxScramble,
  generateScrambleForSize,
  getPuzzleMeta,
  invertAnyCubeMove,
  invertPyraminxMove,
  isNCubeSolved,
  isPyraminxSolved,
} from '@/src/services/cube_engine/multiPuzzle';
import {
  CUBE_ALGORITHMS,
  SCRAMBLE_LENGTHS,
  type CubeAlgorithmDrill,
  type CubePattern,
  type DrillProgress,
  type ScrambleDifficulty,
  formatCubeTimeMs,
  loadDrillProgress,
  parseScrambleInput,
  saveDrillProgress,
} from '@/src/services/cube_engine/presets';
import { MultiCube3D, type MultiCube3DHandle } from './MultiCube3D';
import { Pyraminx3D, type Pyraminx3DHandle } from './Pyraminx3D';
import {
  AlgorithmsPanel,
  PatternsPanel,
  PuzzlesPanel,
  StatsPanel,
} from './CubePanels';
import { useAppStore } from '@/src/store/useAppStore';
import { soundFx } from '@/src/services/audio/soundFx';
import {
  getDailyCubeScramble,
  markDailyCubeComplete,
} from '@/src/services/daily/dailyChallenge';

type CubeModeTab = 'solve' | 'puzzles' | 'patterns' | 'algorithms' | 'stats';

const OUTER_CUBE_BUTTONS: AnyCubeMove[] = [
  'R', "R'", 'R2',
  'L', "L'", 'L2',
  'U', "U'", 'U2',
  'D', "D'", 'D2',
  'F', "F'", 'F2',
  'B', "B'", 'B2',
];

const WIDE_CUBE_BUTTONS: AnyCubeMove[] = [
  'Rw', "Rw'", 'Rw2',
  'Uw', "Uw'", 'Uw2',
  'Fw', "Fw'", 'Fw2',
  'Lw', "Lw'", 'Lw2',
  'Dw', "Dw'", 'Dw2',
  'Bw', "Bw'", 'Bw2',
];

const INNER_CUBE_BUTTONS: AnyCubeMove[] = [
  '2R', "2R'", '2U', "2U'", '2F', "2F'",
  '2L', "2L'", '2D', "2D'", '2B', "2B'",
];

const SLICE_CUBE_BUTTONS: AnyCubeMove[] = [
  'M', "M'", 'M2',
  'E', "E'", 'E2',
  'S', "S'", 'S2',
];

const PYRA_BODY_BUTTONS: PyraminxMove[] = ['U', "U'", 'L', "L'", 'R', "R'", 'B', "B'"];
const PYRA_TIP_BUTTONS: PyraminxMove[] = ['u', "u'", 'l', "l'", 'r', "r'", 'b', "b'"];

const SPEED_OPTIONS: Array<{ label: string; ms: number }> = [
  { label: 'Slow', ms: 380 },
  { label: 'Normal', ms: 220 },
  { label: 'Fast', ms: 110 },
];

const PUZZLE_STORAGE_KEY = 'mindmoves_puzzle_id_v1';
const FINISH_STORAGE_KEY = 'mindmoves_cube_finish_v1';

function loadSavedPuzzleId(): PuzzleId {
  try {
    const val = window.localStorage.getItem(PUZZLE_STORAGE_KEY) as PuzzleId | null;
    if (val && PUZZLE_LIST.some((p) => p.id === val)) return val;
  } catch {
    // ignore
  }
  return '3x3';
}

function loadSavedFinishId(): CubeFinishId {
  try {
    const val = window.localStorage.getItem(FINISH_STORAGE_KEY) as CubeFinishId | null;
    if (val && CUBE_FINISHES.some((f) => f.id === val)) return val;
  } catch {
    // ignore
  }
  return 'classic';
}

function formatTimer(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${String(hrs).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths}`;
}

function parseCustomMoves(
  raw: string,
  puzzleKind: 'cube' | 'pyraminx',
  size: number
): { cubeMoves?: AnyCubeMove[]; pyraMoves?: PyraminxMove[]; error?: string } {
  const tokens = raw
    .trim()
    .replace(/[’′`]/g, "'")
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return { error: 'Enter moves separated by spaces.' };
  }
  if (tokens.length > 60) {
    return { error: 'Keep custom scrambles to 60 moves or fewer.' };
  }

  if (puzzleKind === 'pyraminx') {
    const valid = new Set(['U', 'L', 'R', 'B', 'u', 'l', 'r', 'b']);
    const moves: PyraminxMove[] = [];
    for (const t of tokens) {
      if (!valid.has(t[0]) || (t.length > 1 && t.slice(1) !== "'")) {
        return { error: `Unknown Pyraminx move "${t}". Use U, L, R, B or tips u, l, r, b with optional '.` };
      }
      moves.push(t as PyraminxMove);
    }
    return { pyraMoves: moves };
  }

  const validBases =
    size % 2 === 1
      ? new Set(['R', 'L', 'U', 'D', 'F', 'B', 'M', 'E', 'S'])
      : new Set(['R', 'L', 'U', 'D', 'F', 'B']);
  const cubeMoves: AnyCubeMove[] = [];
  for (const t of tokens) {
    const innerSlice = t.startsWith('2');
    const trimmed = innerSlice ? t.slice(1) : t;
    if (trimmed.length === 0) {
      return { error: `Unknown move "${t}".` };
    }
    const base = trimmed[0].toUpperCase();
    const rest = trimmed.slice(1);
    const isSlice = base === 'M' || base === 'E' || base === 'S';
    const wide = !innerSlice && !isSlice && rest.startsWith('w');
    const mod = wide ? rest.slice(1) : rest;
    if (!validBases.has(base) || (innerSlice && isSlice) || (mod !== '' && mod !== "'" && mod !== '2')) {
      return {
        error: isSlice
          ? `Unknown slice move "${t}". Use M, E, S (optional ', 2).`
          : `Unknown move "${t}". Use R, L, U, D, F, B${size % 2 === 1 ? ', M, E, S' : ''} (optional 2-prefix, w, ', 2).`,
      };
    }
    if (size < 4 && (wide || innerSlice)) {
      return { error: `Layer move "${t}" is for 4×4 and 5×5 cubes.` };
    }
    cubeMoves.push(`${innerSlice ? '2' : ''}${base}${wide ? 'w' : ''}${mod}` as AnyCubeMove);
  }
  return { cubeMoves };
}

export const CubeSolveScreen: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const wantsDaily = searchParams.get('daily') === '1';
  const recordCubeSolve = useAppStore((s) => s.recordCubeSolve);
  const addXp = useAppStore((s) => s.addXp);
  const cubeSolves = useAppStore((s) => s.cubeSolves);
  const soundEnabled = useAppStore((s) => s.preferences.soundEnabled);
  const cubeSpeedMs = useAppStore((s) => s.preferences.cubeSpeedMs);
  const updatePreferences = useAppStore((s) => s.updatePreferences);

  const cubeRef = useRef<MultiCube3DHandle | null>(null);
  const pyraRef = useRef<Pyraminx3DHandle | null>(null);

  const [puzzleId, setPuzzleId] = useState<PuzzleId>(() => loadSavedPuzzleId());
  const [finishId, setFinishId] = useState<CubeFinishId>(() => loadSavedFinishId());
  const activePuzzle = useMemo(() => getPuzzleMeta(puzzleId), [puzzleId]);
  const isPyraminx = activePuzzle.kind === 'pyraminx';

  const [activeTab, setActiveTab] = useState<CubeModeTab>('solve');

  // N×N Cube state (also used for Mirror Silver & Gold Mirror)
  const [cubeState, setCubeState] = useState<CubieNState[]>(() =>
    createSolvedNCube(getPuzzleMeta(loadSavedPuzzleId()).size)
  );
  // Pyraminx state
  const [pyraState, setPyraState] = useState<PyraminxSticker[]>(() => createSolvedPyraminx());

  const [historyFromSolved, setHistoryFromSolved] = useState<string[]>([]);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [lastScrambleText, setLastScrambleText] = useState('');
  const [hasScrambled, setHasScrambled] = useState(false);
  const [moveCount, setMoveCount] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [assisted, setAssisted] = useState(false);
  const [isBusyAnimating, setIsBusyAnimating] = useState(false);
  const [isDailyChallenge, setIsDailyChallenge] = useState(false);
  const [solvedBanner, setSolvedBanner] = useState<string | null>(null);
  const [hintText, setHintText] = useState<string | null>(null);
  const [hintMove, setHintMove] = useState<string | null>(null);

  // Options
  const [difficulty, setDifficulty] = useState<ScrambleDifficulty>('medium');
  const [inspectionEnabled, setInspectionEnabled] = useState(false);
  const [inspectionRemaining, setInspectionRemaining] = useState<number | null>(null);
  const [showCustomScramble, setShowCustomScramble] = useState(false);
  const [customScrambleInput, setCustomScrambleInput] = useState('');
  const [customScrambleError, setCustomScrambleError] = useState<string | null>(null);
  const [showControlsPopover, setShowControlsPopover] = useState(false);

  // Patterns & Drills
  const [activePatternId, setActivePatternId] = useState<string | null>(null);
  const [activeDrillId, setActiveDrillId] = useState<string | null>(null);
  const [drillStepIndex, setDrillStepIndex] = useState(0);
  const [drillFeedback, setDrillFeedback] = useState<string | null>(null);
  const [drillProgress, setDrillProgress] = useState<Record<string, DrillProgress>>(() =>
    loadDrillProgress()
  );

  // Refs synced for imperative animation callbacks
  const timerStartRef = useRef<number | null>(null);
  const drillStartMsRef = useRef<number | null>(null);
  const pendingModeRef = useRef<'normal' | 'scramble' | 'undo' | 'redo' | 'pattern' | 'demo'>('normal');
  const pendingMovesLeftRef = useRef(0);
  const pendingOrigMoveRef = useRef<string | null>(null);
  const shouldStartInspectionRef = useRef(false);
  const autoSolvingRef = useRef(false);
  const autoSolveQueueRef = useRef<string[]>([]);

  const puzzleRef = useRef(activePuzzle);
  const cubeStateRef = useRef(cubeState);
  const pyraStateRef = useRef(pyraState);
  const historyRef = useRef(historyFromSolved);
  const undoStackRef = useRef(undoStack);
  const redoStackRef = useRef(redoStack);
  const hasScrambledRef = useRef(hasScrambled);
  const timerRunningRef = useRef(timerRunning);
  const moveCountRef = useRef(moveCount);
  const elapsedMsRef = useRef(elapsedMs);
  const assistedRef = useRef(assisted);
  const lastScrambleRef = useRef(lastScrambleText);
  const inspectionEnabledRef = useRef(inspectionEnabled);
  const activeDrillIdRef = useRef(activeDrillId);
  const drillStepIndexRef = useRef(drillStepIndex);
  const activeTabRef = useRef(activeTab);
  const isBusyRef = useRef(isBusyAnimating);
  const isDailyChallengeRef = useRef(isDailyChallenge);
  const dailyBootstrappedRef = useRef(false);
  const hintMoveRef = useRef<string | null>(hintMove);

  puzzleRef.current = activePuzzle;
  cubeStateRef.current = cubeState;
  pyraStateRef.current = pyraState;
  historyRef.current = historyFromSolved;
  undoStackRef.current = undoStack;
  redoStackRef.current = redoStack;
  hasScrambledRef.current = hasScrambled;
  timerRunningRef.current = timerRunning;
  moveCountRef.current = moveCount;
  elapsedMsRef.current = elapsedMs;
  assistedRef.current = assisted;
  lastScrambleRef.current = lastScrambleText;
  inspectionEnabledRef.current = inspectionEnabled;
  activeDrillIdRef.current = activeDrillId;
  drillStepIndexRef.current = drillStepIndex;
  activeTabRef.current = activeTab;
  isBusyRef.current = isBusyAnimating;
  isDailyChallengeRef.current = isDailyChallenge;
  hintMoveRef.current = hintMove;

  const bestSolveMs = useMemo(() => {
    const unassisted = cubeSolves.filter(
      (s) => !s.assisted && (s.puzzleId ?? '3x3') === puzzleId
    );
    if (unassisted.length === 0) return null;
    return Math.min(...unassisted.map((s) => s.timeMs));
  }, [cubeSolves, puzzleId]);

  const isCurrentlySolved = useMemo(() => {
    if (isPyraminx) return isPyraminxSolved(pyraState);
    return isNCubeSolved(cubeState, activePuzzle.size);
  }, [activePuzzle.size, cubeState, isPyraminx, pyraState]);

  useEffect(() => {
    if (!timerRunning) return;
    timerStartRef.current = Date.now() - elapsedMsRef.current;
    const id = window.setInterval(() => {
      if (timerStartRef.current !== null) {
        const next = Date.now() - timerStartRef.current;
        elapsedMsRef.current = next;
        setElapsedMs(next);
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (inspectionRemaining === null || inspectionRemaining <= 0) return;
    const id = window.setTimeout(() => {
      setInspectionRemaining((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          if (hasScrambledRef.current && !timerRunningRef.current) {
            timerRunningRef.current = true;
            setTimerRunning(true);
          }
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearTimeout(id);
  }, [inspectionRemaining]);

  const resetLogicalState = useCallback(
    (targetPuzzle = puzzleRef.current, preservePattern = false) => {
      if (targetPuzzle.kind === 'pyraminx') {
        const fresh = createSolvedPyraminx();
        pyraStateRef.current = fresh;
        setPyraState(fresh);
      } else {
        const fresh = createSolvedNCube(targetPuzzle.size);
        cubeStateRef.current = fresh;
        setCubeState(fresh);
      }
      historyRef.current = [];
      setHistoryFromSolved([]);
      undoStackRef.current = [];
      setUndoStack([]);
      redoStackRef.current = [];
      setRedoStack([]);
      lastScrambleRef.current = '';
      setLastScrambleText('');
      hasScrambledRef.current = false;
      setHasScrambled(false);
      moveCountRef.current = 0;
      setMoveCount(0);
      elapsedMsRef.current = 0;
      setElapsedMs(0);
      timerRunningRef.current = false;
      setTimerRunning(false);
      setInspectionRemaining(null);
      setSolvedBanner(null);
      setHintText(null);
      hintMoveRef.current = null;
      setHintMove(null);
      assistedRef.current = false;
      setAssisted(false);
      autoSolvingRef.current = false;
      autoSolveQueueRef.current = [];
      pendingModeRef.current = 'normal';
      pendingMovesLeftRef.current = 0;
      pendingOrigMoveRef.current = null;
      shouldStartInspectionRef.current = false;
      isDailyChallengeRef.current = false;
      setIsDailyChallenge(false);
      if (!preservePattern) setActivePatternId(null);
      setDrillFeedback(null);
    },
    []
  );

  const handleSelectPuzzle = useCallback(
    (nextId: PuzzleId) => {
      if (isBusyRef.current) return;
      const meta = getPuzzleMeta(nextId);
      setPuzzleId(nextId);
      puzzleRef.current = meta;
      setActiveDrillId(null);
      activeDrillIdRef.current = null;
      setCustomScrambleError(null);
      resetLogicalState(meta);
      try {
        window.localStorage.setItem(PUZZLE_STORAGE_KEY, nextId);
      } catch {
        // ignore
      }
    },
    [resetLogicalState]
  );

  const handleSelectFinish = (nextFinish: CubeFinishId) => {
    setFinishId(nextFinish);
    try {
      window.localStorage.setItem(FINISH_STORAGE_KEY, nextFinish);
    } catch {
      // ignore
    }
  };

  const commitSharedMove = (move: string, nowSolved: boolean, matchesHint = false) => {
    soundFx.cubeTurn(soundEnabled);

    const nextHistory = [...historyRef.current, move];
    historyRef.current = nextHistory;
    setHistoryFromSolved(nextHistory);

    const mode = pendingModeRef.current;

    if (mode === 'scramble' || mode === 'pattern' || mode === 'demo') {
      if (pendingMovesLeftRef.current > 0) pendingMovesLeftRef.current--;
      if (pendingMovesLeftRef.current <= 0) pendingModeRef.current = 'normal';
      return;
    }

    if (mode === 'undo') {
      const orig = pendingOrigMoveRef.current;
      pendingOrigMoveRef.current = null;
      pendingModeRef.current = 'normal';
      if (orig) {
        const nextUndo = undoStackRef.current.slice(0, -1);
        undoStackRef.current = nextUndo;
        setUndoStack(nextUndo);
        const nextRedo = [...redoStackRef.current, orig];
        redoStackRef.current = nextRedo;
        setRedoStack(nextRedo);
        const dec = Math.max(0, moveCountRef.current - 1);
        moveCountRef.current = dec;
        setMoveCount(dec);
      }
      return;
    }

    if (mode === 'redo') {
      const orig = pendingOrigMoveRef.current;
      pendingOrigMoveRef.current = null;
      pendingModeRef.current = 'normal';
      if (orig) {
        const nextRedo = redoStackRef.current.slice(0, -1);
        redoStackRef.current = nextRedo;
        setRedoStack(nextRedo);
        const nextUndo = [...undoStackRef.current, orig];
        undoStackRef.current = nextUndo;
        setUndoStack(nextUndo);
        const inc = moveCountRef.current + 1;
        moveCountRef.current = inc;
        setMoveCount(inc);
      }
      return;
    }

    if (!autoSolvingRef.current) {
      const nextUndo = [...undoStackRef.current, move];
      undoStackRef.current = nextUndo;
      setUndoStack(nextUndo);
      if (redoStackRef.current.length > 0) {
        redoStackRef.current = [];
        setRedoStack([]);
      }
    }

    const nextCount = moveCountRef.current + 1;
    moveCountRef.current = nextCount;
    setMoveCount(nextCount);

    // Algorithm Drill progression (3x3 / Mirror)
    if (activeDrillIdRef.current && !autoSolvingRef.current) {
      const drill = CUBE_ALGORITHMS.find((d) => d.id === activeDrillIdRef.current);
      if (drill) {
        const expected = drill.moves[drillStepIndexRef.current];
        if (move === expected) {
          if (drillStepIndexRef.current === 0 && drillStartMsRef.current === null) {
            drillStartMsRef.current = Date.now();
          }
          const nextIdx = drillStepIndexRef.current + 1;
          setDrillFeedback(null);
          if (nextIdx >= drill.moves.length) {
            const elapsed =
              drillStartMsRef.current !== null ? Math.max(200, Date.now() - drillStartMsRef.current) : null;
            drillStartMsRef.current = null;
            setDrillProgress((prev) => {
              const existing = prev[drill.id] ?? { completions: 0, bestMs: null };
              const updated: Record<string, DrillProgress> = {
                ...prev,
                [drill.id]: {
                  completions: existing.completions + 1,
                  bestMs:
                    elapsed !== null
                      ? existing.bestMs === null
                        ? elapsed
                        : Math.min(existing.bestMs, elapsed)
                      : existing.bestMs,
                },
              };
              saveDrillProgress(updated);
              return updated;
            });
            soundFx.victory(soundEnabled);
            setSolvedBanner(
              elapsed !== null
                ? `${drill.name} completed in ${formatCubeTimeMs(elapsed)}!`
                : `${drill.name} completed!`
            );
            setDrillStepIndex(0);
            drillStepIndexRef.current = 0;
            setHintMove(drill.moves[0]);
            setHintText(`Repeat ${drill.name}: ${describeAnyMove(drill.moves[0])}`);
          } else {
            drillStepIndexRef.current = nextIdx;
            setDrillStepIndex(nextIdx);
            const nm = drill.moves[nextIdx];
            setHintMove(nm);
            setHintText(`Step ${nextIdx + 1}/${drill.moves.length}: ${describeAnyMove(nm)}`);
          }
        } else {
          setDrillFeedback(`Played ${move}, expected ${expected}. Press Undo or follow the arrow.`);
        }
        return;
      }
    }

    // Clear hint arrow immediately only after the actual cube state matches the hinted move
    if (matchesHint && !activeDrillIdRef.current && !autoSolvingRef.current) {
      hintMoveRef.current = null;
      setHintMove(null);
      setHintText(null);
    }

    if (!nowSolved && hasScrambledRef.current && !timerRunningRef.current && !autoSolvingRef.current) {
      setInspectionRemaining(null);
      timerRunningRef.current = true;
      setTimerRunning(true);
    }

    if (nowSolved && (hasScrambledRef.current || autoSolvingRef.current)) {
      timerRunningRef.current = false;
      setTimerRunning(false);
      setInspectionRemaining(null);
      setHintText(null);
      hintMoveRef.current = null;
      setHintMove(null);
      setActivePatternId(null);
      soundFx.victory(soundEnabled);

      const label = puzzleRef.current.name;
      setSolvedBanner(
        autoSolvingRef.current
          ? `${label} restored to solved state (${nextCount} moves).`
          : `${label} solved in ${formatTimer(elapsedMsRef.current)} (${nextCount} moves)!`
      );

      if (hasScrambledRef.current) {
        const wasAssisted = assistedRef.current || autoSolvingRef.current;
        recordCubeSolve({
          id: `cube-${Date.now()}`,
          solvedAt: new Date().toISOString(),
          timeMs: Math.max(500, elapsedMsRef.current),
          movesCount: nextCount,
          scramble: lastScrambleRef.current || 'Manual',
          assisted: wasAssisted,
          puzzleId: puzzleRef.current.id,
        });
        if (isDailyChallengeRef.current && !wasAssisted) {
          const dailyRes = markDailyCubeComplete();
          if (dailyRes.newlyCompleted) {
            addXp(
              dailyRes.xpAwarded,
              dailyRes.bothJustCompleted
                ? `Daily Duo Complete! +${dailyRes.xpAwarded} XP`
                : `Daily Cube Complete! +${dailyRes.xpAwarded} XP`
            );
          }
        }
      }

      isDailyChallengeRef.current = false;
      setIsDailyChallenge(false);
      hasScrambledRef.current = false;
      setHasScrambled(false);
      autoSolvingRef.current = false;
      autoSolveQueueRef.current = [];
      historyRef.current = [];
      setHistoryFromSolved([]);
      undoStackRef.current = [];
      setUndoStack([]);
      redoStackRef.current = [];
      setRedoStack([]);
      return;
    }

    if (autoSolvingRef.current && autoSolveQueueRef.current.length > 0) {
      autoSolveQueueRef.current = autoSolveQueueRef.current.slice(1);
      const nextStep = autoSolveQueueRef.current[0] ?? null;
      const remaining = autoSolveQueueRef.current.length;
      setHintMove(nextStep);
      if (nextStep) {
        setHintText(`Solving (${remaining} left): ${describeAnyMove(nextStep)}`);
      }
    }
  };

  const handleCubeMoveCommitted = (move: AnyCubeMove) => {
    const size = puzzleRef.current.size;
    const prevState = cubeStateRef.current;
    const nextState = applyAnyCubeMove(prevState, move, size);
    const activeHint = hintMoveRef.current;
    let matchesHint = false;
    if (
      activeHint &&
      !activeDrillIdRef.current &&
      !autoSolvingRef.current &&
      pendingModeRef.current === 'normal'
    ) {
      const expectedState = applyAnyCubeMove(prevState, activeHint as AnyCubeMove, size);
      matchesHint = areCubeStatesEqual(nextState, expectedState);
    }
    cubeStateRef.current = nextState;
    setCubeState(nextState);
    commitSharedMove(move, isNCubeSolved(nextState, size), matchesHint);
  };

  const handlePyraMoveCommitted = (move: PyraminxMove) => {
    const prevState = pyraStateRef.current;
    const nextState = applyPyraminxMove(prevState, move);
    const activeHint = hintMoveRef.current;
    let matchesHint = false;
    if (
      activeHint &&
      !activeDrillIdRef.current &&
      !autoSolvingRef.current &&
      pendingModeRef.current === 'normal'
    ) {
      const expectedState = applyPyraminxMove(prevState, activeHint as PyraminxMove);
      matchesHint = arePyraStatesEqual(nextState, expectedState);
    }
    pyraStateRef.current = nextState;
    setPyraState(nextState);
    commitSharedMove(move, isPyraminxSolved(nextState), matchesHint);
  };

  const handleQueueIdle = () => {
    setIsBusyAnimating(false);
    isBusyRef.current = false;
    if (shouldStartInspectionRef.current && hasScrambledRef.current) {
      shouldStartInspectionRef.current = false;
      setInspectionRemaining(15);
    }
    if (autoSolvingRef.current) {
      autoSolvingRef.current = false;
      autoSolveQueueRef.current = [];
      setHintMove(null);
      setHintText(null);
    }
  };

  const runScramble = useCallback(
    (seq: string[], targetPuzzle = puzzleRef.current) => {
      if (isBusyRef.current || seq.length === 0) return;
      setActiveDrillId(null);
      activeDrillIdRef.current = null;
      setActivePatternId(null);
      setSolvedBanner(null);
      setHintText(null);
      hintMoveRef.current = null;
      setHintMove(null);
      setDrillFeedback(null);
      setAssisted(false);
      assistedRef.current = false;
      autoSolvingRef.current = false;
      undoStackRef.current = [];
      setUndoStack([]);
      redoStackRef.current = [];
      setRedoStack([]);
      moveCountRef.current = 0;
      setMoveCount(0);
      elapsedMsRef.current = 0;
      setElapsedMs(0);
      timerRunningRef.current = false;
      setTimerRunning(false);
      setInspectionRemaining(null);
      historyRef.current = [];
      setHistoryFromSolved([]);

      const text = seq.join(' ');
      lastScrambleRef.current = text;
      setLastScrambleText(text);
      hasScrambledRef.current = true;
      setHasScrambled(true);
      setIsBusyAnimating(true);
      isBusyRef.current = true;
      pendingModeRef.current = 'scramble';
      pendingMovesLeftRef.current = seq.length;
      shouldStartInspectionRef.current = inspectionEnabledRef.current;

      if (targetPuzzle.kind === 'pyraminx') {
        const fresh = createSolvedPyraminx();
        pyraStateRef.current = fresh;
        setPyraState(fresh);
        pyraRef.current?.resetAndEnqueue(fresh, seq as PyraminxMove[]);
      } else {
        const fresh = createSolvedNCube(targetPuzzle.size);
        cubeStateRef.current = fresh;
        setCubeState(fresh);
        cubeRef.current?.resetAndEnqueue(fresh, seq as AnyCubeMove[]);
      }
    },
    []
  );

  const handleScramble = useCallback(() => {
    isDailyChallengeRef.current = false;
    setIsDailyChallenge(false);
    const baseLen = SCRAMBLE_LENGTHS[difficulty].moves;
    const adjusted =
      puzzleRef.current.size >= 4
        ? Math.round(baseLen * 1.4)
        : puzzleRef.current.kind === 'pyraminx'
          ? Math.max(6, Math.round(baseLen * 0.9))
          : baseLen;
    if (puzzleRef.current.kind === 'pyraminx') {
      runScramble(generatePyraminxScramble(adjusted));
    } else {
      runScramble(generateScrambleForSize(puzzleRef.current.size, adjusted));
    }
  }, [difficulty, runScramble]);

  // Launch today's deterministic 3x3 Daily Scramble when navigated with ?daily=1
  useEffect(() => {
    if (!wantsDaily || dailyBootstrappedRef.current) return;
    dailyBootstrappedRef.current = true;
    const meta3 = getPuzzleMeta('3x3');
    setPuzzleId('3x3');
    puzzleRef.current = meta3;
    setActiveTab('solve');
    setSearchParams({}, { replace: true });
    const tid = window.setTimeout(() => {
      const scramble = getDailyCubeScramble();
      runScramble(scramble, meta3);
      isDailyChallengeRef.current = true;
      setIsDailyChallenge(true);
      setHintText("Today's Daily Scramble is loaded! Solve unassisted to earn +75 XP.");
    }, 180);
    return () => window.clearTimeout(tid);
  }, [runScramble, setSearchParams, wantsDaily]);

  const handleApplyCustomScramble = (e: React.FormEvent) => {
    e.preventDefault();
    const res = parseCustomMoves(customScrambleInput, activePuzzle.kind, activePuzzle.size);
    if (res.error) {
      setCustomScrambleError(res.error);
      return;
    }
    setCustomScrambleError(null);
    setShowCustomScramble(false);
    setActiveTab('solve');
    if (res.pyraMoves) runScramble(res.pyraMoves);
    else if (res.cubeMoves) runScramble(res.cubeMoves);
  };

  const handleRetryScramble = (scramble: string) => {
    const res = parseCustomMoves(scramble, activePuzzle.kind, activePuzzle.size);
    if (res.error) {
      // Fall back to 3x3 if the saved scramble was from a 3x3 cube
      const parsed3 = parseScrambleInput(scramble);
      if (parsed3.error || parsed3.moves.length === 0) return;
      handleSelectPuzzle('3x3');
      setActiveTab('solve');
      window.setTimeout(() => runScramble(parsed3.moves, getPuzzleMeta('3x3')), 60);
      return;
    }
    setActiveTab('solve');
    if (res.pyraMoves) runScramble(res.pyraMoves);
    else if (res.cubeMoves) runScramble(res.cubeMoves);
  };

  const handleTurn = useCallback((move: string) => {
    if (isBusyRef.current) return;
    setSolvedBanner(null);
    pendingModeRef.current = 'normal';
    if (puzzleRef.current.kind === 'pyraminx') {
      pyraRef.current?.enqueueMove(move as PyraminxMove);
    } else {
      cubeRef.current?.enqueueMove(move as AnyCubeMove);
    }
  }, []);

  const handleUndo = useCallback(() => {
    if (isBusyRef.current || undoStackRef.current.length === 0) return;
    const lastMove = undoStackRef.current[undoStackRef.current.length - 1];
    pendingModeRef.current = 'undo';
    pendingOrigMoveRef.current = lastMove;
    setDrillFeedback(null);
    if (puzzleRef.current.kind === 'pyraminx') {
      pyraRef.current?.enqueueMove(invertPyraminxMove(lastMove as PyraminxMove));
    } else {
      cubeRef.current?.enqueueMove(invertAnyCubeMove(lastMove as AnyCubeMove));
    }
  }, []);

  const handleRedo = useCallback(() => {
    if (isBusyRef.current || redoStackRef.current.length === 0) return;
    const nextMove = redoStackRef.current[redoStackRef.current.length - 1];
    pendingModeRef.current = 'redo';
    pendingOrigMoveRef.current = nextMove;
    setDrillFeedback(null);
    if (puzzleRef.current.kind === 'pyraminx') {
      pyraRef.current?.enqueueMove(nextMove as PyraminxMove);
    } else {
      cubeRef.current?.enqueueMove(nextMove as AnyCubeMove);
    }
  }, []);

  const handleReset = useCallback(() => {
    if (isBusyRef.current) return;
    setActiveDrillId(null);
    activeDrillIdRef.current = null;
    resetLogicalState(puzzleRef.current);
    if (puzzleRef.current.kind === 'pyraminx') pyraRef.current?.resetCamera();
    else cubeRef.current?.resetCamera();
  }, [resetLogicalState]);

  const computeCurrentSolution = (): string[] => {
    if (puzzleRef.current.kind === 'pyraminx') {
      return computePyraminxSolution(
        pyraStateRef.current,
        historyRef.current as PyraminxMove[]
      );
    }
    return computeAnyCubeSolution(
      cubeStateRef.current,
      historyRef.current as AnyCubeMove[],
      puzzleRef.current.size
    );
  };

  const handleHint = () => {
    if (activeDrillId) {
      const drill = CUBE_ALGORITHMS.find((d) => d.id === activeDrillId);
      if (drill) {
        const expected = drill.moves[drillStepIndex];
        setHintMove(expected);
        setHintText(`Step ${drillStepIndex + 1}/${drill.moves.length}: ${describeAnyMove(expected)}`);
      }
      return;
    }
    const moves = computeCurrentSolution();
    if (moves.length === 0) {
      setHintMove(null);
      setHintText('Already solved! Tap Scramble for a fresh challenge.');
      return;
    }
    assistedRef.current = true;
    setAssisted(true);
    hintMoveRef.current = moves[0];
    setHintMove(moves[0]);
    setHintText(`Next step (${moves.length} left): ${describeAnyMove(moves[0])}`);
  };

  const handleAutoSolve = () => {
    if (isBusyAnimating) return;
    const moves = computeCurrentSolution();
    if (moves.length === 0) {
      setHintMove(null);
      setHintText('Already solved!');
      return;
    }
    setActiveDrillId(null);
    activeDrillIdRef.current = null;
    assistedRef.current = true;
    setAssisted(true);
    autoSolvingRef.current = true;
    autoSolveQueueRef.current = [...moves];
    setIsBusyAnimating(true);
    isBusyRef.current = true;
    pendingModeRef.current = 'normal';
    setHintMove(moves[0]);
    setHintText(`Solving (${moves.length} left): ${describeAnyMove(moves[0])}`);
    if (puzzleRef.current.kind === 'pyraminx') {
      pyraRef.current?.enqueueSequence(moves as PyraminxMove[]);
    } else {
      cubeRef.current?.enqueueSequence(moves as AnyCubeMove[]);
    }
  };

  const ensure3x3Compatible = (): boolean => {
    if (puzzleRef.current.kind === 'cube' && puzzleRef.current.size === 3) {
      return true;
    }
    const meta3 = getPuzzleMeta('3x3');
    setPuzzleId('3x3');
    puzzleRef.current = meta3;
    try {
      window.localStorage.setItem(PUZZLE_STORAGE_KEY, '3x3');
    } catch {
      // ignore
    }
    return false;
  };

  const handleApplyPattern = (pattern: CubePattern) => {
    if (isBusyRef.current) return;
    const was3x3 = ensure3x3Compatible();
    const target = was3x3 ? puzzleRef.current : getPuzzleMeta('3x3');
    setActiveDrillId(null);
    activeDrillIdRef.current = null;
    resetLogicalState(target, true);
    setActivePatternId(pattern.id);
    setIsBusyAnimating(true);
    isBusyRef.current = true;
    pendingModeRef.current = 'pattern';
    pendingMovesLeftRef.current = pattern.moves.length;
    setHintText(`Showing ${pattern.name} (${pattern.moves.length} moves). Tap Auto Solve to restore.`);
    window.setTimeout(() => {
      cubeRef.current?.resetAndEnqueue(createSolvedNCube(3), pattern.moves as AnyCubeMove[]);
    }, was3x3 ? 0 : 80);
  };

  const handleStartDrill = (drill: CubeAlgorithmDrill) => {
    if (isBusyRef.current) return;
    const was3x3 = ensure3x3Compatible();
    const target = was3x3 ? puzzleRef.current : getPuzzleMeta('3x3');
    resetLogicalState(target);
    setActiveDrillId(drill.id);
    activeDrillIdRef.current = drill.id;
    setDrillStepIndex(0);
    drillStepIndexRef.current = 0;
    drillStartMsRef.current = null;
    setDrillFeedback(null);
    setHintMove(drill.moves[0]);
    setHintText(`Step 1/${drill.moves.length}: ${describeAnyMove(drill.moves[0])}`);
  };

  const handleDemoDrill = (drill: CubeAlgorithmDrill) => {
    if (isBusyRef.current) return;
    const was3x3 = ensure3x3Compatible();
    const target = was3x3 ? puzzleRef.current : getPuzzleMeta('3x3');
    setActiveDrillId(null);
    activeDrillIdRef.current = null;
    resetLogicalState(target);
    setIsBusyAnimating(true);
    isBusyRef.current = true;
    pendingModeRef.current = 'demo';
    pendingMovesLeftRef.current = drill.moves.length;
    setHintText(`Watching ${drill.name}: ${drill.moves.join(' ')}`);
    window.setTimeout(() => {
      cubeRef.current?.resetAndEnqueue(createSolvedNCube(3), drill.moves as AnyCubeMove[]);
    }, was3x3 ? 0 : 80);
  };

  const handleStopDrill = () => {
    setActiveDrillId(null);
    activeDrillIdRef.current = null;
    setDrillStepIndex(0);
    drillStepIndexRef.current = 0;
    setDrillFeedback(null);
    hintMoveRef.current = null;
    setHintMove(null);
    setHintText(null);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === ' ' && activeTabRef.current === 'solve' && !isBusyRef.current) {
        e.preventDefault();
        handleScramble();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const upper = e.key.toUpperCase();
      if (puzzleRef.current.kind === 'pyraminx') {
        if (['U', 'L', 'R', 'B'].includes(upper)) {
          e.preventDefault();
          handleTurn(e.shiftKey ? `${upper}'` : upper);
        }
      } else if (
        ['R', 'L', 'U', 'D', 'F', 'B'].includes(upper) ||
        (puzzleRef.current.size % 2 === 1 && ['M', 'E', 'S'].includes(upper))
      ) {
        e.preventDefault();
        handleTurn((e.shiftKey ? `${upper}'` : upper) as CubeMove);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleScramble, handleTurn, handleUndo]);

  const turnAnimMs = isBusyAnimating ? Math.max(85, Math.round(cubeSpeedMs * 0.7)) : cubeSpeedMs;

  return (
    <div className="px-4 pt-3 pb-36 max-w-md mx-auto lg:max-w-5xl">
      {/* Compact Header */}
      <header className="flex items-center justify-between mb-2">
        <button
          type="button"
          onClick={() => navigate('/cube')}
          aria-label="Back to Cube Academy"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <div className="text-center">
          <h1 className="text-lg font-bold text-white leading-tight">
            {isDailyChallenge ? 'Daily 3×3 Scramble' : activePuzzle.name}
          </h1>
          <p className="font-mono text-xl font-bold text-sky-300 tabular-nums mt-0.5">
            {formatTimer(elapsedMs)}
          </p>
          {inspectionRemaining !== null && (
            <p
              className={`text-xs font-semibold tabular-nums ${
                inspectionRemaining <= 5 ? 'text-amber-300' : 'text-cyan-300'
              }`}
            >
              Inspecting · {inspectionRemaining}s
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowControlsPopover((v) => !v)}
          aria-label="Cube options"
          className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
            showControlsPopover
              ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
              : 'bg-white/5 hover:bg-white/10 text-slate-200'
          }`}
        >
          <SlidersHorizontal className="w-5 h-5" />
        </button>
      </header>

      {/* Quick one-tap puzzle strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 mb-2 mm-scrollbar">
        {PUZZLE_LIST.map((p) => {
          const active = p.id === puzzleId;
          return (
            <button
              key={p.id}
              type="button"
              disabled={isBusyAnimating}
              onClick={() => handleSelectPuzzle(p.id)}
              className={`h-8 px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors border disabled:opacity-45 ${
                active
                  ? 'bg-cyan-500/25 border-cyan-300/70 text-white'
                  : 'bg-[#121638] border-indigo-400/20 text-slate-300 hover:text-white'
              }`}
            >
              {p.shortName}
            </button>
          );
        })}
      </div>

      {/* Expandable Speed & Finish Options */}
      {showControlsPopover && (
        <div className="mm-card rounded-2xl p-3.5 mb-3 space-y-3 border border-indigo-400/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">Turn Speed</span>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0D1230]">
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt.ms}
                  type="button"
                  onClick={() => updatePreferences({ cubeSpeedMs: opt.ms })}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    cubeSpeedMs === opt.ms
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">Surface Design</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {CUBE_FINISHES.map((fin) => (
                <button
                  key={fin.id}
                  type="button"
                  onClick={() => handleSelectFinish(fin.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer border transition-colors whitespace-nowrap ${
                    finishId === fin.id
                      ? 'bg-[#1D245A] border-cyan-400/60 text-white'
                      : 'bg-[#0D1230] border-indigo-400/20 text-slate-300 hover:text-white'
                  }`}
                >
                  <span className="flex -space-x-0.5" aria-hidden="true">
                    <span className={`w-2.5 h-2.5 rounded-full ${fin.accentClasses[0]}`} />
                    <span className={`w-2.5 h-2.5 rounded-full ${fin.accentClasses[1]}`} />
                    <span className={`w-2.5 h-2.5 rounded-full ${fin.accentClasses[2]}`} />
                  </span>
                  {fin.name}
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Keyboard: {isPyraminx ? 'U, L, R, B' : activePuzzle.size % 2 === 1 ? 'R, L, U, D, F, B, M, E, S' : 'R, L, U, D, F, B'} to turn (Shift for prime) · Space to scramble · Ctrl+Z to undo.
          </p>
        </div>
      )}

      <div className="lg:grid lg:grid-cols-2 lg:gap-6 lg:items-start">
        {/* Left: Persistent 3D Puzzle Viewport & Controls */}
        <div className="space-y-2.5">
          <div className="relative">
            {isPyraminx ? (
              <Pyraminx3D
                ref={pyraRef}
                stickers={pyraState}
                hintMove={hintMove as PyraminxMove | null}
                animDurationMs={turnAnimMs}
                onMoveCommitted={handlePyraMoveCommitted}
                onQueueIdle={handleQueueIdle}
              />
            ) : (
              <MultiCube3D
                ref={cubeRef}
                size={activePuzzle.size}
                cubeState={cubeState}
                finish={finishId}
                mirrorStyle={activePuzzle.mirrorStyle}
                hintMove={hintMove as AnyCubeMove | null}
                animDurationMs={turnAnimMs}
                onMoveCommitted={handleCubeMoveCommitted}
                onQueueIdle={handleQueueIdle}
              />
            )}
          </div>

          <div className="text-center space-y-0.5">
            <div className="flex items-center justify-center gap-2 text-xs text-slate-400 tabular-nums">
              <span>{moveCount} moves</span>
              <span aria-hidden="true">·</span>
              <span>{bestSolveMs !== null ? `Best ${formatCubeTimeMs(bestSolveMs)}` : 'No PB yet'}</span>
              <span aria-hidden="true">·</span>
              <span>{cubeSolves.length} solves</span>
            </div>
            <p className="text-[11px] text-slate-400/90">
              {isPyraminx
                ? 'Drag any layer or corner tip to turn · drag outside to orbit'
                : 'Drag any layer to turn · drag outside to orbit'}
            </p>
          </div>

          <div className="grid grid-cols-5 gap-2">
            <button
              type="button"
              onClick={() => (isPyraminx ? pyraRef.current?.resetCamera() : cubeRef.current?.resetCamera())}
              className="flex flex-col items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer group"
            >
              <span className="w-11 h-11 rounded-full bg-[#151A44] group-hover:bg-violet-600/50 border border-indigo-400/35 flex items-center justify-center transition-colors">
                <Hand className="w-4 h-4 text-sky-300" />
              </span>
              View
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={isBusyAnimating || undoStack.length === 0}
              className="flex flex-col items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer group disabled:opacity-40"
            >
              <span className="w-11 h-11 rounded-full bg-[#151A44] group-hover:bg-violet-600/50 border border-indigo-400/35 flex items-center justify-center transition-colors">
                <Undo2 className="w-4 h-4 text-white" />
              </span>
              Undo
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={isBusyAnimating || redoStack.length === 0}
              className="flex flex-col items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer group disabled:opacity-40"
            >
              <span className="w-11 h-11 rounded-full bg-[#151A44] group-hover:bg-violet-600/50 border border-indigo-400/35 flex items-center justify-center transition-colors">
                <Redo2 className="w-4 h-4 text-white" />
              </span>
              Redo
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={isBusyAnimating}
              className="flex flex-col items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer group disabled:opacity-40"
            >
              <span className="w-11 h-11 rounded-full bg-[#151A44] group-hover:bg-violet-600/50 border border-indigo-400/35 flex items-center justify-center transition-colors">
                <RotateCcw className="w-4 h-4 text-white" />
              </span>
              Reset
            </button>
            <button
              type="button"
              onClick={handleHint}
              disabled={isBusyAnimating}
              className="flex flex-col items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer group disabled:opacity-40"
            >
              <span className="w-11 h-11 rounded-full bg-[#151A44] group-hover:bg-amber-500/35 border border-amber-400/40 flex items-center justify-center transition-colors">
                <Lightbulb className="w-4 h-4 text-amber-300" />
              </span>
              Hint
            </button>
          </div>

          {/* Adaptive Turn Pad */}
          {(activeTab === 'solve' || activeTab === 'puzzles' || activeTab === 'algorithms') && (
            <div className="mm-card rounded-2xl p-3 space-y-2.5">
              {isPyraminx ? (
                <>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-300 mb-1.5">Layer Turns</p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {PYRA_BODY_BUTTONS.map((mv) => (
                        <button
                          key={mv}
                          type="button"
                          onClick={() => handleTurn(mv)}
                          disabled={isBusyAnimating}
                          className={`h-10 rounded-lg border text-xs font-mono font-bold cursor-pointer transition-colors disabled:opacity-45 ${
                            hintMove === mv
                              ? 'bg-cyan-500/30 border-cyan-300 text-white'
                              : 'bg-[#1A204E] hover:bg-violet-600/60 border-indigo-400/35 text-white'
                          }`}
                        >
                          {mv}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-400 mb-1.5">Corner Tips</p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {PYRA_TIP_BUTTONS.map((mv) => (
                        <button
                          key={mv}
                          type="button"
                          onClick={() => handleTurn(mv)}
                          disabled={isBusyAnimating}
                          className={`h-9 rounded-lg border text-xs font-mono font-bold cursor-pointer transition-colors disabled:opacity-45 ${
                            hintMove === mv
                              ? 'bg-cyan-500/30 border-cyan-300 text-white'
                              : 'bg-[#12173A] hover:bg-violet-600/50 border-indigo-400/25 text-slate-200'
                          }`}
                        >
                          {mv}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-300 mb-1.5">
                      Outer Layer Turns
                    </p>
                    <div className="grid grid-cols-6 gap-1.5">
                      {OUTER_CUBE_BUTTONS.map((mv) => (
                        <button
                          key={mv}
                          type="button"
                          onClick={() => handleTurn(mv)}
                          disabled={isBusyAnimating}
                          className={`h-10 rounded-lg border text-xs font-mono font-bold cursor-pointer transition-colors disabled:opacity-45 ${
                            hintMove === mv
                              ? 'bg-cyan-500/30 border-cyan-300 text-white'
                              : 'bg-[#1A204E] hover:bg-violet-600/60 border-indigo-400/35 text-white'
                          }`}
                        >
                          {mv}
                        </button>
                      ))}
                    </div>
                  </div>
                  {activePuzzle.size % 2 === 1 && (
                    <div>
                      <p className="text-[11px] font-semibold text-slate-400 mb-1.5">
                        Middle Slice Turns
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {SLICE_CUBE_BUTTONS.map((mv) => (
                          <button
                            key={mv}
                            type="button"
                            onClick={() => handleTurn(mv)}
                            disabled={isBusyAnimating}
                            className={`h-9 rounded-lg border text-[11px] font-mono font-bold cursor-pointer transition-colors disabled:opacity-45 ${
                              hintMove === mv
                                ? 'bg-cyan-500/30 border-cyan-300 text-white'
                                : 'bg-[#12173A] hover:bg-violet-600/50 border-indigo-400/25 text-cyan-200'
                            }`}
                          >
                            {mv}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {activePuzzle.size >= 4 && (
                    <>
                      <div>
                        <p className="text-[11px] font-semibold text-slate-400 mb-1.5">
                          Inner Slice Turns
                        </p>
                        <div className="grid grid-cols-6 gap-1.5">
                          {INNER_CUBE_BUTTONS.map((mv) => (
                            <button
                              key={mv}
                              type="button"
                              onClick={() => handleTurn(mv)}
                              disabled={isBusyAnimating}
                              className={`h-9 rounded-lg border text-[11px] font-mono font-bold cursor-pointer transition-colors disabled:opacity-45 ${
                                hintMove === mv
                                  ? 'bg-cyan-500/30 border-cyan-300 text-white'
                                  : 'bg-[#12173A] hover:bg-violet-600/50 border-indigo-400/25 text-sky-200'
                              }`}
                            >
                              {mv}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold text-slate-400 mb-1.5">
                          Wide 2-Layer Turns
                        </p>
                        <div className="grid grid-cols-6 gap-1.5">
                          {WIDE_CUBE_BUTTONS.map((mv) => (
                            <button
                              key={mv}
                              type="button"
                              onClick={() => handleTurn(mv)}
                              disabled={isBusyAnimating}
                              className={`h-9 rounded-lg border text-[11px] font-mono font-bold cursor-pointer transition-colors disabled:opacity-45 ${
                                hintMove === mv
                                  ? 'bg-cyan-500/30 border-cyan-300 text-white'
                                  : 'bg-[#12173A] hover:bg-violet-600/50 border-indigo-400/25 text-cyan-200'
                              }`}
                            >
                              {mv}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Right: Mode Switcher & Contextual Panels */}
        <div className="space-y-3 mt-4 lg:mt-0">
          <div className="grid grid-cols-5 gap-1 p-1 rounded-2xl bg-[#121638] border border-indigo-400/25">
            {(
              [
                { id: 'solve', label: 'Solve' },
                { id: 'puzzles', label: 'Puzzles' },
                { id: 'patterns', label: 'Patterns' },
                { id: 'algorithms', label: 'Drills' },
                { id: 'stats', label: 'Stats' },
              ] as Array<{ id: CubeModeTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-9 rounded-xl text-[11px] sm:text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'mm-btn-primary text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {solvedBanner && (
            <div className="rounded-2xl bg-emerald-500/20 border border-emerald-400/50 p-3 flex items-center justify-between gap-2.5 text-xs sm:text-sm font-semibold text-emerald-100">
              <span className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" />
                <span className="truncate">{solvedBanner}</span>
              </span>
              <button
                type="button"
                onClick={() => setSolvedBanner(null)}
                aria-label="Dismiss banner"
                className="text-emerald-200 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {drillFeedback && (
            <div className="rounded-2xl bg-amber-500/15 border border-amber-400/40 px-3 py-2 text-xs text-amber-100">
              {drillFeedback}
            </div>
          )}

          {hintText && (
            <div className="rounded-2xl bg-[#161B4A] border border-cyan-400/50 p-3 flex items-center gap-3">
              {hintMove && (
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-violet-600/60 to-cyan-500/45 border border-cyan-300/60 flex flex-col items-center justify-center shrink-0 text-white">
                  {hintMove.endsWith('2') ? (
                    <Repeat2 className="w-5 h-5 text-cyan-200" />
                  ) : hintMove.endsWith("'") ? (
                    <RotateCcw className="w-5 h-5 text-cyan-200" />
                  ) : (
                    <RotateCw className="w-5 h-5 text-cyan-200" />
                  )}
                  <span className="text-[10px] font-mono font-extrabold leading-none mt-0.5">
                    {hintMove}
                  </span>
                </div>
              )}
              <div className="flex-1 min-w-0 text-xs text-violet-100 leading-relaxed">
                {hintText}
              </div>
              <button
                type="button"
                onClick={() => {
                  setHintMove(null);
                  setHintText(null);
                }}
                aria-label="Dismiss hint"
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'solve' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleScramble}
                  disabled={isBusyAnimating}
                  className="h-11 rounded-xl mm-btn-cube text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Shuffle className="w-4 h-4" />
                  Scramble
                </button>
                <button
                  type="button"
                  onClick={handleAutoSolve}
                  disabled={isBusyAnimating || isCurrentlySolved}
                  className="h-11 rounded-xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <Wand2 className="w-4 h-4" />
                  Auto Solve
                </button>
              </div>

              <div className="mm-card rounded-2xl p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-300">Scramble Length</span>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0D1230]">
                    {(['easy', 'medium', 'standard'] as ScrambleDifficulty[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setDifficulty(key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          difficulty === key
                            ? 'bg-violet-600 text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {SCRAMBLE_LENGTHS[key].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-indigo-400/15">
                  <div>
                    <p className="text-xs font-semibold text-white">15s Inspection Timer</p>
                    <p className="text-[11px] text-slate-400">
                      Preview the puzzle before the stopwatch begins.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={inspectionEnabled}
                    aria-label="Toggle 15 second inspection timer"
                    onClick={() => setInspectionEnabled((v) => !v)}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center cursor-pointer shrink-0 ${
                      inspectionEnabled ? 'bg-cyan-500 justify-end' : 'bg-slate-700 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </button>
                </div>

                <div className="pt-2 border-t border-indigo-400/15">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCustomScramble((v) => !v);
                      setCustomScrambleError(null);
                    }}
                    className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                  >
                    {showCustomScramble ? 'Hide custom scramble' : 'Enter custom scramble'}
                  </button>

                  {showCustomScramble && (
                    <form onSubmit={handleApplyCustomScramble} className="mt-2 space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={customScrambleInput}
                          onChange={(e) => {
                            setCustomScrambleInput(e.target.value);
                            setCustomScrambleError(null);
                          }}
                          placeholder={
                            isPyraminx
                              ? "e.g. U L' R B' u"
                              : activePuzzle.size >= 4
                                ? "e.g. Rw U' Fw2 R L'"
                                : "e.g. R U R' U' F2 D'"
                          }
                          className="flex-1 h-9 px-3 rounded-xl bg-[#0D1230] border border-indigo-400/35 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                        <button
                          type="submit"
                          disabled={isBusyAnimating}
                          className="h-9 px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071024] text-xs font-bold cursor-pointer disabled:opacity-45 whitespace-nowrap"
                        >
                          Apply
                        </button>
                      </div>
                      {customScrambleError && (
                        <p className="text-[11px] text-rose-300">{customScrambleError}</p>
                      )}
                    </form>
                  )}
                </div>
              </div>

              {lastScrambleText && (
                <div className="mm-card rounded-2xl p-3">
                  <p className="text-[11px] font-semibold text-slate-400 mb-1">Active Scramble</p>
                  <p className="text-xs font-mono text-cyan-200 leading-relaxed break-words">
                    {lastScrambleText}
                  </p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'puzzles' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('solve');
                    handleScramble();
                  }}
                  disabled={isBusyAnimating}
                  className="h-11 rounded-xl mm-btn-cube text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Shuffle className="w-4 h-4" />
                  Scramble {activePuzzle.shortName}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('solve')}
                  className="h-11 rounded-xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  Open Solve Tools
                </button>
              </div>
              <PuzzlesPanel
                activePuzzleId={puzzleId}
                activeFinishId={finishId}
                disabled={isBusyAnimating}
                onSelectPuzzle={handleSelectPuzzle}
                onSelectFinish={handleSelectFinish}
              />
            </div>
          )}

          {activeTab === 'patterns' && (
            <PatternsPanel
              activePatternId={activePatternId}
              disabled={isBusyAnimating}
              onApplyPattern={handleApplyPattern}
              onResetSolved={handleReset}
            />
          )}

          {activeTab === 'algorithms' && (
            <AlgorithmsPanel
              activeDrillId={activeDrillId}
              drillStepIndex={drillStepIndex}
              drillProgress={drillProgress}
              disabled={isBusyAnimating}
              onStartDrill={handleStartDrill}
              onDemoDrill={handleDemoDrill}
              onStopDrill={handleStopDrill}
            />
          )}

          {activeTab === 'stats' && (
            <StatsPanel
              solves={cubeSolves}
              disabled={isBusyAnimating}
              onRetryScramble={handleRetryScramble}
            />
          )}
        </div>
      </div>
    </div>
  );
};
