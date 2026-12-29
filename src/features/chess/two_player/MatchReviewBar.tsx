import React from 'react';
import {
  SkipBack,
  ChevronLeft,
  ChevronRight,
  SkipForward,
  Play,
  Pause,
  Sparkles,
  Copy,
  Check,
  Trophy,
  FlipVertical2,
  Cpu,
  Loader2,
  AlertTriangle,
  Plus,
  FileText,
  Lightbulb,
  X,
} from 'lucide-react';
import { EvaluationBadge } from '@/src/features/chess/evaluation/EvaluationBadge';
import {
  computeAccuracyFromMoves,
  formatEvalDisplay,
} from '@/src/services/chess_engine/engine';
import type { EvaluatedMove, HintLevels } from '@/src/types';

export function buildMatchPgn(
  moves: EvaluatedMove[],
  options: {
    whiteName: string;
    blackName: string;
    eventName?: string;
    winner?: 'w' | 'b' | 'draw' | '' | null;
  }
): string {
  const resultTag =
    options.winner === 'w'
      ? '1-0'
      : options.winner === 'b'
        ? '0-1'
        : options.winner === 'draw'
          ? '1/2-1/2'
          : '*';

  const headers = [
    `[Event "${options.eventName ?? 'MindMoves Two Player Match'}"]`,
    `[White "${options.whiteName}"]`,
    `[Black "${options.blackName}"]`,
    `[Result "${resultTag}"]`,
  ];

  const bodyParts: string[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m.color === 'w') {
      bodyParts.push(`${m.moveNumber}. ${m.san}`);
    } else if (i === 0) {
      bodyParts.push(`${m.moveNumber}... ${m.san}`);
    } else {
      bodyParts.push(m.san);
    }
  }

  return `${headers.join('\n')}\n\n${bodyParts.join(' ')} ${resultTag}`.trim();
}

export interface PlayerQualitySummary {
  accuracy: number;
  strong: number; // BEST + BOOK + EXCELLENT
  good: number;
  inaccuracies: number;
  mistakes: number;
  blunders: number;
}

export function computePlayerQualitySummary(
  moves: EvaluatedMove[],
  color: 'w' | 'b'
): PlayerQualitySummary {
  const mine = moves.filter((m) => m.color === color);
  let strong = 0;
  let good = 0;
  let inaccuracies = 0;
  let mistakes = 0;
  let blunders = 0;

  for (const m of mine) {
    if (m.quality === 'BEST' || m.quality === 'BOOK' || m.quality === 'EXCELLENT') {
      strong++;
    } else if (m.quality === 'GOOD') {
      good++;
    } else if (m.quality === 'INACCURACY') {
      inaccuracies++;
    } else if (m.quality === 'MISTAKE') {
      mistakes++;
    } else if (m.quality === 'BLUNDER') {
      blunders++;
    }
  }

  return {
    accuracy: computeAccuracyFromMoves(moves, color),
    strong,
    good,
    inaccuracies,
    mistakes,
    blunders,
  };
}

export function isMoveAnalyzed(m: EvaluatedMove): boolean {
  return (
    m.engineName !== undefined ||
    m.bestMoveSan !== undefined ||
    m.quality === 'BOOK'
  );
}

export interface PostGameHintState {
  data: HintLevels | null;
  level: 1 | 2 | 3;
  loading: boolean;
  error: string | null;
}

interface MatchReviewTransportProps {
  totalPlies: number;
  currentPly: number; // 0 = starting position, 1..totalPlies = move ply
  activeMove: EvaluatedMove | null;
  isAutoPlaying: boolean;
  showBestMoveArrow: boolean;
  postGameHint?: PostGameHintState;
  onSelectPly: (ply: number) => void;
  onToggleAutoPlay: () => void;
  onToggleBestMoveArrow: () => void;
  onRequestReviewHint?: () => void;
  onSetReviewHintLevel?: (lvl: 1 | 2 | 3) => void;
  onClearReviewHint?: () => void;
}

