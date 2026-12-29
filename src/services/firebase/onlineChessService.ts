import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  TWO_PLAYER_AVATARS,
  getTimeControl,
  resolveChessGameOver,
  type TimeControlId,
} from '@/src/features/chess/two_player/types';
import {
  OperationType,
  getFirebaseDb,
  handleFirestoreError,
} from './client';
import {
  AbandonmentSyncError,
  DuplicateRoomNameError,
  RECONNECT_GRACE_SECONDS,
  ROOM_EXPIRY_HOURS,
  STARTING_FEN,
  generateRoomCode,
  getPlayerSeat,
  isValidOnlineRoomCode,
  normalizeRoomCode,
  sanitizeAvatarUrl,
  sanitizePlayerName,
  type ChessMoveDoc,
  type ChessRoomDoc,
  type PreferredColor,
  type RoomPresenceDoc,
  type UserRoomRefDoc,
} from './onlineChessTypes';

const LAST_ROOM_STORAGE_KEY = 'mm_last_online_room_v1';

export function saveLastOnlineRoomCode(code: string): void {
  try {
    localStorage.setItem(LAST_ROOM_STORAGE_KEY, normalizeRoomCode(code));
  } catch {
    // ignore storage failures
  }
}

export function getLastOnlineRoomCode(): string | null {
  try {
    const raw = localStorage.getItem(LAST_ROOM_STORAGE_KEY);
    if (!raw) return null;
    const norm = normalizeRoomCode(raw);
    return isValidOnlineRoomCode(norm) ? norm : null;
  } catch {
    return null;
  }
}

