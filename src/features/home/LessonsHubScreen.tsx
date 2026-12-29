import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen } from 'lucide-react';
import { motion } from 'framer-motion';
import { TOTAL_CHESS_LESSONS, TOTAL_CUBE_LESSONS, useAppStore } from '@/src/store/useAppStore';
import { loadCompletedSudokuLessons } from '@/src/services/sudoku_engine/sudoku';
import { TOTAL_SUDOKU_LESSONS } from '@/src/services/sudoku_engine/lessons';

export const LessonsHubScreen: React.FC = () => {
  const navigate = useNavigate();
  const completedChess = useAppStore((s) => s.completedChessLessons.length);
  const completedCube = useAppStore((s) => s.completedCubeLessons.length);
  const completedSudoku = React.useMemo(() => loadCompletedSudokuLessons().length, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-4 pt-5 pb-24 max-w-md mx-auto lg:max-w-3xl"
    >
      <header className="flex items-center gap-2.5 mb-5">
        <BookOpen className="w-6 h-6 text-violet-400" />
        <h1 className="text-2xl font-bold text-white">Lessons</h1>
      </header>

      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate('/chess/lessons')}
          className="w-full mm-card rounded-3xl p-3.5 flex items-center gap-4 text-left cursor-pointer hover:border-sky-400/70 transition-colors"
        >
          <img
            src="/src/assets/images/chess_learn_hd_1798177940158.jpg"
            alt="Chess Lessons"
            referrerPolicy="no-referrer"
            className="w-24 h-24 rounded-2xl object-cover object-top border border-sky-400/35 shrink-0 bg-[#080B20]"
          />
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-bold text-white">Chess Curriculum</h2>
            <p className="text-xs text-slate-300 mt-1">
              Beginner basics, intermediate tactics, and advanced strategy.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-400 to-indigo-500 rounded-full"
                  style={{ width: `${Math.round((completedChess / TOTAL_CHESS_LESSONS) * 100)}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-sky-300 tabular-nums">
                {completedChess}/{TOTAL_CHESS_LESSONS}
              </span>
            </div>
          </div>
          <ArrowRight className="w-5 h-5 text-sky-300 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/cube/lessons')}
          className="w-full mm-card rounded-3xl p-3.5 flex items-center gap-4 text-left cursor-pointer hover:border-amber-400/70 transition-colors"
        >
          <img
            src="/src/assets/images/cube_basics_hd_1798177940706.jpg"
            alt="Rubik's Cube Lessons"
            referrerPolicy="no-referrer"
            className="w-24 h-24 rounded-2xl object-cover object-center border border-amber-400/35 shrink-0 bg-[#080B20]"
          />
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-bold text-white">Rubik&apos;s Cube Curriculum</h2>
            <p className="text-xs text-slate-300 mt-1">
              Cube notation, Layer-by-Layer method, and CFOP speed solving.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-300 to-orange-500 rounded-full"
                  style={{ width: `${Math.round((completedCube / TOTAL_CUBE_LESSONS) * 100)}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-amber-300 tabular-nums">
                {completedCube}/{TOTAL_CUBE_LESSONS}
              </span>
            </div>
          </div>
          <ArrowRight className="w-5 h-5 text-amber-300 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/sudoku/lessons')}
          className="w-full mm-card rounded-3xl p-3.5 flex items-center gap-4 text-left cursor-pointer hover:border-teal-400/70 transition-colors"
        >
          <img
            src="/src/assets/images/sudoku_academy_hd_1798365002330.jpg"
            alt="Sudoku Lessons"
            referrerPolicy="no-referrer"
            className="w-24 h-24 rounded-2xl object-cover object-center border border-teal-400/35 shrink-0 bg-[#080B20]"
          />
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-bold text-white">Sudoku Curriculum</h2>
            <p className="text-xs text-slate-300 mt-1">
              Golden rules, cross-hatching, naked singles, and pencil notes.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 rounded-full"
                  style={{ width: `${Math.round((completedSudoku / TOTAL_SUDOKU_LESSONS) * 100)}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-teal-300 tabular-nums">
                {completedSudoku}/{TOTAL_SUDOKU_LESSONS}
              </span>
            </div>
          </div>
          <ArrowRight className="w-5 h-5 text-teal-300 shrink-0" />
        </button>
      </div>
    </motion.div>
  );
};
