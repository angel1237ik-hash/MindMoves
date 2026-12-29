import React from 'react';
import { Check, Play, RotateCcw, Trophy } from 'lucide-react';
import {
  CUBE_ALGORITHMS,
  CUBE_PATTERNS,
  type CubeAlgorithmDrill,
  type CubePattern,
  type DrillProgress,
  computeTrimmedAverage,
  formatCubeTimeMs,
} from '@/src/services/cube_engine/presets';
import {
  CUBE_FINISHES,
  PUZZLE_LIST,
  type CubeFinishId,
  type PuzzleId,
} from '@/src/services/cube_engine/multiPuzzle';
import type { CubeSolveRecord } from '@/src/types';

const PuzzleThumb: React.FC<{ id: PuzzleId }> = ({ id }) => {
  if (id === 'pyraminx') {
    return (
      <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
        <polygon points="24,6 6,40 42,40" fill="#16a34a" stroke="#0b0f1c" strokeWidth="2" strokeLinejoin="round" />
        <line x1="18" y1="17" x2="30" y2="17" stroke="#0b0f1c" strokeWidth="1.8" />
        <line x1="12" y1="29" x2="36" y2="29" stroke="#0b0f1c" strokeWidth="1.8" />
        <line x1="18" y1="17" x2="24" y2="29" stroke="#0b0f1c" strokeWidth="1.6" />
        <line x1="30" y1="17" x2="24" y2="29" stroke="#0b0f1c" strokeWidth="1.6" />
        <line x1="12" y1="29" x2="18" y2="40" stroke="#0b0f1c" strokeWidth="1.6" />
        <line x1="24" y1="29" x2="18" y2="40" stroke="#0b0f1c" strokeWidth="1.6" />
        <line x1="24" y1="29" x2="30" y2="40" stroke="#0b0f1c" strokeWidth="1.6" />
        <line x1="36" y1="29" x2="30" y2="40" stroke="#0b0f1c" strokeWidth="1.6" />
        <polygon points="24,6 42,40 33,24" fill="#dc2626" opacity="0.28" />
      </svg>
    );
  }

  if (id === 'mirror-silver' || id === 'mirror-gold') {
    const base = id === 'mirror-gold' ? '#f5c869' : '#cbd5e1';
    const hi = id === 'mirror-gold' ? '#fef08a' : '#f1f5f9';
    const dark = id === 'mirror-gold' ? '#b45309' : '#64748b';
    return (
      <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
        <rect x="6" y="7" width="11" height="17" rx="1.5" fill={hi} stroke="#0f172a" strokeWidth="1.5" />
        <rect x="18" y="7" width="10" height="11" rx="1.5" fill={base} stroke="#0f172a" strokeWidth="1.5" />
        <rect x="29" y="7" width="13" height="19" rx="1.5" fill={dark} stroke="#0f172a" strokeWidth="1.5" />
        <rect x="6" y="25" width="11" height="16" rx="1.5" fill={base} stroke="#0f172a" strokeWidth="1.5" />
        <rect x="18" y="19" width="10" height="13" rx="1.5" fill={hi} stroke="#0f172a" strokeWidth="1.5" />
        <rect x="18" y="33" width="10" height="8" rx="1.5" fill={dark} stroke="#0f172a" strokeWidth="1.5" />
        <rect x="29" y="27" width="13" height="14" rx="1.5" fill={hi} stroke="#0f172a" strokeWidth="1.5" />
      </svg>
    );
  }

  const n = id === '2x2' ? 2 : id === '4x4' ? 4 : id === '5x5' ? 5 : 3;
  const colors = ['#f59e0b', '#16a34a', '#2563eb', '#dc2626', '#f1f5f9', '#ea580c'];
  const cell = 34 / n;
  const cells: React.ReactNode[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const col = colors[(r * 2 + c * 3 + n) % colors.length];
      cells.push(
        <rect
          key={`${r}-${c}`}
          x={7 + c * cell + 0.8}
          y={7 + r * cell + 0.8}
          width={cell - 1.6}
          height={cell - 1.6}
          rx={n >= 4 ? 1 : 2}
          fill={col}
        />
      );
    }
  }
  return (
    <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
      <rect x="5" y="5" width="38" height="38" rx="5" fill="#0b0f1c" stroke="#334155" strokeWidth="1.2" />
      {cells}
    </svg>
  );
};

