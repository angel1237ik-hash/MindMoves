import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Wifi,
  WifiOff,
  Clock,
  KeyRound,
  Plus,
  LogIn,
  Loader2,
  ShieldCheck,
  UserCheck,
  RefreshCw,
  ArrowRight,
  AlertCircle,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { useAppStore } from '@/src/store/useAppStore';
import { useOnlineStatus } from '@/src/hooks/usePWAInstall';
import { testOnlineConnection } from '@/src/services/firebase/client';
import {
  OnlineAuthError,
  ensureOnlineAuthUser,
  linkGuestAccountWithGoogle,
  signInWithGoogleForOnline,
  subscribeToAuth,
} from '@/src/services/firebase/authService';
import {
  createOnlineRoom,
  fetchResumableRoom,
  joinOnlineRoom,
} from '@/src/services/firebase/onlineChessService';
import {
  DuplicateRoomNameError,
  formatOnlineError,
  getSavedOnlineAvatar,
  getSavedOnlinePlayerName,
  isPlaceholderPlayerName,
  isValidOnlineRoomCode,
  normalizeRoomCode,
  saveOnlineAvatar,
  saveOnlinePlayerName,
  type PreferredColor,
  type UserRoomRefDoc,
} from '@/src/services/firebase/onlineChessTypes';
import {
  TIME_CONTROL_OPTIONS,
  TWO_PLAYER_AVATARS,
  type TimeControlId,
} from './types';

interface TwoPlayerOnlinePanelProps {
  initialRoomCode?: string;
  onSwitchToLocal: () => void;
}

