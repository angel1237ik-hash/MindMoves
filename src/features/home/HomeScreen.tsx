import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Settings, ChevronRight, Crown, Flame, CheckCircle2, Box, Grid3X3 } from 'lucide-react';
import { motion } from 'framer-motion';
import { ProgressRing } from '@/src/components/common/ProgressRing';
import {
  TOTAL_CHESS_LESSONS,
  TOTAL_CUBE_LESSONS,
  useAppStore,
} from '@/src/store/useAppStore';
import {
  DAILY_BOTH_BONUS_XP,
  DAILY_CHALLENGE_XP,
  getDailyChallengeSnapshot,
} from '@/src/services/daily/dailyChallenge';
import {
  isDailySudokuDone,
  loadCompletedSudokuLessons,
  loadSudokuStats,
} from '@/src/services/sudoku_engine/sudoku';
import { TOTAL_SUDOKU_LESSONS } from '@/src/services/sudoku_engine/lessons';

export const HomeScreen: React.FC = () => {
  const navigate = useNavigate();
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const completedChessLessons = useAppStore((s) => s.completedChessLessons);
  const completedCubeLessons = useAppStore((s) => s.completedCubeLessons);
  const chessGames = useAppStore((s) => s.chessGames);
  const solvedPuzzles = useAppStore((s) => s.solvedPuzzles);
  const cubeSolves = useAppStore((s) => s.cubeSolves);

  // Real progress percentages calculated from user activity
  const chessRaw =
    (completedChessLessons.length / TOTAL_CHESS_LESSONS) * 65 +
    Math.min(1, solvedPuzzles.length / 7) * 20 +
    Math.min(1, chessGames.length / 3) * 15;
  const chessPercent = Math.round(Math.min(100, chessRaw));

  const cubeRaw =
    (completedCubeLessons.length / TOTAL_CUBE_LESSONS) * 70 +
    Math.min(1, cubeSolves.length / 5) * 30;
  const cubePercent = Math.round(Math.min(100, cubeRaw));
  const daily = React.useMemo(() => getDailyChallengeSnapshot(), []);
  const bothDailyDone = daily.chessDone && daily.cubeDone;
  const sudokuDailyDone = React.useMemo(() => isDailySudokuDone(), []);
  const sudokuLessonsDone = React.useMemo(() => loadCompletedSudokuLessons().length, []);
  const sudokuSolvedCount = React.useMemo(() => loadSudokuStats().totalSolved, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="px-4 pt-4 pb-24 max-w-md mx-auto lg:max-w-4xl"
    >
      {/* Top Header */}
      <header className="relative flex flex-col items-center text-center mb-3">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Open settings"
          className="absolute right-0 top-1 w-11 h-11 rounded-xl bg-white/5 hover:bg-white/10 border border-indigo-400/25 flex items-center justify-center text-slate-200 cursor-pointer transition-colors"
        >
          <Settings className="w-5 h-5" />
        </button>

        <div className="flex flex-col items-center">
          <Crown
            className="w-8 h-8 text-amber-400 fill-amber-400 mb-0.5"
            style={{ filter: 'drop-shadow(0 0 10px rgba(251, 191, 36, 0.6))' }}
          />
          <h1 className="text-3xl font-extrabold tracking-tight leading-none">
            <span className="text-white">Mind</span>
            <span className="bg-gradient-to-r from-violet-300 via-purple-400 to-indigo-400 bg-clip-text text-transparent">
              Moves
            </span>
          </h1>
          <p className="text-xs font-medium text-slate-300 mt-1.5 tracking-wide">
            Learn <span className="text-violet-400 mx-1">·</span> Practice{' '}
            <span className="text-violet-400 mx-1">·</span> Play
          </p>
        </div>

        <p className="text-base font-bold text-white mt-4 max-w-[260px] lg:max-w-none leading-snug">
          Master Chess &amp; Rubik&apos;s Cube Step by Step!
        </p>
      </header>

      <div className="lg:grid lg:grid-cols-2 lg:gap-8 lg:items-center">
        {/* Hero Arena Illustration */}
        <div className="relative rounded-3xl overflow-hidden mb-4 lg:mb-0 border border-blue-400/30 shadow-[0_14px_38px_rgba(37,99,235,0.28)] aspect-[16/9]">
          <img
            src="/src/assets/images/hero_arena_hd_1797961053593.jpg"
            alt="MindMoves Chess pieces and Rubik's Cube glowing arena"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090D26]/55 via-transparent to-transparent" />
        </div>

        <div className="space-y-3.5">
          {/* Chess Academy Card Button */}
          <button
            type="button"
            onClick={() => navigate('/chess')}
            className="w-full mm-btn-chess rounded-2xl p-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-transform hover:scale-[1.01] active:scale-[0.985]"
          >
            <div className="w-14 h-14 rounded-xl bg-white/15 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src="/src/assets/images/chess_learn_hd_1798177940158.jpg"
                alt="Chess Academy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top"
              />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-lg font-bold text-white leading-tight truncate">
                Chess Academy
              </h2>
              <p className="text-xs text-blue-100/90 mt-0.5 truncate">
                Learn · Practice · Play
              </p>
            </div>
            <span className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <ChevronRight className="w-5 h-5 text-white" />
            </span>
          </button>

          {/* Rubik's Cube Academy Card Button */}
          <button
            type="button"
            onClick={() => navigate('/cube')}
            className="w-full mm-btn-cube rounded-2xl p-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-transform hover:scale-[1.01] active:scale-[0.985]"
          >
            <div className="w-14 h-14 rounded-xl bg-black/20 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src="/src/assets/images/cube_basics_hd_1798177940706.jpg"
                alt="Rubik's Cube Academy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-lg font-bold text-white leading-tight truncate">
                Rubik&apos;s Cube Academy
              </h2>
              <p className="text-xs text-amber-50/95 mt-0.5 truncate">
                Learn · Solve · Improve
              </p>
            </div>
            <span className="w-9 h-9 rounded-full bg-white/25 flex items-center justify-center shrink-0">
              <ChevronRight className="w-5 h-5 text-white" />
            </span>
          </button>

          {/* Sudoku Academy Card Button */}
          <button
            type="button"
            onClick={() => navigate('/sudoku')}
            className="w-full mm-btn-sudoku rounded-2xl p-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-transform hover:scale-[1.01] active:scale-[0.985]"
          >
            <div className="w-14 h-14 rounded-xl bg-black/20 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src="/src/assets/images/sudoku_academy_hd_1798365002330.jpg"
                alt="Sudoku Academy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-lg font-bold text-white leading-tight truncate">
                Sudoku Academy
              </h2>
              <p className="text-xs text-teal-50/95 mt-0.5 truncate">
                Learn · Logic · Solve
              </p>
            </div>
            <span className="w-9 h-9 rounded-full bg-white/25 flex items-center justify-center shrink-0">
              <ChevronRight className="w-5 h-5 text-white" />
            </span>
          </button>

          {/* Daily Challenge & Streak */}
          <section className="mm-card rounded-2xl p-3.5 border border-indigo-400/25">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div>
                <h3 className="text-sm font-bold text-white leading-tight">Daily Challenge</h3>
                <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                  {bothDailyDone
                    ? 'Both challenges complete today'
                    : `Finish both for +${DAILY_BOTH_BONUS_XP} bonus XP`}
                </p>
              </div>
              <div className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 tabular-nums shrink-0">
                <Flame className="w-4 h-4 fill-amber-400/25" />
                <span>
                  {daily.streak > 0
                    ? `${daily.streak} day${daily.streak === 1 ? '' : 's'}`
                    : '0 days'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => navigate('/chess/practice?daily=1')}
                className={`rounded-xl p-2 text-left border flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                  daily.chessDone
                    ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-100'
                    : 'bg-[#151B44] hover:bg-[#1C2456] border-indigo-400/25 text-white'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-bold truncate flex items-center gap-1">
                    <Crown className="w-3 h-3 text-sky-300 shrink-0" />
                    Chess
                  </p>
                  <p className="text-[10px] text-slate-300 tabular-nums mt-0.5 truncate">
                    {daily.chessDone ? 'Done' : `+${DAILY_CHALLENGE_XP} XP`}
                  </p>
                </div>
                {daily.chessDone && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                )}
              </button>

              <button
                type="button"
                onClick={() => navigate('/cube/solve?daily=1')}
                className={`rounded-xl p-2 text-left border flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                  daily.cubeDone
                    ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-100'
                    : 'bg-[#151B44] hover:bg-[#1C2456] border-indigo-400/25 text-white'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-bold truncate flex items-center gap-1">
                    <Box className="w-3 h-3 text-amber-300 shrink-0" />
                    Cube
                  </p>
                  <p className="text-[10px] text-slate-300 tabular-nums mt-0.5 truncate">
                    {daily.cubeDone ? 'Done' : `+${DAILY_CHALLENGE_XP} XP`}
                  </p>
                </div>
                {daily.cubeDone && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                )}
              </button>

              <button
                type="button"
                onClick={() => navigate('/sudoku/play?daily=1')}
                className={`rounded-xl p-2 text-left border flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                  sudokuDailyDone
                    ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-100'
                    : 'bg-[#151B44] hover:bg-[#1C2456] border-indigo-400/25 text-white'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-bold truncate flex items-center gap-1">
                    <Grid3X3 className="w-3 h-3 text-teal-300 shrink-0" />
                    Sudoku
                  </p>
                  <p className="text-[10px] text-slate-300 tabular-nums mt-0.5 truncate">
                    {sudokuDailyDone ? 'Done' : '+80 XP'}
                  </p>
                </div>
                {sudokuDailyDone && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                )}
              </button>
            </div>
          </section>

          {/* Progress Rings */}
          <section className="pt-1">
            <h3 className="text-base font-bold text-white mb-3">Your Progress</h3>
            <div className="grid grid-cols-2 gap-4 mm-card rounded-2xl p-4">
              <ProgressRing
                percent={chessPercent}
                label="Chess"
                accent="chess"
                icon={<Crown className="w-5 h-5 text-amber-400 fill-amber-400" />}
              />
              <ProgressRing
                percent={cubePercent}
                label="Cube"
                accent="cube"
                icon={
                  <img
                    src="/src/assets/images/cube_basics_hd_1798177940706.jpg"
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-md object-cover"
                  />
                }
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400 px-1 tabular-nums">
              <span>{completedChessLessons.length}/{TOTAL_CHESS_LESSONS} chess</span>
              <span>{completedCubeLessons.length}/{TOTAL_CUBE_LESSONS} cube</span>
              <span>{sudokuLessonsDone}/{TOTAL_SUDOKU_LESSONS} sudoku ({sudokuSolvedCount} won)</span>
            </div>
          </section>
        </div>
      </div>
    </motion.div>
  );
};
