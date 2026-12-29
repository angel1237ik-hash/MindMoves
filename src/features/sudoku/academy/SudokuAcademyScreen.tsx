import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Crown, ArrowRight, Calendar, Play, BookOpen, CheckCircle2, RotateCcw } from 'lucide-react';
import { motion } from 'framer-motion';
import {
  DIFFICULTY_META,
  type SudokuDifficulty,
  formatSudokuTime,
  isDailySudokuDone,
  loadCompletedSudokuLessons,
  loadSavedSudokuGame,
  loadSudokuStats,
} from '@/src/services/sudoku_engine/sudoku';
import { TOTAL_SUDOKU_LESSONS } from '@/src/services/sudoku_engine/lessons';

type Tab = 'learn' | 'practice' | 'play';

export const SudokuAcademyScreen: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<Tab>('learn');

  const completedLessons = useMemo(() => loadCompletedSudokuLessons(), []);
  const stats = useMemo(() => loadSudokuStats(), []);
  const dailyDone = useMemo(() => isDailySudokuDone(), []);
  const savedGame = useMemo(() => loadSavedSudokuGame(), []);

  const handleTab = (tab: Tab) => {
    setActiveTab(tab);
    if (tab === 'play') {
      navigate('/sudoku/play');
    } else if (tab === 'practice') {
      navigate('/sudoku/play?daily=1');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-4 pt-4 pb-24 max-w-md mx-auto lg:max-w-3xl"
    >
      <header className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="Back to home"
          className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-bold text-white tracking-tight">Sudoku Academy</h1>
        <Crown className="w-7 h-7 text-teal-400 fill-teal-400/30 mr-1" />
      </header>

      {/* Segmented Tabs matching Chess & Cube Academies */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#121638] border border-indigo-400/25 mb-5">
        {(['learn', 'practice', 'play'] as Tab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => handleTab(tab)}
            className={`h-10 rounded-xl text-sm font-semibold capitalize cursor-pointer transition-all ${
              activeTab === tab ? 'mm-btn-sudoku text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Hero Academy Card */}
      <div className="space-y-4">
        {/* Resume Saved Game if present */}
        {savedGame && (
          <button
            type="button"
            onClick={() => navigate('/sudoku/play?resume=1')}
            className="w-full mm-card rounded-3xl p-4 flex items-center justify-between gap-3 text-left border border-cyan-400/50 cursor-pointer hover:border-cyan-300 transition-colors"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                In Progress
              </p>
              <h2 className="text-base font-bold text-white mt-0.5 truncate">
                Resume {savedGame.puzzle.isDaily ? 'Daily Sudoku' : `${DIFFICULTY_META[savedGame.puzzle.difficulty].label} Sudoku`}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 font-mono tabular-nums">
                {formatSudokuTime(savedGame.elapsedMs)} · {savedGame.mistakes} mistakes
              </p>
            </div>
            <span className="h-10 px-4 rounded-xl mm-btn-sudoku text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0">
              <RotateCcw className="w-3.5 h-3.5" />
              Continue
            </span>
          </button>
        )}

        {/* Learn Sudoku */}
        <div className="mm-card rounded-3xl p-3 flex items-stretch gap-3.5 overflow-hidden">
          <div className="w-24 sm:w-28 aspect-square self-center rounded-2xl overflow-hidden shrink-0 border border-teal-400/35 bg-[#0D1336]">
            <img
              src="/src/assets/images/sudoku_academy_hd_1798365002330.jpg"
              alt="Learn Sudoku"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
          </div>
          <div className="flex-1 flex flex-col justify-between py-1 min-w-0">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white leading-snug">
                Learn Sudoku Basics
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-snug">
                5 interactive lessons covering rules, cross-hatching, singles, and pencil notes.
              </p>
              <div className="mt-2 flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                    style={{
                      width: `${Math.round((completedLessons.length / TOTAL_SUDOKU_LESSONS) * 100)}%`,
                    }}
                  />
                </div>
                <span className="text-[11px] font-mono text-teal-300 tabular-nums shrink-0">
                  {completedLessons.length}/{TOTAL_SUDOKU_LESSONS}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/sudoku/lessons')}
              className="mt-3 h-10 px-4 rounded-xl mm-btn-primary text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 self-start cursor-pointer transition-transform active:scale-95 whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4" />
              {completedLessons.length > 0 ? 'Continue Lessons' : 'Start Lessons'}
            </button>
          </div>
        </div>

        {/* Daily Sudoku */}
        <button
          type="button"
          onClick={() => navigate('/sudoku/play?daily=1')}
          className={`w-full mm-card rounded-3xl p-4 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
            dailyDone
              ? 'border-emerald-400/45'
              : 'hover:border-teal-400/70'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-12 h-12 rounded-2xl bg-teal-500/20 border border-teal-400/40 flex items-center justify-center shrink-0">
              {dailyDone ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-400" />
              ) : (
                <Calendar className="w-6 h-6 text-teal-300" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white leading-snug">
                Daily Sudoku
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 leading-snug">
                {dailyDone
                  ? 'Completed today · Replay anytime for practice'
                  : 'One fresh verified puzzle every day · +80 XP'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-5 h-5 text-teal-300 shrink-0" />
        </button>

        {/* Choose Difficulty Grid */}
        <section className="pt-1">
          <div className="flex items-baseline justify-between gap-2 mb-2.5">
            <h3 className="text-base font-bold text-white">Play New Puzzle</h3>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {stats.totalSolved} solved
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {(['easy', 'medium', 'hard', 'expert'] as SudokuDifficulty[]).map((diff) => {
              const meta = DIFFICULTY_META[diff];
              const best = stats.bestTimesMs[diff];
              return (
                <button
                  key={diff}
                  type="button"
                  onClick={() => navigate(`/sudoku/play?difficulty=${diff}`)}
                  className="mm-card rounded-2xl p-3.5 text-left hover:border-teal-400/70 transition-colors cursor-pointer flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-bold text-white">{meta.label}</span>
                      <Play className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      {meta.desc}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-1 border-t border-indigo-400/15">
                    <span className="text-emerald-300">
                      {best !== undefined ? `Best ${formatSudokuTime(best)}` : `+${meta.xp} XP`}
                    </span>
                    <span className="text-slate-400">
                      {stats.solvedByDiff[diff] ?? 0} won
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </motion.div>
  );
};
