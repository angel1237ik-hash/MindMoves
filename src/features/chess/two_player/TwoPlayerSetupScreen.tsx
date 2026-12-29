import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  Users,
  Wifi,
  Clock,
  Undo2,
  FlipVertical2,
  Play,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { motion } from 'framer-motion';
import passPlayHero from '@/src/assets/images/pass_play_hero.jpg';
import { TwoPlayerOnlinePanel } from './TwoPlayerOnlinePanel';
import {
  DEFAULT_LOCAL_CONFIG,
  TIME_CONTROL_OPTIONS,
  TWO_PLAYER_AVATARS,
  type TimeControlId,
  type TwoPlayerLocalConfig,
  type TwoPlayerMode,
} from './types';

export const TwoPlayerSetupScreen: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteRoomParam = searchParams.get('room') ?? '';
  const [mode, setMode] = useState<TwoPlayerMode>(inviteRoomParam ? 'online' : 'local');
  const [config, setConfig] = useState<TwoPlayerLocalConfig>(DEFAULT_LOCAL_CONFIG);

  useEffect(() => {
    if (inviteRoomParam) {
      setMode('online');
    }
  }, [inviteRoomParam]);

  const updateConfig = <K extends keyof TwoPlayerLocalConfig>(
    key: K,
    value: TwoPlayerLocalConfig[K]
  ) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const handleStartLocalGame = () => {
    const whiteName = config.whiteName.trim() || 'Player 1';
    const blackName = config.blackName.trim() || 'Player 2';
    navigate('/chess/two-player/play', {
      state: {
        config: {
          ...config,
          whiteName,
          blackName,
        },
      },
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-4 pt-4 pb-32 max-w-md mx-auto lg:max-w-3xl"
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2 mb-4">
        <button
          type="button"
          onClick={() => navigate('/chess')}
          aria-label="Back to Chess Academy"
          className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <div className="text-center min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
            Two Player Chess
          </h1>
          <p className="text-[11px] text-slate-300 truncate">Classic Wooden Board</p>
        </div>
        <div className="w-11 h-11 rounded-xl bg-amber-900/35 border border-amber-500/30 flex items-center justify-center shrink-0">
          <Users className="w-5 h-5 text-amber-300" />
        </div>
      </header>

      {/* Mode Switcher: Local Multiplayer vs Online Multiplayer */}
      <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#121638] border border-indigo-400/25 mb-5">
        <button
          type="button"
          onClick={() => setMode('local')}
          className={`h-11 px-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer transition-all ${
            mode === 'local'
              ? 'mm-btn-primary text-white'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span>Local Multiplayer</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('online')}
          className={`h-11 px-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer transition-all ${
            mode === 'online'
              ? 'mm-btn-primary text-white'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Wifi className="w-4 h-4 shrink-0" />
          <span>Online Multiplayer</span>
        </button>
      </div>

      {mode === 'local' ? (
        <div className="space-y-4">
          {/* Compact Wooden Board Preview */}
          <div className="mm-card rounded-3xl p-4 flex flex-col sm:flex-row items-center gap-4">
            <div className="w-44 sm:w-44 aspect-square shrink-0 overflow-hidden rounded-2xl pointer-events-none">
              <img
                src={passPlayHero}
                alt="Ivory king, ivory knight, and dark pawn on a warm-lit wooden chessboard"
                className="w-full h-full object-cover object-center"
                loading="eager"
                decoding="async"
              />
            </div>
            <div className="flex-1 text-center sm:text-left min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/35">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Fully Offline Ready
              </span>
              <h2 className="text-base sm:text-lg font-bold text-white mt-2">
                Pass & Play on One Device
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
                Two players take turns on the carved wooden chessboard with individual clocks,
                captured pieces, move notation, and post-game Stockfish review.
              </p>
            </div>
          </div>

          {/* Player Configuration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* White Player */}
            <div className="mm-card rounded-3xl p-4 border border-amber-200/20">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-4 h-4 rounded-full bg-[#F5E3C2] border border-[#8C5D2D] shadow-sm" />
                <span className="text-sm font-bold text-white">White Pieces</span>
              </div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Player Name
              </label>
              <input
                type="text"
                maxLength={20}
                value={config.whiteName}
                onChange={(e) => updateConfig('whiteName', e.target.value)}
                placeholder="Player 1"
                className="w-full h-10 px-3 rounded-xl bg-[#0D1230] border border-indigo-400/30 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
              />
              <p className="text-[11px] font-semibold text-slate-300 mt-3 mb-1.5">Avatar</p>
              <div className="flex items-center gap-2 flex-wrap">
                {TWO_PLAYER_AVATARS.map((av) => {
                  const selected = config.whiteAvatar === av.src;
                  return (
                    <button
                      key={`w-${av.id}`}
                      type="button"
                      title={av.label}
                      onClick={() => updateConfig('whiteAvatar', av.src)}
                      className={`w-10 h-10 rounded-full overflow-hidden border-2 cursor-pointer transition-transform ${
                        selected
                          ? 'border-cyan-300 scale-110 shadow-[0_0_12px_rgba(34,211,238,0.55)]'
                          : 'border-indigo-400/30 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={av.src}
                        alt={av.label}
                        className="w-full h-full object-cover object-top"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Black Player */}
            <div className="mm-card rounded-3xl p-4 border border-amber-700/35">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-4 h-4 rounded-full bg-[#4E2C16] border border-[#C29368] shadow-sm" />
                <span className="text-sm font-bold text-white">Black Pieces</span>
              </div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Player Name
              </label>
              <input
                type="text"
                maxLength={20}
                value={config.blackName}
                onChange={(e) => updateConfig('blackName', e.target.value)}
                placeholder="Player 2"
                className="w-full h-10 px-3 rounded-xl bg-[#0D1230] border border-indigo-400/30 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-violet-400"
              />
              <p className="text-[11px] font-semibold text-slate-300 mt-3 mb-1.5">Avatar</p>
              <div className="flex items-center gap-2 flex-wrap">
                {TWO_PLAYER_AVATARS.map((av) => {
                  const selected = config.blackAvatar === av.src;
                  return (
                    <button
                      key={`b-${av.id}`}
                      type="button"
                      title={av.label}
                      onClick={() => updateConfig('blackAvatar', av.src)}
                      className={`w-10 h-10 rounded-full overflow-hidden border-2 cursor-pointer transition-transform ${
                        selected
                          ? 'border-violet-300 scale-110 shadow-[0_0_12px_rgba(167,139,250,0.55)]'
                          : 'border-indigo-400/30 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={av.src}
                        alt={av.label}
                        className="w-full h-full object-cover object-top"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Time Control Selection */}
          <div className="mm-card rounded-3xl p-4">
            <div className="flex items-center gap-2 mb-3">
              <Clock className="w-4 h-4 text-cyan-300" />
              <h3 className="text-sm font-bold text-white">Time Control</h3>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {TIME_CONTROL_OPTIONS.map((opt) => {
                const selected = config.timeControlId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateConfig('timeControlId', opt.id as TimeControlId)}
                    className={`rounded-2xl px-2 py-2.5 text-center border cursor-pointer transition-all ${
                      selected
                        ? 'mm-card-selected text-white'
                        : 'bg-[#0D1230] border-indigo-400/20 text-slate-300 hover:border-indigo-400/50'
                    }`}
                  >
                    <p className="text-sm font-bold leading-tight">{opt.label}</p>
                    <p className="text-[10px] text-slate-300/80 mt-0.5 leading-tight">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Match Rules / Toggles */}
          <div className="mm-card rounded-3xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">Match Options</h3>

            <div className="flex items-start gap-3 py-1.5">
              <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">Fair-Play Mode Active</p>
                <p className="text-[11px] text-slate-300">
                  Live hints and engine analysis are locked during the match and unlock in Post-Game Review.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => updateConfig('undoEnabled', !config.undoEnabled)}
              className="w-full flex items-center justify-between gap-3 py-1.5 cursor-pointer text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/35 flex items-center justify-center shrink-0">
                  <Undo2 className="w-4 h-4 text-sky-300" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">Allow Casual Undo</p>
                  <p className="text-[11px] text-slate-300">
                    Let players take back the last move during friendly games.
                  </p>
                </div>
              </div>
              <span
                className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                  config.undoEnabled ? 'bg-cyan-500' : 'bg-slate-600'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    config.undoEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              onClick={() => updateConfig('autoFlip', !config.autoFlip)}
              className="w-full flex items-center justify-between gap-3 py-1.5 cursor-pointer text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/35 flex items-center justify-center shrink-0">
                  <FlipVertical2 className="w-4 h-4 text-amber-300" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">Auto-Flip Board</p>
                  <p className="text-[11px] text-slate-300">
                    Automatically rotate the board to the active player after each move.
                  </p>
                </div>
              </div>
              <span
                className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                  config.autoFlip ? 'bg-cyan-500' : 'bg-slate-600'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    config.autoFlip ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Start Game CTA */}
          <button
            type="button"
            onClick={handleStartLocalGame}
            className="w-full h-13 rounded-2xl mm-btn-primary text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
          >
            <Play className="w-5 h-5 fill-white" />
            Start Two Player Game
          </button>
        </div>
      ) : (
        <TwoPlayerOnlinePanel
          initialRoomCode={inviteRoomParam}
          onSwitchToLocal={() => setMode('local')}
        />
      )}
    </motion.div>
  );
};
