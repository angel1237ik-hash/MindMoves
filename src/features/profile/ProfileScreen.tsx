import React, { useState } from 'react';
import { Crown, Pencil, Target, Timer, Settings, X, CheckCircle2, Lock } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAppStore } from '@/src/store/useAppStore';
import { PUZZLE_LIST } from '@/src/services/cube_engine/multiPuzzle';
import { computeTrimmedAverage, formatCubeTimeMs } from '@/src/services/cube_engine/presets';
import {
  DIFFICULTY_META,
  type SudokuDifficulty,
  formatSudokuTime,
  loadSudokuStats,
} from '@/src/services/sudoku_engine/sudoku';

const AVATAR_OPTIONS = [
  '/src/assets/images/avatar_player_hd_1797961054611.jpg',
  '/src/assets/images/char_leo_hd_1797961053090.jpg',
  '/src/assets/images/char_raven_hd_1797961054330.jpg',
  '/src/assets/images/char_magnus_hd_1797961055339.jpg',
];

function formatBestTime(ms: number | null): string {
  if (ms === null) return '--:--:--';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const hrs = Math.floor(mins / 60);
  const sec = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export const ProfileScreen: React.FC = () => {
  const profile = useAppStore((s) => s.profile);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const chessGames = useAppStore((s) => s.chessGames);
  const cubeSolves = useAppStore((s) => s.cubeSolves);
  const completedChessLessons = useAppStore((s) => s.completedChessLessons);
  const completedCubeLessons = useAppStore((s) => s.completedCubeLessons);
  const getAchievements = useAppStore((s) => s.getAchievements);

  const [tab, setTab] = useState<'stats' | 'achievements'>('stats');
  const [editOpen, setEditOpen] = useState(false);
  const [draftName, setDraftName] = useState(profile.username);
  const [draftAvatar, setDraftAvatar] = useState(profile.avatar);
  const [draftChessGoal, setDraftChessGoal] = useState(profile.dailyChessGoal);

  const avgAccuracy =
    chessGames.length > 0
      ? Math.round(chessGames.reduce((sum, g) => sum + g.accuracy, 0) / chessGames.length)
      : 0;

  const bestCubeMs =
    cubeSolves.length > 0 ? Math.min(...cubeSolves.map((s) => s.timeMs)) : null;

  const recentGames = [...chessGames].slice(0, 10).reverse();
  const winsCount = chessGames.filter((g) => g.result === 'win').length;
  const drawsCount = chessGames.filter((g) => g.result === 'draw').length;
  const lossesCount = chessGames.filter((g) => g.result === 'loss').length;
  const winRate =
    chessGames.length > 0 ? Math.round((winsCount / chessGames.length) * 100) : 0;

  const cubeBreakdown = PUZZLE_LIST.map((meta) => {
    const matching = cubeSolves.filter((s) => (s.puzzleId ?? '3x3') === meta.id);
    const unassisted = matching.filter((s) => !s.assisted);
    const best =
      unassisted.length > 0 ? Math.min(...unassisted.map((s) => s.timeMs)) : null;
    const ao5 = computeTrimmedAverage(unassisted, 5);
    return { meta, count: matching.length, best, ao5 };
  }).filter((row) => row.count > 0);

  const sudokuStats = React.useMemo(() => loadSudokuStats(), []);

  const achievements = getAchievements();
  const goalPct = Math.min(
    100,
    Math.round((completedChessLessons.length / Math.max(1, profile.dailyChessGoal)) * 100)
  );

  const saveProfile = () => {
    const trimmed = draftName.trim();
    if (!trimmed) return;
    updateProfile({
      username: trimmed.slice(0, 24),
      avatar: draftAvatar,
      dailyChessGoal: Math.max(1, Math.min(12, draftChessGoal)),
    });
    setEditOpen(false);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-4 pt-5 pb-24 max-w-md mx-auto lg:max-w-3xl"
    >
      <header className="relative flex items-center justify-center mb-4">
        <h1 className="text-2xl font-bold text-white">Profile</h1>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Open settings"
          className="absolute right-0 w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
        >
          <Settings className="w-5 h-5" />
        </button>
      </header>

      {/* Avatar + Name + Level matching reference screen 9 */}
      <div className="flex flex-col items-center text-center mb-5">
        <div className="relative">
          <div className="w-24 h-24 rounded-full p-1 bg-gradient-to-tr from-sky-400 via-indigo-500 to-violet-500 shadow-[0_0_24px_rgba(99,102,241,0.45)]">
            <img
              src={profile.avatar}
              alt={profile.username}
              referrerPolicy="no-referrer"
              className="w-full h-full rounded-full object-cover object-top border-2 border-[#0B0F2B]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setDraftName(profile.username);
              setDraftAvatar(profile.avatar);
              setDraftChessGoal(profile.dailyChessGoal);
              setEditOpen(true);
            }}
            aria-label="Edit avatar and name"
            className="absolute -right-1 bottom-1 w-8 h-8 rounded-full bg-violet-600 hover:bg-violet-500 border-2 border-[#0A0E27] flex items-center justify-center text-white cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        </div>

        <h2 className="text-xl font-bold text-white mt-3">{profile.username}</h2>
        <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-amber-300">
          <Crown className="w-4 h-4 fill-amber-400 text-amber-400" />
          <span>{profile.levelLabel}</span>
          <span className="text-slate-500">·</span>
          <span className="text-xs font-mono text-slate-300 tabular-nums">{profile.xp} XP</span>
        </div>
      </div>

      {/* Stats | Achievements Tabs matching reference */}
      <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#121638] border border-indigo-400/25 mb-4">
        <button
          type="button"
          onClick={() => setTab('stats')}
          className={`h-10 rounded-xl text-sm font-semibold cursor-pointer transition-all ${
            tab === 'stats' ? 'mm-btn-primary text-white' : 'text-slate-300 hover:text-white'
          }`}
        >
          Stats
        </button>
        <button
          type="button"
          onClick={() => setTab('achievements')}
          className={`h-10 rounded-xl text-sm font-semibold cursor-pointer transition-all ${
            tab === 'achievements' ? 'mm-btn-primary text-white' : 'text-slate-300 hover:text-white'
          }`}
        >
          Achievements
        </button>
      </div>

      {tab === 'stats' ? (
        <div className="space-y-4">
          {/* 2-Column Stat Cards matching reference */}
          <div className="grid grid-cols-2 gap-3">
            <div className="mm-card rounded-2xl p-4 flex flex-col items-center text-center">
              <Crown className="w-7 h-7 text-sky-300 mb-1.5" />
              <p className="text-xs text-slate-300 font-medium">Chess Accuracy</p>
              <p className="text-2xl font-extrabold text-white tabular-nums mt-0.5">
                {chessGames.length > 0 ? `${avgAccuracy}%` : '—'}
              </p>
            </div>
            <div className="mm-card rounded-2xl p-4 flex flex-col items-center text-center">
              <Timer className="w-7 h-7 text-amber-300 mb-1.5" />
              <p className="text-xs text-slate-300 font-medium">Cube Best Time</p>
              <p className="text-lg sm:text-xl font-extrabold text-white font-mono tabular-nums mt-1">
                {formatBestTime(bestCubeMs)}
              </p>
            </div>
          </div>

          {/* Secondary Compact Stats */}
          <div className="mm-card rounded-2xl p-4 grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-lg font-bold text-white tabular-nums">{chessGames.length}</p>
              <p className="text-[11px] text-slate-400">Games Played</p>
            </div>
            <div>
              <p className="text-lg font-bold text-white tabular-nums">
                {completedChessLessons.length + completedCubeLessons.length}
              </p>
              <p className="text-[11px] text-slate-400">Lessons Done</p>
            </div>
            <div>
              <p className="text-lg font-bold text-white tabular-nums">{cubeSolves.length}</p>
              <p className="text-[11px] text-slate-400">Cube Solves</p>
            </div>
          </div>

          {/* Chess Accuracy & Results Trend */}
          <section className="mm-card rounded-2xl p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-bold text-white">Chess Trend</h3>
              {chessGames.length > 0 && (
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {winsCount}W · {drawsCount}D · {lossesCount}L ({winRate}%)
                </p>
              )}
            </div>

            {recentGames.length >= 2 ? (
              (() => {
                const W = 320;
                const H = 108;
                const padX = 16;
                const padY = 14;
                const innerW = W - padX * 2;
                const innerH = H - padY * 2;
                const pts = recentGames.map((g, i) => {
                  const x =
                    padX +
                    (recentGames.length === 1
                      ? innerW / 2
                      : (i / (recentGames.length - 1)) * innerW);
                  const y = padY + (1 - Math.max(0, Math.min(100, g.accuracy)) / 100) * innerH;
                  return { x, y, g };
                });
                const linePath = pts
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                  .join(' ');
                const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(H - padY).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(H - padY).toFixed(1)} Z`;

                return (
                  <div className="space-y-2">
                    <svg
                      viewBox={`0 0 ${W} ${H}`}
                      className="w-full h-28 overflow-visible"
                      role="img"
                      aria-label="Recent chess game accuracy trend"
                    >
                      <defs>
                        <linearGradient id="mmAccFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.28" />
                          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      {[100, 50, 0].map((val) => {
                        const y = padY + (1 - val / 100) * innerH;
                        return (
                          <g key={val}>
                            <line
                              x1={padX}
                              y1={y}
                              x2={W - padX}
                              y2={y}
                              stroke="rgba(148,163,184,0.18)"
                              strokeDasharray="3 3"
                            />
                            <text
                              x={2}
                              y={y + 3}
                              fill="rgba(148,163,184,0.65)"
                              fontSize="8"
                              fontFamily="ui-monospace, monospace"
                            >
                              {val}
                            </text>
                          </g>
                        );
                      })}
                      <path d={areaPath} fill="url(#mmAccFill)" />
                      <path
                        d={linePath}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {pts.map((p) => (
                        <circle
                          key={p.g.id}
                          cx={p.x}
                          cy={p.y}
                          r={3.8}
                          fill={
                            p.g.result === 'win'
                              ? '#34d399'
                              : p.g.result === 'loss'
                                ? '#fb7185'
                                : '#cbd5e1'
                          }
                          stroke="#0B0F2B"
                          strokeWidth="1.5"
                        />
                      ))}
                    </svg>
                    <div className="flex items-center justify-center gap-4 text-[10px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        Win
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-slate-300" />
                        Draw
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-rose-400" />
                        Loss
                      </span>
                    </div>
                  </div>
                );
              })()
            ) : (
              <p className="text-xs text-slate-400 leading-relaxed">
                {chessGames.length === 1
                  ? 'Play one more chess game to plot your accuracy trend.'
                  : 'Complete chess matches to track your accuracy and win rate over time.'}
              </p>
            )}
          </section>

          {/* Cube Times by Puzzle Breakdown */}
          <section className="mm-card rounded-2xl p-4 space-y-2.5">
            <h3 className="text-sm font-bold text-white">Cube Times by Puzzle</h3>
            {cubeBreakdown.length > 0 ? (
              <div className="divide-y divide-indigo-400/15">
                {cubeBreakdown.map(({ meta, count, best, ao5 }) => (
                  <div
                    key={meta.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">{meta.name}</p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {count} solve{count === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 font-mono tabular-nums shrink-0 text-right">
                      <div>
                        <p className="text-[10px] text-slate-400">Best</p>
                        <p className="font-bold text-emerald-300">
                          {best !== null ? formatCubeTimeMs(best) : '--'}
                        </p>
                      </div>
                      <div className="min-w-[52px]">
                        <p className="text-[10px] text-slate-400">Ao5</p>
                        <p className="font-bold text-sky-300">
                          {ao5 !== null ? formatCubeTimeMs(ao5) : '--'}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 leading-relaxed">
                Solve any cube or Pyraminx to compare your personal bests and Ao5 here.
              </p>
            )}
          </section>

          {/* Sudoku Best Times */}
          <section className="mm-card rounded-2xl p-4 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-bold text-white">Sudoku Best Times</h3>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {sudokuStats.totalSolved} solved
              </span>
            </div>
            {sudokuStats.totalSolved > 0 ? (
              <div className="grid grid-cols-4 gap-2 text-center">
                {(['easy', 'medium', 'hard', 'expert'] as SudokuDifficulty[]).map((diff) => {
                  const best = sudokuStats.bestTimesMs[diff];
                  return (
                    <div key={diff} className="rounded-xl bg-[#0D1230] border border-indigo-400/20 py-2 px-1">
                      <p className="text-[10px] text-slate-400">{DIFFICULTY_META[diff].label}</p>
                      <p className="text-xs font-mono font-bold text-teal-300 tabular-nums mt-0.5">
                        {best !== undefined ? formatSudokuTime(best) : '--'}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400 leading-relaxed">
                Complete a Sudoku board to track your fastest times across Easy, Medium, Hard, and Expert.
              </p>
            )}
          </section>

          {/* Your Goals Card matching reference */}
          <section>
            <h3 className="text-base font-bold text-white mb-2.5">Your Goals</h3>
            <div className="mm-card rounded-2xl p-4 flex items-center gap-3.5">
              <span className="w-11 h-11 rounded-full bg-rose-500/25 border border-rose-400/50 flex items-center justify-center shrink-0">
                <Target className="w-6 h-6 text-rose-300" />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  Complete {profile.dailyChessGoal} Chess Lessons
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex-1 h-2.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-all duration-500"
                      style={{ width: `${goalPct}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono text-slate-200 tabular-nums shrink-0">
                    ({completedChessLessons.length} / {profile.dailyChessGoal})
                  </span>
                </div>
              </div>
            </div>
          </section>

          <button
            type="button"
            onClick={() => {
              setDraftName(profile.username);
              setDraftAvatar(profile.avatar);
              setDraftChessGoal(profile.dailyChessGoal);
              setEditOpen(true);
            }}
            className="w-full h-12 rounded-2xl mm-btn-primary text-white font-bold text-sm cursor-pointer"
          >
            Edit Profile
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {achievements.map((a) => (
            <div
              key={a.id}
              className="mm-card rounded-2xl p-3.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">{a.title}</p>
                <p className="text-xs text-slate-300 mt-0.5 truncate">{a.description}</p>
              </div>
              {a.unlocked ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </div>
          ))}
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040614]/80 p-4">
          <div className="w-full max-w-sm mm-card rounded-3xl p-5 border border-violet-400/50">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-white">Edit Profile</h3>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block text-xs font-semibold text-slate-300 mb-1.5">Username</label>
            <input
              type="text"
              value={draftName}
              maxLength={24}
              onChange={(e) => setDraftName(e.target.value)}
              className="w-full h-11 rounded-xl bg-[#0F153A] border border-indigo-400/40 px-3 text-sm text-white focus:outline-none focus:border-violet-400 mb-4"
            />

            <p className="text-xs font-semibold text-slate-300 mb-2">Choose Avatar</p>
            <div className="grid grid-cols-4 gap-2 mb-4">
              {AVATAR_OPTIONS.map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setDraftAvatar(src)}
                  className={`rounded-xl overflow-hidden border-2 cursor-pointer transition-all ${
                    draftAvatar === src ? 'border-sky-400 scale-105' : 'border-transparent opacity-75'
                  }`}
                >
                  <img
                    src={src}
                    alt="Avatar option"
                    referrerPolicy="no-referrer"
                    className="w-full aspect-square object-cover object-top"
                  />
                </button>
              ))}
            </div>

            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Chess Lesson Goal ({draftChessGoal})
            </label>
            <input
              type="range"
              min={2}
              max={12}
              value={draftChessGoal}
              onChange={(e) => setDraftChessGoal(Number(e.target.value))}
              className="w-full accent-violet-500 mb-5"
            />

            <button
              type="button"
              onClick={saveProfile}
              className="w-full h-11 rounded-xl mm-btn-primary text-white text-sm font-bold cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
};