interface PuzzlesPanelProps {
  activePuzzleId: PuzzleId;
  activeFinishId: CubeFinishId;
  disabled: boolean;
  onSelectPuzzle: (id: PuzzleId) => void;
  onSelectFinish: (id: CubeFinishId) => void;
}

export const PuzzlesPanel: React.FC<PuzzlesPanelProps> = ({
  activePuzzleId,
  activeFinishId,
  disabled,
  onSelectPuzzle,
  onSelectFinish,
}) => {
  const isMirrorOrPyra =
    activePuzzleId === 'mirror-silver' ||
    activePuzzleId === 'mirror-gold' ||
    activePuzzleId === 'pyraminx';

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold text-slate-300 mb-2">Choose Puzzle Type</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {PUZZLE_LIST.map((puzzle) => {
            const active = activePuzzleId === puzzle.id;
            return (
              <button
                key={puzzle.id}
                type="button"
                onClick={() => onSelectPuzzle(puzzle.id)}
                disabled={disabled}
                className={`text-left rounded-2xl p-3 flex items-center gap-3 border transition-colors cursor-pointer disabled:opacity-45 ${
                  active
                    ? 'bg-[#1D245A] border-cyan-400/65'
                    : 'mm-card border-indigo-400/20 hover:border-indigo-400/50'
                }`}
              >
                <PuzzleThumb id={puzzle.id} />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white leading-snug truncate">
                    {puzzle.name}
                  </p>
                  <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                    {puzzle.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-xs font-semibold text-slate-300">Surface Design</p>
          {isMirrorOrPyra && (
            <span className="text-[11px] text-slate-400">
              Applies to 2×2 – 5×5 cubes
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {CUBE_FINISHES.map((finish) => {
            const active = activeFinishId === finish.id;
            return (
              <button
                key={finish.id}
                type="button"
                onClick={() => onSelectFinish(finish.id)}
                disabled={disabled}
                className={`text-left rounded-xl p-2.5 border transition-colors cursor-pointer disabled:opacity-45 ${
                  active
                    ? 'bg-[#1D245A] border-cyan-400/60'
                    : 'bg-[#12173A] border-indigo-400/20 hover:border-indigo-400/45'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="flex -space-x-1 shrink-0" aria-hidden="true">
                    <span className={`w-3 h-3 rounded-full border border-black/30 ${finish.accentClasses[0]}`} />
                    <span className={`w-3 h-3 rounded-full border border-black/30 ${finish.accentClasses[1]}`} />
                    <span className={`w-3 h-3 rounded-full border border-black/30 ${finish.accentClasses[2]}`} />
                  </span>
                  <span className="text-xs font-bold text-white truncate">
                    {finish.name}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 mt-1 leading-snug">
                  {finish.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface PatternsPanelProps {
  activePatternId: string | null;
  disabled: boolean;
  onApplyPattern: (pattern: CubePattern) => void;
  onResetSolved: () => void;
}

export const PatternsPanel: React.FC<PatternsPanelProps> = ({
  activePatternId,
  disabled,
  onApplyPattern,
  onResetSolved,
}) => {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-300">
          Tap a pattern to animate it from a solved cube.
        </p>
        {activePatternId && (
          <button
            type="button"
            onClick={onResetSolved}
            disabled={disabled}
            className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            Reset
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {CUBE_PATTERNS.map((pattern) => {
          const isActive = activePatternId === pattern.id;
          return (
            <button
              key={pattern.id}
              type="button"
              onClick={() => onApplyPattern(pattern)}
              disabled={disabled}
              className={`text-left rounded-2xl p-3.5 transition-colors cursor-pointer disabled:opacity-45 border ${
                isActive
                  ? 'bg-[#1D245A] border-cyan-400/60'
                  : 'mm-card hover:border-indigo-400/50 border-indigo-400/20'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-bold text-white leading-snug">
                  {pattern.name}
                </span>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                  {pattern.moves.length} moves
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                {pattern.description}
              </p>
              <p className="text-[11px] font-mono text-cyan-300/90 mt-2 truncate">
                {pattern.moves.join(' ')}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface AlgorithmsPanelProps {
  activeDrillId: string | null;
  drillStepIndex: number;
  drillProgress: Record<string, DrillProgress>;
  disabled: boolean;
  onStartDrill: (drill: CubeAlgorithmDrill) => void;
  onDemoDrill: (drill: CubeAlgorithmDrill) => void;
  onStopDrill: () => void;
}

export const AlgorithmsPanel: React.FC<AlgorithmsPanelProps> = ({
  activeDrillId,
  drillStepIndex,
  drillProgress,
  disabled,
  onStartDrill,
  onDemoDrill,
  onStopDrill,
}) => {
  const activeDrill = CUBE_ALGORITHMS.find((d) => d.id === activeDrillId) ?? null;

  return (
    <div className="space-y-3">
      {activeDrill ? (
        <div className="mm-card rounded-2xl p-3.5 border border-cyan-400/50 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs text-cyan-300 font-semibold">
                {activeDrill.category} · Step {Math.min(drillStepIndex + 1, activeDrill.moves.length)}/{activeDrill.moves.length}
              </p>
              <h3 className="text-sm font-bold text-white mt-0.5">
                {activeDrill.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={onStopDrill}
              className="text-xs font-semibold text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
            >
              Exit Drill
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {activeDrill.moves.map((mv, idx) => {
              const done = idx < drillStepIndex;
              const current = idx === drillStepIndex;
              return (
                <span
                  key={`${activeDrill.id}-${idx}-${mv}`}
                  className={`min-w-9 px-2 py-1 rounded-lg text-center font-mono text-xs font-bold tabular-nums border ${
                    done
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                      : current
                        ? 'bg-cyan-500/25 border-cyan-300 text-white'
                        : 'bg-[#12173A] border-indigo-400/20 text-slate-400'
                  }`}
                >
                  {mv}
                </span>
              );
            })}
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Follow the glowing arrow on the cube using the turn pad or your keyboard.
          </p>
        </div>
      ) : (
        <p className="text-xs text-slate-300">
          Pick an algorithm to practice step-by-step with live 3D guidance.
        </p>
      )}

      <div className="space-y-2">
        {CUBE_ALGORITHMS.map((drill) => {
          const stats = drillProgress[drill.id];
          const isActive = activeDrillId === drill.id;
          return (
            <div
              key={drill.id}
              className={`rounded-2xl p-3 border flex items-center justify-between gap-3 ${
                isActive
                  ? 'bg-[#1B2256] border-cyan-400/50'
                  : 'mm-card border-indigo-400/20'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-white truncate">
                    {drill.name}
                  </span>
                  {stats && stats.completions > 0 && (
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-label="Practiced" />
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 truncate tabular-nums">
                  {drill.category} · {drill.moves.length} moves
                  {stats?.bestMs ? ` · Best ${formatCubeTimeMs(stats.bestMs)}` : ''}
                  {stats?.completions ? ` · ${stats.completions}×` : ''}
                </p>
                <p className="text-[11px] font-mono text-slate-300 mt-1 truncate">
                  {drill.moves.join(' ')}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onDemoDrill(drill)}
                  disabled={disabled}
                  title="Watch animation"
                  aria-label={`Watch ${drill.name}`}
                  className="h-9 w-9 rounded-xl bg-[#161C48] hover:bg-indigo-500/35 border border-indigo-400/30 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-45"
                >
                  <Play className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartDrill(drill)}
                  disabled={disabled}
                  className="h-9 px-3 rounded-xl mm-btn-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap"
                >
                  Drill
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface StatsPanelProps {
  solves: CubeSolveRecord[];
  disabled: boolean;
  onRetryScramble: (scramble: string) => void;
}

export const StatsPanel: React.FC<StatsPanelProps> = ({
  solves,
  disabled,
  onRetryScramble,
}) => {
  const [filterId, setFilterId] = React.useState<string>('all');

  const presentIds = React.useMemo(() => {
    const ids = new Set<string>();
    for (const s of solves) ids.add(s.puzzleId ?? '3x3');
    return PUZZLE_LIST.filter((p) => ids.has(p.id));
  }, [solves]);

  const filtered = React.useMemo(
    () =>
      filterId === 'all'
        ? solves
        : solves.filter((s) => (s.puzzleId ?? '3x3') === filterId),
    [filterId, solves]
  );

  const unassisted = filtered.filter((s) => !s.assisted);
  const pbMs =
    unassisted.length > 0 ? Math.min(...unassisted.map((s) => s.timeMs)) : null;
  const ao5Ms = computeTrimmedAverage(unassisted, 5);
  const ao12Ms = computeTrimmedAverage(unassisted, 12);

  return (
    <div className="space-y-3">
      {presentIds.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 mm-scrollbar">
          <button
            type="button"
            onClick={() => setFilterId('all')}
            className={`h-8 px-3 rounded-xl text-xs font-semibold border cursor-pointer shrink-0 transition-colors ${
              filterId === 'all'
                ? 'bg-cyan-500/25 border-cyan-300/70 text-white'
                : 'bg-[#121638] border-indigo-400/20 text-slate-300 hover:text-white'
            }`}
          >
            All
          </button>
          {presentIds.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setFilterId(p.id)}
              className={`h-8 px-3 rounded-xl text-xs font-semibold border cursor-pointer shrink-0 transition-colors ${
                filterId === p.id
                  ? 'bg-cyan-500/25 border-cyan-300/70 text-white'
                  : 'bg-[#121638] border-indigo-400/20 text-slate-300 hover:text-white'
              }`}
            >
              {p.shortName}
            </button>
          ))}
        </div>
      )}

      {/* Compact metric strip with hairline dividers */}
      <div className="mm-card rounded-2xl p-3.5 grid grid-cols-4 divide-x divide-indigo-400/20 text-center">
        <div className="px-1">
          <p className="text-[11px] text-slate-400">Best</p>
          <p className="text-sm sm:text-base font-mono font-bold text-emerald-300 tabular-nums mt-0.5">
            {pbMs !== null ? formatCubeTimeMs(pbMs) : '--'}
          </p>
        </div>
        <div className="px-1">
          <p className="text-[11px] text-slate-400">Ao5</p>
          <p className="text-sm sm:text-base font-mono font-bold text-sky-300 tabular-nums mt-0.5">
            {ao5Ms !== null ? formatCubeTimeMs(ao5Ms) : '--'}
          </p>
        </div>
        <div className="px-1">
          <p className="text-[11px] text-slate-400">Ao12</p>
          <p className="text-sm sm:text-base font-mono font-bold text-violet-300 tabular-nums mt-0.5">
            {ao12Ms !== null ? formatCubeTimeMs(ao12Ms) : '--'}
          </p>
        </div>
        <div className="px-1">
          <p className="text-[11px] text-slate-400">Solves</p>
          <p className="text-sm sm:text-base font-mono font-bold text-white tabular-nums mt-0.5">
            {filtered.length}
          </p>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mm-card rounded-2xl p-5 text-center space-y-1.5">
          <Trophy className="w-6 h-6 text-amber-300 mx-auto" />
          <p className="text-sm font-semibold text-white">No solves recorded yet</p>
          <p className="text-xs text-slate-400">
            Scramble the cube and solve it to track your Personal Best, Ao5, and Ao12.
          </p>
        </div>
      ) : (
        <div className="mm-card rounded-2xl divide-y divide-indigo-400/15 overflow-hidden">
          {filtered.slice(0, 12).map((solve, idx) => {
            const isPb = !solve.assisted && pbMs !== null && solve.timeMs === pbMs;
            const dateStr = new Date(solve.solvedAt).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            });
            const pMeta = PUZZLE_LIST.find((p) => p.id === (solve.puzzleId ?? '3x3'));
            const canRetry = solve.scramble && solve.scramble !== 'Manual';
            return (
              <div
                key={solve.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-500 tabular-nums w-6">
                      #{filtered.length - idx}
                    </span>
                    <span
                      className={`text-sm font-mono font-bold tabular-nums ${
                        isPb ? 'text-emerald-300' : 'text-white'
                      }`}
                    >
                      {formatCubeTimeMs(solve.timeMs)}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums truncate">
                      {pMeta ? `${pMeta.shortName} · ` : ''}
                      {solve.movesCount} moves · {dateStr}
                      {solve.assisted ? ' · Assisted' : isPb ? ' · PB' : ''}
                    </span>
                  </div>
                  {canRetry && (
                    <p className="text-[10px] font-mono text-slate-400 mt-0.5 pl-8 truncate">
                      {solve.scramble}
                    </p>
                  )}
                </div>
                {canRetry && (
                  <button
                    type="button"
                    onClick={() => onRetryScramble(solve.scramble)}
                    disabled={disabled}
                    title="Retry this scramble"
                    aria-label="Retry scramble"
                    className="h-8 w-8 rounded-lg bg-[#161C48] hover:bg-violet-600/45 border border-indigo-400/25 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
