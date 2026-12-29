import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { ThreeChessBoard } from '@/src/features/chess/arena_3d/ThreeChessBoard';
import { WoodenChessPiece } from './WoodenChessPiece';
import { computeCapturedPieces } from './types';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

export interface Wooden3DChessboardProps {
  fen: string;
  flipped?: boolean;
  interactive?: boolean;
  showLegalMoves?: boolean;
  lastMove?: { from: string; to: string } | null;
  hintMove?: { from: string; to: string } | null;
  enable3D?: boolean;
  cameraYaw?: number;
  perspectiveTilt?: number;
  reducedMotion?: boolean;
  allowedColor?: 'w' | 'b';
  theme?: 'classic' | 'futuristic';
  onMove?: (from: Square, to: Square, promotion?: PieceSymbol) => boolean | void;
  onBlockedTap?: (sq: Square, reason: 'not-turn' | 'not-your-color' | 'inactive') => void;
}

/**
 * Reusable wrapper that embeds the realistic Three.js 3D wooden chessboard
 * (pale maple & charcoal-brown squares, raised bevelled frame, side trays,
 * carved Staunton pieces with gold accents) inside the existing Two Player
 * and Online Multiplayer pages while keeping their surrounding UI unchanged.
 */
export const Wooden3DChessboard: React.FC<Wooden3DChessboardProps> = ({
  fen,
  flipped = false,
  interactive = true,
  showLegalMoves = true,
  lastMove = null,
  hintMove = null,
  enable3D = true,
  cameraYaw = 0,
  perspectiveTilt = 22,
  reducedMotion = false,
  allowedColor,
  theme = 'classic',
  onMove,
  onBlockedTap,
}) => {
  const isFuturistic = theme === 'futuristic';
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{
    from: Square;
    to: Square;
    color: 'w' | 'b';
  } | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  // Clear selection whenever position changes externally (e.g. opponent online move, undo, restart)
  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromo(null);
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare || !showLegalMoves) return new Map<string, boolean>();
    try {
      const moves = chess.moves({ square: selectedSquare, verbose: true });
      const map = new Map<string, boolean>();
      for (const m of moves) {
        map.set(m.to, Boolean(m.captured));
      }
      return map;
    } catch {
      return new Map<string, boolean>();
    }
  }, [chess, selectedSquare, showLegalMoves]);

  const checkedKingSquare = useMemo(() => {
    if (!chess.isCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = board[r][f];
        if (p && p.type === 'k' && p.color === turn) {
          return `${FILES[f]}${8 - r}` as Square;
        }
      }
    }
    return null;
  }, [chess]);

  const validHintMove = useMemo(() => {
    if (!hintMove || hintMove.from === hintMove.to) return null;
    if (!/^[a-h][1-8]$/.test(hintMove.from) || !/^[a-h][1-8]$/.test(hintMove.to)) return null;
    try {
      const legalMoves = chess.moves({ verbose: true });
      const found = legalMoves.find(
        (m) => m.from === hintMove.from && m.to === hintMove.to
      );
      return found ? { from: found.from, to: found.to } : null;
    } catch {
      return null;
    }
  }, [chess, hintMove]);

  const capturedSummary = useMemo(() => computeCapturedPieces(fen), [fen]);

  // Map existing toolbar perspective modes cleanly onto 3D camera tilt angles
  const cameraTiltDeg = !enable3D
    ? 85
    : isFuturistic
      ? perspectiveTilt >= 34
        ? 42
        : 61
      : perspectiveTilt >= 34
        ? 35
        : 47;

  const canSelectPiece = useCallback(
    (sq: Square) => {
      if (!interactive || chess.isGameOver()) return false;
      const piece = chess.get(sq);
      if (!piece) return false;
      if (allowedColor && piece.color !== allowedColor) return false;
      return piece.color === chess.turn();
    },
    [allowedColor, chess, interactive]
  );

  const tryExecuteMove = useCallback(
    (from: Square, to: Square): boolean => {
      const piece = chess.get(from);
      if (!piece) return false;
      const legal = chess.moves({ square: from, verbose: true });
      const matching = legal.filter((m) => m.to === to);
      if (matching.length === 0) return false;

      if (matching.some((m) => Boolean(m.promotion))) {
        setPendingPromo({ from, to, color: piece.color });
        return true;
      }

      onMove?.(from, to);
      setSelectedSquare(null);
      return true;
    },
    [chess, onMove]
  );

  const handleSquareTap = useCallback(
    (sq: Square) => {
      if (pendingPromo || chess.isGameOver()) return;

      if (!interactive) {
        const piece = chess.get(sq);
        if (piece) {
          if (allowedColor && piece.color !== allowedColor) {
            onBlockedTap?.(sq, 'not-your-color');
          } else {
            onBlockedTap?.(sq, 'inactive');
          }
        }
        return;
      }

      if (selectedSquare && selectedSquare !== sq) {
        if (tryExecuteMove(selectedSquare, sq)) return;
      }

      if (selectedSquare === sq) {
        setSelectedSquare(null);
        return;
      }

      if (canSelectPiece(sq)) {
        setSelectedSquare(sq);
      } else {
        const piece = chess.get(sq);
        if (piece) {
          if (allowedColor && piece.color !== allowedColor) {
            onBlockedTap?.(sq, 'not-your-color');
          } else if (piece.color !== chess.turn()) {
            onBlockedTap?.(sq, 'not-turn');
          }
        }
        setSelectedSquare(null);
      }
    },
    [allowedColor, canSelectPiece, chess, interactive, onBlockedTap, pendingPromo, selectedSquare, tryExecuteMove]
  );

  return (
    <div
      className={`relative -mx-3 w-[calc(100%+24px)] sm:mx-0 sm:w-full aspect-[1/1.03] sm:aspect-[1.05/1] min-h-[340px] sm:min-h-[480px] max-h-[76vh] sm:max-h-[740px] lg:max-h-[780px] xl:max-h-[840px] 2xl:max-h-[900px] rounded-none sm:rounded-2xl overflow-hidden select-none ${
        isFuturistic
          ? 'bg-[radial-gradient(circle_at_50%_46%,#0B1428_0%,#060D1D_62%,#030712_100%)] sm:border sm:border-[#2C95FF]/35 sm:shadow-[0_12px_36px_rgba(2,8,24,0.65)]'
          : ''
      }`}
    >
      <ThreeChessBoard
        fen={fen}
        selectedSquare={selectedSquare}
        legalTargets={legalTargets}
        lastMove={lastMove}
        checkedKingSquare={checkedKingSquare}
        capturedBlack={capturedSummary.capturedByWhite}
        capturedWhite={capturedSummary.capturedByBlack}
        interactive={interactive && !pendingPromo}
        reportAllTaps={Boolean(onBlockedTap)}
        allowedColor={allowedColor}
        onDirectMove={tryExecuteMove}
        onSquareTap={handleSquareTap}
        flipped={flipped}
        cameraYawDeg={cameraYaw}
        cameraTiltDeg={cameraTiltDeg}
        transparentBackdrop
        reducedMotion={reducedMotion}
        hintMove={validHintMove}
        showSideTrays={false}
        compactFraming={true}
        theme={theme}
      />

      {/* Pawn Promotion Overlay (no backdrop-filter over WebGL) */}
      {pendingPromo && (
        <div
          className={`absolute inset-0 z-50 rounded-none sm:rounded-2xl flex flex-col items-center justify-center p-4 ${
            isFuturistic ? 'bg-[#040B1A]/94' : 'bg-[#070B1E]/92'
          }`}
        >
          <p
            className={`text-sm font-bold mb-3 tracking-wide ${
              isFuturistic ? 'text-[#F2C964]' : 'text-[#F3DFBD]'
            }`}
          >
            Promote {pendingPromo.color === 'w' ? 'White' : 'Black'} Pawn
          </p>
          <div className="flex gap-2.5">
            {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((piece) => (
              <button
                key={piece}
                type="button"
                aria-label={`Promote to ${piece}`}
                onClick={() => {
                  onMove?.(pendingPromo.from, pendingPromo.to, piece);
                  setPendingPromo(null);
                  setSelectedSquare(null);
                }}
                className={`w-14 h-14 rounded-xl border p-2 cursor-pointer transition-transform active:scale-95 shadow-lg flex items-end justify-center ${
                  isFuturistic
                    ? 'bg-[#10264F] hover:bg-[#183873] border-[#D4AF57]/80'
                    : 'bg-[#4E2C16] hover:bg-[#6E4224] border-[#E8CE9E]/70'
                }`}
              >
                <WoodenChessPiece type={piece} color={pendingPromo.color} variant="icon" />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setPendingPromo(null);
              setSelectedSquare(null);
            }}
            className="mt-3 text-xs text-slate-300 hover:text-white cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
};
