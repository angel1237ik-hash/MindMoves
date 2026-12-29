# MindMoves Online Multiplayer — Security Specification

## 1. Data Invariants
1. **No anonymous room scraping**: `list` on `/chessRooms` is always denied. Users can only `get` a room if they already hold a seat (`whiteUid`, `blackUid`, or `creatorUid`) or if the room is currently `waiting` and they know the exact 6-character room code.
2. **Seat exclusivity (max 2 players)**: Once `whiteUid` and `blackUid` are filled and `status == 'active'`, no third player can read, join, move, offer draw, resign, or read move history/presence.
3. **Turn integrity & anti-double-move**: Only the authenticated UID holding the seat matching `existing().turn` may submit a move. `incoming().ply` must equal `existing().ply + 1` and `incoming().turn` must flip (`'w' <-> 'b'`).
4. **Atomic move + history write**: Every room `move` update requires `existsAfter` on `/chessRooms/{roomId}/moves/{ply}`, and every move document `create` verifies its parent room's post-write state (`getAfter`) matches its `ply`, `color`, `from`, `to`, `san`, `uci`, and `playerUid`.
5. **Immutability**: `roomCode`, `creatorUid`, `preferredColor`, `timeControlId`, `baseSeconds`, `incrementSeconds`, `hintsAllowed`, `createdAt`, `expiresAt`, and filled seat UIDs (`whiteUid`, `blackUid`) can never be changed after being set. Move documents cannot be updated or deleted.
6. **Terminal state locking**: Once `status` becomes `'finished'` or `'abandoned'`, no further updates to `/chessRooms/{roomId}` or new moves are allowed.
7. **Server-time clock integrity**: All timestamps (`createdAt`, `updatedAt`, `turnStartedAt`, `lastSeen`) must equal `request.time`. Claiming a timeout is only allowed when `baseSeconds > 0` and `request.time >= existing().turnStartedAt + duration.value(activeMs, 'ms')`. Claiming abandonment is only allowed after the opponent's `presence.lastSeen` is at least 90 seconds old.
8. **Zero PII exposure**: No emails, phone numbers, or contact details are stored on room, move, or presence documents. User room indexes under `/users/{uid}/rooms/{roomId}` are strictly owner-only.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated room create**: `{ roomCode: "ABC234", ... }` with `request.auth == null`.
2. **Identity spoofing on create**: `creatorUid: "victim_uid"` while `request.auth.uid == "attacker_uid"`.
3. **Shadow/ghost field injection**: Room create or update containing extra field `isVerified: true` or `adminOverride: true`.
4. **Room listing / scraping**: `getDocs(collection(db, "chessRooms"))`.
5. **Third-player hijack**: `uidC` attempts `join` update on an `active` room where `whiteUid == uidA` and `blackUid == uidB`.
6. **Moving out of turn**: `whiteUid` attempts a move when `existing().turn == 'b'`.
7. **Double move / stale ply**: `whiteUid` submits `ply: 1` when `existing().ply == 1`, or skips to `ply: 3`.
8. **Move without history record**: Room update changes `fen`, `turn`, `ply` without atomically creating `/moves/{ply}`.
9. **Tampering with past move**: Calling `updateDoc` or `deleteDoc` on `/chessRooms/ABC234/moves/1`.
10. **Premature timeout claim**: Calling timeout update before `request.time >= turnStartedAt + activeMs`.
11. **Post-game state rewrite**: Attempting to update `winner`, `fen`, or `status` on a room with `status == 'finished'`.
12. **Poisoned ID / oversized payload**: Document ID `"../evil$"` or `whiteName` of 500 characters or `fen` of 1,000 characters.

## 3. Red Team Audit Summary
- **Identity Spoofing**: Closed via `incoming().creatorUid == request.auth.uid`, `playerUid == request.auth.uid`, and seat checks against `request.auth.uid`.
- **State Shortcutting**: Closed via explicit action branches (`join`, `move`, `offerDraw`, `declineDraw`, `acceptDraw`, `resign`, `claimTimeout`, `claimAbandonment`, `cancelWaiting`) and terminal state lock (`existing().status != 'finished' && existing().status != 'abandoned'`).
- **Resource Poisoning**: Closed via `isValidId()`, `.size()` checks on every string, exact `hasAll`/`hasOnly` key allowlists, and no arbitrary arrays.
- **Note on Chess Rule Engine Validation**: Because this deployment uses Client Firebase SDK + Firestore Security Rules (no Cloud Functions / Admin SDK IAM on Starter Tier), Firestore rules enforce authentication, membership, turn order, seat exclusivity, monotonic ply, atomic move logs, draw/resign/timeout math, and terminal locks, while `chess.js` verifies move legality on both the sending client before transaction commit and the receiving client on snapshot receipt. Full server-side chess engine validation would require Cloud Functions on a Blaze-plan Firebase project.
