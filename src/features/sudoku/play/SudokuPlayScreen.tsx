import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  Undo2,
  Eraser,
  Pencil,
  Lightbulb,
  Pause,
  Play,
  Sparkles,
  CheckCircle2,
  X,
  RefreshCw,
  BookOpen,
} from 'lucide-react';
import { motion } from 'framer-motion';
import {
  DIFFICULTY_META,
  type SudokuDifficulty,
  type SudokuGrid,
  type SudokuHint,
  type SudokuPuzzle,
  cloneGrid,
  computeAllCandidates,
  createEmptyNotes,
  findConflicts,
  findNextLogicalHint,
  formatSudokuTime,
  generateDailySudoku,
  generateSudoku,
  isBoardCompleteAndValid,
  loadSavedSudokuGame,
  recordSudokuWin,
  saveSudokuGame,
} from '@/src/services/sudoku_engine/sudoku';
import { useAppStore } from '@/src/store/useAppStore';
import { soundFx } from '@/src/services/audio/soundFx';

interface HistoryEntry {
  board: SudokuGrid;
  notes: number[][][];
}

function cloneNotes(notes: number[][][]): number[][][] {
  return notes.map((row) => row.map((cell) => cell.slice()));
}

function stripNoteFromPeers(notes: number[][][], row: number, col: number, digit: number): number[][][] {
  const next = cloneNotes(notes);
  next[row][col] = [];
  for (let i = 0; i < 9; i++) {
    next[row][i] = next[row][i].filter((n) => n !== digit);
    next[i][col] = next[i][col].filter((n) => n !== digit);
  }
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  for (let r = br; r < br + 3; r++) {
    for (let c = bc; c < bc + 3; c++) {
      next[r][c] = next[r][c].filter((n) => n !== digit);
    }
  }
  return next;
}

