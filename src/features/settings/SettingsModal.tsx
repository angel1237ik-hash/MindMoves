import React, { useState } from 'react';
import { X, Volume2, VolumeX, Vibrate, Download, Cloud, CloudOff, RotateCcw } from 'lucide-react';
import { useAppStore } from '@/src/store/useAppStore';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import { getFirebaseStatus } from '@/src/services/firebase/config';
import { ConfirmDialog } from '@/src/components/dialogs/ConfirmDialog';

export const SettingsModal: React.FC = () => {
  const open = useAppStore((s) => s.settingsOpen);
  const setOpen = useAppStore((s) => s.setSettingsOpen);
  const prefs = useAppStore((s) => s.preferences);
  const updatePrefs = useAppStore((s) => s.updatePreferences);
  const resetAllProgress = useAppStore((s) => s.resetAllProgress);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const firebaseStatus = getFirebaseStatus();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040614]/80 p-3 sm:p-4">
      <div className="w-full max-w-md mm-card rounded-3xl p-5 border border-violet-400/50 max-h-[88vh] overflow-y-auto mm-scrollbar">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-white">Settings</h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close settings"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Sound Toggle */}
          <button
            type="button"
            onClick={() => updatePrefs({ soundEnabled: !prefs.soundEnabled })}
            className="w-full flex items-center justify-between rounded-2xl bg-[#161B44] border border-indigo-400/30 px-4 py-3.5 cursor-pointer hover:border-violet-400/60 transition-colors"
          >
            <div className="flex items-center gap-3">
              {prefs.soundEnabled ? (
                <Volume2 className="w-5 h-5 text-sky-400" />
              ) : (
                <VolumeX className="w-5 h-5 text-slate-400" />
              )}
              <div className="text-left">
                <p className="text-sm font-semibold text-white">Sound Effects</p>
                <p className="text-xs text-slate-400">Move clicks, captures, and checks</p>
              </div>
            </div>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                prefs.soundEnabled ? 'bg-violet-500 justify-end' : 'bg-slate-700 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow" />
            </span>
          </button>

          {/* Haptics Toggle */}
          <button
            type="button"
            onClick={() => updatePrefs({ hapticsEnabled: prefs.hapticsEnabled === false })}
            className="w-full flex items-center justify-between rounded-2xl bg-[#161B44] border border-indigo-400/30 px-4 py-3.5 cursor-pointer hover:border-violet-400/60 transition-colors"
          >
            <div className="flex items-center gap-3">
              <Vibrate
                className={`w-5 h-5 ${
                  prefs.hapticsEnabled !== false ? 'text-cyan-400' : 'text-slate-400'
                }`}
              />
              <div className="text-left">
                <p className="text-sm font-semibold text-white">Haptic Feedback</p>
                <p className="text-xs text-slate-400">Subtle vibrations on moves and turns</p>
              </div>
            </div>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                prefs.hapticsEnabled !== false ? 'bg-violet-500 justify-end' : 'bg-slate-700 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow" />
            </span>
          </button>

          {/* Show Coordinates */}
          <button
            type="button"
            onClick={() => updatePrefs({ showCoordinates: !prefs.showCoordinates })}
            className="w-full flex items-center justify-between rounded-2xl bg-[#161B44] border border-indigo-400/30 px-4 py-3.5 cursor-pointer hover:border-violet-400/60 transition-colors"
          >
            <div className="text-left">
              <p className="text-sm font-semibold text-white">Board Coordinates</p>
              <p className="text-xs text-slate-400">Show files (a-h) and ranks (1-8)</p>
            </div>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                prefs.showCoordinates ? 'bg-violet-500 justify-end' : 'bg-slate-700 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow" />
            </span>
          </button>

          {/* Legal Moves */}
          <button
            type="button"
            onClick={() => updatePrefs({ showLegalMoves: !prefs.showLegalMoves })}
            className="w-full flex items-center justify-between rounded-2xl bg-[#161B44] border border-indigo-400/30 px-4 py-3.5 cursor-pointer hover:border-violet-400/60 transition-colors"
          >
            <div className="text-left">
              <p className="text-sm font-semibold text-white">Highlight Legal Moves</p>
              <p className="text-xs text-slate-400">Dots on reachable destination squares</p>
            </div>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                prefs.showLegalMoves ? 'bg-violet-500 justify-end' : 'bg-slate-700 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow" />
            </span>
          </button>

          {/* Default Game Timer */}
          <div className="rounded-2xl bg-[#161B44] border border-indigo-400/30 px-4 py-3.5">
            <p className="text-sm font-semibold text-white mb-2">Chess Time Control</p>
            <div className="grid grid-cols-4 gap-2">
              {[3, 5, 10, 15].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => updatePrefs({ defaultTimeControlMin: mins })}
                  className={`h-9 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    prefs.defaultTimeControlMin === mins
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-900/60 text-slate-300 hover:text-white'
                  }`}
                >
                  {mins} min
                </button>
              ))}
            </div>
          </div>

          {/* PWA Install Button */}
          {!isInstalled && (isInstallable || isIOS) && (
            <button
              type="button"
              onClick={() => {
                if (isInstallable) {
                  install();
                } else {
                  setShowIOSGuide((v) => !v);
                }
              }}
              className="w-full h-11 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
              {isInstallable ? 'Install MindMoves App' : 'Install on iOS'}
            </button>
          )}
          {showIOSGuide && (
            <div className="rounded-xl bg-sky-950/70 border border-sky-400/40 p-3 text-xs text-sky-100 leading-relaxed">
              Tap the <strong>Share</strong> icon in Safari, then choose <strong>Add to Home Screen</strong>.
            </div>
          )}

          {/* Storage / Online Play Info */}
          <div
            className={`rounded-2xl bg-[#12173A] p-3.5 flex items-start gap-3 border ${
              firebaseStatus.configured ? 'border-cyan-400/25' : 'border-amber-400/30'
            }`}
          >
            {firebaseStatus.configured ? (
              <Cloud className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
            ) : (
              <CloudOff className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="text-xs text-slate-300 leading-relaxed">
              <p
                className={`font-semibold mb-0.5 ${
                  firebaseStatus.configured ? 'text-cyan-200' : 'text-amber-200'
                }`}
              >
                {firebaseStatus.configured ? 'Online Play Ready' : 'Offline Mode'}
              </p>
              <p>{firebaseStatus.message}</p>
            </div>
          </div>

          {/* Reset Progress */}
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="w-full h-11 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Reset All Local Progress
          </button>
        </div>

        <ConfirmDialog
          open={confirmReset}
          title="Reset All Progress?"
          message="This clears completed lessons, puzzle progress, chess game history, cube solves, and unlocked achievements stored on this device."
          confirmLabel="Reset Data"
          destructive
          onCancel={() => setConfirmReset(false)}
          onConfirm={async () => {
            await resetAllProgress();
            setConfirmReset(false);
            setOpen(false);
          }}
        />
      </div>
    </div>
  );
};
