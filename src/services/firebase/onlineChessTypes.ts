import type { Timestamp } from 'firebase/firestore';
import type { TimeControlId } from '@/src/features/chess/two_player/types';

export type PreferredColor = 'w' | 'b' | 'auto';
export type OnlineRoomStatus = 'waiting' | 'active' | 'finished' | 'abandoned';

export const ONLINE_ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ONLINE_ROOM_CODE_LENGTH = 6;
export const ONLINE_ROOM_CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;
export const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Opponent presence older than 45s is displayed as disconnected */
export const STALE_PRESENCE_MS = 45_000;
/** Heartbeat frequency while tab is visible and online */
export const HEARTBEAT_INTERVAL_MS = 20_000;
/** Grace period before the remaining player may claim victory by abandonment */
export const RECONNECT_GRACE_SECONDS = 90;
/** Waiting rooms expire automatically after 24 hours */
export const ROOM_EXPIRY_HOURS = 24;

export interface ChessRoomDoc {
  roomCode: string;
  creatorUid: string;
  preferredColor: PreferredColor;
  whiteUid: string;
  blackUid: string;
  whiteName: string;
  blackName: string;
  whiteAvatar: string;
  blackAvatar: string;
  status: OnlineRoomStatus;
  timeControlId: TimeControlId;
  baseSeconds: number;
  incrementSeconds: number;
  fen: string;
  turn: 'w' | 'b';
  ply: number;
  whiteMs: number;
  blackMs: number;
  turnStartedAt: Timestamp | null;
  lastMoveFrom: string;
  lastMoveTo: string;
  lastMoveSan: string;
  lastMoveUci: string;
  lastMoveBy: string;
  isCheck: boolean;
  isCheckmate: boolean;
  winner: 'w' | 'b' | 'draw' | '';
  endReason: string;
  drawOfferBy: 'w' | 'b' | '';
  hintsAllowed: boolean;
  expiresAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChessMoveDoc {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  playerUid: string;
  playerName: string;
  san: string;
  from: string;
  to: string;
  promotion: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  captured: string;
  isCheck: boolean;
  isCheckmate: boolean;
  clockAfterMs: number;
  createdAt: Timestamp | null;
}

export interface RoomPresenceDoc {
  uid: string;
  seat: 'w' | 'b';
  online: boolean;
  lastSeen: Timestamp | null;
}

export interface UserRoomRefDoc {
  roomCode: string;
  seat: 'w' | 'b' | 'pending';
  opponentName: string;
  status: OnlineRoomStatus;
  updatedAt: Timestamp | null;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ONLINE_ROOM_CODE_LENGTH);
}

export function isValidOnlineRoomCode(code: string): boolean {
  return ONLINE_ROOM_CODE_REGEX.test(code);
}

export function generateRoomCode(): string {
  const bytes = new Uint8Array(ONLINE_ROOM_CODE_LENGTH);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < bytes.length; i++) {
    code += ONLINE_ROOM_CODE_ALPHABET[bytes[i] % ONLINE_ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function sanitizePlayerName(raw: string, fallback = 'Player'): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizeAvatarUrl(raw: string | null | undefined, fallback: string): string {
  const trimmed = (raw ?? '').trim();
  if (
    /^\/src\/assets\/images\/[a-zA-Z0-9_\-]+\.(jpg|jpeg|png|webp)$/.test(trimmed) ||
    (/^https:\/\/[a-zA-Z0-9.\-/:%_=?&+]+$/.test(trimmed) && trimmed.length <= 240)
  ) {
    return trimmed;
  }
  return fallback;
}

const ONLINE_NAME_STORAGE_KEY = 'mm_online_player_name_v1';
const ONLINE_AVATAR_STORAGE_KEY = 'mm_online_player_avatar_v1';

const PLACEHOLDER_NAMES = new Set([
  '',
  'player',
  'player1',
  'player 1',
  'player2',
  'player 2',
  'player123',
  'guest',
]);

export function isPlaceholderPlayerName(raw: string | null | undefined): boolean {
  const normalized = (raw ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return PLACEHOLDER_NAMES.has(normalized);
}

export function getSavedOnlinePlayerName(): string {
  try {
    const raw = localStorage.getItem(ONLINE_NAME_STORAGE_KEY);
    if (!raw) return '';
    const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 20);
    return isPlaceholderPlayerName(cleaned) ? '' : cleaned;
  } catch {
    return '';
  }
}

export function saveOnlinePlayerName(name: string): void {
  try {
    const cleaned = name.trim().replace(/\s+/g, ' ').slice(0, 20);
    if (cleaned.length > 0 && !isPlaceholderPlayerName(cleaned)) {
      localStorage.setItem(ONLINE_NAME_STORAGE_KEY, cleaned);
    }
  } catch {
    // ignore storage errors
  }
}

export function getSavedOnlineAvatar(fallback: string): string {
  try {
    const raw = localStorage.getItem(ONLINE_AVATAR_STORAGE_KEY);
    if (!raw) return fallback;
    return sanitizeAvatarUrl(raw, fallback);
  } catch {
    return fallback;
  }
}

export function saveOnlineAvatar(avatar: string): void {
  try {
    if (avatar) {
      localStorage.setItem(ONLINE_AVATAR_STORAGE_KEY, avatar);
    }
  } catch {
    // ignore storage errors
  }
}

export class DuplicateRoomNameError extends Error {
  public readonly takenName: string;

  constructor(takenName: string) {
    super(`"${takenName}" is already taken by your opponent in this room. Please enter a different name.`);
    this.name = 'DuplicateRoomNameError';
    this.takenName = takenName;
  }
}

export class AbandonmentSyncError extends Error {
  public readonly correctedOffsetMs?: number;

  constructor(message: string, correctedOffsetMs?: number) {
    super(message);
    this.name = 'AbandonmentSyncError';
    this.correctedOffsetMs = correctedOffsetMs;
  }
}

export function getPlayerSeat(room: ChessRoomDoc, uid: string | null | undefined): 'w' | 'b' | null {
  if (!uid) return null;
  if (room.whiteUid === uid) return 'w';
  if (room.blackUid === uid) return 'b';
  return null;
}

export type OnlineErrorContext =
  | 'create'
  | 'join'
  | 'move'
  | 'claim-win'
  | 'draw'
  | 'resign'
  | 'cancel'
  | 'room';

export function formatOnlineError(
  err: unknown,
  fallback = 'Something went wrong. Please try again.',
  context?: OnlineErrorContext
): string {
  if (err instanceof DuplicateRoomNameError || err instanceof AbandonmentSyncError) {
    return err.message;
  }
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.startsWith('{') && raw.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      const inner = (parsed.error ?? '').toLowerCase();
      if (inner.includes('permission') || inner.includes('insufficient')) {
        switch (context) {
          case 'claim-win':
            return 'The server says your opponent has not been disconnected for 90 seconds yet — please wait a bit longer.';
          case 'move':
            return 'Could not save your move (server rejected the update). Refresh the room and try again.';
          case 'draw':
            return 'Draw action is not available right now — wait for the board to sync.';
          case 'resign':
            return 'Could not resign right now — the match may already have ended.';
          case 'join':
            return 'Could not join this room — it may be full, closed, or expired.';
          case 'create':
            return 'Could not create the room — please check that you are signed in and try again.';
          default:
            return 'This action is not allowed for your seat or the game state has changed.';
        }
      }
      if (inner.includes('offline') || inner.includes('unavailable')) {
        return 'Connection lost. Please check your internet connection.';
      }
    } catch {
      return fallback;
    }
  }
  return raw.length > 0 && raw.length < 180 ? raw : fallback;
}
