import React, { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, CheckCircle2, Play, RotateCcw, ArrowRight, Clock } from 'lucide-react';
import { CUBE_LESSONS } from '@/src/services/cube_engine/data';
import {
  type CubeMove,
  type CubieState,
  applyCubeMove,
  createSolvedCube,
} from '@/src/services/cube_engine/cubeState';
import { RubiksCube3D, type RubiksCube3DHandle } from '@/src/features/rubiks_cube/cube_3d/RubiksCube3D';
import { useAppStore } from '@/src/store/useAppStore';
import { soundFx } from '@/src/services/audio/soundFx';
import type { CubeLesson } from '@/src/types';

export const CubeLessonsScreen: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialTier = (params.get('tier') as 'all' | 'basics' | 'method' | 'advanced') || 'all';

  const completed = useAppStore((s) => s.completedCubeLessons);
  const completeCubeLesson = useAppStore((s) => s.completeCubeLesson);
  const soundEnabled = useAppStore((s) => s.preferences.soundEnabled);

  const [tier, setTier] = useState<'all' | 'basics' | 'method' | 'advanced'>(initialTier);
  const [activeLesson, setActiveLesson] = useState<CubeLesson | null>(null);
  const [cubeState, setCubeState] = useState<CubieState[]>(() => createSolvedCube());
  const cubeRef = useRef<RubiksCube3DHandle | null>(null);

  const filtered =
    tier === 'all' ? CUBE_LESSONS : CUBE_LESSONS.filter((l) => l.tier === tier);

  const openLesson = (lesson: CubeLesson) => {
    setActiveLesson(lesson);
    setCubeState(createSolvedCube());
  };

  const handlePlayDemo = () => {
    if (!activeLesson) return;
    cubeRef.current?.enqueueSequence(activeLesson.demoMoves as CubeMove[]);
  };

  const handleMarkDone = () => {
    if (!activeLesson) return;
    soundFx.success(soundEnabled);
    completeCubeLesson(activeLesson.id);
    const idx = CUBE_LESSONS.findIndex((l) => l.id === activeLesson.id);
    const next = CUBE_LESSONS[idx + 1];
    if (next) openLesson(next);
    else setActiveLesson(null);
  };

  if (activeLesson) {
    const isDone = completed.includes(activeLesson.id);
    return (
      <div className="px-4 pt-4 pb-24 max-w-md mx-auto lg:max-w-4xl">
        <header className="flex items-center justify-between mb-2">
          <button
            type="button"
            onClick={() => setActiveLesson(null)}
            aria-label="Back to cube lessons"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center min-w-0 px-2">
            <h1 className="text-base font-bold text-white truncate">
              {activeLesson.order}. {activeLesson.title}
            </h1>
            <p className="text-[11px] text-slate-300 capitalize">{activeLesson.tier}</p>
          </div>
          {isDone ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
          ) : (
            <div className="w-10" />
          )}
        </header>

        <div className="lg:grid lg:grid-cols-2 lg:gap-6 lg:items-center">
          <div className="rounded-3xl bg-[#0A0F2E]/70 border border-indigo-400/25 overflow-hidden">
            <RubiksCube3D
              ref={cubeRef}
              cubeState={cubeState}
              animDurationMs={280}
              onMoveCommitted={(m) => {
                soundFx.cubeTurn(soundEnabled);
                setCubeState((prev) => applyCubeMove(prev, m));
              }}
            />
            <p className="text-[11px] text-center text-slate-400 px-3 pb-2">
              Drag any outer face to turn · drag outside to orbit
            </p>
            <div className="flex items-center justify-center gap-2 pb-3 px-3">
              <button
                type="button"
                onClick={handlePlayDemo}
                className="h-10 px-4 rounded-xl mm-btn-primary text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Play 3D Demo ({activeLesson.practiceAlgorithm})
              </button>
              <button
                type="button"
                onClick={() => cubeRef.current?.resetCamera()}
                aria-label="Reset camera view"
                title="Reset view"
                className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center text-xs font-semibold text-sky-200 cursor-pointer"
              >
                View
              </button>
              <button
                type="button"
                onClick={() => setCubeState(createSolvedCube())}
                aria-label="Reset cube"
                className="h-10 w-10 rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="mt-4 lg:mt-0 space-y-3">
            <div className="mm-card rounded-2xl p-4 space-y-3">
              <p className="text-sm text-slate-200 leading-relaxed">
                {activeLesson.explanation}
              </p>
              <div className="rounded-xl bg-[#0F153B] border border-indigo-400/30 p-3">
                <p className="text-xs font-semibold text-amber-300 mb-1">Algorithm to Practice</p>
                <p className="font-mono text-base font-bold text-white tracking-wider">
                  {activeLesson.practiceAlgorithm}
                </p>
              </div>
              <ul className="space-y-1.5">
                {activeLesson.steps.map((s, i) => (
                  <li key={i} className="text-xs text-slate-300 flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-violet-500/30 text-violet-200 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={handleMarkDone}
              className="w-full h-12 rounded-xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              {isDone ? 'Next Lesson' : 'Complete Lesson & Continue'}
              <ArrowRight className="w-4 h-4" />
            </button>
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
          onClick={() => navigate('/cube')}
          aria-label="Back to Cube Academy"
          className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-bold text-white">Cube Lessons</h1>
        <span className="text-xs font-mono font-semibold text-amber-300 tabular-nums">
          {completed.length}/{CUBE_LESSONS.length}
        </span>
      </header>

      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[#121638] border border-indigo-400/25 mb-4">
        {(['all', 'basics', 'method', 'advanced'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTier(t)}
            className={`h-9 rounded-xl text-xs font-semibold capitalize cursor-pointer transition-all ${
              tier === t ? 'mm-btn-primary text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filtered.map((lesson) => {
          const done = completed.includes(lesson.id);
          return (
            <button
              key={lesson.id}
              type="button"
              onClick={() => openLesson(lesson)}
              className="w-full mm-card rounded-2xl p-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:border-amber-400/70 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-amber-300">
                    {String(lesson.order).padStart(2, '0')}
                  </span>
                  <h2 className="text-base font-bold text-white truncate">{lesson.title}</h2>
                </div>
                <p className="text-xs text-slate-300 mt-1 line-clamp-2">{lesson.summary}</p>
                <p className="mt-1.5 text-[11px] text-slate-400 flex items-center gap-1 tabular-nums">
                  <Clock className="w-3 h-3" /> {lesson.durationMin} min · Alg:{' '}
                  <span className="font-mono text-slate-300">{lesson.practiceAlgorithm}</span>
                </p>
              </div>
              {done ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
              ) : (
                <ArrowRight className="w-5 h-5 text-amber-300 shrink-0" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
