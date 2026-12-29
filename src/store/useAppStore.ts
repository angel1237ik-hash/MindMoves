import { create } from 'zustand';
import type {
  Achievement,
  AppPreferences,
  ChessGameRecord,
  CubeSolveRecord,
  OpponentId,
  UserProfile,
} from '@/src/types';
import {
  clearLocalData,
  loadPersistedState,
  loadQuickPreferences,
  saveChessGame,
  saveCubeSolve,
  saveProgressState,
} from '@/src/services/storage/localDb';

import { soundFx } from '@/src/services/audio/soundFx';

export const TOTAL_CHESS_LESSONS = 12;
export const TOTAL_CUBE_LESSONS = 10;

const DEFAULT_PREFERENCES: AppPreferences = {
  soundEnabled: true,
  hapticsEnabled: true,
  boardFlipped: false,
  showCoordinates: true,
  showLegalMoves: true,
  defaultTimeControlMin: 10,
  cubeSpeedMs: 260,
};

const DEFAULT_PROFILE: UserProfile = {
  username: 'Player123',
  avatar: '/src/assets/images/avatar_player_hd_1797961054611.jpg',
  levelLabel: 'Beginner',
  xp: 240,
  dailyChessGoal: 10,
  dailyCubeGoal: 5,
  isGuest: true,
};

const ACHIEVEMENT_DEFS: Array<Omit<Achievement, 'progress' | 'unlocked' | 'unlockedAt'>> = [
  {
    id: 'chess_first_lesson',
    category: 'chess',
    title: 'First Lesson Completed',
    description: 'Complete your first interactive chess lesson.',
    target: 1,
  },
  {
    id: 'chess_first_game',
    category: 'chess',
    title: 'First Game Played',
    description: 'Finish a full game against a computer opponent.',
    target: 1,
  },
  {
    id: 'chess_first_win',
    category: 'chess',
    title: 'First Victory',
    description: 'Checkmate or outplay a computer opponent.',
    target: 1,
  },
  {
    id: 'chess_puzzle_solver',
    category: 'chess',
    title: 'Puzzle Solver',
    description: 'Solve 5 tactical chess puzzles.',
    target: 5,
  },
  {
    id: 'chess_strategist',
    category: 'chess',
    title: 'Chess Strategist',
    description: 'Reach 80%+ accuracy in a completed game.',
    target: 1,
  },
  {
    id: 'chess_advanced_learner',
    category: 'chess',
    title: 'Advanced Learner',
    description: 'Complete 8 chess academy lessons.',
    target: 8,
  },
  {
    id: 'cube_first_solve',
    category: 'cube',
    title: 'First Cube Solved',
    description: 'Solve a scrambled 3D Rubik\'s Cube.',
    target: 1,
  },
  {
    id: 'cube_ten_solves',
    category: 'cube',
    title: 'First 10 Solves',
    description: 'Complete 10 Rubik\'s Cube solves.',
    target: 10,
  },
  {
    id: 'cube_algo_learner',
    category: 'cube',
    title: 'Algorithm Learner',
    description: 'Complete 5 Rubik\'s Cube lessons.',
    target: 5,
  },
  {
    id: 'cube_speed_solver',
    category: 'cube',
    title: 'Speed Solver',
    description: 'Solve the cube in under 2 minutes.',
    target: 1,
  },
  {
    id: 'cube_master',
    category: 'cube',
    title: 'Cube Master',
    description: 'Complete all 10 Rubik\'s Cube academy lessons.',
    target: 10,
  },
];

function computeLevelLabel(xp: number): string {
  if (xp >= 1400) return 'Grandmaster';
  if (xp >= 900) return 'Master';
  if (xp >= 550) return 'Strategist';
  if (xp >= 300) return 'Intermediate';
  return 'Beginner';
}