export const SudokuPlayScreen: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const addXp = useAppStore((s) => s.addXp);
  const soundEnabled = useAppStore((s) => s.preferences.soundEnabled);

  const initialDiffParam = searchParams.get('difficulty') as SudokuDifficulty | null;
  const wantsDaily = searchParams.get('daily') === '1';
  const wantsResume = searchParams.get('resume') === '1';

  const bootstrap = useMemo(() => {
    if (wantsResume) {
      const saved = loadSavedSudokuGame();
      if (saved && saved.puzzle && saved.board) {
        return {
          puzzle: saved.puzzle,
          board: saved.board,
          notes: saved.notes ?? createEmptyNotes(),
          elapsedMs: saved.elapsedMs ?? 0,
          mistakes: saved.mistakes ?? 0,
          hintsUsed: saved.hintsUsed ?? 0,
        };
      }
    }
    const puz = wantsDaily
      ? generateDailySudoku()
      : generateSudoku(
          initialDiffParam && DIFFICULTY_META[initialDiffParam] ? initialDiffParam : 'easy'
        );
    return {
      puzzle: puz,
      board: cloneGrid(puz.puzzle),
      notes: createEmptyNotes(),
      elapsedMs: 0,
      mistakes: 0,
      hintsUsed: 0,
    };
    // Only initialize once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [puzzle, setPuzzle] = useState<SudokuPuzzle>(bootstrap.puzzle);
  const [board, setBoard] = useState<SudokuGrid>(bootstrap.board);
  const [notes, setNotes] = useState<number[][][]>(bootstrap.notes);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [selected, setSelected] = useState<[number, number] | null>([0, 0]);
  const [notesMode, setNotesMode] = useState(false);
  const [checkMistakes, setCheckMistakes] = useState(true);
  const [elapsedMs, setElapsedMs] = useState(bootstrap.elapsedMs);
  const [paused, setPaused] = useState(false);
  const [mistakes, setMistakes] = useState(bootstrap.mistakes);
  const [hintsUsed, setHintsUsed] = useState(bootstrap.hintsUsed);
  const [activeHint, setActiveHint] = useState<SudokuHint | null>(null);
  const [won, setWon] = useState(false);
  const [wonMeta, setWonMeta] = useState<{ isNewBest: boolean; xp: number } | null>(null);

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (wantsDaily || wantsResume || initialDiffParam) {
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Timer tick
  useEffect(() => {
    if (paused || won) return;
    timerRef.current = window.setInterval(() => {
      setElapsedMs((prev) => prev + 1000);
    }, 1000);
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, [paused, won]);

  // Persist active game cleanly for resume
  useEffect(() => {
    if (won) {
      saveSudokuGame(null);
      return;
    }
    saveSudokuGame({
      puzzle,
      board,
      notes,
      elapsedMs,
      mistakes,
      hintsUsed,
    });
  }, [board, elapsedMs, hintsUsed, mistakes, notes, puzzle, won]);

  const conflicts = useMemo(() => findConflicts(board), [board]);

  const digitCounts = useMemo(() => {
    const counts = Array(10).fill(0);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (board[r][c] >= 1 && board[r][c] <= 9) counts[board[r][c]]++;
      }
    }
    return counts;
  }, [board]);

  const selectedVal = selected ? board[selected[0]][selected[1]] : 0;

  const startNewGame = useCallback(
    (diff: SudokuDifficulty, daily = false) => {
      const nextPuz = daily ? generateDailySudoku() : generateSudoku(diff);
      setPuzzle(nextPuz);
      setBoard(cloneGrid(nextPuz.puzzle));
      setNotes(createEmptyNotes());
      setHistory([]);
      setSelected([0, 0]);
      setNotesMode(false);
      setElapsedMs(0);
      setPaused(false);
      setMistakes(0);
      setHintsUsed(0);
      setActiveHint(null);
      setWon(false);
      setWonMeta(null);
      saveSudokuGame(null);
    },
    []
  );

  const pushHistory = useCallback(() => {
    setHistory((prev) => [
      ...prev.slice(-39),
      { board: cloneGrid(board), notes: cloneNotes(notes) },
    ]);
  }, [board, notes]);

  const handleDigitInput = useCallback(
    (digit: number) => {
      if (paused || won || !selected) return;
      const [r, c] = selected;
      if (puzzle.puzzle[r][c] !== 0) return;

      if (notesMode) {
        if (board[r][c] !== 0) return;
        pushHistory();
        setNotes((prev) => {
          const next = cloneNotes(prev);
          const list = next[r][c];
          next[r][c] = list.includes(digit)
            ? list.filter((n) => n !== digit)
            : [...list, digit].sort((a, b) => a - b);
          return next;
        });
        soundFx.move(soundEnabled);
        return;
      }

      if (board[r][c] === digit) return;
      pushHistory();

      const nextBoard = cloneGrid(board);
      nextBoard[r][c] = digit;
      const nextNotes = stripNoteFromPeers(notes, r, c, digit);
      setBoard(nextBoard);
      setNotes(nextNotes);
      setActiveHint(null);

      const isWrong = checkMistakes && digit !== puzzle.solution[r][c];
      if (isWrong) {
        setMistakes((m) => m + 1);
        soundFx.error(soundEnabled);
      } else {
        soundFx.move(soundEnabled);
      }

      if (isBoardCompleteAndValid(nextBoard)) {
        setWon(true);
        setPaused(false);
        soundFx.victory(soundEnabled);
        const { isNewBest } = recordSudokuWin(
          puzzle.difficulty,
          elapsedMs,
          puzzle.isDaily ? puzzle.dateKey : undefined
        );
        const xp = DIFFICULTY_META[puzzle.difficulty].xp;
        setWonMeta({ isNewBest, xp });
        addXp(
          xp,
          puzzle.isDaily
            ? `Daily Sudoku Complete! +${xp} XP`
            : `Sudoku Solved! +${xp} XP`
        );
      }
    },
    [addXp, board, checkMistakes, elapsedMs, notes, notesMode, paused, puzzle, pushHistory, selected, soundEnabled, won]
  );

  const handleErase = useCallback(() => {
    if (paused || won || !selected) return;
    const [r, c] = selected;
    if (puzzle.puzzle[r][c] !== 0) return;
    if (board[r][c] === 0 && notes[r][c].length === 0) return;
    pushHistory();
    const nextBoard = cloneGrid(board);
    nextBoard[r][c] = 0;
    const nextNotes = cloneNotes(notes);
    nextNotes[r][c] = [];
    setBoard(nextBoard);
    setNotes(nextNotes);
    setActiveHint(null);
  }, [board, notes, paused, puzzle, pushHistory, selected, won]);

  const handleUndo = useCallback(() => {
    if (paused || won || history.length === 0) return;
    const last = history[history.length - 1];
    setBoard(last.board);
    setNotes(last.notes);
    setHistory((prev) => prev.slice(0, -1));
    setActiveHint(null);
  }, [history, paused, won]);

  const handleAutoNotes = () => {
    if (paused || won) return;
    pushHistory();
    setNotes(computeAllCandidates(board));
    soundFx.success(soundEnabled);
  };

  const handleHint = useCallback(() => {
    if (paused || won) return;
    const hint = findNextLogicalHint(board, puzzle.solution);
    if (!hint) return;
    setActiveHint(hint);
    setSelected([hint.row, hint.col]);
    setHintsUsed((h) => h + 1);
    soundFx.check(soundEnabled);
  }, [board, paused, puzzle.solution, soundEnabled, won]);

  const handleApplyHint = () => {
    if (!activeHint || paused || won) return;
    const { row: r, col: c, value } = activeHint;
    if (puzzle.puzzle[r][c] !== 0) return;
    pushHistory();
    const nextBoard = cloneGrid(board);
    nextBoard[r][c] = value;
    setBoard(nextBoard);
    setNotes(stripNoteFromPeers(notes, r, c, value));
    setActiveHint(null);
    soundFx.success(soundEnabled);
    if (isBoardCompleteAndValid(nextBoard)) {
      setWon(true);
      soundFx.victory(soundEnabled);
      const { isNewBest } = recordSudokuWin(
        puzzle.difficulty,
        elapsedMs,
        puzzle.isDaily ? puzzle.dateKey : undefined
      );
      const xp = DIFFICULTY_META[puzzle.difficulty].xp;
      setWonMeta({ isNewBest, xp });
      addXp(xp, `Sudoku Solved! +${xp} XP`);
    }
  };

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (paused || won) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigitInput(Number(e.key));
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        handleErase();
        return;
      }
      if (e.key.toLowerCase() === 'n') {
        setNotesMode((v) => !v);
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        handleHint();
        return;
      }
      if (!selected) return;
      const [r, c] = selected;
      if (e.key === 'ArrowUp') setSelected([Math.max(0, r - 1), c]);
      if (e.key === 'ArrowDown') setSelected([Math.min(8, r + 1), c]);
      if (e.key === 'ArrowLeft') setSelected([r, Math.max(0, c - 1)]);
      if (e.key === 'ArrowRight') setSelected([r, Math.min(8, c + 1)]);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDigitInput, handleErase, handleHint, handleUndo, paused, selected, won]);

  const isCellInHintHouse = (r: number, c: number) => {
    if (!activeHint?.houseType || activeHint.houseIndex === undefined) return false;
    if (activeHint.houseType === 'row') return r === activeHint.houseIndex;
    if (activeHint.houseType === 'col') return c === activeHint.houseIndex;
    return Math.floor(r / 3) * 3 + Math.floor(c / 3) === activeHint.houseIndex;
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-3.5 sm:px-4 pt-3 pb-32 max-w-md mx-auto lg:max-w-5xl"
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-2 mb-2.5">
        <button
          type="button"
          onClick={() => navigate('/sudoku')}
          aria-label="Back to Sudoku Academy"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="text-center min-w-0">
          <h1 className="text-lg font-bold text-white leading-tight">
            {puzzle.isDaily ? 'Daily Sudoku' : `${DIFFICULTY_META[puzzle.difficulty].label} Sudoku`}
          </h1>
          <p className="text-[11px] text-slate-300 font-mono tabular-nums">
            {formatSudokuTime(elapsedMs)} · Mistakes {mistakes} · {puzzle.cluesCount} clues
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? 'Resume timer' : 'Pause timer'}
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-teal-300 cursor-pointer shrink-0"
        >
          {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
        </button>
      </header>

      {/* Difficulty Switcher Strip */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[#121638] border border-indigo-400/25 flex-1">
          {(['easy', 'medium', 'hard', 'expert'] as SudokuDifficulty[]).map((diff) => {
            const active = !puzzle.isDaily && puzzle.difficulty === diff;
            return (
              <button
                key={diff}
                type="button"
                onClick={() => startNewGame(diff)}
                className={`h-8 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors ${
                  active ? 'mm-btn-sudoku text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {DIFFICULTY_META[diff].label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => navigate('/sudoku/lessons')}
          title="Learn Sudoku"
          aria-label="Learn Sudoku"
          className="h-10 px-3 rounded-xl bg-[#121638] hover:bg-white/10 border border-indigo-400/25 text-xs font-semibold text-teal-300 flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Learn</span>
        </button>
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,440px)_1fr] lg:gap-6 lg:items-start">
        {/* 9×9 Sudoku Grid */}
        <div className="mm-card rounded-2xl p-2 sm:p-2.5 border border-teal-400/35 relative">
          {paused && (
            <div className="absolute inset-2 z-20 rounded-xl bg-[#070B22]/95 flex flex-col items-center justify-center gap-3 text-center">
              <p className="text-lg font-bold text-white">Game Paused</p>
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="h-11 px-6 rounded-xl mm-btn-sudoku text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Resume
              </button>
            </div>
          )}

          <div
            className="grid grid-cols-9 bg-[#090D26] rounded-xl overflow-hidden border-2 border-teal-400/50 aspect-square select-none"
            role="grid"
            aria-label="Sudoku 9 by 9 grid"
          >
            {board.map((row, r) =>
              row.map((val, c) => {
                const key = `${r}-${c}`;
                const isGiven = puzzle.puzzle[r][c] !== 0;
                const isSel = selected?.[0] === r && selected?.[1] === c;
                const samePeer =
                  selected !== null &&
                  !isSel &&
                  (selected[0] === r ||
                    selected[1] === c ||
                    (Math.floor(selected[0] / 3) === Math.floor(r / 3) &&
                      Math.floor(selected[1] / 3) === Math.floor(c / 3)));
                const sameDigit = val !== 0 && selectedVal !== 0 && val === selectedVal && !isSel;
                const isConflict =
                  conflicts.has(key) ||
                  (checkMistakes && !isGiven && val !== 0 && val !== puzzle.solution[r][c]);
                const isHintTarget = activeHint?.row === r && activeHint?.col === c;
                const inHintHouse = isCellInHintHouse(r, c) && !isHintTarget;

                const thickRight = c === 2 || c === 5;
                const thickBottom = r === 2 || r === 5;
                const borderCls = `${
                  thickRight
                    ? 'border-r-2 border-r-teal-400/60'
                    : c < 8
                      ? 'border-r border-r-indigo-400/20'
                      : ''
                } ${
                  thickBottom
                    ? 'border-b-2 border-b-teal-400/60'
                    : r < 8
                      ? 'border-b border-b-indigo-400/20'
                      : ''
                }`;

                let bgCls = 'bg-transparent hover:bg-white/5';
                if (isHintTarget) {
                  bgCls = 'bg-amber-500/25 ring-2 ring-inset ring-amber-300';
                } else if (isSel) {
                  bgCls = 'bg-cyan-500/25 ring-2 ring-inset ring-cyan-300';
                } else if (isConflict) {
                  bgCls = 'bg-rose-500/22';
                } else if (sameDigit) {
                  bgCls = 'bg-emerald-500/22';
                } else if (inHintHouse) {
                  bgCls = 'bg-amber-500/10';
                } else if (samePeer) {
                  bgCls = 'bg-indigo-400/10';
                }

                const cellNotes = notes[r][c];

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelected([r, c])}
                    aria-label={`Row ${r + 1} column ${c + 1}${val ? `, ${val}` : ', empty'}`}
                    className={`flex items-center justify-center cursor-pointer transition-colors relative ${borderCls} ${bgCls}`}
                  >
                    {val !== 0 ? (
                      <span
                        className={`text-base sm:text-lg font-mono tabular-nums leading-none ${
                          isConflict
                            ? 'font-bold text-rose-300'
                            : isGiven
                              ? 'font-extrabold text-white'
                              : 'font-bold text-cyan-300'
                        }`}
                      >
                        {val}
                      </span>
                    ) : cellNotes.length > 0 ? (
                      <div className="grid grid-cols-3 grid-rows-3 w-full h-full p-[2px] text-[7px] sm:text-[8px] font-mono leading-none">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                          <span
                            key={n}
                            className={`flex items-center justify-center ${
                              selectedVal === n && selectedVal !== 0
                                ? 'text-emerald-300 font-bold'
                                : 'text-slate-400'
                            }`}
                          >
                            {cellNotes.includes(n) ? n : ''}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Controls, Number Pad, Smart Hint & Victory */}
        <div className="mt-3.5 lg:mt-0 space-y-3">
          {/* Victory Card */}
          {won && (
            <div className="mm-card rounded-2xl p-4 border border-emerald-400/60 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-bold text-white">
                    {puzzle.isDaily ? 'Daily Sudoku Solved!' : 'Puzzle Solved!'}
                  </h2>
                  <p className="text-xs text-emerald-200 tabular-nums mt-0.5">
                    Time {formatSudokuTime(elapsedMs)} · Mistakes {mistakes} · Hints {hintsUsed}
                    {wonMeta?.isNewBest ? ' · New Best!' : ''}
                    {wonMeta ? ` · +${wonMeta.xp} XP` : ''}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => startNewGame(puzzle.difficulty)}
                  className="h-10 rounded-xl mm-btn-sudoku text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const order: SudokuDifficulty[] = ['easy', 'medium', 'hard', 'expert'];
                    const nextDiff =
                      order[Math.min(order.length - 1, order.indexOf(puzzle.difficulty) + 1)];
                    startNewGame(nextDiff);
                  }}
                  className="h-10 rounded-xl mm-btn-primary text-white text-xs font-bold cursor-pointer"
                >
                  Next Level
                </button>
              </div>
            </div>
          )}

          {/* Smart Logical Hint Explanation Card */}
          {activeHint && !won && (
            <div className="mm-card rounded-2xl p-3.5 border border-amber-400/55 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    {activeHint.title}
                  </p>
                  <p className="text-xs text-slate-100 leading-relaxed mt-1">
                    {activeHint.explanation}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveHint(null)}
                  aria-label="Dismiss hint"
                  className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={handleApplyHint}
                className="h-8 px-3 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-xs font-bold cursor-pointer"
              >
                Place {activeHint.value}
              </button>
            </div>
          )}

          {/* Action Toolbar */}
          <div className="grid grid-cols-5 gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0 || paused || won}
              className="flex flex-col items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <span className="w-11 h-11 rounded-full bg-[#151A44] hover:bg-violet-600/45 border border-indigo-400/35 flex items-center justify-center">
                <Undo2 className="w-4 h-4" />
              </span>
              Undo
            </button>
            <button
              type="button"
              onClick={handleErase}
              disabled={paused || won}
              className="flex flex-col items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <span className="w-11 h-11 rounded-full bg-[#151A44] hover:bg-violet-600/45 border border-indigo-400/35 flex items-center justify-center">
                <Eraser className="w-4 h-4" />
              </span>
              Erase
            </button>
            <button
              type="button"
              onClick={() => setNotesMode((v) => !v)}
              disabled={paused || won}
              className="flex flex-col items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <span
                className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors ${
                  notesMode
                    ? 'bg-teal-500/35 border-teal-300 text-teal-100'
                    : 'bg-[#151A44] hover:bg-violet-600/45 border-indigo-400/35 text-white'
                }`}
              >
                <Pencil className="w-4 h-4" />
              </span>
              {notesMode ? 'Notes On' : 'Notes'}
            </button>
            <button
              type="button"
              onClick={handleAutoNotes}
              disabled={paused || won}
              className="flex flex-col items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <span className="w-11 h-11 rounded-full bg-[#151A44] hover:bg-violet-600/45 border border-indigo-400/35 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-cyan-300" />
              </span>
              Auto
            </button>
            <button
              type="button"
              onClick={handleHint}
              disabled={paused || won}
              className="flex flex-col items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <span className="w-11 h-11 rounded-full bg-[#151A44] hover:bg-amber-500/35 border border-amber-400/45 flex items-center justify-center">
                <Lightbulb className="w-4 h-4 text-amber-300" />
              </span>
              Hint
            </button>
          </div>

          {/* Number Pad 1–9 with Remaining Count */}
          <div className="mm-card rounded-2xl p-2.5 sm:p-3">
            <div className="grid grid-cols-9 gap-1 sm:gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => {
                const remaining = Math.max(0, 9 - digitCounts[digit]);
                const done = remaining === 0;
                return (
                  <button
                    key={digit}
                    type="button"
                    disabled={paused || won}
                    onClick={() => handleDigitInput(digit)}
                    className={`h-12 sm:h-14 rounded-xl border flex flex-col items-center justify-center cursor-pointer transition-colors disabled:opacity-40 ${
                      done && !notesMode
                        ? 'bg-[#0F1430] border-indigo-400/10 text-slate-500'
                        : selectedVal === digit
                          ? 'bg-emerald-500/25 border-emerald-300/60 text-white'
                          : 'bg-[#171E4C] hover:bg-teal-500/25 border-indigo-400/30 text-white'
                    }`}
                  >
                    <span className="font-mono text-base sm:text-lg font-extrabold leading-none">
                      {digit}
                    </span>
                    <span className="text-[9px] font-mono text-slate-400 leading-none mt-1 tabular-nums">
                      {remaining}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mistake Check & New Puzzle Bar */}
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => setCheckMistakes((v) => !v)}
              className="text-xs text-slate-300 hover:text-white flex items-center gap-2 cursor-pointer"
            >
              <span
                className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors ${
                  checkMistakes ? 'bg-teal-500 justify-end' : 'bg-slate-700 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white shadow" />
              </span>
              Highlight mistakes
            </button>
            <button
              type="button"
              onClick={() => startNewGame(puzzle.difficulty)}
              className="text-xs font-semibold text-teal-300 hover:text-teal-200 cursor-pointer flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              New Puzzle
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
};
