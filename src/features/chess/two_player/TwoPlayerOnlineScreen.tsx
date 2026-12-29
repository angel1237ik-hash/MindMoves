import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  ChevronLeft,
  Settings,
  Undo2,
  Flag,
  Handshake,
  FlipVertical2,
  ChevronDown,
  ChevronUp,
  Trophy,
  Loader2,
  X,
  Clock,
  Eye,
  Copy,
  Check,
  Wifi,
  WifiOff,
  RotateCcw,
  RotateCw,
  Box,
  Crosshair,
  Wind,
  Share2,
  AlertTriangle,
  Users,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { WoodenChessboard } from './WoodenChessboard';
import { Wooden3DChessboard } from './Wooden3DChessboard';
import { WoodenChessPiece } from './WoodenChessPiece';
import { WaitingChessDiorama3D } from './WaitingChessDiorama3D';
import {
  MatchReviewTransport,
  PostGameAccuracyCard,
  PostGameActionRow,
  buildMatchPgn,
  computePlayerQualitySummary,
  isMoveAnalyzed,
} from './MatchReviewBar';
import { EvaluationBadge } from '@/src/features/chess/evaluation/EvaluationBadge';
import { ConfirmDialog } from '@/src/components/dialogs/ConfirmDialog';
import {
  buildNeutralLiveMoveExplanation,
  evaluatePlayedMoveWithStockfish,
  formatEvalDisplay,
  generateProgressiveHintsWithStockfish,
} from '@/src/services/chess_engine/engine';
import { stockfishService } from '@/src/services/chess_engine/stockfishService';
import { soundFx } from '@/src/services/audio/soundFx';
import { useAppStore } from '@/src/store/useAppStore';
import { useOnlineStatus } from '@/src/hooks/usePWAInstall';
import {
  ensureOnlineAuthUser,
  subscribeToAuth,
} from '@/src/services/firebase/authService';
import {
  acceptOnlineDraw,
  cancelWaitingRoom,
  claimOnlineAbandonment,
  claimOnlineTimeout,
  clearLastOnlineRoomCode,
  declineOnlineDraw,
  joinOnlineRoom,
  offerOnlineDraw,
  resignOnlineMatch,
  submitOnlineMove,
  subscribeToOnlineMoves,
  subscribeToOnlineRoom,
  subscribeToRoomPresence,
  writeRoomPresence,
} from '@/src/services/firebase/onlineChessService';
import {
  HEARTBEAT_INTERVAL_MS,
  RECONNECT_GRACE_SECONDS,
  STALE_PRESENCE_MS,
  STARTING_FEN,
  AbandonmentSyncError,
  formatOnlineError,
  getPlayerSeat,
  getSavedOnlineAvatar,
  getSavedOnlinePlayerName,
  isPlaceholderPlayerName,
  isValidOnlineRoomCode,
  normalizeRoomCode,
  saveOnlineAvatar,
  saveOnlinePlayerName,
  type ChessMoveDoc,
  type ChessRoomDoc,
  type RoomPresenceDoc,
} from '@/src/services/firebase/onlineChessTypes';
import type { EvaluatedMove, HintLevels } from '@/src/types';
import {
  TWO_PLAYER_AVATARS,
  computeCapturedPieces,
  formatChessClock,
  formatDuration,
  getTimeControl,
} from './types';