function buildAchievements(
  completedChessLessons: string[],
  completedCubeLessons: string[],
  solvedPuzzles: string[],
  chessGames: ChessGameRecord[],
  cubeSolves: CubeSolveRecord[],
  unlockedMap: Record<string, string>
): { achievements: Achievement[]; newlyUnlocked: string[]; updatedMap: Record<string, string> } {
  const updatedMap = { ...unlockedMap };
  const newlyUnlocked: string[] = [];
  const now = new Date().toISOString();

  const wins = chessGames.filter((g) => g.result === 'win').length;
  const highAcc = chessGames.some((g) => g.accuracy >= 80) ? 1 : 0;
  const fastCube = cubeSolves.some((s) => s.timeMs > 0 && s.timeMs <= 120000) ? 1 : 0;

  const progressMap: Record<string, number> = {
    chess_first_lesson: completedChessLessons.length,
    chess_first_game: chessGames.length,
    chess_first_win: wins,
    chess_puzzle_solver: solvedPuzzles.length,
    chess_strategist: highAcc,
    chess_advanced_learner: completedChessLessons.length,
    cube_first_solve: cubeSolves.length,
    cube_ten_solves: cubeSolves.length,
    cube_algo_learner: completedCubeLessons.length,
    cube_speed_solver: fastCube,
    cube_master: completedCubeLessons.length,
  };

  const achievements = ACHIEVEMENT_DEFS.map((def) => {
    const progress = Math.min(def.target, progressMap[def.id] ?? 0);
    const unlocked = progress >= def.target || Boolean(updatedMap[def.id]);
    if (unlocked && !updatedMap[def.id]) {
      updatedMap[def.id] = now;
      newlyUnlocked.push(def.title);
    }
    return {
      ...def,
      progress,
      unlocked,
      unlockedAt: updatedMap[def.id],
    };
  });

  return { achievements, newlyUnlocked, updatedMap };
}

interface AppState {
  hydrated: boolean;
  profile: UserProfile;
  preferences: AppPreferences;
  selectedOpponentId: OpponentId;
  completedChessLessons: string[];
  completedCubeLessons: string[];
  solvedPuzzles: string[];
  unlockedAchievements: Record<string, string>;
  chessGames: ChessGameRecord[];
  cubeSolves: CubeSolveRecord[];
  latestAnalysis: ChessGameRecord | null;
  achievementToast: string | null;
  settingsOpen: boolean;

  hydrate: () => Promise<void>;
  setSelectedOpponent: (id: OpponentId) => void;
  setSettingsOpen: (open: boolean) => void;
  dismissToast: () => void;
  updateProfile: (partial: Partial<UserProfile>) => void;
  updatePreferences: (partial: Partial<AppPreferences>) => void;
  addXp: (amount: number, toastLabel?: string) => void;
  completeChessLesson: (lessonId: string) => void;
  completeCubeLesson: (lessonId: string) => void;
  markPuzzleSolved: (puzzleId: string) => void;
  recordChessGame: (game: ChessGameRecord) => void;
  updateChessGameAnalysis: (game: ChessGameRecord) => void;
  setLatestAnalysis: (game: ChessGameRecord | null) => void;
  recordCubeSolve: (solve: CubeSolveRecord) => void;
  getAchievements: () => Achievement[];
  resetAllProgress: () => Promise<void>;
}

const initialPrefs: AppPreferences = {
  ...DEFAULT_PREFERENCES,
  ...(loadQuickPreferences() ?? {}),
};
soundFx.setHapticsEnabled(initialPrefs.hapticsEnabled !== false);