export const MatchReviewTransport: React.FC<MatchReviewTransportProps> = ({
  totalPlies,
  currentPly,
  activeMove,
  isAutoPlaying,
  showBestMoveArrow,
  postGameHint,
  onSelectPly,
  onToggleAutoPlay,
  onToggleBestMoveArrow,
  onRequestReviewHint,
  onSetReviewHintLevel,
  onClearReviewHint,
}) => {
  const analyzed = activeMove ? isMoveAnalyzed(activeMove) : false;
  const hasBetterSuggestion = Boolean(
    activeMove &&
      analyzed &&
      activeMove.bestMoveFrom &&
      activeMove.bestMoveTo &&
      activeMove.bestMoveSan &&
      (activeMove.bestMoveFrom !== activeMove.from ||
        activeMove.bestMoveTo !== activeMove.to) &&
      activeMove.quality !== 'BOOK' &&
      activeMove.quality !== 'BEST' &&
      (activeMove.quality === 'INACCURACY' ||
        activeMove.quality === 'MISTAKE' ||
        activeMove.quality === 'BLUNDER' ||
        activeMove.cpLoss >= 25)
  );

  const isAnalyzingThisMove = Boolean(activeMove && !analyzed);

  return (
    <div className="mm-card rounded-2xl p-3 border border-cyan-400/40 space-y-2.5">
      {/* Header status & Eval */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
            Post-Game Review · Ply {currentPly}/{totalPlies}
          </p>
          <p className="text-xs sm:text-sm font-bold text-white truncate">
            {currentPly === 0 || !activeMove
              ? 'Starting Position'
              : `${activeMove.moveNumber}${activeMove.color === 'b' ? '…' : '.'} ${activeMove.playerName}: ${activeMove.san}`}
          </p>
        </div>

        {activeMove && (
          <div className="flex items-center gap-1.5 shrink-0">
            {isAnalyzingThisMove ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Analyzing…
              </span>
            ) : (
              <>
                <span className="px-2 py-0.5 rounded-lg bg-[#0D1230] border border-indigo-400/25 text-[11px] font-mono font-bold text-slate-200 tabular-nums">
                  {formatEvalDisplay(activeMove.evalBeforeCp, activeMove.mateBefore)} →{' '}
                  {formatEvalDisplay(activeMove.evalAfterCp, activeMove.mateAfter)}
                </span>
                <EvaluationBadge quality={activeMove.quality} compact />
              </>
            )}
          </div>
        )}
      </div>

      {/* Transport Stepper */}
      <div className="grid grid-cols-5 gap-1.5">
        <button
          type="button"
          onClick={() => onSelectPly(0)}
          disabled={currentPly <= 0}
          aria-label="Jump to starting position"
          title="Start position (Home)"
          className="h-10 rounded-xl bg-[#0E1333] hover:bg-[#1B2150] disabled:opacity-35 disabled:cursor-not-allowed border border-indigo-400/25 flex items-center justify-center text-slate-200 cursor-pointer"
        >
          <SkipBack className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onSelectPly(Math.max(0, currentPly - 1))}
          disabled={currentPly <= 0}
          aria-label="Previous move"
          title="Previous move (Left Arrow)"
          className="h-10 rounded-xl bg-[#0E1333] hover:bg-[#1B2150] disabled:opacity-35 disabled:cursor-not-allowed border border-indigo-400/25 flex items-center justify-center text-slate-200 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={onToggleAutoPlay}
          disabled={totalPlies === 0}
          aria-label={isAutoPlaying ? 'Pause replay' : 'Auto-play moves'}
          title={isAutoPlaying ? 'Pause replay' : 'Auto-play moves'}
          className={`h-10 rounded-xl border flex items-center justify-center gap-1 text-xs font-bold cursor-pointer disabled:opacity-35 ${
            isAutoPlaying
              ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
              : 'bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-100'
          }`}
        >
          {isAutoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          <span className="hidden sm:inline">{isAutoPlaying ? 'Pause' : 'Play'}</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectPly(Math.min(totalPlies, currentPly + 1))}
          disabled={currentPly >= totalPlies}
          aria-label="Next move"
          title="Next move (Right Arrow)"
          className="h-10 rounded-xl bg-[#0E1333] hover:bg-[#1B2150] disabled:opacity-35 disabled:cursor-not-allowed border border-indigo-400/25 flex items-center justify-center text-slate-200 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => onSelectPly(totalPlies)}
          disabled={currentPly >= totalPlies}
          aria-label="Jump to final position"
          title="Final position (End)"
          className="h-10 rounded-xl bg-[#0E1333] hover:bg-[#1B2150] disabled:opacity-35 disabled:cursor-not-allowed border border-indigo-400/25 flex items-center justify-center text-slate-200 cursor-pointer"
        >
          <SkipForward className="w-4 h-4" />
        </button>
      </div>

      {/* Move Analysis, Stronger Alternative Explanation & Best-Move Arrow */}
      {activeMove && (
        <div className="rounded-xl bg-[#0D1230] border border-indigo-400/20 p-2.5 space-y-2">
          <p className="text-xs text-slate-200 leading-relaxed">
            {isAnalyzingThisMove
              ? 'Evaluating this move with Stockfish…'
              : activeMove.explanation}
          </p>

          {hasBetterSuggestion && (
            <div className="pt-2 border-t border-indigo-400/15 space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-semibold text-cyan-300">
                  Better move available:{' '}
                  <span className="font-mono font-bold text-white">{activeMove.bestMoveSan}</span>{' '}
                  <span className="text-slate-400">
                    ({activeMove.bestMoveFrom} → {activeMove.bestMoveTo})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onToggleBestMoveArrow}
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    showBestMoveArrow
                      ? 'bg-cyan-500/25 border-cyan-300/70 text-cyan-100'
                      : 'bg-white/5 hover:bg-white/15 border-indigo-400/30 text-slate-200'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                  {showBestMoveArrow ? 'Hide Best Arrow' : 'Show Best Arrow'}
                </button>
              </div>
              {activeMove.betterMoveReason && (
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Why it was stronger: {activeMove.betterMoveReason}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Post-Game Position Hint Section (Available strictly after match ends) */}
      {onRequestReviewHint && (
        <div className="pt-0.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={postGameHint?.loading}
              onClick={onRequestReviewHint}
              className="h-9 px-3 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 disabled:opacity-60 border border-violet-400/50 text-violet-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {postGameHint?.loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-200" />
              ) : (
                <Lightbulb className="w-3.5 h-3.5 text-cyan-300" />
              )}
              <span>
                {postGameHint?.data
                  ? postGameHint.level < 3
                    ? `Next Review Hint (${postGameHint.level}/3)`
                    : 'Review Hint Shown (3/3)'
                  : activeMove
                    ? `Post-Game Hint (Before ${activeMove.san})`
                    : 'Post-Game Hint for This Position'}
              </span>
            </button>
            {postGameHint?.data && onClearReviewHint && (
              <button
                type="button"
                onClick={onClearReviewHint}
                aria-label="Hide review hint"
                className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {postGameHint?.error && (
            <p className="text-xs text-rose-300">{postGameHint.error}</p>
          )}

          {postGameHint?.data && (
            <div className="rounded-xl bg-[#0D1230] border border-violet-400/40 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  {([1, 2, 3] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => onSetReviewHintLevel?.(lvl)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                        postGameHint.level === lvl
                          ? 'bg-violet-500/35 border-violet-300 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {lvl === 1 ? 'Tip' : lvl === 2 ? 'Piece' : 'Best Move'}
                    </button>
                  ))}
                </div>
                {activeMove && (
                  <span className="text-[10px] text-slate-400">
                    Before {activeMove.moveNumber}
                    {activeMove.color === 'b' ? '…' : '.'} {activeMove.san}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-100 leading-relaxed">
                {postGameHint.level === 1
                  ? postGameHint.data.level1
                  : postGameHint.level === 2
                    ? postGameHint.data.level2
                    : postGameHint.data.level3}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface PostGameActionRowProps {
  analyzingAll: boolean;
  analyzeProgress: { current: number; total: number } | null;
  allAnalyzed: boolean;
  hasMoves: boolean;
  copiedKind: 'pgn' | 'fen' | null;
  newMatchLabel: string;
  onAnalyzeAll: () => void;
  onCopyPgn: () => void;
  onCopyFen: () => void;
  onFlip: () => void;
  onOpenSummary: () => void;
  onNewMatch: () => void;
}

export const PostGameActionRow: React.FC<PostGameActionRowProps> = ({
  analyzingAll,
  analyzeProgress,
  allAnalyzed,
  hasMoves,
  copiedKind,
  newMatchLabel,
  onAnalyzeAll,
  onCopyPgn,
  onCopyFen,
  onFlip,
  onOpenSummary,
  onNewMatch,
}) => {
  return (
    <div className="space-y-2 pt-1">
      <div className="grid grid-cols-5 gap-1.5">
        <button
          type="button"
          disabled={!hasMoves || analyzingAll || allAnalyzed}
          onClick={onAnalyzeAll}
          title={
            allAnalyzed
              ? 'All moves evaluated by Stockfish'
              : 'Analyze every move with Stockfish'
          }
          className={`h-12 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed ${
            allAnalyzed
              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200 opacity-90'
              : 'bg-[#14183B] hover:bg-[#1C2252] disabled:opacity-45 border-violet-400/35 text-violet-200'
          }`}
        >
          {analyzingAll ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
              <span className="tabular-nums">
                {analyzeProgress ? `${analyzeProgress.current}/${analyzeProgress.total}` : '…'}
              </span>
            </>
          ) : allAnalyzed ? (
            <>
              <Check className="w-4 h-4 text-emerald-300" />
              <span>Analyzed</span>
            </>
          ) : (
            <>
              <Cpu className="w-4 h-4 text-cyan-300" />
              <span>Analyze</span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={!hasMoves}
          onClick={onCopyPgn}
          className="h-12 rounded-xl bg-[#14183B] hover:bg-[#1C2252] disabled:opacity-40 border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-200 cursor-pointer"
        >
          {copiedKind === 'pgn' ? (
            <Check className="w-4 h-4 text-emerald-300" />
          ) : (
            <FileText className="w-4 h-4" />
          )}
          <span>{copiedKind === 'pgn' ? 'Copied' : 'PGN'}</span>
        </button>

        <button
          type="button"
          onClick={onCopyFen}
          className="h-12 rounded-xl bg-[#14183B] hover:bg-[#1C2252] border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-200 cursor-pointer"
        >
          {copiedKind === 'fen' ? (
            <Check className="w-4 h-4 text-emerald-300" />
          ) : (
            <Copy className="w-4 h-4" />
          )}
          <span>{copiedKind === 'fen' ? 'Copied' : 'FEN'}</span>
        </button>

        <button
          type="button"
          onClick={onFlip}
          className="h-12 rounded-xl bg-[#14183B] hover:bg-[#1C2252] border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-200 cursor-pointer"
        >
          <FlipVertical2 className="w-4 h-4" />
          <span>Flip</span>
        </button>

        <button
          type="button"
          onClick={onOpenSummary}
          className="h-12 rounded-xl bg-[#14183B] hover:bg-[#1C2252] border border-amber-400/35 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-amber-200 cursor-pointer"
        >
          <Trophy className="w-4 h-4 text-amber-300" />
          <span>Summary</span>
        </button>
      </div>

      <button
        type="button"
        onClick={onNewMatch}
        className="w-full h-11 rounded-2xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        {newMatchLabel}
      </button>
    </div>
  );
};

interface PostGameAccuracyCardProps {
  moves: EvaluatedMove[];
  whiteName: string;
  blackName: string;
  analyzedCount: number;
  analyzingAll: boolean;
  analyzeProgress: { current: number; total: number } | null;
  onAnalyzeAll: () => void;
  onJumpToPly: (ply: number) => void;
}

export const PostGameAccuracyCard: React.FC<PostGameAccuracyCardProps> = ({
  moves,
  whiteName,
  blackName,
  analyzedCount,
  analyzingAll,
  analyzeProgress,
  onAnalyzeAll,
  onJumpToPly,
}) => {
  if (moves.length === 0) return null;

  const whiteSummary = computePlayerQualitySummary(moves, 'w');
  const blackSummary = computePlayerQualitySummary(moves, 'b');
  const allAnalyzed = analyzedCount >= moves.length;

  const mistakesAndBlunders = moves.filter(
    (m) =>
      m.quality === 'BLUNDER' ||
      m.quality === 'MISTAKE' ||
      m.quality === 'INACCURACY'
  );

  return (
    <div className="rounded-2xl bg-[#0D1230] border border-cyan-400/30 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <Cpu className="w-4 h-4 text-cyan-300" />
          <p className="text-xs font-bold text-white">Post-Game Review Summary</p>
        </div>
        {analyzingAll ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300 tabular-nums">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Analyzing {analyzeProgress?.current ?? 0}/{analyzeProgress?.total ?? moves.length}
          </span>
        ) : !allAnalyzed ? (
          <button
            type="button"
            onClick={onAnalyzeAll}
            className="h-7 px-2.5 rounded-lg bg-violet-500/25 hover:bg-violet-500/35 border border-violet-400/50 text-[11px] font-bold text-violet-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-cyan-300" />
            Analyze Remaining ({moves.length - analyzedCount})
          </button>
        ) : (
          <span className="text-[11px] font-semibold text-emerald-300">
            Full Analysis Ready
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-[#131942] border border-indigo-400/20 p-2.5">
          <p className="text-[11px] text-slate-300 truncate">{whiteName} (White)</p>
          <p className="text-lg font-extrabold text-cyan-200 tabular-nums leading-tight mt-0.5">
            {allAnalyzed ? `${whiteSummary.accuracy}%` : '…'}
          </p>
          <p className="text-[10px] text-slate-300 mt-1 tabular-nums leading-snug">
            {whiteSummary.strong} Strong · {whiteSummary.inaccuracies} Inacc ·{' '}
            {whiteSummary.mistakes + whiteSummary.blunders} Errors
          </p>
        </div>
        <div className="rounded-xl bg-[#131942] border border-indigo-400/20 p-2.5">
          <p className="text-[11px] text-slate-300 truncate">{blackName} (Black)</p>
          <p className="text-lg font-extrabold text-violet-200 tabular-nums leading-tight mt-0.5">
            {allAnalyzed ? `${blackSummary.accuracy}%` : '…'}
          </p>
          <p className="text-[10px] text-slate-300 mt-1 tabular-nums leading-snug">
            {blackSummary.strong} Strong · {blackSummary.inaccuracies} Inacc ·{' '}
            {blackSummary.mistakes + blackSummary.blunders} Errors
          </p>
        </div>
      </div>

      {mistakesAndBlunders.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            Missed Opportunities (Tap to inspect & see better move)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {mistakesAndBlunders.slice(0, 8).map((m) => (
              <button
                key={`kp-${m.ply}`}
                type="button"
                onClick={() => onJumpToPly(m.ply)}
                className="px-2 py-1 rounded-lg bg-[#151C47] hover:bg-[#1E275E] border border-amber-400/35 text-[11px] font-mono text-slate-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <span className="text-slate-400">
                  {m.moveNumber}
                  {m.color === 'w' ? '.' : '…'}
                </span>
                <span className="font-bold">{m.san}</span>
                <span
                  className={
                    m.quality === 'BLUNDER'
                      ? 'text-rose-300'
                      : m.quality === 'MISTAKE'
                        ? 'text-amber-300'
                        : 'text-sky-300'
                  }
                >
                  {m.quality === 'BLUNDER' ? '??' : m.quality === 'MISTAKE' ? '?' : '?!'}
                </span>
                {m.bestMoveSan && (
                  <span className="text-cyan-300 text-[10px] font-sans font-semibold ml-0.5">
                    → {m.bestMoveSan}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