export function clearLastOnlineRoomCode(): void {
  try {
    localStorage.removeItem(LAST_ROOM_STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
}

function chooseCreatorColor(preferred: PreferredColor): 'w' | 'b' {
  if (preferred === 'w' || preferred === 'b') return preferred;
  const arr = new Uint8Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
    return arr[0] % 2 === 0 ? 'w' : 'b';
  }
  return Math.random() < 0.5 ? 'w' : 'b';
}

export interface CreateRoomParams {
  uid: string;
  displayName: string;
  avatar: string;
  preferredColor: PreferredColor;
  timeControlId: TimeControlId;
  hintsAllowed: boolean;
}

export async function createOnlineRoom(params: CreateRoomParams): Promise<string> {
  const db = getFirebaseDb();
  const safeName = sanitizePlayerName(params.displayName, 'Player 1');
  const safeAvatar = sanitizeAvatarUrl(params.avatar, TWO_PLAYER_AVATARS[0].src);
  const tc = getTimeControl(params.timeControlId);
  const baseMs = tc.baseSeconds * 1000;
  const creatorColor = chooseCreatorColor(params.preferredColor);
  const expiresAt = Timestamp.fromMillis(Date.now() + ROOM_EXPIRY_HOURS * 60 * 60 * 1000);

  for (let attempt = 0; attempt < 6; attempt++) {
    const roomCode = generateRoomCode();
    const roomRef = doc(db, 'chessRooms', roomCode);
    const presenceRef = doc(db, 'chessRooms', roomCode, 'presence', params.uid);
    const userRoomRef = doc(db, 'users', params.uid, 'rooms', roomCode);

    try {
      const created = await runTransaction(db, async (tx) => {
        const existingSnap = await tx.get(roomRef);
        if (existingSnap.exists()) {
          return false;
        }

        tx.set(roomRef, {
          roomCode,
          creatorUid: params.uid,
          preferredColor: params.preferredColor,
          whiteUid: creatorColor === 'w' ? params.uid : '',
          blackUid: creatorColor === 'b' ? params.uid : '',
          whiteName: creatorColor === 'w' ? safeName : '',
          blackName: creatorColor === 'b' ? safeName : '',
          whiteAvatar: creatorColor === 'w' ? safeAvatar : '',
          blackAvatar: creatorColor === 'b' ? safeAvatar : '',
          status: 'waiting',
          timeControlId: tc.id,
          baseSeconds: tc.baseSeconds,
          incrementSeconds: tc.incrementSeconds,
          fen: STARTING_FEN,
          turn: 'w',
          ply: 0,
          whiteMs: baseMs,
          blackMs: baseMs,
          turnStartedAt: serverTimestamp(),
          lastMoveFrom: '',
          lastMoveTo: '',
          lastMoveSan: '',
          lastMoveUci: '',
          lastMoveBy: '',
          isCheck: false,
          isCheckmate: false,
          winner: '',
          endReason: '',
          drawOfferBy: '',
          hintsAllowed: params.hintsAllowed,
          expiresAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.set(presenceRef, {
          uid: params.uid,
          seat: creatorColor,
          online: true,
          lastSeen: serverTimestamp(),
        });

        tx.set(userRoomRef, {
          roomCode,
          seat: creatorColor,
          opponentName: '',
          status: 'waiting',
          updatedAt: serverTimestamp(),
        });

        return true;
      });

      if (created) {
        saveLastOnlineRoomCode(roomCode);
        return roomCode;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chessRooms/${roomCode}`);
    }
  }

  throw new Error('Could not generate a unique room code. Please try again.');
}

export interface JoinRoomParams {
  uid: string;
  roomCode: string;
  displayName: string;
  avatar: string;
}

export async function joinOnlineRoom(params: JoinRoomParams): Promise<{
  roomCode: string;
  seat: 'w' | 'b';
  rejoined: boolean;
}> {
  const code = normalizeRoomCode(params.roomCode);
  if (!isValidOnlineRoomCode(code)) {
    throw new Error('Enter a valid 6-character room code (letters and numbers 2–9).');
  }

  const db = getFirebaseDb();
  const safeName = sanitizePlayerName(params.displayName, 'Player 2');
  const safeAvatar = sanitizeAvatarUrl(params.avatar, TWO_PLAYER_AVATARS[1].src);
  const roomRef = doc(db, 'chessRooms', code);
  const presenceRef = doc(db, 'chessRooms', code, 'presence', params.uid);
  const userRoomRef = doc(db, 'users', params.uid, 'rooms', code);

  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error('Room not found. Double-check the invitation code.');
      }

      const data = snap.data() as ChessRoomDoc;
      const existingSeat = getPlayerSeat(data, params.uid);

      // Rejoin seamlessly if this user already holds a seat in the room
      if (existingSeat) {
        if (data.status === 'abandoned') {
          throw new Error('This room was cancelled or has expired.');
        }
        tx.set(presenceRef, {
          uid: params.uid,
          seat: existingSeat,
          online: true,
          lastSeen: serverTimestamp(),
        });
        tx.set(userRoomRef, {
          roomCode: code,
          seat: existingSeat,
          opponentName: existingSeat === 'w' ? data.blackName : data.whiteName,
          status: data.status,
          updatedAt: serverTimestamp(),
        });
        return { roomCode: code, seat: existingSeat, rejoined: true };
      }

      if (data.status === 'abandoned') {
        throw new Error('This room was cancelled by the host.');
      }
      if (data.status === 'finished') {
        throw new Error('This match has already ended.');
      }
      if (data.status !== 'waiting') {
        throw new Error('This private room is already full (two players are playing).');
      }

      const expiresMs = data.expiresAt?.toMillis?.() ?? Number.POSITIVE_INFINITY;
      if (Date.now() > expiresMs) {
        throw new Error('This invitation code has expired. Ask your friend to create a new room.');
      }

      const assignColor: 'w' | 'b' = data.whiteUid === '' ? 'w' : 'b';
      if (assignColor === 'w' && data.whiteUid !== '') {
        throw new Error('This private room is already full.');
      }
      if (assignColor === 'b' && data.blackUid !== '') {
        throw new Error('This private room is already full.');
      }

      const hostName = (assignColor === 'w' ? data.blackName : data.whiteName).trim();
      if (hostName && hostName.toLowerCase() === safeName.toLowerCase()) {
        throw new DuplicateRoomNameError(hostName);
      }

      const updateFields =
        assignColor === 'w'
          ? {
              whiteUid: params.uid,
              whiteName: safeName,
              whiteAvatar: safeAvatar,
              status: 'active',
              turnStartedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }
          : {
              blackUid: params.uid,
              blackName: safeName,
              blackAvatar: safeAvatar,
              status: 'active',
              turnStartedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };

      tx.update(roomRef, updateFields);

      tx.set(presenceRef, {
        uid: params.uid,
        seat: assignColor,
        online: true,
        lastSeen: serverTimestamp(),
      });

      tx.set(userRoomRef, {
        roomCode: code,
        seat: assignColor,
        opponentName: assignColor === 'w' ? data.blackName : data.whiteName,
        status: 'active',
        updatedAt: serverTimestamp(),
      });

      return { roomCode: code, seat: assignColor, rejoined: false };
    });

    saveLastOnlineRoomCode(result.roomCode);
    return result;
  } catch (err) {
    if (
      err instanceof Error &&
      !err.message.toLowerCase().includes('permission') &&
      !err.message.toLowerCase().includes('insufficient')
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `chessRooms/${code}`);
  }
}

export interface SubmitOnlineMoveParams {
  roomCode: string;
  uid: string;
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
  expectedPly: number;
  serverOffsetMs: number;
}

export async function submitOnlineMove(params: SubmitOnlineMoveParams): Promise<{
  ply: number;
  fenAfter: string;
  san: string;
}> {
  const code = normalizeRoomCode(params.roomCode);
  const db = getFirebaseDb();
  const roomRef = doc(db, 'chessRooms', code);

  try {
    const expectedNextPly = Math.round(Number(params.expectedPly) + 1);
    const expectedMoveRef = doc(db, 'chessRooms', code, 'moves', String(expectedNextPly));
    return await runTransaction(db, async (tx) => {
      // Read room and expected move slot in parallel to save a full server round-trip per move
      const [snap, expectedMoveSnap] = await Promise.all([
        tx.get(roomRef),
        tx.get(expectedMoveRef),
      ]);
      if (!snap.exists()) {
        throw new Error('This match room no longer exists.');
      }

      const room = snap.data() as ChessRoomDoc;
      const seat = getPlayerSeat(room, params.uid);
      const nextPly = Math.round(Number(room.ply) + 1);
      const moveRef = nextPly === expectedNextPly
        ? expectedMoveRef
        : doc(db, 'chessRooms', code, 'moves', String(nextPly));
      const moveSnap = nextPly === expectedNextPly ? expectedMoveSnap : await tx.get(moveRef);

      if (room.status !== 'active') {
        throw new Error('This match is no longer active.');
      }

      if (!seat) {
        throw new Error('You are not a seated player in this room.');
      }
      if (room.turn !== seat) {
        throw new Error("It's your opponent's turn.");
      }
      if (room.ply !== params.expectedPly) {
        throw new Error('The board just updated — please try your move again.');
      }
      if (moveSnap.exists()) {
        throw new Error('This move slot was already recorded — refresh the room to sync the latest board.');
      }

      // Validate move strictly against the authoritative transaction-read FEN
      const chess = new Chess(room.fen);
      const fenBefore = room.fen;
      let moveObj;
      try {
        moveObj = chess.move({
          from: params.from,
          to: params.to,
          promotion: params.promotion ?? 'q',
        });
      } catch {
        throw new Error('That move is not legal in the current position.');
      }
      if (!moveObj) {
        throw new Error('That move is not legal in the current position.');
      }

      // Compute server-anchored remaining clock milliseconds + increment (strict finite integers)
      const safeBaseSeconds = Math.max(0, Math.round(Number(room.baseSeconds) || 0));
      const safeIncSeconds = Math.max(0, Math.round(Number(room.incrementSeconds) || 0));
      let whiteMs = Number.isFinite(room.whiteMs) ? Math.max(0, Math.round(room.whiteMs)) : 0;
      let blackMs = Number.isFinite(room.blackMs) ? Math.max(0, Math.round(room.blackMs)) : 0;
      const estimatedServerNow = Date.now() + (Number.isFinite(params.serverOffsetMs) ? params.serverOffsetMs : 0);
      const startedMs = room.turnStartedAt?.toMillis?.() ?? estimatedServerNow;
      const elapsedMs = Math.max(0, Math.round(estimatedServerNow - startedMs));
      const incMs = Math.round(safeIncSeconds * 1000);
      const maxClockMs =
        safeBaseSeconds === 0
          ? 0
          : Math.round(safeBaseSeconds * 1000 + nextPly * incMs + 4000);
      const ruleMaxClockMs =
        safeBaseSeconds === 0
          ? 0
          : safeBaseSeconds * 1000 + nextPly * safeIncSeconds * 1000 + 5000;

      if (safeBaseSeconds > 0) {
        if (seat === 'w') {
          const remaining = Math.max(0, whiteMs - elapsedMs);
          if (remaining === 0) {
            throw new Error('Your time expired before this move reached the server.');
          }
          whiteMs = Math.min(maxClockMs, Math.max(0, Math.round(remaining + incMs)));
        } else {
          const remaining = Math.max(0, blackMs - elapsedMs);
          if (remaining === 0) {
            throw new Error('Your time expired before this move reached the server.');
          }
          blackMs = Math.min(maxClockMs, Math.max(0, Math.round(remaining + incMs)));
        }
        whiteMs = Math.min(ruleMaxClockMs, Math.max(0, Math.round(whiteMs)));
        blackMs = Math.min(ruleMaxClockMs, Math.max(0, Math.round(blackMs)));
      } else {
        whiteMs = 0;
        blackMs = 0;
      }

      const fenAfter = chess.fen();
      const playerName = sanitizePlayerName(
        seat === 'w' ? room.whiteName : room.blackName,
        seat === 'w' ? 'White' : 'Black'
      );
      const uci = `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`;
      const isCheck = chess.isCheck();
      const isCheckmate = chess.isCheckmate();
      const resolved = resolveChessGameOver(
        chess,
        room.whiteName || 'White',
        room.blackName || 'Black'
      );
      const moveNumber = Math.ceil(nextPly / 2);
      const clockAfterMs = Math.max(0, Math.round(seat === 'w' ? whiteMs : blackMs));

      // Mirror firestore.rules constraints client-side to surface exact issues immediately
      const squareRegex = /^[a-h][1-8]$/;
      if (!squareRegex.test(moveObj.from) || !squareRegex.test(moveObj.to)) {
        throw new Error('Invalid move square coordinates.');
      }
      if (moveObj.san.length < 1 || moveObj.san.length > 12 || uci.length < 4 || uci.length > 5) {
        throw new Error('Move notation is out of bounds.');
      }
      if (fenBefore.length < 15 || fenBefore.length > 120 || fenAfter.length < 15 || fenAfter.length > 120) {
        throw new Error('Board position encoding is out of bounds.');
      }
      if (nextPly < 1 || nextPly > 1500 || moveNumber < 1 || moveNumber > 750) {
        throw new Error('Maximum move limit reached for this match.');
      }
      if (
        !Number.isInteger(whiteMs) ||
        !Number.isInteger(blackMs) ||
        !Number.isInteger(clockAfterMs) ||
        whiteMs > ruleMaxClockMs ||
        blackMs > ruleMaxClockMs
      ) {
        throw new Error('Clock state became invalid — refresh the room and try again.');
      }

      tx.update(roomRef, {
        fen: fenAfter,
        turn: chess.turn(),
        ply: nextPly,
        whiteMs,
        blackMs,
        turnStartedAt: serverTimestamp(),
        lastMoveFrom: moveObj.from,
        lastMoveTo: moveObj.to,
        lastMoveSan: moveObj.san,
        lastMoveUci: uci,
        lastMoveBy: params.uid,
        isCheck,
        isCheckmate,
        status: resolved ? 'finished' : 'active',
        winner: resolved ? resolved.winner : '',
        endReason: resolved ? resolved.reason : '',
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });

      tx.set(moveRef, {
        ply: nextPly,
        moveNumber,
        color: seat,
        playerUid: params.uid,
        playerName,
        san: moveObj.san,
        from: moveObj.from,
        to: moveObj.to,
        promotion: moveObj.promotion ?? '',
        uci,
        fenBefore,
        fenAfter,
        captured: moveObj.captured ?? '',
        isCheck,
        isCheckmate,
        clockAfterMs,
        createdAt: serverTimestamp(),
      });

      return { ply: nextPly, fenAfter, san: moveObj.san };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      !err.message.toLowerCase().includes('permission') &&
      !err.message.toLowerCase().includes('insufficient')
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `chessRooms/${code}#submitOnlineMove`);
  }
}

export async function offerOnlineDraw(roomCode: string, uid: string): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const roomRef = doc(db, 'chessRooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as ChessRoomDoc;
      const seat = getPlayerSeat(room, uid);
      if (!seat || room.status !== 'active' || room.drawOfferBy !== '') return;
      tx.update(roomRef, {
        drawOfferBy: seat,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chessRooms/${code}#offerDraw`);
  }
}

export async function declineOnlineDraw(roomCode: string, uid: string): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const roomRef = doc(db, 'chessRooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as ChessRoomDoc;
      const seat = getPlayerSeat(room, uid);
      if (!seat || room.status !== 'active' || !room.drawOfferBy || room.drawOfferBy === seat) {
        return;
      }
      tx.update(roomRef, {
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chessRooms/${code}#declineDraw`);
  }
}

export async function acceptOnlineDraw(roomCode: string, uid: string): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const roomRef = doc(db, 'chessRooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as ChessRoomDoc;
      const seat = getPlayerSeat(room, uid);
      if (!seat || room.status !== 'active' || !room.drawOfferBy || room.drawOfferBy === seat) {
        return;
      }
      tx.update(roomRef, {
        status: 'finished',
        winner: 'draw',
        endReason: 'Draw by Agreement',
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chessRooms/${code}#acceptDraw`);
  }
}

export async function resignOnlineMatch(roomCode: string, uid: string): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const roomRef = doc(db, 'chessRooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as ChessRoomDoc;
      const seat = getPlayerSeat(room, uid);
      if (!seat || room.status !== 'active') return;
      const winner: 'w' | 'b' = seat === 'w' ? 'b' : 'w';
      const resignName = seat === 'w' ? room.whiteName : room.blackName;
      tx.update(roomRef, {
        status: 'finished',
        winner,
        endReason: `${resignName || (seat === 'w' ? 'White' : 'Black')} Resigned`.slice(0, 80),
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chessRooms/${code}#resign`);
  }
}

export type ClaimTimeoutResult =
  | { status: 'claimed' }
  | { status: 'inactive' }
  | { status: 'rejected'; correctedOffsetMs?: number };

export async function claimOnlineTimeout(
  roomCode: string,
  uid: string,
  recalibrateOnReject = false
): Promise<ClaimTimeoutResult> {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const roomRef = doc(db, 'chessRooms', code);
  try {
    let outcome: 'claimed' | 'inactive' = 'inactive';
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        outcome = 'inactive';
        return;
      }
      const room = snap.data() as ChessRoomDoc;
      const seat = getPlayerSeat(room, uid);
      if (!seat || room.status !== 'active' || room.baseSeconds === 0) {
        outcome = 'inactive';
        return;
      }
      const winner: 'w' | 'b' = room.turn === 'w' ? 'b' : 'w';
      tx.update(roomRef, {
        status: 'finished',
        winner,
        endReason: 'Time Expired',
        drawOfferBy: '',
        whiteMs: room.turn === 'w' ? 0 : room.whiteMs,
        blackMs: room.turn === 'b' ? 0 : room.blackMs,
        updatedAt: serverTimestamp(),
      });
      outcome = 'claimed';
    });
    return { status: outcome };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message.toLowerCase() : '';
    const isPermissionError = rawMsg.includes('permission') || rawMsg.includes('insufficient');
    if (recalibrateOnReject && isPermissionError) {
      try {
        const roomSnap = await getDocFromServer(roomRef);
        if (!roomSnap.exists()) return { status: 'inactive' };
        const room = roomSnap.data() as ChessRoomDoc;
        if (room.status !== 'active' || room.baseSeconds === 0) {
          return { status: 'inactive' };
        }
        const seat = getPlayerSeat(room, uid);
        if (seat) {
          const myPresenceRef = doc(db, 'chessRooms', code, 'presence', uid);
          const t0 = Date.now();
          await setDoc(myPresenceRef, {
            uid,
            seat,
            online: true,
            lastSeen: serverTimestamp(),
          });
          const t1 = Date.now();
          const mySnap = await getDocFromServer(myPresenceRef);
          const serverNowMs = (mySnap.data() as RoomPresenceDoc | undefined)?.lastSeen?.toMillis?.();
          if (typeof serverNowMs === 'number') {
            return {
              status: 'rejected',
              correctedOffsetMs: serverNowMs - Math.round((t0 + t1) / 2),
            };
          }
        }
      } catch {
        // Ignore transient diagnostic failures; caller will retry cleanly
      }
    }
    // Server rules reject premature claims automatically; caller retries cleanly until truly expired
    return { status: 'rejected' };
  }
}

export async function claimOnlineAbandonment(
  roomCode: string,
  uid: string,
  serverOffsetMs = 0
): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const roomRef = doc(db, 'chessRooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as ChessRoomDoc;
      const seat = getPlayerSeat(room, uid);
      if (!seat || room.status !== 'active') return;
      const oppUid = seat === 'w' ? room.blackUid : room.whiteUid;
      if (!oppUid) return;

      // Read opponent presence inside transaction to avoid firing a premature claim
      const oppPresenceRef = doc(db, 'chessRooms', code, 'presence', oppUid);
      const oppSnap = await tx.get(oppPresenceRef);
      const estimatedNow = Date.now() + serverOffsetMs;
      if (oppSnap.exists()) {
        const oppPresence = oppSnap.data() as RoomPresenceDoc;
        const lastSeenMs = oppPresence.lastSeen?.toMillis?.();
        if (lastSeenMs && estimatedNow - lastSeenMs < RECONNECT_GRACE_SECONDS * 1000) {
          const elapsed = Math.max(0, Math.floor((estimatedNow - lastSeenMs) / 1000));
          const waitLeft = Math.max(1, RECONNECT_GRACE_SECONDS - elapsed);
          throw new AbandonmentSyncError(
            `Your opponent sent a recent heartbeat (${elapsed}s / ${RECONNECT_GRACE_SECONDS}s) — please wait ${waitLeft}s more before claiming victory.`
          );
        }
      } else {
        const turnStartMs = room.turnStartedAt?.toMillis?.();
        if (turnStartMs && estimatedNow - turnStartMs < RECONNECT_GRACE_SECONDS * 1000) {
          const elapsed = Math.max(0, Math.floor((estimatedNow - turnStartMs) / 1000));
          const waitLeft = Math.max(1, RECONNECT_GRACE_SECONDS - elapsed);
          throw new AbandonmentSyncError(
            `Waiting for ${RECONNECT_GRACE_SECONDS}s before claiming victory (${elapsed}s elapsed — ${waitLeft}s left).`
          );
        }
      }

      tx.update(roomRef, {
        status: 'finished',
        winner: seat,
        endReason: 'Opponent Disconnected',
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof AbandonmentSyncError) {
      throw err;
    }
    const rawMsg = err instanceof Error ? err.message.toLowerCase() : '';
    if (rawMsg.includes('permission') || rawMsg.includes('insufficient')) {
      // Recalibrate server time & inspect live server state once so clock skew never misleads the UI
      try {
        const roomSnap = await getDocFromServer(roomRef);
        if (roomSnap.exists()) {
          const room = roomSnap.data() as ChessRoomDoc;
          const seat = getPlayerSeat(room, uid);
          if (room.status !== 'active') {
            throw new AbandonmentSyncError('This match has already ended.');
          }
          if (seat) {
            const myPresenceRef = doc(db, 'chessRooms', code, 'presence', uid);
            const oppUid = seat === 'w' ? room.blackUid : room.whiteUid;
            const oppPresenceRef = doc(db, 'chessRooms', code, 'presence', oppUid);

            const t0 = Date.now();
            await setDoc(myPresenceRef, {
              uid,
              seat,
              online: true,
              lastSeen: serverTimestamp(),
            });
            const t1 = Date.now();

            const [mySnap, oppSnap] = await Promise.all([
              getDocFromServer(myPresenceRef),
              oppUid ? getDocFromServer(oppPresenceRef) : Promise.resolve(null),
            ]);

            const serverNowMs = (mySnap.data() as RoomPresenceDoc | undefined)?.lastSeen?.toMillis?.();
            const correctedOffsetMs =
              typeof serverNowMs === 'number'
                ? serverNowMs - Math.round((t0 + t1) / 2)
                : undefined;

            if (typeof serverNowMs === 'number') {
              const oppData = oppSnap?.exists() ? (oppSnap.data() as RoomPresenceDoc) : null;
              const oppRefMs = oppData?.lastSeen?.toMillis?.() ?? room.turnStartedAt?.toMillis?.();
              if (typeof oppRefMs === 'number') {
                const serverElapsedSec = Math.max(0, Math.floor((serverNowMs - oppRefMs) / 1000));
                if (serverElapsedSec < RECONNECT_GRACE_SECONDS) {
                  const waitLeft = RECONNECT_GRACE_SECONDS - serverElapsedSec;
                  throw new AbandonmentSyncError(
                    oppData?.online
                      ? `Your opponent reconnected recently (${serverElapsedSec}s / ${RECONNECT_GRACE_SECONDS}s on server) — wait ${waitLeft}s more if they stay offline.`
                      : `Server clock shows ${serverElapsedSec}s / ${RECONNECT_GRACE_SECONDS}s since your opponent's last activity — wait ${waitLeft}s more before claiming victory.`,
                    correctedOffsetMs
                  );
                }
              }
              throw new AbandonmentSyncError(
                'Could not claim victory right now (permission check failed on the server). Refresh the room and try again.',
                correctedOffsetMs
              );
            }
          }
        }
      } catch (diagErr) {
        if (diagErr instanceof AbandonmentSyncError) {
          throw diagErr;
        }
      }
    }
    if (
      err instanceof Error &&
      !rawMsg.includes('permission') &&
      !rawMsg.includes('insufficient')
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `chessRooms/${code}#claimAbandonment`);
  }
}

export async function cancelWaitingRoom(roomCode: string, uid: string): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const roomRef = doc(db, 'chessRooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as ChessRoomDoc;
      if (room.status !== 'waiting' || room.creatorUid !== uid) return;
      tx.update(roomRef, {
        status: 'abandoned',
        endReason: 'Room Cancelled',
        updatedAt: serverTimestamp(),
      });
    });
    clearLastOnlineRoomCode();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chessRooms/${code}#cancelWaiting`);
  }
}

export async function writeRoomPresence(
  roomCode: string,
  uid: string,
  seat: 'w' | 'b',
  online: boolean
): Promise<boolean> {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const presenceRef = doc(db, 'chessRooms', code, 'presence', uid);
  try {
    await setDoc(presenceRef, {
      uid,
      seat,
      online,
      lastSeen: serverTimestamp(),
    });
    return true;
  } catch {
    // Heartbeats are best-effort; never interrupt gameplay on transient network drops
    return false;
  }
}

export async function fetchResumableRoom(uid: string): Promise<UserRoomRefDoc | null> {
  const db = getFirebaseDb();
  try {
    // Check local saved room code first for zero-latency resume
    const savedCode = getLastOnlineRoomCode();
    if (savedCode) {
      const snap = await getDoc(doc(db, 'chessRooms', savedCode));
      if (snap.exists()) {
        const room = snap.data() as ChessRoomDoc;
        const seat = getPlayerSeat(room, uid);
        if (seat && (room.status === 'waiting' || room.status === 'active')) {
          return {
            roomCode: room.roomCode,
            seat,
            opponentName: seat === 'w' ? room.blackName : room.whiteName,
            status: room.status,
            updatedAt: room.updatedAt,
          };
        }
      }
    }

    // Fall back to user's own room index (bounded single-field query — no composite index needed)
    const q = query(
      collection(db, 'users', uid, 'rooms'),
      orderBy('updatedAt', 'desc'),
      limit(5)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const ref = d.data() as UserRoomRefDoc;
      if (ref.status !== 'waiting' && ref.status !== 'active') continue;
      const roomSnap = await getDoc(doc(db, 'chessRooms', ref.roomCode));
      if (roomSnap.exists()) {
        const room = roomSnap.data() as ChessRoomDoc;
        const seat = getPlayerSeat(room, uid);
        if (seat && (room.status === 'waiting' || room.status === 'active')) {
          saveLastOnlineRoomCode(room.roomCode);
          return {
            roomCode: room.roomCode,
            seat,
            opponentName: seat === 'w' ? room.blackName : room.whiteName,
            status: room.status,
            updatedAt: room.updatedAt,
          };
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function subscribeToOnlineRoom(
  roomCode: string,
  onData: (room: ChessRoomDoc | null, fromCache: boolean, hasPendingWrites: boolean) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const roomRef = doc(db, 'chessRooms', code);
  return onSnapshot(
    roomRef,
    { includeMetadataChanges: true },
    (snap) => {
      if (!snap.exists()) {
        onData(null, snap.metadata.fromCache, snap.metadata.hasPendingWrites);
        return;
      }
      onData(snap.data() as ChessRoomDoc, snap.metadata.fromCache, snap.metadata.hasPendingWrites);
    },
    (err) => {
      onError(err);
    }
  );
}

export function subscribeToOnlineMoves(
  roomCode: string,
  onData: (moves: ChessMoveDoc[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const q = query(
    collection(db, 'chessRooms', code, 'moves'),
    orderBy('ply', 'asc'),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as ChessMoveDoc));
    },
    (err) => {
      onError(err);
    }
  );
}

export function subscribeToRoomPresence(
  roomCode: string,
  onData: (presence: Map<string, RoomPresenceDoc>, hasPendingWrites: boolean) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const code = normalizeRoomCode(roomCode);
  const db = getFirebaseDb();
  const q = query(collection(db, 'chessRooms', code, 'presence'), limit(4));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      const map = new Map<string, RoomPresenceDoc>();
      for (const d of snap.docs) {
        const data = d.data() as RoomPresenceDoc;
        map.set(d.id, data);
      }
      onData(map, snap.metadata.hasPendingWrites);
    },
    (err) => {
      onError(err);
    }
  );
}
