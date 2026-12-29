import React, { useState } from 'react';
import { Trophy, Lock, CheckCircle2, Crown, Box } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAppStore } from '@/src/store/useAppStore';

type Filter = 'all' | 'chess' | 'cube';

export const AchievementsScreen: React.FC = () => {
  const getAchievements = useAppStore((s) => s.getAchievements);
  useAppStore((s) => s.unlockedAchievements);
  useAppStore((s) => s.completedChessLessons);
  useAppStore((s) => s.completedCubeLessons);
  useAppStore((s) => s.solvedPuzzles);
  useAppStore((s) => s.chessGames);
  useAppStore((s) => s.cubeSolves);

  const [filter, setFilter] = useState<Filter>('all');
  const all = getAchievements();
  const unlockedCount = all.filter((a) => a.unlocked).length;
  const shown = filter === 'all' ? all : all.filter((a) => a.category === filter);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-4 pt-5 pb-28 max-w-md mx-auto lg:max-w-3xl"
    >
      <header className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2.5">
          <Trophy className="w-6 h-6 text-amber-400" />
          <h1 className="text-2xl font-bold text-white">Achievements</h1>
        </div>
        <span className="text-xs font-mono font-bold text-amber-300 tabular-nums">
          {unlockedCount} / {all.length}
        </span>
      </header>

      {/* Filter Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#121638] border border-indigo-400/25 mb-5">
        {(['all', 'chess', 'cube'] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`h-10 rounded-xl text-sm font-semibold capitalize cursor-pointer transition-all ${
              filter === f ? 'mm-btn-primary text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            {f === 'cube' ? "Rubik's Cube" : f}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {shown.map((item) => {
          const pct = Math.min(100, Math.round((item.progress / item.target) * 100));
          return (
            <div
              key={item.id}
              className={`rounded-2xl p-4 border transition-all ${
                item.unlocked
                  ? 'mm-card border-amber-400/60 shadow-[0_0_18px_rgba(251,191,36,0.16)]'
                  : 'bg-[#101536]/80 border-indigo-400/25 opacity-85'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                    item.unlocked
                      ? 'bg-gradient-to-br from-amber-300 to-orange-500 text-slate-950'
                      : 'bg-slate-800/90 text-slate-400'
                  }`}
                >
                  {item.unlocked ? (
                    item.category === 'chess' ? (
                      <Crown className="w-6 h-6" />
                    ) : (
                      <Box className="w-6 h-6" />
                    )
                  ) : (
                    <Lock className="w-5 h-5" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-white truncate">
                      {item.title}
                    </h2>
                    {item.unlocked && (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5 leading-snug">
                    {item.description}
                  </p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          item.unlocked
                            ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                            : item.category === 'chess'
                              ? 'bg-gradient-to-r from-sky-400 to-indigo-500'
                              : 'bg-gradient-to-r from-amber-300 to-orange-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-300 tabular-nums shrink-0">
                      {item.progress}/{item.target}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
};
