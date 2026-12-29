import React, { useEffect, Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Trophy, WifiOff, X } from 'lucide-react';
import { BottomNav } from '@/src/components/navigation/BottomNav';
import { SplashScreen } from '@/src/components/common/SplashScreen';
import { SettingsModal } from '@/src/features/settings/SettingsModal';
import { HomeScreen } from '@/src/features/home/HomeScreen';
import { LessonsHubScreen } from '@/src/features/home/LessonsHubScreen';
import { PracticeHubScreen } from '@/src/features/home/PracticeHubScreen';
import { ChessAcademyScreen } from '@/src/features/chess/academy/ChessAcademyScreen';
import { ChooseDifficultyScreen } from '@/src/features/chess/characters/ChooseDifficultyScreen';
import { ChessGameplayScreen } from '@/src/features/chess/gameplay/ChessGameplayScreen';
import { TwoPlayerSetupScreen } from '@/src/features/chess/two_player/TwoPlayerSetupScreen';
import { TwoPlayerGameplayScreen } from '@/src/features/chess/two_player/TwoPlayerGameplayScreen';
import { TwoPlayerOnlineScreen } from '@/src/features/chess/two_player/TwoPlayerOnlineScreen';
import { GameAnalysisScreen } from '@/src/features/chess/analysis/GameAnalysisScreen';
import { ChessLessonsScreen } from '@/src/features/chess/lessons/ChessLessonsScreen';
import { ChessPracticeScreen } from '@/src/features/chess/practice/ChessPracticeScreen';
import { CubeAcademyScreen } from '@/src/features/rubiks_cube/academy/CubeAcademyScreen';
import { CubeLessonsScreen } from '@/src/features/rubiks_cube/lessons/CubeLessonsScreen';
import { CubeSolveScreen } from '@/src/features/rubiks_cube/cube_3d/CubeSolveScreen';
import { SudokuAcademyScreen } from '@/src/features/sudoku/academy/SudokuAcademyScreen';
import { SudokuLessonsScreen } from '@/src/features/sudoku/lessons/SudokuLessonsScreen';
import { SudokuPlayScreen } from '@/src/features/sudoku/play/SudokuPlayScreen';
import { AchievementsScreen } from '@/src/features/achievements/AchievementsScreen';
import { ProfileScreen } from '@/src/features/profile/ProfileScreen';
import { useAppStore } from '@/src/store/useAppStore';
import { useOnlineStatus } from '@/src/hooks/usePWAInstall';

const ChessArena3DScreen = lazy(() =>
  import('@/src/features/chess/arena_3d/ChessArena3DScreen').then((m) => ({
    default: m.ChessArena3DScreen,
  })),
);

const AppShell: React.FC = () => {
  const location = useLocation();
  const hydrate = useAppStore((s) => s.hydrate);
  const achievementToast = useAppStore((s) => s.achievementToast);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!achievementToast) return;
    const id = window.setTimeout(() => dismissToast(), 3800);
    return () => window.clearTimeout(id);
  }, [achievementToast, dismissToast]);

  // Hide persistent bottom nav on active full-screen chess gameplay so the board & commentary stay spacious
  const hideNav =
    location.pathname.startsWith('/chess/play/') ||
    location.pathname === '/chess/3d' ||
    location.pathname === '/chess/two-player/play' ||
    location.pathname.startsWith('/chess/two-player/online/');

  const roomInviteParam = new URLSearchParams(location.search).get('room');
  const homeElement = roomInviteParam ? (
    <Navigate to={`/chess/two-player?room=${encodeURIComponent(roomInviteParam)}`} replace />
  ) : (
    <HomeScreen />
  );

  return (
    <div className="min-h-screen mm-app-bg text-slate-100 relative overflow-x-hidden">
      <main>
        <Routes>
          <Route path="/" element={homeElement} />
          <Route path="/lessons" element={<LessonsHubScreen />} />
          <Route path="/practice" element={<PracticeHubScreen />} />
          <Route path="/achievements" element={<AchievementsScreen />} />
          <Route path="/profile" element={<ProfileScreen />} />

          {/* Chess Academy */}
          <Route path="/chess" element={<ChessAcademyScreen />} />
          <Route path="/chess/lessons" element={<ChessLessonsScreen />} />
          <Route path="/chess/practice" element={<ChessPracticeScreen />} />
          <Route path="/chess/opponents" element={<ChooseDifficultyScreen />} />
          <Route path="/chess/play/:opponentId" element={<ChessGameplayScreen />} />
          <Route
            path="/chess/3d"
            element={
              <Suspense
                fallback={
                  <div className="min-h-screen bg-[#1f1812] text-[#e7d6be] flex items-center justify-center text-sm font-semibold">
                    Loading 3D Chess Board…
                  </div>
                }
              >
                <ChessArena3DScreen />
              </Suspense>
            }
          />
          <Route path="/chess/two-player" element={<TwoPlayerSetupScreen />} />
          <Route path="/chess/two-player/play" element={<TwoPlayerGameplayScreen />} />
          <Route path="/chess/two-player/online/:roomCode" element={<TwoPlayerOnlineScreen />} />
          <Route path="/chess/analysis" element={<GameAnalysisScreen />} />

          {/* Rubik's Cube Academy */}
          <Route path="/cube" element={<CubeAcademyScreen />} />
          <Route path="/cube/lessons" element={<CubeLessonsScreen />} />
          <Route path="/cube/solve" element={<CubeSolveScreen />} />

          {/* Sudoku Academy */}
          <Route path="/sudoku" element={<SudokuAcademyScreen />} />
          <Route path="/sudoku/lessons" element={<SudokuLessonsScreen />} />
          <Route path="/sudoku/play" element={<SudokuPlayScreen />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      {!hideNav && <BottomNav />}
      <SettingsModal />
      <SplashScreen />

      {/* Achievement Unlock Toast */}
      {achievementToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-sm mm-card rounded-2xl px-4 py-3 border border-amber-400/70 shadow-[0_0_24px_rgba(251,191,36,0.3)] flex items-center gap-3">
          <Trophy className="w-6 h-6 text-amber-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold text-amber-300 uppercase tracking-wide">
              Achievement Unlocked
            </p>
            <p className="text-sm font-bold text-white truncate">{achievementToast}</p>
          </div>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss"
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Offline Banner */}
      {!isOnline && (
        <div className="pointer-events-none fixed top-3 right-3 z-50 rounded-xl bg-amber-500/95 text-slate-950 px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 shadow-lg">
          <WifiOff className="w-3.5 h-3.5" />
          Offline Mode
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
