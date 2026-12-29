import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Lightbulb,
  RotateCcw,
  Home,
  ChevronRight,
  Cpu,
  Loader2,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useAppStore } from '@/src/store/useAppStore';
import { Chessboard } from '@/src/features/chess/board/Chessboard';
import { EvaluationBadge } from '@/src/features/chess/evaluation/EvaluationBadge';
import {
  analyzeFullGameWithStockfish,
  formatEvalDisplay,
} from '@/src/services/chess_engine/engine';
import { stockfishService } from '@/src/services/chess_engine/stockfishService';

export const GameAnalysisScreen: React.FC = () => {
  const navigate = useNavigate();
  const analysis = useAppStore((s) => s.latestAnalysis);
  const updateChessGameAnalysis = useAppStore((s) => s.updateChessGameAnalysis);
  const [reviewing, setReviewing] = useState(false);
  const [plyIdx, setPlyIdx] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState<{ current: number; total: number } | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      stockfishService.stop();
    };
  }, []);

  if (!analysis) {
    return (
      <div className="px-4 pt-10 pb-24 max-w-md mx-auto text-center">
        <h1 className="text-xl font-bold text-white mb-2">No Game Analysis Yet</h1>
        <p className="text-sm text-slate-300 mb-6">
          Play a full game against Leo, Raven, or Magnus to see your accuracy breakdown and key takeaways.
        </p>
        <button
          type="button"
          onClick={() => navigate('/chess/opponents')}
          className="h-12 px-6 rounded-xl mm-btn-primary text-white font-semibold text-sm cursor-pointer"
        >
          Play Against Computer
        </button>
      </div>
    );
  }

  const handleRunDeepAnalysis = async () => {
    if (analyzing || analysis.moves.length === 0) return;
    setAnalyzing(true);
    setAnalyzeError(null);
    setAnalyzeProgress({ current: 0, total: analysis.moves.length });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await analyzeFullGameWithStockfish(
        analysis.moves,
        analysis.playerColor,
        (current, total) => setAnalyzeProgress({ current, total }),
        controller.signal
      );
      if (result && !controller.signal.aborted) {
        const keyTakeaways: string[] = [
          `Stockfish (${result.engineName}) completed full move-by-move review at ${result.accuracy}% accuracy.`,
        ];
        if (result.counts.BEST + result.counts.EXCELLENT >= 4) {
          keyTakeaways.push(
            `You played ${result.counts.BEST} best moves and ${result.counts.EXCELLENT} excellent moves.`
          );
        }
        const improvements: string[] = [];
        if (result.counts.BLUNDER > 0) {
          improvements.push(
            `Review the ${result.counts.BLUNDER} blunder${result.counts.BLUNDER === 1 ? '' : 's'} — arrows on the board reveal Stockfish's top reply.`
          );
        }
        if (result.counts.MISTAKE > 0) {
          improvements.push(
            `Examine the ${result.counts.MISTAKE} mistake${result.counts.MISTAKE === 1 ? '' : 's'} to spot stronger tactical continuations.`
          );
        }
        if (improvements.length === 0) {
          improvements.push('Accurate game! Keep challenging stronger opponents like Raven and Magnus.');
        }

        updateChessGameAnalysis({
          ...analysis,
          moves: result.moves,
          counts: result.counts,
          accuracy: result.accuracy,
          missedOpportunities: result.missedOpportunities,
          keyTakeaways,
          improvements,
          engineName: result.engineName,
          stockfishAnalyzed: true,
        });
      }
    } catch (err) {
      setAnalyzeError(
        err instanceof Error ? err.message : 'Stockfish analysis failed.'
      );
      stockfishService.stop();
    } finally {
      setAnalyzing(false);
      setAnalyzeProgress(null);
    }
  };

  const headline =
    analysis.result === 'win'
      ? 'Excellent!'
      : analysis.result === 'draw'
        ? 'Well Fought!'
        : 'Good Effort!';

  const reviewMove = analysis.moves[plyIdx] ?? null;
  const reviewArrow =
    reviewMove &&
    reviewMove.bestMoveFrom &&
    reviewMove.bestMoveTo &&
    (reviewMove.quality === 'INACCURACY' ||
      reviewMove.quality === 'MISTAKE' ||
      reviewMove.quality === 'BLUNDER')
      ? { from: reviewMove.bestMoveFrom, to: reviewMove.bestMoveTo }
      : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="px-4 pt-4 pb-28 max-w-md mx-auto lg:max-w-3xl"
    >
      <header className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={() => navigate('/chess')}
          aria-label="Back"
          className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-bold text-white">Game Analysis</h1>
        <div className="w-11" />
      </header>

      {!reviewing ? (
        <div className="space-y-4">
          {/* Trophy Hero */}
          <div className="flex flex-col items-center text-center pt-1">
            <img
              src="/images/trophy.png"
              alt="Trophy"
              referrerPolicy="no-referrer"
              className="w-40 h-auto object-contain mb-2"
              style={{ filter: 'drop-shadow(0 0 22px rgba(251,191,36,0.45))' }}
            />
            <h2 className="text-3xl font-extrabold text-amber-300 tracking-tight">
              {headline}
            </h2>
            <p className="text-sm font-semibold text-slate-200 mt-1 tabular-nums">
              Accuracy: <span className="text-white">{analysis.accuracy}%</span>
              <span className="mx-2 text-slate-500">·</span>
              <span className="capitalize">{analysis.result}</span> vs {analysis.opponentName}
            </p>
            {analysis.engineName && (
              <p className="mt-1 text-[11px] font-medium text-sky-300">
                Engine: {analysis.engineName}
                {analysis.stockfishAnalyzed ? ' · Full Review Complete' : ''}
              </p>
            )}
          </div>

          {/* Breakdown Stats matching reference */}
          <div className="mm-card rounded-2xl divide-y divide-indigo-400/20">
            <div className="px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                Best Moves
              </div>
              <span className="text-base font-bold text-white tabular-nums">
                {analysis.counts.BEST}
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                <AlertTriangle className="w-5 h-5 text-amber-400" />
                Mistakes
              </div>
              <span className="text-base font-bold text-white tabular-nums">
                {analysis.counts.MISTAKE}
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                <XCircle className="w-5 h-5 text-rose-400" />
                Blunders
              </div>
              <span className="text-base font-bold text-white tabular-nums">
                {analysis.counts.BLUNDER}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between text-xs text-slate-300 tabular-nums">
              <span>Excellent: {analysis.counts.EXCELLENT}</span>
              <span>Good: {analysis.counts.GOOD}</span>
              <span>Book: {analysis.counts.BOOK}</span>
            </div>
          </div>

          {analyzeError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-xs text-rose-100">
              {analyzeError}
            </div>
          )}

          {/* Key Takeaways */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-white">Key Takeaways</h3>
            <div className="mm-card rounded-2xl p-3.5 flex items-start gap-3">
              <Lightbulb className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1.5 text-xs text-slate-200 leading-relaxed">
                {analysis.keyTakeaways.map((t, i) => (
                  <p key={i}>{t}</p>
                ))}
                {analysis.improvements.map((t, i) => (
                  <p key={`imp-${i}`} className="text-amber-200/90">
                    Focus: {t}
                  </p>
                ))}
              </div>
            </div>
          </section>

          {/* Actions */}
          <div className="space-y-2.5 pt-1">
            {analysis.moves.length > 0 && !analysis.stockfishAnalyzed && (
              <button
                type="button"
                disabled={analyzing}
                onClick={handleRunDeepAnalysis}
                className="w-full h-11 rounded-xl bg-violet-500/25 hover:bg-violet-500/35 border border-violet-400/50 text-violet-100 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                    Analyzing move {analyzeProgress?.current ?? 0}/{analyzeProgress?.total ?? analysis.moves.length}...
                  </>
                ) : (
                  <>
                    <Cpu className="w-4 h-4 text-cyan-300" />
                    Run Deep Stockfish Analysis
                  </>
                )}
              </button>
            )}
            {analysis.moves.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPlyIdx(0);
                  setReviewing(true);
                }}
                className="w-full h-11 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                Review Game Move by Move
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate(`/chess/play/${analysis.opponentId}`)}
              className="w-full h-12 rounded-xl mm-btn-primary text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Play Again
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="w-full h-11 rounded-xl bg-[#161B44] hover:bg-[#1E255C] border border-indigo-400/30 text-slate-200 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Home className="w-4 h-4" />
              Back to Home
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <Chessboard
            fen={
              reviewArrow && reviewMove
                ? reviewMove.fenBefore
                : (reviewMove?.fenAfter ?? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
            }
            interactive={false}
            lastMove={
              reviewMove && !reviewArrow ? { from: reviewMove.from, to: reviewMove.to } : null
            }
            hintMove={reviewArrow}
          />
          {reviewMove && (
            <div className="mm-card rounded-2xl p-3.5">
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-sm font-bold text-white">
                  Move {reviewMove.moveNumber} · {reviewMove.playerName}:{' '}
                  <span className="font-mono text-sky-300">{reviewMove.san}</span>
                  <span className="ml-2 font-mono text-xs text-slate-300 tabular-nums">
                    {formatEvalDisplay(reviewMove.evalAfterCp, reviewMove.mateAfter)}
                  </span>
                </p>
                <EvaluationBadge quality={reviewMove.quality} compact />
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{reviewMove.explanation}</p>
              {reviewArrow && reviewMove.bestMoveSan && (
                <p className="mt-1.5 text-[11px] font-semibold text-cyan-300">
                  Arrow shows Stockfish&apos;s recommended move: {reviewMove.bestMoveSan} ({reviewMove.bestMoveFrom} → {reviewMove.bestMoveTo})
                </p>
              )}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={plyIdx <= 0}
              onClick={() => setPlyIdx((p) => Math.max(0, p - 1))}
              className="h-11 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setReviewing(false)}
              className="h-11 rounded-xl bg-violet-600/30 border border-violet-400/40 text-violet-100 text-sm font-semibold cursor-pointer"
            >
              Summary
            </button>
            <button
              type="button"
              disabled={plyIdx >= analysis.moves.length - 1}
              onClick={() => setPlyIdx((p) => Math.min(analysis.moves.length - 1, p + 1))}
              className="h-11 rounded-xl mm-btn-primary text-white text-sm font-semibold disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
};
