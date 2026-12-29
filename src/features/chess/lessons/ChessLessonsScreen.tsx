import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, CheckCircle2, ArrowRight, Lightbulb, Clock } from 'lucide-react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { CHESS_LESSONS } from '@/src/services/chess_engine/data';
import { Chessboard } from '@/src/features/chess/board/Chessboard';
import { useAppStore } from '@/src/store/useAppStore';
import { soundFx } from '@/src/services/audio/soundFx';
import type { ChessLesson } from '@/src/types';

type LevelFilter = 'beginner' | 'intermediate' | 'advanced';

export const ChessLessonsScreen: React.FC = () => {
  const navigate = useNavigate();
  const completed = useAppStore((s) => s.completedChessLessons);
  const completeLesson = useAppStore((s) => s.completeChessLesson);
  const soundEnabled = useAppStore((s) => s.preferences.soundEnabled);

  const [level, setLevel] = useState<LevelFilter>('beginner');
  const [activeLesson, setActiveLesson] = useState<ChessLesson | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [showHint, setShowHint] = useState(false);

  const filtered = CHESS_LESSONS.filter((l) => l.level === level);
  const activeStep = activeLesson?.steps[stepIdx];

  const handleOpenLesson = (lesson: ChessLesson) => {
    setActiveLesson(lesson);
    setStepIdx(0);
    setFeedback(null);
    setShowHint(false);
  };

  const handleStepMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (!activeLesson || !activeStep) return;
    const c = new Chess(activeStep.fen);
    try {
      const m = c.move({ from, to, promotion: promotion ?? 'q' });
      if (!m) return;
    } catch {
      return;
    }

    if (
      activeStep.expectedMove &&
      from === activeStep.expectedMove.from &&
      to === activeStep.expectedMove.to
    ) {
      soundFx.success(soundEnabled);
      setFeedback({ ok: true, text: activeStep.explanation });
      if (stepIdx === activeLesson.steps.length - 1) {
        completeLesson(activeLesson.id);
      }
    } else {
      soundFx.error(soundEnabled);
      setFeedback({
        ok: false,
        text: `Not quite — try a different move! ${activeStep.hintText ?? ''}`,
      });
    }
  };

  const goToNextStepOrLesson = () => {
    if (!activeLesson) return;
    if (stepIdx < activeLesson.steps.length - 1) {
      setStepIdx((i) => i + 1);
      setFeedback(null);
      setShowHint(false);
    } else {
      const allIdx = CHESS_LESSONS.findIndex((l) => l.id === activeLesson.id);
      const next = CHESS_LESSONS[allIdx + 1];
      if (next) {
        setLevel(next.level);
        handleOpenLesson(next);
      } else {
        setActiveLesson(null);
      }
    }
  };

  if (activeLesson && activeStep) {
    const isCompleted = completed.includes(activeLesson.id);
    const stepBoardFen = feedback?.ok
      ? (() => {
          const c = new Chess(activeStep.fen);
          if (activeStep.expectedMove) {
            try {
              c.move({
                from: activeStep.expectedMove.from,
                to: activeStep.expectedMove.to,
                promotion: 'q',
              });
            } catch {
              // ignore
            }
          }
          return c.fen();
        })()
      : activeStep.fen;

    return (
      <div className="px-4 pt-4 pb-24 max-w-md mx-auto lg:max-w-4xl">
        <header className="flex items-center justify-between mb-3">
          <button
            type="button"
            onClick={() => setActiveLesson(null)}
            aria-label="Back to lessons"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center min-w-0 px-2">
            <h1 className="text-base font-bold text-white truncate">{activeLesson.title}</h1>
            <p className="text-[11px] text-slate-300 capitalize">
              {activeLesson.level} · Step {stepIdx + 1} of {activeLesson.steps.length}
            </p>
          </div>
          {isCompleted ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
          ) : (
            <div className="w-10" />
          )}
        </header>

        <div className="lg:grid lg:grid-cols-[minmax(0,440px)_1fr] lg:gap-6 lg:items-start">
          <Chessboard
            fen={stepBoardFen}
            interactive={!feedback?.ok}
            highlightSquares={activeStep.highlightSquares}
            hintMove={showHint && activeStep.expectedMove ? activeStep.expectedMove : null}
            onMove={handleStepMove}
          />

          <div className="mt-4 lg:mt-0 space-y-3">
            <div className="mm-card rounded-2xl p-4">
              <h2 className="text-lg font-bold text-white">{activeStep.title}</h2>
              <p className="text-sm text-slate-200 mt-1.5 leading-relaxed">
                {activeStep.instruction}
              </p>

              {showHint && activeStep.hintText && (
                <div className="mt-3 rounded-xl bg-violet-500/20 border border-violet-400/40 p-2.5 text-xs text-violet-100">
                  Hint: {activeStep.hintText}
                </div>
              )}

              {feedback && (
                <div
                  className={`mt-3 rounded-xl p-3 text-xs leading-relaxed border ${
                    feedback.ok
                      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-100'
                      : 'bg-amber-500/15 border-amber-400/40 text-amber-100'
                  }`}
                >
                  {feedback.ok ? 'Correct! ' : ''}
                  {feedback.text}
                </div>
              )}
            </div>

            <div className="flex gap-2.5">
              {!feedback?.ok && (
                <button
                  type="button"
                  onClick={() => setShowHint(true)}
                  className="flex-1 h-11 rounded-xl bg-white/10 hover:bg-white/15 border border-indigo-400/35 text-slate-100 text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Lightbulb className="w-4 h-4 text-amber-300" />
                  Hint
                </button>
              )}
              <button
                type="button"
                onClick={goToNextStepOrLesson}
                disabled={!feedback?.ok}
                className="flex-1 h-11 rounded-xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {stepIdx < activeLesson.steps.length - 1 ? 'Next Step' : 'Next Lesson'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 pt-4 pb-24 max-w-md mx-auto lg:max-w-3xl">
      <header className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => navigate('/chess')}
          aria-label="Back to Chess Academy"
          className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-bold text-white">Learn Chess</h1>
        <span className="text-xs font-mono font-semibold text-sky-300 tabular-nums">
          {completed.length}/{CHESS_LESSONS.length}
        </span>
      </header>

      {/* Level Filter Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#121638] border border-indigo-400/25 mb-5">
        {(['beginner', 'intermediate', 'advanced'] as LevelFilter[]).map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => setLevel(lvl)}
            className={`h-10 rounded-xl text-xs sm:text-sm font-semibold capitalize cursor-pointer transition-all ${
              level === lvl ? 'mm-btn-primary text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            {lvl}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filtered.map((lesson, idx) => {
          const done = completed.includes(lesson.id);
          return (
            <button
              key={lesson.id}
              type="button"
              onClick={() => handleOpenLesson(lesson)}
              className="w-full mm-card rounded-2xl p-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:border-violet-400/80 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-violet-300">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <h2 className="text-base font-bold text-white truncate">{lesson.title}</h2>
                </div>
                <p className="text-xs text-slate-300 mt-1 line-clamp-2">{lesson.summary}</p>
                <p className="mt-1.5 text-[11px] text-slate-400 flex items-center gap-1 tabular-nums">
                  <Clock className="w-3 h-3" /> {lesson.durationMin} min · {lesson.steps.length} step
                  {lesson.steps.length > 1 ? 's' : ''}
                </p>
              </div>
              {done ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
              ) : (
                <ArrowRight className="w-5 h-5 text-violet-300 shrink-0" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