export const TwoPlayerOnlinePanel: React.FC<TwoPlayerOnlinePanelProps> = ({
  initialRoomCode = '',
  onSwitchToLocal,
}) => {
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const profile = useAppStore((s) => s.profile);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [serverReachable, setServerReachable] = useState<boolean>(true);
  const [serverNotice, setServerNotice] = useState<string | null>(null);

  // Player identity for online match (starts empty so both players never share default "Player123")
  const [playerName, setPlayerName] = useState<string>(() => {
    const saved = getSavedOnlinePlayerName();
    if (saved) return saved;
    const rawProfile = (profile.username || '').trim().slice(0, 20);
    return isPlaceholderPlayerName(rawProfile) ? '' : rawProfile;
  });
  const [playerAvatar, setPlayerAvatar] = useState<string>(() =>
    getSavedOnlineAvatar(profile.avatar || TWO_PLAYER_AVATARS[0].src)
  );

  // Required display name modal before create/join
  const [nameModalMode, setNameModalMode] = useState<'create' | 'join' | null>(null);
  const [modalNameDraft, setModalNameDraft] = useState<string>('');
  const [modalNameError, setModalNameError] = useState<string | null>(null);

  // Create room options
  const [preferredColor, setPreferredColor] = useState<PreferredColor>('auto');
  const [timeControlId, setTimeControlId] = useState<TimeControlId>('10+0');
  const [creating, setCreating] = useState(false);

  // Join room state
  const [joinCode, setJoinCode] = useState<string>(() => normalizeRoomCode(initialRoomCode));
  const [joining, setJoining] = useState(false);

  // Resume active room
  const [resumableRoom, setResumableRoom] = useState<UserRoomRefDoc | null>(null);

  // Feedback messages
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsGoogleFallback, setNeedsGoogleFallback] = useState(false);

  useEffect(() => {
    if (initialRoomCode) {
      setJoinCode(normalizeRoomCode(initialRoomCode));
    }
  }, [initialRoomCode]);

  useEffect(() => {
    if (!isOnline) {
      setServerReachable(false);
      setServerNotice('Internet connection is required for Online Multiplayer.');
      return;
    }

    let active = true;
    const unsubscribe = subscribeToAuth((u) => {
      if (!active) return;
      setAuthUser(u);
    });

    testOnlineConnection().then((res) => {
      if (!active) return;
      setServerReachable(res.reachable);
      setServerNotice(res.offlineMessage ?? null);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [isOnline]);

  useEffect(() => {
    if (!isOnline || !authUser) {
      setResumableRoom(null);
      return;
    }
    let active = true;
    fetchResumableRoom(authUser.uid).then((roomRef) => {
      if (active) setResumableRoom(roomRef);
    });
    return () => {
      active = false;
    };
  }, [authUser, isOnline]);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setNeedsGoogleFallback(false);
    setAuthLoading(true);
    try {
      const user = authUser?.isAnonymous
        ? await linkGuestAccountWithGoogle()
        : await signInWithGoogleForOnline();
      setAuthUser(user);
      if (user.displayName && isPlaceholderPlayerName(playerName)) {
        const cleaned = user.displayName.trim().slice(0, 20);
        if (!isPlaceholderPlayerName(cleaned)) {
          setPlayerName(cleaned);
          saveOnlinePlayerName(cleaned);
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof OnlineAuthError ? err.message : formatOnlineError(err)
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const resolveActiveUser = async (): Promise<User | null> => {
    try {
      const user = await ensureOnlineAuthUser();
      setAuthUser(user);
      setNeedsGoogleFallback(false);
      return user;
    } catch (err) {
      if (err instanceof OnlineAuthError && err.code === 'ANONYMOUS_DISABLED') {
        setNeedsGoogleFallback(true);
      }
      setErrorMsg(
        err instanceof OnlineAuthError ? err.message : formatOnlineError(err)
      );
      return null;
    }
  };

  const executeCreateRoom = async (chosenName: string) => {
    const cleanName = chosenName.trim().replace(/\s+/g, ' ').slice(0, 20);
    saveOnlinePlayerName(cleanName);
    saveOnlineAvatar(playerAvatar);
    setPlayerName(cleanName);
    setErrorMsg(null);
    setCreating(true);
    try {
      const user = await resolveActiveUser();
      if (!user) return;
      const roomCode = await createOnlineRoom({
        uid: user.uid,
        displayName: cleanName,
        avatar: playerAvatar,
        preferredColor,
        timeControlId,
        hintsAllowed: false,
      });
      setNameModalMode(null);
      navigate(`/chess/two-player/online/${roomCode}`);
    } catch (err) {
      setErrorMsg(
        formatOnlineError(err, 'Could not create private room. Please try again.', 'create')
      );
    } finally {
      setCreating(false);
    }
  };

  const executeJoinRoom = async (chosenName: string, cleanCode: string) => {
    const cleanName = chosenName.trim().replace(/\s+/g, ' ').slice(0, 20);
    saveOnlinePlayerName(cleanName);
    saveOnlineAvatar(playerAvatar);
    setPlayerName(cleanName);
    setErrorMsg(null);
    setJoining(true);
    try {
      const user = await resolveActiveUser();
      if (!user) return;
      const result = await joinOnlineRoom({
        uid: user.uid,
        roomCode: cleanCode,
        displayName: cleanName,
        avatar: playerAvatar,
      });
      setNameModalMode(null);
      navigate(`/chess/two-player/online/${result.roomCode}`);
    } catch (err) {
      if (err instanceof DuplicateRoomNameError) {
        setModalNameDraft('');
        setModalNameError(err.message);
        setNameModalMode('join');
        return;
      }
      setErrorMsg(
        formatOnlineError(err, 'Could not join this room. Check the code and try again.', 'join')
      );
    } finally {
      setJoining(false);
    }
  };

  const handleCreateRoom = async () => {
    if (!isOnline || !serverReachable) {
      setErrorMsg('Internet connection is required to create an online room.');
      return;
    }
    const trimmed = playerName.trim();
    if (!trimmed || isPlaceholderPlayerName(trimmed)) {
      setModalNameDraft('');
      setModalNameError('Please enter your display name so your opponent knows who you are.');
      setNameModalMode('create');
      return;
    }
    await executeCreateRoom(trimmed);
  };

  const handleJoinRoom = async () => {
    if (!isOnline || !serverReachable) {
      setErrorMsg('Internet connection is required to join an online room.');
      return;
    }
    const cleanCode = normalizeRoomCode(joinCode);
    if (!isValidOnlineRoomCode(cleanCode)) {
      setErrorMsg('Enter a valid 6-character invitation code.');
      return;
    }
    const trimmed = playerName.trim();
    if (!trimmed || isPlaceholderPlayerName(trimmed)) {
      setModalNameDraft('');
      setModalNameError('Enter your name before joining the match.');
      setNameModalMode('join');
      return;
    }
    await executeJoinRoom(trimmed, cleanCode);
  };

  const handleNameModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = modalNameDraft.trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!cleaned || cleaned.length < 2) {
      setModalNameError('Please enter a name with at least 2 characters.');
      return;
    }
    if (isPlaceholderPlayerName(cleaned)) {
      setModalNameError('Please pick a unique display name (not "Player" or "Player123").');
      return;
    }
    setModalNameError(null);
    if (nameModalMode === 'create') {
      await executeCreateRoom(cleaned);
    } else if (nameModalMode === 'join') {
      const cleanCode = normalizeRoomCode(joinCode);
      if (!isValidOnlineRoomCode(cleanCode)) {
        setNameModalMode(null);
        setErrorMsg('Enter a valid 6-character invitation code.');
        return;
      }
      await executeJoinRoom(cleaned, cleanCode);
    }
  };

  const onlineActionsDisabled = !isOnline || !serverReachable || creating || joining || authLoading;
  const hasInviteCode = normalizeRoomCode(initialRoomCode).length > 0;

  const joinRoomCard = (
    <div
      className={`mm-card rounded-3xl p-4 space-y-3 border ${
        hasInviteCode
          ? 'border-cyan-400/60 shadow-[0_0_24px_rgba(34,211,238,0.16)]'
          : 'border-cyan-400/25'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <KeyRound className="w-4 h-4 text-cyan-300 shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">
            {hasInviteCode ? 'Join Invited Match' : 'Join Private Room'}
          </h3>
        </div>
        {hasInviteCode && (
          <span className="text-[11px] font-semibold text-cyan-300 shrink-0">
            Code ready
          </span>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-center">
        <input
          type="text"
          maxLength={6}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          value={joinCode}
          onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !onlineActionsDisabled) {
              handleJoinRoom();
            }
          }}
          placeholder="ENTER CODE"
          aria-label="Room invitation code"
          className="w-full min-w-0 h-11 px-3 rounded-xl bg-[#0D1230] border border-indigo-400/35 text-sm font-mono font-bold tracking-[0.14em] sm:tracking-[0.22em] text-center uppercase text-cyan-200 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
        />
        <button
          type="button"
          disabled={onlineActionsDisabled || joinCode.length !== 6}
          onClick={handleJoinRoom}
          className="h-11 px-4 sm:px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors shrink-0 whitespace-nowrap"
        >
          {joining ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <LogIn className="w-4 h-4" />
          )}
          <span>Join</span>
        </button>
      </div>
      <p className="text-[11px] text-slate-400 leading-relaxed">
        Ask your friend for the 6-character invitation code. Private rooms allow strictly two
        players and expire automatically after 24 hours.
      </p>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Offline Guard Banner — never blocks Local Multiplayer */}
      {(!isOnline || !serverReachable) && (
        <div className="mm-card rounded-3xl p-4 border border-amber-400/45 bg-amber-950/25">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <WifiOff className="w-5 h-5 text-amber-300" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-amber-200">
                Internet Required for Online Matches
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                {serverNotice ||
                  'Online Multiplayer requires an active internet connection. All other features and Local Multiplayer remain fully available offline.'}
              </p>
              <button
                type="button"
                onClick={onSwitchToLocal}
                className="mt-2.5 h-9 px-3 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Play Local Multiplayer Offline</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active/Waiting Room Resume Card */}
      {isOnline && resumableRoom && (
        <div className="mm-card rounded-3xl p-4 border border-cyan-400/50 shadow-[0_0_24px_rgba(34,211,238,0.16)] flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
              <RefreshCw className="w-5 h-5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-cyan-200 uppercase tracking-wide">
                {resumableRoom.status === 'waiting' ? 'Waiting Room Open' : 'Match In Progress'}
              </p>
              <p className="text-sm font-bold text-white truncate">
                Room {resumableRoom.roomCode}
                {resumableRoom.opponentName ? ` · vs ${resumableRoom.opponentName}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/chess/two-player/online/${resumableRoom.roomCode}`)}
            className="h-9 px-3.5 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-300/60 text-cyan-100 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
          >
            Rejoin
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Error / Google Fallback Notice */}
      {errorMsg && (
        <div className="rounded-2xl p-3.5 bg-rose-950/50 border border-rose-400/50 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs text-rose-100 leading-relaxed">{errorMsg}</p>
            {needsGoogleFallback && isOnline && (
              <button
                type="button"
                disabled={authLoading}
                onClick={handleGoogleSignIn}
                className="mt-2 h-9 px-3 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {authLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5" />
                )}
                Continue with Google
              </button>
            )}
          </div>
        </div>
      )}

      {/* Player Online Profile + Optional Account Link */}
      <div className="mm-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <Wifi className="w-4 h-4 text-cyan-300 shrink-0" />
            <h2 className="text-sm font-bold text-white truncate">Your Online Profile</h2>
          </div>
          {authUser ? (
            authUser.isAnonymous ? (
              <button
                type="button"
                disabled={authLoading || !isOnline}
                onClick={handleGoogleSignIn}
                className="h-9 px-3 rounded-lg bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/45 text-[11px] font-semibold text-violet-100 flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Link Google
              </button>
            ) : (
              <span className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1 whitespace-nowrap shrink-0">
                <UserCheck className="w-3.5 h-3.5" />
                Signed In
              </span>
            )
          ) : (
            <button
              type="button"
              disabled={authLoading || !isOnline}
              onClick={handleGoogleSignIn}
              className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 border border-indigo-400/30 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Sign in with Google
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-3 items-center">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Display Name (only your name is visible to opponents)
            </label>
            <input
              type="text"
              maxLength={20}
              value={playerName}
              onChange={(e) => {
                setPlayerName(e.target.value);
                saveOnlinePlayerName(e.target.value);
              }}
              placeholder="Enter your name (e.g. Alex)"
              className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#0D1230] border border-indigo-400/30 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-300 mb-1">Avatar</p>
            <div className="flex items-center gap-2 flex-wrap">
              {TWO_PLAYER_AVATARS.map((av) => {
                const selected = playerAvatar === av.src;
                return (
                  <button
                    key={`on-${av.id}`}
                    type="button"
                    title={av.label}
                    onClick={() => {
                      setPlayerAvatar(av.src);
                      saveOnlineAvatar(av.src);
                    }}
                    className={`w-9 h-9 rounded-full overflow-hidden border-2 cursor-pointer transition-transform shrink-0 ${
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
        </div>
      </div>

      {/* When arriving from an invite link (?room=CODE), show Join right at the top */}
      {hasInviteCode && joinRoomCard}

      {/* Create Private Room */}
      <div className="mm-card rounded-3xl p-4 space-y-3.5 border border-violet-400/30">
        <div className="flex items-center gap-2">
          <Plus className="w-4 h-4 text-violet-300" />
          <h3 className="text-sm font-bold text-white">Create Private Room</h3>
        </div>

        {/* Color Choice */}
        <div>
          <p className="text-[11px] font-semibold text-slate-300 mb-1.5">Choose Your Color</p>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'auto', label: 'Random' },
                { id: 'w', label: 'White' },
                { id: 'b', label: 'Black' },
              ] as const
            ).map((opt) => {
              const selected = preferredColor === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPreferredColor(opt.id)}
                  className={`h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    selected
                      ? 'mm-card-selected text-white'
                      : 'bg-[#0D1230] border-indigo-400/20 text-slate-300 hover:border-indigo-400/50'
                  }`}
                >
                  {opt.id === 'w' && (
                    <span className="w-3 h-3 rounded-full bg-[#F5E3C2] border border-[#8C5D2D]" />
                  )}
                  {opt.id === 'b' && (
                    <span className="w-3 h-3 rounded-full bg-[#4E2C16] border border-[#C29368]" />
                  )}
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Time Control */}
        <div>
          <div className="flex items-center gap-1.5 mb-1.5">
            <Clock className="w-3.5 h-3.5 text-cyan-300" />
            <p className="text-[11px] font-semibold text-slate-300">Synchronized Chess Clock</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {TIME_CONTROL_OPTIONS.map((opt) => {
              const selected = timeControlId === opt.id;
              return (
                <button
                  key={`on-tc-${opt.id}`}
                  type="button"
                  onClick={() => setTimeControlId(opt.id)}
                  className={`rounded-xl px-2 py-2.5 text-center border cursor-pointer transition-all ${
                    selected
                      ? 'mm-card-selected text-white'
                      : 'bg-[#0D1230] border-indigo-400/20 text-slate-300 hover:border-indigo-400/50'
                  }`}
                >
                  <p className="text-xs font-bold leading-tight">{opt.label}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fair-Play Match Guarantee */}
        <div className="flex items-start gap-2.5 py-1">
          <span className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-300" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">Fair Play Guaranteed</p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Live hints and engine analysis are disabled during the match and unlock in Post-Game Review.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={onlineActionsDisabled}
          onClick={handleCreateRoom}
          className="w-full h-12 rounded-2xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-transform active:scale-[0.98]"
        >
          {creating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Creating Private Room…
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" />
              Create Private Room
            </>
          )}
        </button>
      </div>

      {/* Standard placement for Join Private Room when not arriving via invite link */}
      {!hasInviteCode && joinRoomCard}

      {/* Required Player Name Prompt Modal */}
      {nameModalMode && (
        <div
          className="fixed inset-0 z-50 bg-[#050817]/80 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="online-name-modal-title"
        >
          <form
            onSubmit={handleNameModalSubmit}
            className="w-full max-w-sm mm-card rounded-3xl p-5 border border-cyan-400/45 shadow-[0_0_40px_rgba(34,211,238,0.2)] space-y-4 max-h-[90dvh] overflow-y-auto mm-scrollbar"
          >
            <div className="text-center">
              <h3 id="online-name-modal-title" className="text-lg font-bold text-white">
                {nameModalMode === 'join' ? 'Enter Your Name to Join' : 'Enter Your Display Name'}
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                {nameModalMode === 'join'
                  ? `Joining room ${normalizeRoomCode(joinCode)} — pick a unique name so both players are easy to tell apart.`
                  : 'Choose the name your opponent will see during the match.'}
              </p>
            </div>

            <div>
              <label
                htmlFor="online-name-modal-input"
                className="block text-[11px] font-semibold text-slate-300 mb-1"
              >
                Your Name
              </label>
              <input
                id="online-name-modal-input"
                type="text"
                autoFocus
                maxLength={20}
                value={modalNameDraft}
                onChange={(e) => {
                  setModalNameDraft(e.target.value);
                  if (modalNameError) setModalNameError(null);
                }}
                placeholder="e.g. Alex, Priya, Sam"
                className="w-full min-w-0 h-11 px-3.5 rounded-xl bg-[#0D1230] border border-cyan-400/45 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-300"
              />
              {modalNameError && (
                <p className="mt-1.5 text-xs text-rose-300 leading-snug">{modalNameError}</p>
              )}
            </div>

            <div>
              <p className="text-[11px] font-semibold text-slate-300 mb-1.5">Pick Your Avatar</p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {TWO_PLAYER_AVATARS.map((av) => {
                  const selected = playerAvatar === av.src;
                  return (
                    <button
                      key={`modal-${av.id}`}
                      type="button"
                      title={av.label}
                      onClick={() => {
                        setPlayerAvatar(av.src);
                        saveOnlineAvatar(av.src);
                      }}
                      className={`w-10 h-10 rounded-full overflow-hidden border-2 cursor-pointer transition-transform shrink-0 ${
                        selected
                          ? 'border-cyan-300 scale-110 shadow-[0_0_12px_rgba(34,211,238,0.55)]'
                          : 'border-indigo-400/30 opacity-75 hover:opacity-100'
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

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={creating || joining}
                onClick={() => {
                  setNameModalMode(null);
                  setModalNameError(null);
                }}
                className="flex-1 h-11 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || joining}
                className="flex-1 h-11 rounded-xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {creating || joining ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : nameModalMode === 'join' ? (
                  'Join Match'
                ) : (
                  'Create Room'
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
