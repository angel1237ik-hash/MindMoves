import React from 'react';
import { X, Check, Lock } from 'lucide-react';
import type { HintLevels } from '@/src/types';

interface HintModalProps {
  open: boolean;
  hint: HintLevels | null;
  unlockedLevel: 1 | 2 | 3;
  onUnlockNext: () => void;
  onClose: () => void;
}

export const HintModal: React.FC<HintModalProps> = ({
  open,
  hint,
  unlockedLevel,
  onUnlockNext,
  onClose,
}) => {
  if (!open || !hint) return null;

  const activeMessage =
    unlockedLevel === 1 ? hint.level1 : unlockedLevel === 2 ? hint.level2 : hint.level3;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040614]/80 p-3 sm:p-4">
      <div className="w-full max-w-md mm-card rounded-3xl p-5 border border-violet-400/50 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-white tracking-tight">Hint</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close hint"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Wizard illustration + speech bubble matching reference */}
        <div className="flex items-center gap-3 mb-5">
          <div className="w-24 h-24 rounded-2xl overflow-hidden border border-violet-400/40 shrink-0 bg-[#0D1338]">
            <img
              src="/src/assets/images/hint_wizard_hd_1797961055233.jpg"
              alt="Chess hint wizard"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          </div>
          <div className="relative flex-1 rounded-2xl bg-[#1A2152] border border-indigo-400/40 p-3.5 text-sm leading-snug text-slate-100">
            {activeMessage}
          </div>
        </div>

        {/* Hint Level Ladder */}
        <div className="space-y-2.5 mb-5">
          <p className="text-sm font-semibold text-slate-200">Hint Level</p>

          {[
            { level: 1 as const, label: 'General Tip', desc: hint.level1 },
            { level: 2 as const, label: 'Focus Area', desc: hint.level2 },
            { level: 3 as const, label: 'Recommended Move', desc: hint.level3 },
          ].map((item) => {
            const isUnlocked = unlockedLevel >= item.level;
            const isCurrent = unlockedLevel === item.level;

            return (
              <div
                key={item.level}
                className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-3 border transition-all ${
                  isCurrent
                    ? 'bg-violet-600/30 border-violet-400 shadow-[0_0_16px_rgba(139,92,246,0.3)]'
                    : isUnlocked
                      ? 'bg-emerald-500/15 border-emerald-400/40'
                      : 'bg-slate-900/50 border-slate-700/60 opacity-75'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                      isUnlocked && !isCurrent
                        ? 'bg-emerald-500 text-emerald-950'
                        : isCurrent
                          ? 'bg-violet-400 text-slate-950'
                          : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {item.level}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{item.label}</p>
                    {isUnlocked && (
                      <p className="text-xs text-slate-300 line-clamp-2 mt-0.5">{item.desc}</p>
                    )}
                  </div>
                </div>
                {isUnlocked ? (
                  <Check className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={unlockedLevel < 3 ? onUnlockNext : onClose}
          className="w-full h-12 rounded-xl mm-btn-primary text-white font-semibold text-sm cursor-pointer transition-all"
        >
          {unlockedLevel < 3 ? 'Show Next Hint' : 'Got It, Highlight Move'}
        </button>
      </div>
    </div>
  );
};
