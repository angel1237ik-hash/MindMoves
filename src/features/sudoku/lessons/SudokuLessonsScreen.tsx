import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, CheckCircle2, Lightbulb, ArrowRight, RotateCcw } from 'lucide-react';
import { motion } from 'framer-motion';
import { SUDOKU_LESSONS, TOTAL_SUDOKU_LESSONS } from '@/src/services/sudoku_engine/lessons';
import {
  loadCompletedSudokuLessons,
  markSudokuLessonComplete,
} from '@/src/services/sudoku_engine/sudoku';
import { useAppStore } from '@/src/store/useAppStore';
import { soundFx } from '@/src/services/audio/soundFx';

export const SudokuLessonsScreen: React.FC = () => {
  const navigate = useNavigate();
  const addXp = useAppStore((s) => s.addXp);
  const soundEnabled = useAppStore((s) => s.preferences.soundEnabled);

  const [completed, setCompleted] = useState<string[]>(() => loadCompletedSudokuLessons());
  const [lessonIdx, setLessonIdx] = useState(0);
  const [enteredVal, setEnteredVal] = useState<number | null>(null);
  const [wrongVal, setWrongVal] = useState<number | null>(null);
  const [showTip, setShowTip] = useState(false);

  const lesson = SUDOKU_LESSONS[lessonIdx];
  const isSolved = enteredVal === lesson.expectedValue;

  const highlightSet = useMemo(
    () => new Set(lesson.highlightCells.map(([r, c]) => `${r}-${c}`)),
    [lesson]
  );

  const handleSelectLesson = (idx: number) => {
    setLessonIdx(idx);
    setEnteredVal(null);
    setWrongVal(null);
    setShowTip(false);
  };

  const handleDigit = (digit: number) => {
    if (isSolved) return;
    if (digit === lesson.expectedValue) {
      setEnteredVal(digit);
      setWrongVal(null);
      soundFx.success(soundEnabled);
      if (!completed.includes(lesson.id)) {
        const next = markSudokuLessonComplete(lesson.id);
        setCompleted(next);
        addXp(40, `Sudoku Lesson Complete! +40 XP`);
      }
    } else {
      setWrongVal(digit);
      soundFx.error(soundEnabled);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-3.5 sm:px-4 pt-3.5 pb-28 max-w-md mx-auto lg:max-w-4xl"
    >
      <header className="flex items-center justify-between gap-2 mb-3">
        <button
          type="button"
          onClick={() => navigate('/sudoku')}
          aria-label="Back to Sudoku Academy"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="text-center min-w-0">
          <h1 className="text-lg font-bold text-white leading-tight">Learn Sudoku</h1>
          <p className="text-[11px] text-teal-300 tabular-nums">
            {completed.length}/{TOTAL_SUDOKU_LESSONS} lessons completed
          </p>
        </div>
        <button
          type="button"
          onClick={() => handleSelectLesson(lessonIdx)}
          aria-label="Reset step"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </header>

      {/* Lesson Selector Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 mb-3 mm-scrollbar">
        {SUDOKU_LESSONS.map((l, idx) => {
          const done = completed.includes(l.id);
          const active = idx === lessonIdx;
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => handleSelectLesson(idx)}
              className={`h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors ${
                active
                  ? 'bg-teal-500/25 border-teal-300/70 text-white'
                  : 'bg-[#121638] border-indigo-400/20 text-slate-300 hover:text-white'
              }`}
            >
              {done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
              <span>{l.title}</span>
            </button>
          );
        })}
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,400px)_1fr] lg:gap-6 lg:items-start">
        {/* Interactive Lesson Grid */}
        <div className="mm-card rounded-2xl p-2 sm:p-2.5 border border-teal-400/35">
          <div className="grid grid-cols-9 bg-[#090D26] rounded-xl overflow-hidden border-2 border-teal-400/45 aspect-square select-none">
            {lesson.board.map((row, r) =>
              row.map((val, c) => {
                const key = `${r}-${c}`;
                const isTarget = r === lesson.targetRow && c === lesson.targetCol;
                const isHighlight = highlightSet.has(key);
                const cellNotes = lesson.notesPreview?.[key];
                const thickRight = c === 2 || c === 5;
                const thickBottom = r === 2 || r === 5;

                const borderCls = `${thickRight ? 'border-r-2 border-r-teal-400/55' : c < 8 ? 'border-r border-r-indigo-400/20' : ''} ${
                  thickBottom ? 'border-b-2 border-b-teal-400/55' : r < 8 ? 'border-b border-b-indigo-400/20' : ''
                }`;

                let bgCls = 'bg-transparent';
                if (isTarget) {
                  bgCls = isSolved
                    ? 'bg-emerald-500/30 ring-2 ring-inset ring-emerald-300'
                    : wrongVal !== null
                      ? 'bg-rose-500/25 ring-2 ring-inset ring-rose-400'
                      : 'bg-cyan-500/25 ring-2 ring-inset ring-cyan-300';
                } else if (isHighlight) {
                  bgCls = 'bg-teal-500/14';
                }

                const shownVal = isTarget && isSolved ? enteredVal : val;

                return (
                  <div
                    key={key}
                    className={`flex items-center justify-center relative ${borderCls} ${bgCls}`}
                  >
                    {shownVal !== 0 ? (
                      <span
                        className={`text-sm sm:text-base font-mono tabular-nums ${
                          isTarget
                            ? 'font-extrabold text-emerald-200'
                            : isHighlight
                              ? 'font-bold text-white'
                              : 'font-semibold text-slate-400/80'
                        }`}
                      >
                        {shownVal}
                      </span>
                    ) : cellNotes ? (
                      <div className="grid grid-cols-3 grid-rows-3 w-full h-full p-0.5 text-[7px] sm:text-[8px] font-mono text-cyan-200 leading-none">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                          <span key={n} className="flex items-center justify-center">
                            {cellNotes.includes(n) ? n : ''}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs font-bold text-cyan-300/70">
                        {isTarget ? '?' : ''}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Instruction & Answer Pad */}
        <div className="mt-4 lg:mt-0 space-y-3">
          <div className="mm-card rounded-2xl p-4 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
              Lesson {lesson.order} of {TOTAL_SUDOKU_LESSONS} · {lesson.durationMin} min
            </p>
            <h2 className="text-lg font-bold text-white leading-snug">{lesson.title}</h2>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              {lesson.goalText}
            </p>

            {showTip && !isSolved && (
              <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 p-2.5 text-xs text-amber-100 leading-relaxed">
                {lesson.tip}
              </div>
            )}

            {wrongVal !== null && !isSolved && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 p-2.5 text-xs text-rose-100">
                {wrongVal} isn&apos;t right for this cell — check the highlighted row, column, or box and try again.
              </div>
            )}

            {isSolved && (
              <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/45 p-3 text-xs text-emerald-100 space-y-1 leading-relaxed">
                <p className="font-bold text-emerald-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Spot on!
                </p>
                <p>{lesson.explanation}</p>
              </div>
            )}
          </div>

          {/* 1–9 Answer Pad */}
          {!isSolved ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-9 gap-1 sm:gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleDigit(d)}
                    className={`h-11 rounded-xl font-mono text-base font-bold border cursor-pointer transition-colors ${
                      wrongVal === d
                        ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                        : 'bg-[#151B44] hover:bg-teal-500/30 border-indigo-400/30 text-white'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowTip(true)}
                className="w-full h-10 rounded-xl bg-white/6 hover:bg-white/12 border border-indigo-400/25 text-xs font-semibold text-amber-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Lightbulb className="w-4 h-4 text-amber-300" />
                Show Clue
              </button>
            </div>
          ) : (
            <div className="flex gap-2.5">
              {lessonIdx < SUDOKU_LESSONS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => handleSelectLesson(lessonIdx + 1)}
                  className="flex-1 h-12 rounded-xl mm-btn-sudoku text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  Next Lesson
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/sudoku/play?difficulty=easy')}
                  className="flex-1 h-12 rounded-xl mm-btn-sudoku text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  Play Easy Sudoku
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
};