export const TwoPlayerOnlineScreen: React.FC = () => {
  const navigate = useNavigate();
  const { roomCode: rawCode } = useParams<{ roomCode: string }>();
  const roomCode = useMemo(() => normalizeRoomCode(rawCode ?? ''), [rawCode]);
  const isNetworkOnline = useOnlineStatus();
  const prefs = useAppStore((s) => s.preferences);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);

  // Auth & room sync state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [room, setRoom] = useState<ChessRoomDoc | null>(null);
  const [roomLoading, setRoomLoading] = useState(true);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [rawMoves, setRawMoves] = useState<ChessMoveDoc[]>([]);
  const [presenceMap, setPresenceMap] = useState<Map<string, RoomPresenceDoc>>(new Map());
  const [integrityWarning, setIntegrityWarning] = useState<string | null>(null);

  // Estimated server clock offset (serverTime - localDateNow)
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const serverOffsetRef = useRef<number>(0);

  // Live rendered state
  const [tickNowMs, setTickNowMs] = useState(() => Date.now());
  const [flipped, setFlipped] = useState(false);
  const initialFlipAppliedRef = useRef(false);
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [movePending, setMovePending] = useState(false);
  const [joiningSeat, setJoiningSeat] = useState(false);
  const profile = useAppStore((s) => s.profile);
  const [joinName, setJoinName] = useState(() => getSavedOnlinePlayerName());
  const [joinAvatar, setJoinAvatar] = useState(() =>
    getSavedOnlineAvatar(profile.avatar || TWO_PLAYER_AVATARS[1].src)
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const pendingCalibrationRef = useRef<{
    sentMs: number;
    prevServerMillis: number | null;
    ready: boolean;
  } | null>(null);
  const lastMyLastSeenMillisRef = useRef<number | null>(null);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  // Floating 3D camera settings (strictly local visual state)
  const [cameraYaw, setCameraYaw] = useState(0);
  const [perspectiveMode, setPerspectiveMode] = useState<'flat' | 'arena' | 'dramatic'>('arena');
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const perspectiveTilt =
    perspectiveMode === 'flat' ? 0 : perspectiveMode === 'dramatic' ? 36 : 22;

  // Capture ghost animation
  const [lastCapture, setLastCapture] = useState<{
    square: string;
    type: PieceSymbol;
    color: 'w' | 'b';
    key: number;
  } | null>(null);
  const captureSeqRef = useRef(0);
  const prevPlyRef = useRef<number>(-1);
  const soundPlayedForPlyRef = useRef<number>(-1);

  // Instant optimistic move state so the player sees pieces slide immediately while Firestore commits
  const [optimisticMove, setOptimisticMove] = useState<{
    ply: number;
    basePly: number;
    fenAfter: string;
    from: Square;
    to: Square;
    san: string;
    turnAfter: 'w' | 'b';
  } | null>(null);

  // Post-game-only Stockfish move analysis (never populated during live play)
  const [evaluatedMap, setEvaluatedMap] = useState<Map<number, EvaluatedMove>>(new Map());
  const [commentaryExpanded, setCommentaryExpanded] = useState(true);
  const moveTableScrollRef = useRef<HTMLDivElement | null>(null);
  const commentaryListScrollRef = useRef<HTMLDivElement | null>(null);

  // Post-game-only progressive 3-level review hints (strictly locked until match finishes)
  const [reviewHintData, setReviewHintData] = useState<HintLevels | null>(null);
  const [reviewHintLevel, setReviewHintLevel] = useState<1 | 2 | 3>(1);
  const [reviewHintLoading, setReviewHintLoading] = useState(false);
  const [reviewHintFen, setReviewHintFen] = useState<string | null>(null);
  const [reviewHintError, setReviewHintError] = useState<string | null>(null);
  const autoAnalyzedPliesRef = useRef<Set<number>>(new Set());

  // Dialogs, end-game overlay & post-game review
  const [confirmResign, setConfirmResign] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [endOverlayOpen, setEndOverlayOpen] = useState(false);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [showBestMoveArrow, setShowBestMoveArrow] = useState(false);
  const [analyzingAll, setAnalyzingAll] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [copiedReviewKind, setCopiedReviewKind] = useState<'pgn' | 'fen' | null>(null);
  const prevStatusRef = useRef<string | null>(null);
  const timeoutClaimInFlightRef = useRef(false);
  const timeoutRecalibratedForTurnRef = useRef<string | null>(null);
  const [timeoutBannerVisible, setTimeoutBannerVisible] = useState(false);

  const sessionIdRef = useRef(0);
  const abortControllersRef = useRef<Set<AbortController>>(new Set());

  const cancelPendingEngineWork = useCallback(() => {
    sessionIdRef.current += 1;
    for (const c of abortControllersRef.current) {
      c.abort();
    }
    abortControllersRef.current.clear();
    stockfishService.stop();
  }, []);

  // Defer Stockfish WASM initialization until post-game review so live online gameplay stays fast
  useEffect(() => {
    if (room?.status !== 'finished') return;
    stockfishService
      .init()
      .then(() => stockfishService.newGame().catch(() => {}))
      .catch(() => {});
  }, [room?.status]);

  useEffect(() => {
    return () => {
      cancelPendingEngineWork();
    };
  }, [cancelPendingEngineWork]);

  // 1. Ensure authenticated Firebase user (never touches offline routes!)
  useEffect(() => {
    let active = true;
    const unsub = subscribeToAuth((u) => {
      if (!active) return;
      if (u) {
        setAuthUser(u);
        setAuthReady(true);
      } else {
        setAuthUser(null);
        setAuthReady(true);
      }
    });

    ensureOnlineAuthUser()
      .then((u) => {
        if (!active) return;
        setAuthUser(u);
        setAuthReady(true);
      })
      .catch(() => {
        if (!active) return;
        setAuthReady(true);
      });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Reset post-game review & analysis state when navigating between rooms
  useEffect(() => {
    cancelPendingEngineWork();
    setEvaluatedMap(new Map());
    autoAnalyzedPliesRef.current = new Set();
    setReviewPly(null);
    setIsAutoPlaying(false);
    setShowBestMoveArrow(false);
    setAnalyzingAll(false);
    setAnalyzeProgress(null);
    setReviewHintData(null);
    setReviewHintFen(null);
    setReviewHintLevel(1);
    setReviewHintError(null);
    setReviewHintLoading(false);
    setEndOverlayOpen(false);
    setOptimisticMove(null);
    soundPlayedForPlyRef.current = -1;
    prevStatusRef.current = null;
    pendingCalibrationRef.current = null;
    lastMyLastSeenMillisRef.current = null;
    serverOffsetRef.current = 0;
    setServerOffsetMs(0);
    timeoutClaimInFlightRef.current = false;
    timeoutRecalibratedForTurnRef.current = null;
    setTimeoutBannerVisible(false);
  }, [cancelPendingEngineWork, roomCode]);

  // 2. Subscribe to authoritative room doc
  useEffect(() => {
    if (!authReady) return;
    if (!isValidOnlineRoomCode(roomCode)) {
      setRoomLoading(false);
      setRoomError('Invalid invitation code.');
      return;
    }
    if (!authUser) {
      setRoomLoading(false);
      setRoomError('Please sign in from the Online Multiplayer lobby to enter this room.');
      return;
    }

    const unsub = subscribeToOnlineRoom(
      roomCode,
      (data, cached, hasPendingWrites) => {
        setFromCache(cached);
        setRoomLoading(false);
        if (!data) {
          setRoom(null);
          setRoomError('This online room was not found or has expired.');
          return;
        }
        setRoom(data);
        setRoomError(null);
      },
      (err) => {
        setRoomLoading(false);
        setRoomError(formatOnlineError(err, 'Unable to access this private room.', 'room'));
      }
    );

    return unsub;
  }, [authReady, authUser, roomCode]);

  const mySeat = useMemo(
    () => (room && authUser ? getPlayerSeat(room, authUser.uid) : null),
    [authUser, room]
  );

  // Auto-orient board once so Black sees from Black's perspective, White from White's
  useEffect(() => {
    if (mySeat && !initialFlipAppliedRef.current) {
      initialFlipAppliedRef.current = true;
      setFlipped(mySeat === 'b');
    }
  }, [mySeat]);

  // 3. Subscribe to immutable move history & presence heartbeats once seated
  useEffect(() => {
    if (!room || !authUser || !mySeat) return;

    const unsubMoves = subscribeToOnlineMoves(
      roomCode,
      (moves) => {
        setRawMoves(moves);
      },
      () => {
        // Handled softly while reconnecting
      }
    );

    const unsubPresence = subscribeToRoomPresence(
      roomCode,
      (map, hasPendingWrites) => {
        setPresenceMap(map);
        const mine = map.get(authUser.uid);
        const mineMillis = mine?.lastSeen?.toMillis?.() ?? null;
        const pending = pendingCalibrationRef.current;
        if (pending && hasPendingWrites) {
          pending.ready = true;
        }
        if (
          pending &&
          pending.ready &&
          !hasPendingWrites &&
          mineMillis !== null &&
          mineMillis !== pending.prevServerMillis
        ) {
          const nowMs = Date.now();
          // Only calibrate clock offset once our own serverTimestamp presence write actually committed
          if (nowMs - pending.sentMs >= 0 && nowMs - pending.sentMs < 20_000) {
            const midpointMs = Math.round((pending.sentMs + nowMs) / 2);
            const offset = mineMillis - midpointMs;
            if (Math.abs(offset) < 24 * 60 * 60 * 1000) {
              serverOffsetRef.current = offset;
              setServerOffsetMs(offset);
            }
          }
          pendingCalibrationRef.current = null;
        }
        if (!hasPendingWrites && mineMillis !== null) {
          lastMyLastSeenMillisRef.current = mineMillis;
        }
      },
      () => {
        // Best-effort presence listener
      }
    );

    return () => {
      unsubMoves();
      unsubPresence();
    };
  }, [authUser, mySeat, room?.roomCode, roomCode]);

  // 4. Maintain our own lightweight presence heartbeat (20s interval + online/offline/visibility)
  useEffect(() => {
    if (!authUser || !mySeat || !room || room.status === 'finished' || room.status === 'abandoned') {
      return;
    }

    const sendOnline = () => {
      if (navigator.onLine) {
        const cal = {
          sentMs: Date.now(),
          prevServerMillis: lastMyLastSeenMillisRef.current,
          ready: false,
        };
        pendingCalibrationRef.current = cal;
        writeRoomPresence(roomCode, authUser.uid, mySeat, true).then((ok) => {
          if (ok && pendingCalibrationRef.current === cal) {
            cal.ready = true;
          }
        });
      }
    };
    const sendOffline = () => {
      writeRoomPresence(roomCode, authUser.uid, mySeat, false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') sendOnline();
    };

    sendOnline();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        sendOnline();
      }
    }, HEARTBEAT_INTERVAL_MS);

    window.addEventListener('online', sendOnline);
    window.addEventListener('focus', sendOnline);
    window.addEventListener('offline', sendOffline);
    window.addEventListener('pagehide', sendOffline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', sendOnline);
      window.removeEventListener('focus', sendOnline);
      window.removeEventListener('offline', sendOffline);
      window.removeEventListener('pagehide', sendOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [authUser, mySeat, room?.status, roomCode]);

  // 5. Re-verify move legality locally via chess.js whenever synced moves arrive
  useEffect(() => {
    if (rawMoves.length === 0) {
      setIntegrityWarning(null);
      return;
    }
    try {
      const verifier = new Chess(STARTING_FEN);
      for (let i = 0; i < rawMoves.length; i++) {
        const m = rawMoves[i];
        const moveObj = verifier.move({
          from: m.from as Square,
          to: m.to as Square,
          promotion: (m.promotion || undefined) as PieceSymbol | undefined,
        });
        if (!moveObj) {
          setIntegrityWarning(
            `Move ${m.moveNumber} (${m.san}) could not be verified against chess rules.`
          );
          return;
        }
      }
      setIntegrityWarning(null);
    } catch {
      setIntegrityWarning('Position history could not be verified.');
    }
  }, [rawMoves]);

  // 6. Trigger sound effects, capture ghost, hint reset, and end-game modal on transitions
  useEffect(() => {
    if (!room) return;

    if (prevPlyRef.current !== -1 && room.ply > prevPlyRef.current) {
      const latestMove = rawMoves.find((m) => m.ply === room.ply);
      const alreadyPlayedLocally = soundPlayedForPlyRef.current === room.ply;
      if (latestMove) {
        if (latestMove.captured) {
          const capColor: 'w' | 'b' = latestMove.color === 'w' ? 'b' : 'w';
          captureSeqRef.current += 1;
          setLastCapture({
            square: latestMove.to,
            type: latestMove.captured as PieceSymbol,
            color: capColor,
            key: captureSeqRef.current,
          });
        }
        if (!alreadyPlayedLocally) {
          if (room.isCheckmate || room.isCheck) {
            soundFx.check(prefs.soundEnabled);
          } else if (latestMove.captured) {
            soundFx.capture(prefs.soundEnabled);
          } else {
            soundFx.move(prefs.soundEnabled);
          }
          soundPlayedForPlyRef.current = room.ply;
        }
      }
      // Clear pending move lock and optimistic overlay once authoritative state catches up
      setMovePending(false);
      setOptimisticMove((prev) => (prev && room.ply >= prev.ply ? null : prev));
    }
    prevPlyRef.current = room.ply;

    if (prevStatusRef.current !== 'finished' && room.status === 'finished') {
      setEndOverlayOpen(true);
      clearLastOnlineRoomCode();
      if (room.winner === 'draw') {
        soundFx.capture(prefs.soundEnabled);
      } else {
        soundFx.victory(prefs.soundEnabled);
      }
    }
    prevStatusRef.current = room.status;
  }, [prefs.soundEnabled, rawMoves, room]);

  // 7. Smooth local clock ticking derived strictly from server-anchored turnStartedAt
  useEffect(() => {
    if (!room || room.status !== 'active') return;
    const id = window.setInterval(() => {
      setTickNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [room?.status]);

  const timeControl = useMemo(
    () => getTimeControl(room?.timeControlId ?? '10+0'),
    [room?.timeControlId]
  );
  const isUnlimited = !room || room.baseSeconds === 0;

  const liveClocks = useMemo(() => {
    if (!room) return { whiteSeconds: 0, blackSeconds: 0, whiteMs: 0, blackMs: 0 };
    if (room.baseSeconds === 0) {
      return { whiteSeconds: 0, blackSeconds: 0, whiteMs: 0, blackMs: 0 };
    }
    if (room.status !== 'active') {
      return {
        whiteSeconds: Math.ceil(room.whiteMs / 1000),
        blackSeconds: Math.ceil(room.blackMs / 1000),
        whiteMs: room.whiteMs,
        blackMs: room.blackMs,
      };
    }

    const estimatedServerNow = tickNowMs + serverOffsetMs;
    const startedMs = room.turnStartedAt?.toMillis?.() ?? estimatedServerNow;
    const elapsedMs = Math.max(0, estimatedServerNow - startedMs);

    const wMs = room.turn === 'w' ? Math.max(0, room.whiteMs - elapsedMs) : room.whiteMs;
    const bMs = room.turn === 'b' ? Math.max(0, room.blackMs - elapsedMs) : room.blackMs;

    return {
      whiteMs: wMs,
      blackMs: bMs,
      whiteSeconds: Math.ceil(wMs / 1000),
      blackSeconds: Math.ceil(bMs / 1000),
    };
  }, [room, serverOffsetMs, tickNowMs]);

  const isTurnClockExpired = Boolean(
    room &&
      room.status === 'active' &&
      !isUnlimited &&
      ((room.turn === 'w' && liveClocks.whiteMs <= 0) ||
        (room.turn === 'b' && liveClocks.blackMs <= 0))
  );

  // Trigger authoritative server-verified timeout claim when active clock hits 0,
  // retrying on an interval until the server clock confirms expiry or ends the match.
  useEffect(() => {
    if (!room || !authUser || !mySeat || room.status !== 'active' || isUnlimited) {
      setTimeoutBannerVisible(false);
      return;
    }
    if (!isNetworkOnline || !isTurnClockExpired) {
      setTimeoutBannerVisible(false);
      return;
    }

    let cancelled = false;
    const turnKey = `${roomCode}:${room.ply}:${room.turn}`;

    const attemptTimeoutClaim = async (forceRecalibrate = false) => {
      if (cancelled || timeoutClaimInFlightRef.current) return;
      timeoutClaimInFlightRef.current = true;
      const shouldRecalibrate =
        forceRecalibrate || timeoutRecalibratedForTurnRef.current !== turnKey;
      try {
        const res = await claimOnlineTimeout(roomCode, authUser.uid, shouldRecalibrate);
        if (cancelled) return;
        if (res.status === 'rejected') {
          if (shouldRecalibrate) {
            timeoutRecalibratedForTurnRef.current = turnKey;
          }
          if (typeof res.correctedOffsetMs === 'number') {
            serverOffsetRef.current = res.correctedOffsetMs;
            setServerOffsetMs(res.correctedOffsetMs);
            setTickNowMs(Date.now());
          }
        }
      } finally {
        timeoutClaimInFlightRef.current = false;
      }
    };

    void attemptTimeoutClaim(false);
    const retryId = window.setInterval(() => {
      void attemptTimeoutClaim(false);
    }, 2500);
    const bannerTimerId = window.setTimeout(() => {
      if (!cancelled) {
        setTimeoutBannerVisible(true);
      }
    }, 1800);

    return () => {
      cancelled = true;
      window.clearInterval(retryId);
      window.clearTimeout(bannerTimerId);
      setTimeoutBannerVisible(false);
    };
  }, [
    authUser,
    isNetworkOnline,
    isTurnClockExpired,
    isUnlimited,
    mySeat,
    room?.ply,
    room?.status,
    room?.turn,
    roomCode,
  ]);

  // 8. Opponent presence & reconnection grace countdown
  const opponentUid = useMemo(() => {
    if (!room || !mySeat) return '';
    return mySeat === 'w' ? room.blackUid : room.whiteUid;
  }, [mySeat, room]);

  const opponentPresenceInfo = useMemo(() => {
    if (!room || !opponentUid || room.status !== 'active') {
      return { connected: true, disconnectedSeconds: 0, canClaimAbandonment: false };
    }
    const p = presenceMap.get(opponentUid);
    const estimatedServerNow = tickNowMs + serverOffsetMs;
    const lastSeenMs = p?.lastSeen?.toMillis?.() ?? room.turnStartedAt?.toMillis?.() ?? estimatedServerNow;
    const ageMs = Math.max(0, estimatedServerNow - lastSeenMs);
    const connected = p ? p.online && ageMs < STALE_PRESENCE_MS : ageMs < STALE_PRESENCE_MS;
    const disconnectedSeconds = Math.floor(ageMs / 1000);
    return {
      connected,
      disconnectedSeconds,
      canClaimAbandonment: !connected && disconnectedSeconds >= RECONNECT_GRACE_SECONDS,
    };
  }, [opponentUid, presenceMap, room, serverOffsetMs, tickNowMs]);

  const isFinished = room?.status === 'finished';

  // Build unified display history: strictly neutral notation while live, Stockfish review once finished
  const history: EvaluatedMove[] = useMemo(() => {
    return rawMoves.map((m) => {
      if (isFinished) {
        const enriched = evaluatedMap.get(m.ply);
        if (enriched) return enriched;
      }
      return {
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        playerName: m.playerName,
        san: m.san,
        from: m.from,
        to: m.to,
        fenBefore: m.fenBefore,
        fenAfter: m.fenAfter,
        evalBeforeCp: 0,
        evalAfterCp: 0,
        cpLoss: 0,
        quality: 'GOOD',
        explanation: buildNeutralLiveMoveExplanation(
          m.fenBefore,
          m.from,
          m.to,
          m.promotion
        ),
      };
    });
  }, [evaluatedMap, isFinished, rawMoves]);

  // Auto-scroll move table & commentary feed
  useEffect(() => {
    if (reviewPly !== null || history.length === 0) return;
    if (moveTableScrollRef.current) {
      moveTableScrollRef.current.scrollTop = moveTableScrollRef.current.scrollHeight;
    }
    if (commentaryListScrollRef.current) {
      commentaryListScrollRef.current.scrollTop = commentaryListScrollRef.current.scrollHeight;
    }
  }, [history.length, reviewPly]);

  // Stop auto-replay cleanly on unmount or when reaching final ply
  useEffect(() => {
    if (!isAutoPlaying || !isFinished) return;
    const id = window.setInterval(() => {
      setShowBestMoveArrow(false);
      setReviewPly((prev) => {
        const curr = prev === null ? history.length : prev;
        if (curr >= history.length) {
          setIsAutoPlaying(false);
          return history.length;
        }
        const next = curr + 1;
        if (next >= history.length) {
          setIsAutoPlaying(false);
        }
        return next;
      });
    }, 1150);
    return () => window.clearInterval(id);
  }, [history.length, isAutoPlaying, isFinished]);

  // Keyboard navigation when reviewing a finished match
  useEffect(() => {
    if (!isFinished || endOverlayOpen || confirmResign) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const curr = reviewPly === null ? history.length : reviewPly;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setShowBestMoveArrow(false);
        setReviewPly(Math.max(0, curr - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setShowBestMoveArrow(false);
        setReviewPly(Math.min(history.length, curr + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setShowBestMoveArrow(false);
        setReviewPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setShowBestMoveArrow(false);
        setReviewPly(history.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmResign, endOverlayOpen, history.length, isFinished, reviewPly]);

  const effectiveReviewPly = isFinished
    ? reviewPly === null
      ? history.length
      : reviewPly
    : reviewPly;

  const activeMoveEntry = useMemo(() => {
    if (effectiveReviewPly === 0) return null;
    if (effectiveReviewPly !== null) {
      return history.find((m) => m.ply === effectiveReviewPly) ?? null;
    }
    return history.length > 0 ? history[history.length - 1] : null;
  }, [effectiveReviewPly, history]);

  const showingBestArrowForMove = Boolean(
    isFinished &&
      showBestMoveArrow &&
      activeMoveEntry &&
      activeMoveEntry.bestMoveFrom &&
      activeMoveEntry.bestMoveTo &&
      (activeMoveEntry.bestMoveFrom !== activeMoveEntry.from ||
        activeMoveEntry.bestMoveTo !== activeMoveEntry.to) &&
      activeMoveEntry.quality !== 'BOOK' &&
      activeMoveEntry.quality !== 'BEST'
  );

  const showingHintBeforePosition = Boolean(
    isFinished &&
      reviewHintData &&
      reviewHintLevel >= 2 &&
      activeMoveEntry &&
      reviewHintFen === activeMoveEntry.fenBefore
  );

  const activeOptimisticMove =
    !isFinished &&
    reviewPly === null &&
    optimisticMove &&
    room &&
    room.ply === optimisticMove.basePly
      ? optimisticMove
      : null;

  const displayedFen = useMemo(() => {
    if ((showingBestArrowForMove || showingHintBeforePosition) && activeMoveEntry) {
      return activeMoveEntry.fenBefore;
    }
    if (effectiveReviewPly === 0) {
      return STARTING_FEN;
    }
    if (effectiveReviewPly !== null) {
      const found = history.find((m) => m.ply === effectiveReviewPly);
      if (found) return found.fenAfter;
    }
    if (activeOptimisticMove) {
      return activeOptimisticMove.fenAfter;
    }
    return room?.fen ?? STARTING_FEN;
  }, [
    activeMoveEntry,
    activeOptimisticMove,
    effectiveReviewPly,
    history,
    room?.fen,
    showingBestArrowForMove,
    showingHintBeforePosition,
  ]);

  const displayedLastMove = useMemo(() => {
    if (showingBestArrowForMove || showingHintBeforePosition || effectiveReviewPly === 0) {
      return null;
    }
    if (activeOptimisticMove && effectiveReviewPly === null) {
      return { from: activeOptimisticMove.from, to: activeOptimisticMove.to };
    }
    if (activeMoveEntry) return { from: activeMoveEntry.from, to: activeMoveEntry.to };
    if (room?.lastMoveFrom && room?.lastMoveTo) {
      return { from: room.lastMoveFrom, to: room.lastMoveTo };
    }
    return null;
  }, [
    activeMoveEntry,
    activeOptimisticMove,
    effectiveReviewPly,
    room?.lastMoveFrom,
    room?.lastMoveTo,
    showingBestArrowForMove,
    showingHintBeforePosition,
  ]);

  const capturedSummary = useMemo(
    () => computeCapturedPieces(displayedFen),
    [displayedFen]
  );

  const moveRows = useMemo(() => {
    const rows: Array<{
      moveNumber: number;
      white?: EvaluatedMove;
      black?: EvaluatedMove;
    }> = [];
    for (const m of history) {
      const existing = rows[rows.length - 1];
      if (!existing || existing.moveNumber !== m.moveNumber) {
        rows.push({
          moveNumber: m.moveNumber,
          white: m.color === 'w' ? m : undefined,
          black: m.color === 'b' ? m : undefined,
        });
      } else if (m.color === 'w') {
        existing.white = m;
      } else {
        existing.black = m;
      }
    }
    return rows;
  }, [history]);

  // Post-game-only arrow on board (never shown during active multiplayer play)
  const boardHintArrow = useMemo(() => {
    if (!isFinished) return null;
    if (
      showingBestArrowForMove &&
      activeMoveEntry?.bestMoveFrom &&
      activeMoveEntry?.bestMoveTo
    ) {
      return {
        from: activeMoveEntry.bestMoveFrom,
        to: activeMoveEntry.bestMoveTo,
      };
    }
    if (
      reviewHintData &&
      reviewHintLevel >= 2 &&
      (showingHintBeforePosition || reviewHintFen === displayedFen)
    ) {
      return { from: reviewHintData.bestMoveFrom, to: reviewHintData.bestMoveTo };
    }
    return null;
  }, [
    activeMoveEntry,
    displayedFen,
    isFinished,
    reviewHintData,
    reviewHintFen,
    reviewHintLevel,
    showingBestArrowForMove,
    showingHintBeforePosition,
  ]);

  const elapsedSeconds = useMemo(() => {
    if (!room?.createdAt) return 0;
    const endMs =
      room.status === 'finished' || room.status === 'abandoned'
        ? room.updatedAt?.toMillis?.() ?? tickNowMs
        : tickNowMs + serverOffsetMs;
    return Math.max(0, Math.floor((endMs - room.createdAt.toMillis()) / 1000));
  }, [room?.createdAt, room?.status, room?.updatedAt, serverOffsetMs, tickNowMs]);

  const clearReviewHint = useCallback(() => {
    setReviewHintData(null);
    setReviewHintFen(null);
    setReviewHintLevel(1);
    setReviewHintError(null);
    setReviewHintLoading(false);
  }, []);

  // Execute an atomic online move transaction
  const handleMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      if (!room || !authUser || !mySeat) return false;
      if (!isNetworkOnline) {
        setActionError('Connection lost — wait to reconnect before moving.');
        return false;
      }
      if (room.status !== 'active' || reviewPly !== null || movePending) return false;
      if (room.turn !== mySeat) {
        setActionError("It's your opponent's turn.");
        return false;
      }

      // Fast local check before firing optimistic visual update + atomic Firestore transaction
      const probe = new Chess(room.fen);
      let played;
      try {
        played = probe.move({ from, to, promotion: promotion ?? 'q' });
        if (!played) return false;
      } catch {
        return false;
      }

      const nextPly = room.ply + 1;
      setActionError(null);
      setMovePending(true);
      clearReviewHint();

      // Update board and sound immediately — zero perceived network lag for the moving player
      setOptimisticMove({
        ply: nextPly,
        basePly: room.ply,
        fenAfter: probe.fen(),
        from,
        to,
        san: played.san,
        turnAfter: probe.turn(),
      });
      soundPlayedForPlyRef.current = nextPly;
      if (probe.isCheckmate() || probe.isCheck()) {
        soundFx.check(prefs.soundEnabled);
      } else if (played.captured) {
        soundFx.capture(prefs.soundEnabled);
      } else {
        soundFx.move(prefs.soundEnabled);
      }

      submitOnlineMove({
        roomCode,
        uid: authUser.uid,
        from,
        to,
        promotion,
        expectedPly: room.ply,
        serverOffsetMs: serverOffsetRef.current,
      })
        .catch((err) => {
          // Cleanly roll back optimistic board state if server rejects or network fails
          setOptimisticMove(null);
          soundPlayedForPlyRef.current = -1;
          setActionError(formatOnlineError(err, 'Move could not be saved. Try again.', 'move'));
        })
        .finally(() => {
          setMovePending(false);
        });

      return true;
    },
    [authUser, clearReviewHint, isNetworkOnline, movePending, mySeat, prefs.soundEnabled, reviewPly, room, roomCode]
  );

  // Post-game progressive Stockfish hint for the inspected review position (strictly locked until finished)
  const handleRequestReviewHint = useCallback(async () => {
    if (!room || !isFinished) return;

    const targetFen = activeMoveEntry ? activeMoveEntry.fenBefore : displayedFen;
    const targetPly = activeMoveEntry ? Math.max(0, activeMoveEntry.ply - 1) : 0;

    if (reviewHintData && reviewHintFen === targetFen) {
      setReviewHintLevel((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : 3));
      return;
    }

    setShowBestMoveArrow(false);
    setReviewHintLevel(1);
    setReviewHintError(null);
    setReviewHintLoading(true);
    const sessionAtReq = sessionIdRef.current;
    const controller = new AbortController();
    abortControllersRef.current.add(controller);

    try {
      const res = await generateProgressiveHintsWithStockfish(
        targetFen,
        targetPly,
        controller.signal
      );
      abortControllersRef.current.delete(controller);
      if (sessionIdRef.current !== sessionAtReq) return;
      if (!res) {
        setReviewHintError('No legal moves available from this position.');
      } else {
        setReviewHintData(res);
        setReviewHintFen(targetFen);
      }
    } catch {
      abortControllersRef.current.delete(controller);
      if (sessionIdRef.current !== sessionAtReq) return;
      setReviewHintError('Hint engine is busy — try again in a moment.');
    } finally {
      if (sessionIdRef.current === sessionAtReq) {
        setReviewHintLoading(false);
      }
    }
  }, [
    activeMoveEntry,
    displayedFen,
    isFinished,
    reviewHintData,
    reviewHintFen,
    room,
  ]);

  const handleCopy = async (type: 'code' | 'link') => {
    const shareOrigin = /^ais-dev-/i.test(window.location.hostname)
      ? window.location.origin.replace(/^(https?:\/\/)ais-dev-/i, '$1ais-pre-')
      : window.location.origin;
    const inviteUrl = `${shareOrigin}/?room=${encodeURIComponent(roomCode)}`;
    const text = type === 'code' ? roomCode : inviteUrl;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 2000);
    } catch {
      setActionError(`Copy manually: ${text}`);
    }
  };

  const handleAnalyzeAllMoves = useCallback(async () => {
    if (!isFinished || analyzingAll || rawMoves.length === 0) return;
    const missing = rawMoves.filter((m) => !evaluatedMap.has(m.ply));
    if (missing.length === 0) return;

    setAnalyzingAll(true);
    setAnalyzeProgress({ current: 0, total: missing.length });
    const sessionAtStart = sessionIdRef.current;
    const controller = new AbortController();
    abortControllersRef.current.add(controller);

    try {
      for (let i = 0; i < missing.length; i++) {
        if (controller.signal.aborted || sessionIdRef.current !== sessionAtStart) break;
        const m = missing[i];
        setAnalyzeProgress({ current: i + 1, total: missing.length });

        const chess = new Chess(m.fenBefore);
        let moveObj = null;
        try {
          moveObj = chess.move({
            from: m.from as Square,
            to: m.to as Square,
            promotion: (m.promotion || undefined) as PieceSymbol | undefined,
          });
        } catch {
          moveObj = null;
        }
        if (!moveObj) continue;

        const sanHistory = rawMoves.slice(0, m.ply).map((item) => item.san);
        const evaluated = await evaluatePlayedMoveWithStockfish(
          m.fenBefore,
          moveObj,
          sanHistory,
          m.ply,
          m.playerName,
          { signal: controller.signal }
        );
        if (evaluated && sessionIdRef.current === sessionAtStart) {
          setEvaluatedMap((prev) => {
            const next = new Map(prev);
            next.set(m.ply, evaluated);
            return next;
          });
        }
      }
    } catch {
      // Softly conclude batch review if interrupted
    } finally {
      abortControllersRef.current.delete(controller);
      if (sessionIdRef.current === sessionAtStart) {
        setAnalyzingAll(false);
        setAnalyzeProgress(null);
      }
    }
  }, [analyzingAll, evaluatedMap, isFinished, rawMoves]);

  // Automatically trigger Post-Game Stockfish Review once the match finishes
  // (re-checks if the final Firestore move snapshot lands shortly after status === 'finished')
  useEffect(() => {
    if (!isFinished || analyzingAll || rawMoves.length === 0) return;
    const pendingMoves = rawMoves.filter(
      (m) => !evaluatedMap.has(m.ply) && !autoAnalyzedPliesRef.current.has(m.ply)
    );
    if (pendingMoves.length === 0) return;
    for (const m of pendingMoves) {
      autoAnalyzedPliesRef.current.add(m.ply);
    }
    handleAnalyzeAllMoves();
  }, [analyzingAll, evaluatedMap, handleAnalyzeAllMoves, isFinished, rawMoves]);

  // Clear review hint when stepping to another move
  useEffect(() => {
    clearReviewHint();
  }, [clearReviewHint, effectiveReviewPly]);

  const handleCopyReviewText = useCallback(
    async (kind: 'pgn' | 'fen') => {
      const value =
        kind === 'pgn'
          ? buildMatchPgn(history, {
              whiteName: room?.whiteName || 'White',
              blackName: room?.blackName || 'Black',
              eventName: `MindMoves Online Match ${roomCode}`,
              winner: room?.winner,
            })
          : displayedFen;
      try {
        await navigator.clipboard.writeText(value);
        setCopiedReviewKind(kind);
        window.setTimeout(() => setCopiedReviewKind(null), 2000);
      } catch {
        setActionError(`Copy manually: ${value}`);
      }
    },
    [displayedFen, history, room?.blackName, room?.whiteName, room?.winner, roomCode]
  );

  const handleResignConfirm = async () => {
    if (!authUser) return;
    setConfirmResign(false);
    try {
      await resignOnlineMatch(roomCode, authUser.uid);
    } catch (err) {
      setActionError(formatOnlineError(err, 'Could not resign right now.', 'resign'));
    }
  };

  const handleCancelWaitingConfirm = async () => {
    if (!authUser) return;
    setConfirmCancel(false);
    try {
      await cancelWaitingRoom(roomCode, authUser.uid);
      navigate('/chess/two-player');
    } catch (err) {
      setActionError(formatOnlineError(err, 'Could not cancel this room.', 'cancel'));
    }
  };

  const handleDirectJoin = async () => {
    if (!isNetworkOnline) {
      setActionError('Internet connection is required to join this match.');
      return;
    }
    const cleanName = joinName.trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!cleanName || cleanName.length < 2) {
      setActionError('Please enter your name (at least 2 characters) before joining.');
      return;
    }
    if (isPlaceholderPlayerName(cleanName)) {
      setActionError('Please enter a unique display name (not "Player" or "Player123").');
      return;
    }
    const hostName = (room?.whiteUid === '' ? room?.blackName : room?.whiteName ?? '').trim();
    if (hostName && hostName.toLowerCase() === cleanName.toLowerCase()) {
      setActionError(`"${hostName}" is already taken by your opponent. Please pick a different name.`);
      return;
    }
    setActionError(null);
    setJoiningSeat(true);
    try {
      const user = authUser ?? (await ensureOnlineAuthUser());
      setAuthUser(user);
      saveOnlinePlayerName(cleanName);
      saveOnlineAvatar(joinAvatar);
      await joinOnlineRoom({
        uid: user.uid,
        roomCode,
        displayName: cleanName,
        avatar: joinAvatar,
      });
    } catch (err) {
      setActionError(formatOnlineError(err, 'Could not join this match.', 'join'));
    } finally {
      setJoiningSeat(false);
    }
  };

  const handleBlockedTap = useCallback(
    (_sq: Square, reason: 'not-turn' | 'not-your-color' | 'inactive') => {
      if (!room) return;
      if (!mySeat) {
        setActionError('Both seats in this room are already occupied. You are viewing as a spectator.');
        return;
      }
      if (room.status !== 'active') return;
      if (reviewPly !== null) {
        setActionError('Click "Return to Live" above the board to make your move.');
        return;
      }
      if (movePending) {
        setActionError('Saving your previous move — please wait a moment.');
        return;
      }
      if (reason === 'not-your-color') {
        setActionError(
          `You are playing ${mySeat === 'w' ? 'White' : 'Black'}. Tap one of your ${mySeat === 'w' ? 'white' : 'black'} pieces.`
        );
        return;
      }
      if (room.turn !== mySeat) {
        setActionError(`Waiting for ${room.turn === 'w' ? 'White' : 'Black'}'s move.`);
      }
    },
    [movePending, mySeat, reviewPly, room]
  );

  const effectiveTurn = activeOptimisticMove ? activeOptimisticMove.turnAfter : room?.turn;
  const isMyTurn = Boolean(room && mySeat && room.status === 'active' && effectiveTurn === mySeat);
  const connectionLost = !isNetworkOnline || (fromCache && Boolean(room));

  const whiteName = room?.whiteName || 'Waiting…';
  const blackName = room?.blackName || 'Waiting…';
  const whiteAvatar = room?.whiteAvatar || TWO_PLAYER_AVATARS[0].src;
  const blackAvatar = room?.blackAvatar || TWO_PLAYER_AVATARS[1].src;

  const endTitle = useMemo(() => {
    if (!room || room.status !== 'finished') return '';
    if (room.winner === 'draw') return 'Draw';
    const winnerName = room.winner === 'w' ? whiteName : blackName;
    if (mySeat) {
      return room.winner === mySeat ? 'Victory!' : `${winnerName} Wins`;
    }
    return `${winnerName} Wins`;
  }, [blackName, mySeat, room, whiteName]);

  // --- LOADING / ERROR STATES ---
  if (roomLoading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center">
        <Loader2 className="w-8 h-8 text-cyan-300 animate-spin mb-3" />
        <p className="text-sm font-semibold text-white">Connecting to Room {roomCode}…</p>
        <p className="text-xs text-slate-400 mt-1">Syncing private match state securely.</p>
      </div>
    );
  }

  if (roomError || !room) {
    return (
      <div className="px-4 pt-6 max-w-md mx-auto">
        <div className="mm-card rounded-3xl p-5 border border-rose-400/40 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-400/40 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6 text-rose-300" />
          </div>
          <h1 className="text-lg font-bold text-white">Cannot Open Room</h1>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {roomError || 'This room is unavailable or you do not have permission to view it.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('/chess/two-player')}
            className="w-full h-11 rounded-2xl mm-btn-primary text-white text-sm font-bold cursor-pointer"
          >
            Back to Two Player Lobby
          </button>
        </div>
      </div>
    );
  }

  // --- WAITING FOR OPPONENT / DIRECT INVITE JOIN VIEW ---
  if (room.status === 'waiting') {
    const openColor: 'w' | 'b' = room.whiteUid === '' ? 'w' : 'b';
    const openColorLabel = openColor === 'w' ? 'White' : 'Black';

    // Second player landed directly on /chess/two-player/online/:roomCode without claiming the seat yet
    if (!mySeat) {
      const hostName = (openColor === 'w' ? room.blackName : room.whiteName).trim() || 'Your friend';
      const trimmedJoinName = joinName.trim().replace(/\s+/g, ' ');
      const matchesHost = Boolean(
        trimmedJoinName && hostName && trimmedJoinName.toLowerCase() === hostName.toLowerCase()
      );
      return (
        <div className="px-4 pt-4 pb-16 max-w-md mx-auto space-y-4">
          <header className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate('/chess/two-player')}
              aria-label="Back"
              className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="text-center min-w-0 flex-1">
              <h1 className="text-base sm:text-lg font-bold text-white truncate">
                Join Private Match
              </h1>
              <p className="text-[11px] text-cyan-300 font-semibold truncate">
                Room {room.roomCode} · {timeControl.label}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-cyan-300" />
            </div>
          </header>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleDirectJoin();
            }}
            className="mm-card rounded-3xl p-4 sm:p-5 border border-cyan-400/40 space-y-4"
          >
            <p className="text-sm text-slate-200 text-center leading-relaxed">
              <strong className="text-white">{hostName}</strong> invited you to play as{' '}
              <strong className="text-cyan-200">{openColorLabel}</strong>. Enter your name to join
              and start the match.
            </p>
            <div>
              <label
                htmlFor="direct-join-name"
                className="block text-[11px] font-semibold text-slate-300 mb-1"
              >
                Your Display Name
              </label>
              <input
                id="direct-join-name"
                type="text"
                maxLength={20}
                enterKeyHint="go"
                value={joinName}
                onChange={(e) => {
                  setJoinName(e.target.value);
                  if (actionError) setActionError(null);
                }}
                placeholder="Enter your name (e.g. Priya)"
                className="w-full min-w-0 h-11 px-3 rounded-xl bg-[#0D1230] border border-indigo-400/35 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
              />
              {matchesHost && (
                <p className="mt-1.5 text-xs text-amber-300">
                  {hostName} is already using that name — pick a different one.
                </p>
              )}
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-300 mb-1.5">Pick Your Avatar</p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {TWO_PLAYER_AVATARS.map((av) => {
                  const selected = joinAvatar === av.src;
                  return (
                    <button
                      key={`join-${av.id}`}
                      type="button"
                      title={av.label}
                      onClick={() => {
                        setJoinAvatar(av.src);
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
            {actionError && (
              <p className="text-xs text-rose-200 bg-rose-950/50 border border-rose-400/40 rounded-xl px-3 py-2">
                {actionError}
              </p>
            )}
            <button
              type="submit"
              disabled={
                joiningSeat ||
                !isNetworkOnline ||
                trimmedJoinName.length < 2 ||
                isPlaceholderPlayerName(trimmedJoinName) ||
                matchesHost
              }
              className="w-full h-12 rounded-2xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {joiningSeat ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Joining as {openColorLabel}…
                </>
              ) : (
                `Join Match as ${openColorLabel}`
              )}
            </button>
          </form>
        </div>
      );
    }

    const myColorLabel = mySeat === 'w' ? 'White' : 'Black';
    return (
      <div className="px-4 pt-4 pb-12 max-w-md mx-auto space-y-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/chess/two-player')}
            aria-label="Back"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center min-w-0 flex-1">
            <h1 className="text-base sm:text-lg font-bold text-white truncate">
              Private Room Ready
            </h1>
            <p className="text-[11px] text-cyan-300 font-semibold truncate">
              Playing as {myColorLabel} · {timeControl.label}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0">
            <Wifi className="w-4 h-4 text-cyan-300" />
          </div>
        </header>

        <div className="mm-card rounded-3xl p-5 sm:p-6 text-center border border-violet-400/40 shadow-[0_0_32px_rgba(124,58,237,0.22)] space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-xs font-semibold text-cyan-200">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>Waiting for opponent to join…</span>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Share This Invitation Code
            </p>
            <div className="rounded-2xl bg-[#0B0F29] border border-cyan-400/50 py-3.5 px-3">
              <p className="text-2xl sm:text-4xl font-mono font-extrabold tracking-[0.16em] sm:tracking-[0.26em] text-cyan-200 select-all break-all">
                {room.roomCode}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleCopy('code')}
              className="h-11 px-2.5 rounded-xl mm-btn-primary text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedType === 'code' ? (
                <>
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleCopy('link')}
              className="h-11 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-indigo-400/35 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedType === 'link' ? (
                <>
                  <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>Invite Link</span>
                </>
              )}
            </button>
          </div>

          <div className="rounded-2xl bg-[#0D1230] border border-indigo-400/20 p-3 text-xs text-slate-300 leading-relaxed">
            Your match starts automatically when your friend joins with code{' '}
            <strong className="text-white font-mono">{room.roomCode}</strong>.
          </div>
        </div>

        <WaitingChessDiorama3D />

        <button
          type="button"
          onClick={() => setConfirmCancel(true)}
          className="w-full h-11 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-sm font-semibold cursor-pointer"
        >
          Cancel Room
        </button>

        <ConfirmDialog
          open={confirmCancel}
          title="Cancel Private Room?"
          message="This closes the invitation code so nobody else can join."
          confirmLabel="Cancel Room"
          destructive
          onConfirm={handleCancelWaitingConfirm}
          onCancel={() => setConfirmCancel(false)}
        />
      </div>
    );
  }

  if (room.status === 'abandoned') {
    return (
      <div className="px-4 pt-6 max-w-md mx-auto">
        <div className="mm-card rounded-3xl p-5 border border-indigo-400/35 text-center space-y-3">
          <Users className="w-8 h-8 text-slate-300 mx-auto" />
          <h1 className="text-lg font-bold text-white">Room Closed</h1>
          <p className="text-xs text-slate-300">{room.endReason || 'This room is no longer active.'}</p>
          <button
            type="button"
            onClick={() => navigate('/chess/two-player')}
            className="w-full h-11 rounded-2xl mm-btn-primary text-white text-sm font-bold cursor-pointer"
          >
            Back to Two Player Lobby
          </button>
        </div>
      </div>
    );
  }

  // --- PLAYER PANEL RENDERER ---
  const renderPlayerPanel = (color: 'w' | 'b') => {
    const isWhite = color === 'w';
    const name = isWhite ? whiteName : blackName;
    const avatar = isWhite ? whiteAvatar : blackAvatar;
    const seconds = isWhite ? liveClocks.whiteSeconds : liveClocks.blackSeconds;
    const isActive = room.status === 'active' && reviewPly === null && room.turn === color;
    const isMe = mySeat === color;
    const isOppOnline = isMe ? !connectionLost : opponentPresenceInfo.connected;
    const lowTime = !isUnlimited && seconds <= 30 && seconds > 0;
    const expired = !isUnlimited && seconds === 0;
    const capturedList = isWhite
      ? capturedSummary.capturedByWhite
      : capturedSummary.capturedByBlack;
    const adv = isWhite
      ? Math.max(0, capturedSummary.materialDelta)
      : Math.max(0, -capturedSummary.materialDelta);

    return (
      <div
        className={`rounded-2xl px-3 py-2.5 border transition-all ${
          isActive
            ? 'bg-[#171B46] border-cyan-400/70 shadow-[0_0_20px_rgba(34,211,238,0.22)]'
            : 'bg-[#111536]/90 border-indigo-400/20'
        }`}
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="relative shrink-0">
              <img
                src={avatar}
                alt={name}
                className={`w-10 h-10 rounded-full object-cover object-top border-2 ${
                  isActive ? 'border-cyan-300' : 'border-indigo-400/35'
                }`}
              />
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#111536] ${
                  isWhite ? 'bg-[#F5E3C2]' : 'bg-[#4A2A15]'
                }`}
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {name}
                  {isMe ? ' (You)' : ''}
                </p>
                <span
                  className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                    isOppOnline ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                  }`}
                  title={isOppOnline ? 'Connected' : 'Reconnecting'}
                />
              </div>

              <div className="flex items-center gap-0.5 mt-0.5 min-h-[18px] flex-wrap">
                {capturedList.length === 0 ? (
                  <span className="text-[10px] text-slate-400">No captures yet</span>
                ) : (
                  <>
                    {capturedList.slice(0, 12).map((p, idx) => (
                      <div key={`on-${color}-cap-${p}-${idx}`} className="w-4 h-4 -mr-1">
                        <WoodenChessPiece type={p} color={isWhite ? 'b' : 'w'} variant="icon" />
                      </div>
                    ))}
                    {adv > 0 && (
                      <span className="ml-2 text-[10px] font-bold text-amber-300">+{adv}</span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`min-w-[68px] h-9 px-2.5 rounded-xl border flex items-center justify-center font-mono text-sm font-bold tabular-nums ${
                expired
                  ? 'bg-rose-600/30 border-rose-400 text-rose-200'
                  : lowTime && isActive
                    ? 'bg-rose-500/20 border-rose-400/70 text-rose-200 animate-pulse'
                    : isActive
                      ? 'bg-[#0C102B] border-cyan-400/60 text-cyan-200'
                      : 'bg-[#0C102B]/80 border-indigo-400/20 text-slate-300'
              }`}
            >
              {formatChessClock(seconds, isUnlimited)}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const topColor: 'w' | 'b' = flipped ? 'w' : 'b';
  const bottomColor: 'w' | 'b' = flipped ? 'b' : 'w';
  const isDrawOfferMine = room.drawOfferBy !== '' && room.drawOfferBy === mySeat;
  const isDrawOfferForMe = room.drawOfferBy !== '' && room.drawOfferBy !== mySeat;

  return (
    <div className="px-3 sm:px-4 pt-2 sm:pt-3 pb-8 max-w-2xl md:max-w-3xl mx-auto lg:max-w-[1160px] xl:max-w-[1440px] 2xl:max-w-[1540px]">
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
        <button
          type="button"
          onClick={() => navigate('/chess/two-player')}
          aria-label="Back to Two Player lobby"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="text-center min-w-0">
          <h1 className="text-base sm:text-lg font-bold text-white leading-tight truncate">
            Online Match · <span className="font-mono text-cyan-300">{room.roomCode}</span>
          </h1>
          <p className="text-[11px] font-semibold text-cyan-300 truncate">
            {room.status === 'finished'
              ? `${endTitle} · ${room.endReason}`
              : reviewPly !== null
                ? `Inspecting Move ${Math.ceil(reviewPly / 2)}`
                : isMyTurn
                  ? `Your Turn (${mySeat === 'w' ? 'White' : 'Black'})`
                  : `Opponent's Turn (${room.turn === 'w' ? 'White' : 'Black'})`}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-label="Flip board"
            title="Flip your view only"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <FlipVertical2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Connection Lost Banner (Your device) */}
      {connectionLost && room.status === 'active' && (
        <div className="mb-3 rounded-2xl px-3.5 py-2.5 bg-amber-950/60 border border-amber-400/50 flex items-center gap-2.5 text-xs text-amber-100">
          <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
          <span>
            Connection lost — preserving your board &amp; clocks. Reconnecting automatically…
          </span>
        </div>
      )}

      {/* Opponent Disconnected Banner + Reconnect Grace Period */}
      {!connectionLost && !opponentPresenceInfo.connected && room.status === 'active' && (
        <div className="mb-3 rounded-2xl px-3.5 py-2.5 bg-violet-950/60 border border-violet-400/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-violet-100">
          <div className="flex items-center gap-2">
            <Loader2 className="w-4 h-4 text-violet-300 animate-spin shrink-0" />
            <span>
              Opponent disconnected — waiting to reconnect ({opponentPresenceInfo.disconnectedSeconds}s / {RECONNECT_GRACE_SECONDS}s).
            </span>
          </div>
          {opponentPresenceInfo.canClaimAbandonment && (
            <button
              type="button"
              onClick={() => {
                if (!authUser) return;
                setActionError(null);
                claimOnlineAbandonment(roomCode, authUser.uid, serverOffsetRef.current).catch((err) => {
                  if (
                    err instanceof AbandonmentSyncError &&
                    typeof err.correctedOffsetMs === 'number'
                  ) {
                    serverOffsetRef.current = err.correctedOffsetMs;
                    setServerOffsetMs(err.correctedOffsetMs);
                    setTickNowMs(Date.now());
                  }
                  setActionError(
                    formatOnlineError(
                      err,
                      'Could not claim victory yet. Try again in a moment.',
                      'claim-win'
                    )
                  );
                });
              }}
              className="h-8 px-3 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/60 text-emerald-100 font-bold text-[11px] cursor-pointer shrink-0"
            >
              Claim Victory
            </button>
          )}
        </div>
      )}

      {/* Clock Expired Fallback Banner (only shown if server confirmation takes >1.8s) */}
      {!connectionLost && timeoutBannerVisible && isTurnClockExpired && room.status === 'active' && (
        <div className="mb-3 rounded-2xl px-3.5 py-2.5 bg-rose-950/60 border border-rose-400/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-100">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-rose-300 shrink-0" />
            <span>
              {room.turn === mySeat
                ? 'Your clock reached 00:00 — finalizing match result…'
                : `${room.turn === 'w' ? whiteName : blackName}'s clock reached 00:00 — finalizing match result…`}
            </span>
          </div>
          {mySeat && (
            <button
              type="button"
              onClick={() => {
                if (!authUser || timeoutClaimInFlightRef.current) return;
                timeoutClaimInFlightRef.current = true;
                claimOnlineTimeout(roomCode, authUser.uid, true)
                  .then((res) => {
                    if (res.status === 'rejected' && typeof res.correctedOffsetMs === 'number') {
                      serverOffsetRef.current = res.correctedOffsetMs;
                      setServerOffsetMs(res.correctedOffsetMs);
                      setTickNowMs(Date.now());
                    }
                  })
                  .finally(() => {
                    timeoutClaimInFlightRef.current = false;
                  });
              }}
              className="h-8 px-3 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/60 text-rose-100 font-bold text-[11px] cursor-pointer shrink-0"
            >
              Finalize Result
            </button>
          )}
        </div>
      )}

      {integrityWarning && (
        <div className="mb-3 rounded-2xl px-3.5 py-2.5 bg-rose-950/60 border border-rose-400/50 flex items-center gap-2 text-xs text-rose-100">
          <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          <span>{integrityWarning}</span>
        </div>
      )}

      {actionError && (
        <div className="mb-3 rounded-2xl px-3.5 py-2 bg-rose-950/50 border border-rose-400/40 text-xs text-rose-100">
          <div className="flex items-start justify-between gap-2">
            <span>{actionError}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => setActionError(null)}
              className="text-rose-200 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,730px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,840px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,910px)_minmax(0,1fr)] gap-4 xl:gap-5 items-start">
        <div className="space-y-2 sm:space-y-2.5">
          {renderPlayerPanel(topColor)}

          {!isFinished && reviewPly !== null && (
            <div className="rounded-xl px-3 py-2 bg-amber-500/15 border border-amber-400/45 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Eye className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="text-xs font-semibold text-amber-100 truncate">
                  {reviewPly === 0
                    ? 'Inspecting Starting Position'
                    : `Inspecting move ${Math.ceil(reviewPly / 2)}${
                        activeMoveEntry?.color === 'b' ? '…' : '.'
                      } ${activeMoveEntry?.san ?? ''}`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReviewPly(null)}
                className="px-2.5 py-1 rounded-lg bg-amber-400/25 hover:bg-amber-400/40 text-amber-100 text-[11px] font-bold cursor-pointer shrink-0"
              >
                Return to Live
              </button>
            </div>
          )}

          {!mySeat && (
            <div className="rounded-2xl px-3.5 py-2.5 bg-indigo-950/60 border border-indigo-400/45 flex items-center gap-2 text-xs text-indigo-100">
              <Users className="w-4 h-4 text-indigo-300 shrink-0" />
              <span>Both seats in this room are already filled — viewing as a spectator.</span>
            </div>
          )}

          {/* Futuristic 3D Chessboard (matches the approved 3D Arena board) */}
          <Wooden3DChessboard
            fen={displayedFen}
            flipped={flipped}
            allowedColor={mySeat ?? undefined}
            interactive={
              room.status === 'active' &&
              reviewPly === null &&
              isMyTurn &&
              isNetworkOnline &&
              !movePending
            }
            showLegalMoves={prefs.showLegalMoves}
            lastMove={displayedLastMove}
            hintMove={boardHintArrow}
            enable3D={perspectiveMode !== 'flat'}
            cameraYaw={cameraYaw}
            perspectiveTilt={perspectiveTilt}
            reducedMotion={reducedMotion}
            theme="futuristic"
            onMove={handleMove}
            onBlockedTap={handleBlockedTap}
          />

          {/* Compact 3D Camera Toolbar (local only) */}
          <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-2xl bg-[#101433]/90 border border-indigo-400/25">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCameraYaw((y) => Math.max(-45, y - 15))}
                disabled={perspectiveMode === 'flat' || cameraYaw <= -45}
                aria-label="Rotate board left"
                className="h-8 w-8 rounded-xl bg-white/5 hover:bg-white/15 disabled:opacity-35 flex items-center justify-center text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCameraYaw((y) => Math.min(45, y + 15))}
                disabled={perspectiveMode === 'flat' || cameraYaw >= 45}
                aria-label="Rotate board right"
                className="h-8 w-8 rounded-xl bg-white/5 hover:bg-white/15 disabled:opacity-35 flex items-center justify-center text-slate-200 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCameraYaw(0);
                  setPerspectiveMode('arena');
                }}
                aria-label="Reset camera angle"
                className="h-8 px-2 rounded-xl bg-white/5 hover:bg-white/15 flex items-center gap-1 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 text-cyan-300" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            </div>
            <div className="flex items-center gap-1">
              {(['flat', 'arena', 'dramatic'] as const).map((modeKey) => {
                const active = perspectiveMode === modeKey;
                const label = modeKey === 'flat' ? '2D' : modeKey === 'arena' ? '3D' : 'Deep';
                return (
                  <button
                    key={modeKey}
                    type="button"
                    onClick={() => {
                      setPerspectiveMode(modeKey);
                      if (modeKey === 'flat') setCameraYaw(0);
                    }}
                    className={`h-8 px-2 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                      active
                        ? 'bg-cyan-500/25 border border-cyan-400/60 text-cyan-200'
                        : 'bg-white/5 border border-transparent text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {modeKey === 'arena' && <Box className="w-3 h-3" />}
                    {label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setReducedMotion((r) => !r)}
                aria-label={reducedMotion ? 'Enable floating motion' : 'Reduce motion'}
                className={`h-8 px-2 rounded-xl border flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                  reducedMotion
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-white/5 border-transparent text-slate-300 hover:bg-white/10'
                }`}
              >
                <Wind className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{reducedMotion ? 'Still' : 'Float'}</span>
              </button>
            </div>
          </div>

          {renderPlayerPanel(bottomColor)}

          {/* Draw Offer Banners */}
          {isDrawOfferForMe && room.status === 'active' && (
            <div className="mm-card rounded-2xl p-3 border border-amber-400/50 flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <Handshake className="w-4 h-4 text-amber-300 shrink-0" />
                <p className="text-xs sm:text-sm font-semibold text-white">
                  Your opponent offered a draw. Accept?
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!authUser) return;
                    setActionError(null);
                    acceptOnlineDraw(roomCode, authUser.uid).catch((err) => {
                      setActionError(
                        formatOnlineError(err, 'Could not accept the draw offer.', 'draw')
                      );
                    });
                  }}
                  className="h-8 px-3 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/60 text-emerald-200 text-xs font-bold cursor-pointer"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!authUser) return;
                    setActionError(null);
                    declineOnlineDraw(roomCode, authUser.uid).catch((err) => {
                      setActionError(
                        formatOnlineError(err, 'Could not decline the draw offer.', 'draw')
                      );
                    });
                  }}
                  className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {isDrawOfferMine && room.status === 'active' && (
            <div className="rounded-2xl px-3.5 py-2.5 bg-amber-950/40 border border-amber-400/35 text-xs text-amber-200 flex items-center gap-2">
              <Handshake className="w-4 h-4 shrink-0" />
              Draw offer sent — waiting for opponent&apos;s response.
            </div>
          )}

          {isFinished ? (
            <>
              <MatchReviewTransport
                totalPlies={history.length}
                currentPly={effectiveReviewPly ?? history.length}
                activeMove={activeMoveEntry}
                isAutoPlaying={isAutoPlaying}
                showBestMoveArrow={showBestMoveArrow}
                postGameHint={{
                  data: reviewHintData,
                  level: reviewHintLevel,
                  loading: reviewHintLoading,
                  error: reviewHintError,
                }}
                onSelectPly={(ply) => {
                  setIsAutoPlaying(false);
                  setShowBestMoveArrow(false);
                  setReviewPly(ply);
                }}
                onToggleAutoPlay={() => {
                  setShowBestMoveArrow(false);
                  setIsAutoPlaying((playing) => {
                    if (!playing && (effectiveReviewPly ?? history.length) >= history.length) {
                      setReviewPly(0);
                    }
                    return !playing;
                  });
                }}
                onToggleBestMoveArrow={() => setShowBestMoveArrow((prev) => !prev)}
                onRequestReviewHint={handleRequestReviewHint}
                onSetReviewHintLevel={setReviewHintLevel}
                onClearReviewHint={clearReviewHint}
              />

              <PostGameActionRow
                analyzingAll={analyzingAll}
                analyzeProgress={analyzeProgress}
                allAnalyzed={history.length > 0 && evaluatedMap.size >= history.length}
                hasMoves={history.length > 0}
                copiedKind={copiedReviewKind}
                newMatchLabel="New Online Match"
                onAnalyzeAll={handleAnalyzeAllMoves}
                onCopyPgn={() => handleCopyReviewText('pgn')}
                onCopyFen={() => handleCopyReviewText('fen')}
                onFlip={() => setFlipped((f) => !f)}
                onOpenSummary={() => setEndOverlayOpen(true)}
                onNewMatch={() => navigate('/chess/two-player')}
              />
            </>
          ) : (
            /* Live Online Match Controls */
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              <button
                type="button"
                disabled
                title="Undo is disabled in online matches"
                className="h-11 rounded-xl bg-[#14183B] opacity-35 cursor-not-allowed border border-indigo-400/20 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-300"
              >
                <Undo2 className="w-4 h-4" />
                Undo
              </button>
              <button
                type="button"
                disabled={
                  room.status !== 'active' ||
                  room.ply === 0 ||
                  room.drawOfferBy !== '' ||
                  !isNetworkOnline
                }
                onClick={() => {
                  if (!authUser) return;
                  setActionError(null);
                  offerOnlineDraw(roomCode, authUser.uid).catch((err) => {
                    setActionError(formatOnlineError(err, 'Could not send draw offer.', 'draw'));
                  });
                }}
                className="h-11 rounded-xl bg-[#14183B] hover:bg-[#1C2252] disabled:opacity-40 disabled:cursor-not-allowed border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <Handshake className="w-4 h-4" />
                Draw
              </button>
              <button
                type="button"
                disabled={room.status !== 'active' || !isNetworkOnline}
                onClick={() => setConfirmResign(true)}
                className="h-11 rounded-xl bg-[#14183B] hover:bg-rose-900/40 disabled:opacity-40 disabled:cursor-not-allowed border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-rose-200 cursor-pointer"
              >
                <Flag className="w-4 h-4" />
                Resign
              </button>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="h-11 rounded-xl bg-[#14183B] hover:bg-[#1C2252] border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <FlipVertical2 className="w-4 h-4" />
                Flip
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="h-11 rounded-xl bg-[#14183B] hover:bg-[#1C2252] border border-indigo-400/25 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <Settings className="w-4 h-4" />
                Settings
              </button>
            </div>
          )}
        </div>

        {/* Persistent Synchronized Move Commentary Column */}
        <section className="mm-card rounded-3xl overflow-hidden flex flex-col">
          <button
            type="button"
            onClick={() => setCommentaryExpanded((e) => !e)}
            className="w-full px-4 py-3 flex items-center justify-between border-b border-indigo-400/20 cursor-pointer hover:bg-white/5"
          >
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-white">
                {isFinished ? 'Post-Game Move Analysis' : 'Match Move Log'}
              </h2>
              <span className="text-[11px] font-semibold text-slate-400">
                ({history.length} {history.length === 1 ? 'move' : 'moves'})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-300 font-mono">
                <Clock className="w-3 h-3" />
                {formatDuration(elapsedSeconds)}
              </span>
              {commentaryExpanded ? (
                <ChevronUp className="w-4 h-4 text-slate-300" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-300" />
              )}
            </div>
          </button>

          {commentaryExpanded && (
            <div className="p-3.5 space-y-3">
              {isFinished && history.length > 0 && (
                <PostGameAccuracyCard
                  moves={history}
                  whiteName={whiteName}
                  blackName={blackName}
                  analyzedCount={evaluatedMap.size}
                  analyzingAll={analyzingAll}
                  analyzeProgress={analyzeProgress}
                  onAnalyzeAll={handleAnalyzeAllMoves}
                  onJumpToPly={(ply) => {
                    setIsAutoPlaying(false);
                    setShowBestMoveArrow(false);
                    setReviewPly(ply);
                  }}
                />
              )}
              <div>
                <div className="grid grid-cols-[54px_1fr_1fr] gap-1 px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-indigo-400/15">
                  <span>Move</span>
                  <span className="truncate">{whiteName}</span>
                  <span className="truncate">{blackName}</span>
                </div>
                <div
                  ref={moveTableScrollRef}
                  className="max-h-44 overflow-y-auto mm-scrollbar divide-y divide-indigo-400/10"
                >
                  {moveRows.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-4">
                      Waiting for White to play the opening move.
                    </p>
                  ) : (
                    moveRows.map((row) => {
                      const whiteSelected =
                        effectiveReviewPly === row.white?.ply ||
                        (effectiveReviewPly === null &&
                          history[history.length - 1]?.ply === row.white?.ply);
                      const blackSelected =
                        effectiveReviewPly === row.black?.ply ||
                        (effectiveReviewPly === null &&
                          history[history.length - 1]?.ply === row.black?.ply);

                      return (
                        <div
                          key={`on-row-${row.moveNumber}`}
                          className="grid grid-cols-[54px_1fr_1fr] gap-1 items-center py-1 px-1"
                        >
                          <span className="text-xs font-mono text-slate-400 pl-1">
                            {row.moveNumber}.
                          </span>
                          {row.white ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsAutoPlaying(false);
                                setShowBestMoveArrow(false);
                                setReviewPly(row.white!.ply);
                              }}
                              className={`text-left px-2 py-1 rounded-lg text-xs font-bold font-mono cursor-pointer transition-colors ${
                                whiteSelected
                                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                                  : 'text-slate-100 hover:bg-white/10 border border-transparent'
                              }`}
                            >
                              {row.white.san}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-600 px-2">—</span>
                          )}
                          {row.black ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsAutoPlaying(false);
                                setShowBestMoveArrow(false);
                                setReviewPly(row.black!.ply);
                              }}
                              className={`text-left px-2 py-1 rounded-lg text-xs font-bold font-mono cursor-pointer transition-colors ${
                                blackSelected
                                  ? 'bg-violet-500/30 text-violet-100 border border-violet-400/55'
                                  : 'text-slate-100 hover:bg-white/10 border border-transparent'
                              }`}
                            >
                              {row.black.san}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-600 px-2">…</span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-indigo-400/15">
                {!isFinished && (
                  <div className="mb-2.5 rounded-xl bg-emerald-950/35 border border-emerald-400/30 px-3 py-2 flex items-center gap-2 text-[11px] text-emerald-100">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>
                      Fair Play: Engine analysis &amp; better-move hints unlock automatically in Post-Game Review.
                    </span>
                  </div>
                )}
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  {isFinished
                    ? 'Move-by-Move Analysis (Click any move to inspect)'
                    : 'Played Moves (Click any move to inspect position)'}
                </p>
                <div
                  ref={commentaryListScrollRef}
                  className="max-h-72 lg:max-h-[420px] overflow-y-auto mm-scrollbar space-y-2 pr-1"
                >
                  {history.length === 0 ? (
                    <div className="rounded-2xl bg-[#0D1230] border border-indigo-400/15 p-3 text-xs text-slate-400">
                      Every synced move from both players appears here cleanly. Stockfish move
                      analysis unlocks once the match ends.
                    </div>
                  ) : (
                    history.map((m) => {
                      const isSelected =
                        effectiveReviewPly === m.ply ||
                        (effectiveReviewPly === null &&
                          history[history.length - 1]?.ply === m.ply);
                      const analyzed = isFinished && isMoveAnalyzed(m);
                      const showBetterLine = Boolean(
                        isFinished &&
                          analyzed &&
                          m.bestMoveSan &&
                          m.betterMoveReason &&
                          m.quality !== 'BEST' &&
                          m.quality !== 'BOOK' &&
                          (m.quality === 'INACCURACY' ||
                            m.quality === 'MISTAKE' ||
                            m.quality === 'BLUNDER' ||
                            m.cpLoss >= 25)
                      );

                      return (
                        <button
                          key={`on-card-${m.ply}`}
                          type="button"
                          onClick={() => {
                            setIsAutoPlaying(false);
                            setShowBestMoveArrow(false);
                            setReviewPly(m.ply);
                          }}
                          className={`w-full text-left rounded-2xl p-2.5 border cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-[#1A1F50] border-cyan-400/60 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                              : 'bg-[#0E1333] border-indigo-400/20 hover:border-indigo-400/45'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-mono text-slate-400 shrink-0">
                                {m.moveNumber}
                                {m.color === 'w' ? '.' : '…'}
                              </span>
                              <span className="text-xs font-bold text-white truncate">
                                {m.playerName}:
                              </span>
                              <span className="text-xs font-bold font-mono text-cyan-300 shrink-0">
                                {m.san}
                              </span>
                              {isFinished && analyzed && (
                                <span className="text-[11px] font-mono text-slate-300 shrink-0 tabular-nums">
                                  {formatEvalDisplay(m.evalAfterCp, m.mateAfter)}
                                </span>
                              )}
                            </div>
                            {isFinished &&
                              (analyzed ? (
                                <EvaluationBadge quality={m.quality} compact />
                              ) : (
                                <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin shrink-0" />
                              ))}
                          </div>
                          <p className="text-xs text-slate-300 mt-1 leading-snug">
                            {m.explanation}
                          </p>
                          {showBetterLine && (
                            <p className="text-[11px] text-cyan-200 mt-1.5 leading-snug flex items-start gap-1">
                              <Sparkles className="w-3 h-3 text-cyan-300 shrink-0 mt-0.5" />
                              <span>
                                Stronger was <strong className="font-mono">{m.bestMoveSan}</strong>:{' '}
                                {m.betterMoveReason}
                              </span>
                            </p>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* End Game Summary Overlay */}
      {room.status === 'finished' && endOverlayOpen && (
        <div className="fixed inset-0 z-50 bg-[#050816]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md mm-card rounded-3xl p-5 border border-indigo-400/40 shadow-[0_24px_60px_rgba(0,0,0,0.8)] max-h-[90vh] overflow-y-auto mm-scrollbar">
            <div className="flex flex-col items-center text-center mb-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center mb-2.5">
                <Trophy className="w-7 h-7 text-amber-300" />
              </div>
              <h2 className="text-2xl font-extrabold text-white tracking-tight">
                {endTitle}
              </h2>
              <p className="text-sm font-semibold text-cyan-300 mt-0.5">{room.endReason}</p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 mb-3">
              <div className="rounded-2xl bg-[#0D1230] border border-indigo-400/20 p-3 text-center">
                <p className="text-[11px] text-slate-400 font-semibold">Game Duration</p>
                <p className="text-base font-bold text-white font-mono mt-0.5">
                  {formatDuration(elapsedSeconds)}
                </p>
              </div>
              <div className="rounded-2xl bg-[#0D1230] border border-indigo-400/20 p-3 text-center">
                <p className="text-[11px] text-slate-400 font-semibold">Total Moves</p>
                <p className="text-base font-bold text-white font-mono mt-0.5">
                  {Math.ceil(history.length / 2)} ({history.length} plies)
                </p>
              </div>
            </div>

            {history.length > 0 && (() => {
              const whiteStats = computePlayerQualitySummary(history, 'w');
              const blackStats = computePlayerQualitySummary(history, 'b');
              const ready = evaluatedMap.size >= history.length;
              return (
                <div className="rounded-2xl bg-[#0D1230] border border-cyan-400/25 p-3 mb-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-cyan-300">Post-Game Move Analysis</span>
                    {analyzingAll || !ready ? (
                      <span className="inline-flex items-center gap-1 text-slate-300 tabular-nums">
                        <Loader2 className="w-3 h-3 animate-spin text-cyan-300" />
                        {analyzeProgress
                          ? `${analyzeProgress.current}/${analyzeProgress.total}`
                          : 'Starting…'}
                      </span>
                    ) : (
                      <span className="text-emerald-300 font-semibold">Complete</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-[#131942] border border-cyan-400/20 p-2.5 text-center">
                      <p className="text-[11px] text-slate-300 truncate">{whiteName}</p>
                      <p className="text-base font-extrabold text-cyan-200 font-mono tabular-nums mt-0.5">
                        {ready ? `${whiteStats.accuracy}%` : '…'}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                        {whiteStats.strong} Strong · {whiteStats.inaccuracies} Inacc ·{' '}
                        {whiteStats.mistakes + whiteStats.blunders} Errors
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#131942] border border-violet-400/20 p-2.5 text-center">
                      <p className="text-[11px] text-slate-300 truncate">{blackName}</p>
                      <p className="text-base font-extrabold text-violet-200 font-mono tabular-nums mt-0.5">
                        {ready ? `${blackStats.accuracy}%` : '…'}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                        {blackStats.strong} Strong · {blackStats.inaccuracies} Inacc ·{' '}
                        {blackStats.mistakes + blackStats.blunders} Errors
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2">
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setEndOverlayOpen(false);
                    setIsAutoPlaying(false);
                    setShowBestMoveArrow(false);
                    const firstIssue = history.find(
                      (m) =>
                        m.quality === 'BLUNDER' ||
                        m.quality === 'MISTAKE' ||
                        m.quality === 'INACCURACY'
                    );
                    setReviewPly(firstIssue ? firstIssue.ply : history[0].ply);
                  }}
                  className="w-full h-11 rounded-2xl mm-btn-primary text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  Review Game &amp; Move Analysis
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/chess/two-player')}
                  className="h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
                >
                  New Online Match
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/chess')}
                  className="h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-indigo-400/25 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Chess Academy
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmResign}
        title="Resign Online Match?"
        message="You will forfeit this game and your opponent will be declared the winner."
        confirmLabel="Resign"
        destructive
        onConfirm={handleResignConfirm}
        onCancel={() => setConfirmResign(false)}
      />
    </div>
  );
};
