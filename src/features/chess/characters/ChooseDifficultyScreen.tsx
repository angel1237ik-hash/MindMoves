import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Check, ArrowRight, Shield, Zap, Crown } from 'lucide-react';
import { motion } from 'framer-motion';
import { OPPONENT_CHARACTERS } from '@/src/services/chess_engine/data';
import { useAppStore } from '@/src/store/useAppStore';

export const ChooseDifficultyScreen: React.FC = () => {
  const navigate = useNavigate();
  const selectedId = useAppStore((s) => s.selectedOpponentId);
  const setSelectedOpponent = useAppStore((s) => s.setSelectedOpponent);

  const selectedChar = OPPONENT_CHARACTERS.find((c) => c.id === selectedId) ?? OPPONENT_CHARACTERS[0];

  const getBadgeIcon = (id: string) => {
    if (id === 'leo') return <Shield className="w-3 h-3" />;
    if (id === 'raven') return <Zap className="w-3 h-3" />;
    return <Crown className="w-3 h-3" />;
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-4 pt-4 pb-24 max-w-md mx-auto lg:max-w-3xl"
    >
      <header className="flex items-center justify-between mb-1">
        <button
          type="button"
          onClick={() => navigate('/chess')}
          aria-label="Back to Chess Academy"
          className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-bold text-white tracking-tight">Choose Difficulty</h1>
        <div className="w-11" />
      </header>
      <p className="text-center text-sm font-medium text-slate-300 mb-4">
        Select Your Opponent
      </p>

      {/* Opponent Selection Cards */}
      <div className="space-y-3.5">
        {OPPONENT_CHARACTERS.map((char) => {
          const isSelected = char.id === selectedId;
          return (
            <button
              key={char.id}
              type="button"
              onClick={() => setSelectedOpponent(char.id)}
              className={`relative w-full text-left rounded-3xl p-3 flex items-stretch gap-3.5 transition-all cursor-pointer ${
                isSelected ? 'mm-card-selected scale-[1.01]' : 'mm-card hover:border-violet-400/80'
              }`}
            >
              {isSelected && (
                <span className="absolute -top-2 -right-1.5 w-8 h-8 rounded-full bg-emerald-400 text-emerald-950 flex items-center justify-center shadow-[0_0_14px_rgba(52,211,153,0.75)]">
                  <Check className="w-5 h-5 stroke-[3]" />
                </span>
              )}

              <div className="w-24 sm:w-28 aspect-square self-center rounded-2xl overflow-hidden shrink-0 border border-white/15 bg-[#0C1234]">
                <img
                  src={char.avatar}
                  alt={char.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                />
              </div>

              <div className="flex-1 flex flex-col justify-center min-w-0 py-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold text-white">{char.name}</h2>
                  <span className="text-[11px] font-mono text-slate-400">{char.ratingLabel}</span>
                </div>

                <span
                  className={`mt-1 inline-flex items-center gap-1 self-start rounded-full px-2.5 py-0.5 text-[11px] font-bold ${char.badgeClass}`}
                >
                  {getBadgeIcon(char.id)}
                  {char.difficulty}
                </span>

                <p className="text-xs text-slate-200 mt-1.5 leading-snug">
                  {char.description}
                </p>

                <div className="mt-2 space-y-0.5">
                  {char.features.map((feat) => (
                    <div key={feat} className="flex items-center gap-1.5 text-[11px] text-slate-300">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{feat}</span>
                    </div>
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Intro message banner */}
      <div className="mt-4 rounded-2xl bg-[#131842] border border-indigo-400/30 p-3.5 text-xs text-slate-200 leading-relaxed">
        <span className="font-bold text-violet-300">{selectedChar.name}: </span>
        &ldquo;{selectedChar.introMessage}&rdquo;
      </div>

      <button
        type="button"
        onClick={() => navigate(`/chess/play/${selectedId}`)}
        className="mt-4 w-full h-13 rounded-2xl mm-btn-primary text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.985]"
      >
        Start Game
        <ArrowRight className="w-5 h-5" />
      </button>
    </motion.div>
  );
};