export const useAppStore = create<AppState>((set, get) => {
  const persist = (next: AppState) => {
    saveProgressState({
      completedChessLessons: next.completedChessLessons,
      completedCubeLessons: next.completedCubeLessons,
      solvedPuzzles: next.solvedPuzzles,
      unlockedAchievements: next.unlockedAchievements,
      profile: next.profile,
      preferences: next.preferences,
    });
  };

  return {
    hydrated: false,
    profile: DEFAULT_PROFILE,
    preferences: initialPrefs,
    selectedOpponentId: 'leo',
    completedChessLessons: [],
    completedCubeLessons: [],
    solvedPuzzles: [],
    unlockedAchievements: {},
    chessGames: [],
    cubeSolves: [],
    latestAnalysis: null,
    achievementToast: null,
    settingsOpen: false,

    hydrate: async () => {
      const { progress, chessGames, cubeSolves } = await loadPersistedState();
      if (progress) {
        const legacyAvatarMap: Record<string, string> = {
          '/images/avatar_player.png': '/src/assets/images/avatar_player_hd_1797961054611.jpg',
          '/images/char_leo.png': '/src/assets/images/char_leo_hd_1797961053090.jpg',
          '/images/char_raven.png': '/src/assets/images/char_raven_hd_1797961054330.jpg',
          '/images/char_magnus.png': '/src/assets/images/char_magnus_hd_1797961055339.jpg',
        };
        const upgradedProfile: UserProfile = {
          ...progress.profile,
          avatar: legacyAvatarMap[progress.profile.avatar] ?? progress.profile.avatar,
        };
        const upgradedPrefs: AppPreferences = {
          ...DEFAULT_PREFERENCES,
          ...progress.preferences,
        };
        soundFx.setHapticsEnabled(upgradedPrefs.hapticsEnabled !== false);
        set({
          hydrated: true,
          profile: upgradedProfile,
          preferences: upgradedPrefs,
          completedChessLessons: progress.completedChessLessons,
          completedCubeLessons: progress.completedCubeLessons,
          solvedPuzzles: progress.solvedPuzzles,
          unlockedAchievements: progress.unlockedAchievements ?? {},
          chessGames,
          cubeSolves,
          latestAnalysis: chessGames[0] ?? null,
        });
      } else {
        // Clean starter progress reflecting a fresh learner ready to explore
        set({
          hydrated: true,
          chessGames,
          cubeSolves,
        });
      }
    },

    setSelectedOpponent: (id) => set({ selectedOpponentId: id }),
    setSettingsOpen: (open) => set({ settingsOpen: open }),
    dismissToast: () => set({ achievementToast: null }),

    updateProfile: (partial) => {
      set((state) => {
        const xp = partial.xp ?? state.profile.xp;
        const profile: UserProfile = {
          ...state.profile,
          ...partial,
          xp,
          levelLabel: partial.levelLabel ?? computeLevelLabel(xp),
        };
        const next = { ...state, profile };
        persist(next);
        return { profile };
      });
    },

    updatePreferences: (partial) => {
      set((state) => {
        const preferences = { ...state.preferences, ...partial };
        soundFx.setHapticsEnabled(preferences.hapticsEnabled !== false);
        const next = { ...state, preferences };
        persist(next);
        return { preferences };
      });
    },

    addXp: (amount, toastLabel) => {
      if (amount <= 0) return;
      set((state) => {
        const xp = state.profile.xp + amount;
        const profile = { ...state.profile, xp, levelLabel: computeLevelLabel(xp) };
        const next = { ...state, profile };
        persist(next);
        return {
          profile,
          achievementToast: toastLabel ?? state.achievementToast,
        };
      });
    },

    completeChessLesson: (lessonId) => {
      set((state) => {
        if (state.completedChessLessons.includes(lessonId)) return state;
        const completedChessLessons = [...state.completedChessLessons, lessonId];
        const xp = state.profile.xp + 60;
        const profile = { ...state.profile, xp, levelLabel: computeLevelLabel(xp) };
        const { newlyUnlocked, updatedMap } = buildAchievements(
          completedChessLessons,
          state.completedCubeLessons,
          state.solvedPuzzles,
          state.chessGames,
          state.cubeSolves,
          state.unlockedAchievements
        );
        const next = {
          ...state,
          completedChessLessons,
          profile,
          unlockedAchievements: updatedMap,
        };
        persist(next);
        return {
          completedChessLessons,
          profile,
          unlockedAchievements: updatedMap,
          achievementToast: newlyUnlocked[0] ?? state.achievementToast,
        };
      });
    },

    completeCubeLesson: (lessonId) => {
      set((state) => {
        if (state.completedCubeLessons.includes(lessonId)) return state;
        const completedCubeLessons = [...state.completedCubeLessons, lessonId];
        const xp = state.profile.xp + 60;
        const profile = { ...state.profile, xp, levelLabel: computeLevelLabel(xp) };
        const { newlyUnlocked, updatedMap } = buildAchievements(
          state.completedChessLessons,
          completedCubeLessons,
          state.solvedPuzzles,
          state.chessGames,
          state.cubeSolves,
          state.unlockedAchievements
        );
        const next = {
          ...state,
          completedCubeLessons,
          profile,
          unlockedAchievements: updatedMap,
        };
        persist(next);
        return {
          completedCubeLessons,
          profile,
          unlockedAchievements: updatedMap,
          achievementToast: newlyUnlocked[0] ?? state.achievementToast,
        };
      });
    },

    markPuzzleSolved: (puzzleId) => {
      set((state) => {
        if (state.solvedPuzzles.includes(puzzleId)) return state;
        const solvedPuzzles = [...state.solvedPuzzles, puzzleId];
        const xp = state.profile.xp + 35;
        const profile = { ...state.profile, xp, levelLabel: computeLevelLabel(xp) };
        const { newlyUnlocked, updatedMap } = buildAchievements(
          state.completedChessLessons,
          state.completedCubeLessons,
          solvedPuzzles,
          state.chessGames,
          state.cubeSolves,
          state.unlockedAchievements
        );
        const next = {
          ...state,
          solvedPuzzles,
          profile,
          unlockedAchievements: updatedMap,
        };
        persist(next);
        return {
          solvedPuzzles,
          profile,
          unlockedAchievements: updatedMap,
          achievementToast: newlyUnlocked[0] ?? state.achievementToast,
        };
      });
    },

    recordChessGame: (game) => {
      saveChessGame(game);
      set((state) => {
        const chessGames = [game, ...state.chessGames].slice(0, 50);
        const xpGain = game.result === 'win' ? 100 : game.result === 'draw' ? 50 : 25;
        const xp = state.profile.xp + xpGain;
        const profile = { ...state.profile, xp, levelLabel: computeLevelLabel(xp) };
        const { newlyUnlocked, updatedMap } = buildAchievements(
          state.completedChessLessons,
          state.completedCubeLessons,
          state.solvedPuzzles,
          chessGames,
          state.cubeSolves,
          state.unlockedAchievements
        );
        const next = {
          ...state,
          chessGames,
          latestAnalysis: game,
          profile,
          unlockedAchievements: updatedMap,
        };
        persist(next);
        return {
          chessGames,
          latestAnalysis: game,
          profile,
          unlockedAchievements: updatedMap,
          achievementToast: newlyUnlocked[0] ?? state.achievementToast,
        };
      });
    },

    updateChessGameAnalysis: (game) => {
      saveChessGame(game);
      set((state) => ({
        latestAnalysis: game,
        chessGames: state.chessGames.map((g) => (g.id === game.id ? game : g)),
      }));
    },

    setLatestAnalysis: (game) => set({ latestAnalysis: game }),

    recordCubeSolve: (solve) => {
      saveCubeSolve(solve);
      set((state) => {
        const cubeSolves = [solve, ...state.cubeSolves].slice(0, 100);
        const xp = state.profile.xp + (solve.assisted ? 40 : 80);
        const profile = { ...state.profile, xp, levelLabel: computeLevelLabel(xp) };
        const { newlyUnlocked, updatedMap } = buildAchievements(
          state.completedChessLessons,
          state.completedCubeLessons,
          state.solvedPuzzles,
          state.chessGames,
          cubeSolves,
          state.unlockedAchievements
        );
        const next = {
          ...state,
          cubeSolves,
          profile,
          unlockedAchievements: updatedMap,
        };
        persist(next);
        return {
          cubeSolves,
          profile,
          unlockedAchievements: updatedMap,
          achievementToast: newlyUnlocked[0] ?? state.achievementToast,
        };
      });
    },

    getAchievements: () => {
      const s = get();
      return buildAchievements(
        s.completedChessLessons,
        s.completedCubeLessons,
        s.solvedPuzzles,
        s.chessGames,
        s.cubeSolves,
        s.unlockedAchievements
      ).achievements;
    },

    resetAllProgress: async () => {
      await clearLocalData();
      soundFx.setHapticsEnabled(true);
      set({
        profile: DEFAULT_PROFILE,
        preferences: DEFAULT_PREFERENCES,
        completedChessLessons: [],
        completedCubeLessons: [],
        solvedPuzzles: [],
        unlockedAchievements: {},
        chessGames: [],
        cubeSolves: [],
        latestAnalysis: null,
        achievementToast: null,
      });
    },
  };
});
