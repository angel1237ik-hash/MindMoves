import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { WoodenChessPiece } from './WoodenChessPiece';

interface CapturedGhost {
  square: string;
  type: PieceSymbol;
  color: 'w' | 'b';
  key: number;
}

interface WoodenChessboardProps {
  fen: string;
  flipped?: boolean;
  interactive?: boolean;
  showCoordinates?: boolean;
  showLegalMoves?: boolean;
  lastMove?: { from: string; to: string } | null;
  hintMove?: { from: string; to: string } | null;
  /** Floating 3D stage settings (strictly visual, never alters chess coordinates) */
  enable3D?: boolean;
  cameraYaw?: number; // -45 to +45 degrees
  perspectiveTilt?: number; // 0 (flat) to 40 (dramatic) degrees
  floating?: boolean;
  reducedMotion?: boolean;
  /** Optional explicit capture ghost triggered by parent gameplay screen */
  lastCapture?: CapturedGhost | null;
  /** Optional seat restriction (used in online multiplayer so each player only moves their own color) */
  allowedColor?: 'w' | 'b';
  onMove?: (from: Square, to: Square, promotion?: PieceSymbol) => boolean | void;
  onBlockedTap?: (sq: Square, reason: 'not-turn' | 'not-your-color' | 'inactive') => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

/** Deterministic per-square veneer offset so every square shows unique natural grain */
const SQUARE_OFFSETS: ReadonlyArray<string> = [
  '12% 18%',
  '68% 34%',
  '34% 76%',
  '82% 62%',
  '48% 14%',
  '22% 52%',
  '74% 84%',
  '56% 42%',
];

const SLAB_DEPTH = 18; // px thickness of floating walnut wooden slab

/**
 * Floating 3D Realistic Wooden Chessboard:
 * - Physical dark walnut slab thickness (front, back, left, right 3D edges + base)
 * - Soft suspended breathing shadow + subtle purple & cyan arena edge glow
 * - Cream maple inlay border & natural cream/brown veneer squares
 * - Upright counter-rotated carved Staunton wooden pieces
 * - Smooth piece slide animation, lift on select, capture vanish ghost, pulsing check glow
 * - Camera yaw & perspective tilt strictly decoupled from chess.js state
 */
export const WoodenChessboard: React.FC<WoodenChessboardProps> = ({
  fen,
  flipped = false,
  interactive = true,
  showCoordinates = true,
  showLegalMoves = true,
  lastMove = null,
  hintMove = null,
  enable3D = true,
  cameraYaw = 0,
  perspectiveTilt = 22,
  floating = true,
  reducedMotion = false,
  lastCapture = null,
  allowedColor,
  onMove,
  onBlockedTap,
}) => {
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [draggingSquare, setDraggingSquare] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{
    from: Square;
    to: Square;
    color: 'w' | 'b';
  } | null>(null);

  // Track subtle piece-glide animation offsets when a legal move lands
  const prevLastMoveKeyRef = useRef<string | null>(null);
  const [slideAnim, setSlideAnim] = useState<{
    toSq: string;
    dxPct: number;
    dyPct: number;
    active: boolean;
  } | null>(null);

  // Local capture ghost timer so animation auto-clears cleanly
  const [visibleGhost, setVisibleGhost] = useState<CapturedGhost | null>(null);

  useEffect(() => {
    if (!lastCapture || reducedMotion) {
      setVisibleGhost(null);
      return;
    }
    setVisibleGhost(lastCapture);
    const id = window.setTimeout(() => {
      setVisibleGhost((prev) => (prev?.key === lastCapture.key ? null : prev));
    }, 390);
    return () => window.clearTimeout(id);
  }, [lastCapture, reducedMotion]);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  // Trigger smooth slide transition for the newly moved piece
  useEffect(() => {
    const moveKey = lastMove ? `${lastMove.from}-${lastMove.to}-${fen.split(' ')[0]}` : null;
    if (!lastMove || reducedMotion || moveKey === prevLastMoveKeyRef.current) {
      prevLastMoveKeyRef.current = moveKey;
      return;
    }
    prevLastMoveKeyRef.current = moveKey;

    const toCoords = (sq: string) => {
      const f = FILES.indexOf(sq[0]);
      const r = parseInt(sq[1], 10) - 1;
      return {
        col: flipped ? 7 - f : f,
        row: flipped ? r : 7 - r,
      };
    };
    const fromPos = toCoords(lastMove.from);
    const toPos = toCoords(lastMove.to);
    const dxPct = (fromPos.col - toPos.col) * 100;
    const dyPct = (fromPos.row - toPos.row) * 100;
    if (dxPct === 0 && dyPct === 0) return;

    setSlideAnim({ toSq: lastMove.to, dxPct, dyPct, active: true });
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setSlideAnim((prev) =>
          prev && prev.toSq === lastMove.to ? { ...prev, active: false } : prev
        );
      });
    });
    const clearId = window.setTimeout(() => {
      setSlideAnim((prev) => (prev && prev.toSq === lastMove.to ? null : prev));
    }, 320);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(clearId);
    };
  }, [fen, flipped, lastMove, reducedMotion]);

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
    const b = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = b[r][f];
        if (p && p.type === 'k' && p.color === turn) {
          return `${FILES[f]}${8 - r}`;
        }
      }
    }
    return null;
  }, [chess]);

  // Verify hint arrow legality against current FEN before rendering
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

  const hintArrowGeometry = useMemo(() => {
    if (!validHintMove) return null;
    const toCoords = (sq: string) => {
      const fileIdx = FILES.indexOf(sq[0]);
      const rankIdx = parseInt(sq[1], 10) - 1;
      const col = flipped ? 7 - fileIdx : fileIdx;
      const row = flipped ? rankIdx : 7 - rankIdx;
      return { x: (col + 0.5) * 100, y: (row + 0.5) * 100 };
    };

    const start = toCoords(validHintMove.from);
    const end = toCoords(validHintMove.to);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return null;

    const ux = dx / dist;
    const uy = dy / dist;
    const perpX = -uy;
    const perpY = ux;

    const startX = start.x + ux * 16;
    const startY = start.y + uy * 16;
    const tipX = end.x - ux * 6;
    const tipY = end.y - uy * 6;
    const headLen = 34;
    const headHalfWidth = 22;
    const shaftEndX = tipX - ux * (headLen - 4);
    const shaftEndY = tipY - uy * (headLen - 4);

    const headBaseX = tipX - ux * headLen;
    const headBaseY = tipY - uy * headLen;
    const leftX = headBaseX + perpX * headHalfWidth;
    const leftY = headBaseY + perpY * headHalfWidth;
    const rightX = headBaseX - perpX * headHalfWidth;
    const rightY = headBaseY - perpY * headHalfWidth;

    return {
      startCenter: start,
      startX,
      startY,
      shaftEndX,
      shaftEndY,
      headPoints: `${tipX},${tipY} ${leftX},${leftY} ${rightX},${rightY}`,
    };
  }, [flipped, validHintMove]);

  const displayRanks = flipped ? [...RANKS].reverse() : RANKS;
  const displayFiles = flipped ? [...FILES].reverse() : FILES;

  const canSelectPiece = (square: Square) => {
    if (!interactive || chess.isGameOver()) return false;
    const piece = chess.get(square);
    if (!piece) return false;
    if (allowedColor && piece.color !== allowedColor) return false;
    return piece.color === chess.turn();
  };

  const tryExecuteMove = (from: Square, to: Square) => {
    const piece = chess.get(from);
    if (!piece) return false;
    const legal = chess.moves({ square: from, verbose: true });
    const matching = legal.filter((m) => m.to === to);
    if (matching.length === 0) return false;

    const needsPromo = matching.some((m) => Boolean(m.promotion));
    if (needsPromo) {
      setPendingPromo({ from, to, color: piece.color });
      return true;
    }

    onMove?.(from, to);
    setSelectedSquare(null);
    return true;
  };

  const handleSquareClick = (sq: Square) => {
    if (chess.isGameOver()) return;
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
      const moved = tryExecuteMove(selectedSquare, sq);
      if (moved) return;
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
  };

  const handleDragStart = (e: React.DragEvent, sq: Square) => {
    if (!canSelectPiece(sq)) {
      e.preventDefault();
      return;
    }
    setDraggingSquare(sq);
    setSelectedSquare(sq);
    e.dataTransfer.setData('text/plain', sq);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (e: React.DragEvent, targetSq: Square) => {
    e.preventDefault();
    const from = (e.dataTransfer.getData('text/plain') || draggingSquare) as Square | null;
    setDraggingSquare(null);
    if (from && from !== targetSq) {
      tryExecuteMove(from, targetSq);
    }
  };

  const effectiveTilt = enable3D ? Math.max(0, Math.min(42, perspectiveTilt)) : 0;
  const effectiveYaw = enable3D ? Math.max(-45, Math.min(45, cameraYaw)) : 0;
  const shouldFloat = enable3D && floating && !reducedMotion;

  // Upright counter-rotation keeps carved Staunton pieces tall and natural at any camera angle
  const pieceBillboardTransform = enable3D
    ? effectiveTilt > 0 || effectiveYaw !== 0
      ? `rotateZ(${-effectiveYaw}deg) rotateX(${-(effectiveTilt * 0.84).toFixed(1)}deg)`
      : ''
    : '';

  const slabScale = enable3D ? (effectiveTilt >= 34 ? 0.94 : effectiveTilt >= 18 ? 0.97 : 1) : 1;

  return (
    <div
      className={`relative w-full max-w-[468px] mx-auto select-none ${
        enable3D && effectiveTilt > 0 ? 'pt-3 pb-7 sm:pt-4 sm:pb-9' : 'py-1'
      }`}
    >
      {/* Subtle Ambient Purple & Cyan Arena Edge Aura Under Floating Board */}
      {enable3D && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-x-3 sm:-inset-x-6 top-6 bottom-2 rounded-[36px] ${
            shouldFloat ? 'mm-aura-breathe' : ''
          }`}
          style={{
            background:
              'radial-gradient(ellipse 52% 48% at 24% 62%, rgba(139, 92, 246, 0.34), transparent 72%), radial-gradient(ellipse 50% 46% at 78% 60%, rgba(34, 211, 238, 0.28), transparent 72%)',
            filter: 'blur(26px)',
          }}
        />
      )}

      {/* Suspended Soft Ground Shadow Beneath the Floating Slab */}
      {enable3D && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute left-[7%] right-[7%] bottom-[6px] sm:bottom-[10px] h-[34px] sm:h-[44px] rounded-[50%] ${
            shouldFloat ? 'mm-float-shadow' : ''
          }`}
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(2, 4, 14, 0.92) 0%, rgba(4, 7, 22, 0.62) 52%, rgba(4, 7, 22, 0) 78%)',
            filter: 'blur(10px)',
          }}
        />
      )}

      {/* 3D Perspective Viewport Stage */}
      <div
        className="relative w-full"
        style={{
          perspective: enable3D ? '1150px' : 'none',
          perspectiveOrigin: '50% 42%',
        }}
      >
        {/* Slow Gentle Vertical Floating Animation Layer */}
        <div
          className={shouldFloat ? 'mm-float-board' : ''}
          style={{ transformStyle: 'preserve-3d' }}
        >
          {/* Camera Tilt & Rotation Layer (strictly visual) */}
          <div
            className={`relative w-full ${
              reducedMotion ? '' : 'transition-transform duration-400 ease-out'
            }`}
            style={{
              transformStyle: 'preserve-3d',
              transform: enable3D
                ? `scale(${slabScale}) rotateX(${effectiveTilt}deg) rotateZ(${effectiveYaw}deg)`
                : 'none',
            }}
          >
            {/* 3D Walnut Wooden Slab Thickness Faces (Front / Back / Left / Right / Base) */}
            {enable3D && (
              <>
                {/* Lower base glow plate at -SLAB_DEPTH */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[12px]"
                  style={{
                    transform: `translateZ(-${SLAB_DEPTH}px)`,
                    backgroundColor: '#1B0C05',
                    boxShadow:
                      '0 0 28px rgba(139, 92, 246, 0.42), 0 0 42px rgba(34, 211, 238, 0.28), 0 18px 34px rgba(0, 0, 0, 0.85)',
                  }}
                />

                {/* Front thick walnut slab edge */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[2px] right-[2px] bottom-0 origin-bottom rounded-b-[4px]"
                  style={{
                    height: `${SLAB_DEPTH}px`,
                    transform: 'rotateX(-90deg)',
                    backgroundImage: 'url(/src/assets/images/wood_walnut_frame.jpg)',
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    boxShadow:
                      'inset 0 2px 3px rgba(242, 200, 148, 0.22), inset 0 -4px 6px rgba(12, 5, 1, 0.85), 0 2px 8px rgba(34, 211, 238, 0.22)',
                  }}
                >
                  <div className="absolute inset-0 bg-gradient-to-b from-[#693D20]/30 via-[#2D1508]/45 to-[#160802]/80" />
                  {/* Thin cyan-purple reflected arena rim stripe along bottom edge */}
                  <div
                    className="absolute inset-x-0 bottom-0 h-[1.5px]"
                    style={{
                      background:
                        'linear-gradient(90deg, rgba(168,85,247,0.7) 0%, rgba(56,189,248,0.65) 50%, rgba(168,85,247,0.65) 100%)',
                    }}
                  />
                </div>

                {/* Back thick walnut slab edge */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[2px] right-[2px] top-0 origin-top rounded-t-[4px]"
                  style={{
                    height: `${SLAB_DEPTH}px`,
                    transform: 'rotateX(90deg)',
                    backgroundImage: 'url(/src/assets/images/wood_walnut_frame.jpg)',
                    backgroundSize: 'cover',
                    boxShadow: 'inset 0 -3px 6px rgba(10, 4, 1, 0.9)',
                  }}
                >
                  <div className="absolute inset-0 bg-[#1B0B04]/65" />
                </div>

                {/* Left thick walnut slab edge */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-[2px] bottom-[2px] left-0 origin-left"
                  style={{
                    width: `${SLAB_DEPTH}px`,
                    transform: 'rotateY(90deg)',
                    backgroundImage: 'url(/src/assets/images/wood_walnut_frame.jpg)',
                    backgroundSize: 'cover',
                    boxShadow:
                      'inset -2px 0 5px rgba(12, 5, 1, 0.8), 0 0 8px rgba(168, 85, 247, 0.25)',
                  }}
                >
                  <div className="absolute inset-0 bg-gradient-to-l from-[#1A0B04]/72 to-[#4C2A14]/45" />
                </div>

                {/* Right thick walnut slab edge */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-[2px] bottom-[2px] right-0 origin-right"
                  style={{
                    width: `${SLAB_DEPTH}px`,
                    transform: 'rotateY(-90deg)',
                    backgroundImage: 'url(/src/assets/images/wood_walnut_frame.jpg)',
                    backgroundSize: 'cover',
                    boxShadow:
                      'inset 2px 0 5px rgba(12, 5, 1, 0.8), 0 0 8px rgba(34, 211, 238, 0.25)',
                  }}
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-[#1A0B04]/72 to-[#4C2A14]/45" />
                </div>
              </>
            )}

            {/* Top Surface: Thick Polished Dark Walnut Mitered Wooden Frame */}
            <div
              className="relative rounded-[10px] sm:rounded-[12px] p-[19px] sm:p-[26px] shadow-[0_2px_0_rgba(222,175,126,0.28)_inset,0_-4px_8px_rgba(18,7,2,0.8)_inset,0_0_0_1px_rgba(52,25,11,0.92)]"
              style={{
                transformStyle: 'preserve-3d',
                backgroundImage: 'url(/src/assets/images/wood_walnut_frame.jpg)',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              {/* Subtle warm walnut satin bevel shading */}
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-[10px] sm:rounded-[12px] pointer-events-none"
                style={{
                  background:
                    'linear-gradient(155deg, rgba(126, 74, 38, 0.24) 0%, rgba(56, 28, 12, 0.16) 52%, rgba(28, 12, 4, 0.42) 100%)',
                }}
              />

              {/* Side vertical-grain miter rails */}
              <div
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-[19px] sm:w-[26px] pointer-events-none overflow-hidden rounded-l-[10px] sm:rounded-l-[12px]"
                style={{
                  clipPath: 'polygon(0 0, 100% 19px, 100% calc(100% - 19px), 0 100%)',
                }}
              >
                <div
                  className="absolute -inset-[100%] origin-center rotate-90"
                  style={{
                    backgroundImage: 'url(/src/assets/images/wood_walnut_frame.jpg)',
                    backgroundSize: '260px 260px',
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#210D04]/45 via-transparent to-[#210D04]/25" />
              </div>
              <div
                aria-hidden="true"
                className="absolute inset-y-0 right-0 w-[19px] sm:w-[26px] pointer-events-none overflow-hidden rounded-r-[10px] sm:rounded-r-[12px]"
                style={{
                  clipPath: 'polygon(100% 0, 0 19px, 0 calc(100% - 19px), 100% 100%)',
                }}
              >
                <div
                  className="absolute -inset-[100%] origin-center -rotate-90"
                  style={{
                    backgroundImage: 'url(/src/assets/images/wood_walnut_frame.jpg)',
                    backgroundSize: '260px 260px',
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-l from-[#210D04]/50 via-transparent to-[#210D04]/25" />
              </div>

              {/* Crisp miter corner join lines */}
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none z-[2] opacity-40"
              >
                <line x1="0" y1="0" x2="6" y2="6" stroke="#180802" strokeWidth="0.35" />
                <line x1="100" y1="0" x2="94" y2="6" stroke="#180802" strokeWidth="0.35" />
                <line x1="0" y1="100" x2="6" y2="94" stroke="#180802" strokeWidth="0.35" />
                <line x1="100" y1="100" x2="94" y2="94" stroke="#180802" strokeWidth="0.35" />
              </svg>

              {/* Outer bevel ridge with whisper of futuristic violet/cyan polish */}
              <div
                aria-hidden="true"
                className="absolute inset-[1px] rounded-[9px] sm:rounded-[11px] pointer-events-none"
                style={{
                  border: '1px solid rgba(226, 178, 126, 0.28)',
                  boxShadow: enable3D
                    ? '0 0 14px rgba(139, 92, 246, 0.28), inset 0 0 8px rgba(34, 211, 238, 0.08)'
                    : 'none',
                }}
              />

              {/* Top engraved file labels */}
              {showCoordinates && (
                <div className="absolute top-[2px] sm:top-[5px] left-[22px] sm:left-[29px] right-[22px] sm:right-[29px] grid grid-cols-8 text-center pointer-events-none z-[4]">
                  {displayFiles.map((file) => (
                    <span
                      key={`t-${file}`}
                      className="text-[9px] sm:text-[11px] font-bold uppercase tracking-wider text-[#F2E2C4]/90 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.85)]"
                    >
                      {file}
                    </span>
                  ))}
                </div>
              )}

              {/* Bottom engraved file labels */}
              {showCoordinates && (
                <div className="absolute bottom-[2px] sm:bottom-[5px] left-[22px] sm:left-[29px] right-[22px] sm:right-[29px] grid grid-cols-8 text-center pointer-events-none z-[4]">
                  {displayFiles.map((file) => (
                    <span
                      key={`b-${file}`}
                      className="text-[9px] sm:text-[11px] font-bold uppercase tracking-wider text-[#F2E2C4]/95 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.85)]"
                    >
                      {file}
                    </span>
                  ))}
                </div>
              )}

              {/* Left engraved rank labels */}
              {showCoordinates && (
                <div className="absolute left-[4px] sm:left-[7px] top-[22px] sm:top-[29px] bottom-[22px] sm:bottom-[29px] grid grid-rows-8 items-center pointer-events-none z-[4]">
                  {displayRanks.map((rank) => (
                    <span
                      key={`l-${rank}`}
                      className="text-[9px] sm:text-[11px] font-bold text-[#F2E2C4]/95 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.85)]"
                    >
                      {rank}
                    </span>
                  ))}
                </div>
              )}

              {/* Right engraved rank labels */}
              {showCoordinates && (
                <div className="absolute right-[4px] sm:right-[7px] top-[22px] sm:top-[29px] bottom-[22px] sm:bottom-[29px] grid grid-rows-8 items-center pointer-events-none z-[4]">
                  {displayRanks.map((rank) => (
                    <span
                      key={`r-${rank}`}
                      className="text-[9px] sm:text-[11px] font-bold text-[#F2E2C4]/90 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.85)]"
                    >
                      {rank}
                    </span>
                  ))}
                </div>
              )}

              {/* Thin natural cream maple inlay border */}
              <div
                className="relative z-[5] rounded-[3px] p-[3px] sm:p-[4px] shadow-[0_0_0_1px_rgba(32,14,4,0.9),inset_0_1px_3px_rgba(40,18,6,0.55)]"
                style={{
                  transformStyle: 'preserve-3d',
                  backgroundImage: 'url(/src/assets/images/wood_cream_tile.jpg)',
                  backgroundSize: '240px 240px',
                  backgroundPosition: 'center',
                }}
              >
                {/* Inner 8x8 Interactive Playing Grid */}
                <div
                  className="relative grid grid-cols-8 grid-rows-8 w-full aspect-square shadow-[inset_0_0_0_1px_rgba(68,36,16,0.5)]"
                  style={{ transformStyle: 'preserve-3d' }}
                >
                  {displayRanks.map((rank, rIdx) =>
                    displayFiles.map((file) => {
                      const sq = `${file}${rank}` as Square;
                      const fileIndex = FILES.indexOf(file);
                      const rankIndex = parseInt(rank, 10) - 1;
                      const isLight = (fileIndex + rankIndex) % 2 === 1;
                      const piece = chess.get(sq);

                      const isLastFrom = lastMove?.from === sq;
                      const isLastTo = lastMove?.to === sq;
                      const isSelected = selectedSquare === sq;
                      const isCheck = checkedKingSquare === sq;
                      const isHintFrom = validHintMove?.from === sq;
                      const isHintTo = validHintMove?.to === sq;
                      const isLegalTarget = legalTargets.has(sq);
                      const isCaptureTarget = legalTargets.get(sq) === true;

                      const offset =
                        SQUARE_OFFSETS[(fileIndex * 5 + rankIndex * 3) % SQUARE_OFFSETS.length];
                      const toneFilter =
                        (fileIndex + rankIndex * 2) % 3 === 0
                          ? 'brightness(0.985)'
                          : (fileIndex + rankIndex * 2) % 3 === 1
                            ? 'brightness(1.015)'
                            : 'brightness(1)';

                      const isSliding = slideAnim && slideAnim.toSq === sq;
                      const ghostHere =
                        visibleGhost && visibleGhost.square === sq ? visibleGhost : null;

                      return (
                        <button
                          key={sq}
                          type="button"
                          draggable={canSelectPiece(sq)}
                          onDragStart={(e) => handleDragStart(e, sq)}
                          onDragEnd={() => setDraggingSquare(null)}
                          aria-label={`Square ${sq}${
                            piece ? `, ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}` : ''
                          }`}
                          onClick={() => handleSquareClick(sq)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => handleDrop(e, sq)}
                          className={`relative flex items-end justify-center w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:z-40 touch-manipulation ${
                            canSelectPiece(sq) ? 'cursor-pointer' : 'cursor-default'
                          }`}
                          style={{
                            transformStyle: 'preserve-3d',
                            // Depth layer: rotated perspective still stacks pieces naturally
                            zIndex: isSelected ? 36 : isCheck ? 32 : isSliding ? 34 : 10 + rIdx,
                          }}
                        >
                          {/* Genuine wooden veneer surface layer */}
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 overflow-hidden pointer-events-none"
                          >
                            <span
                              className="absolute inset-0"
                              style={{
                                backgroundImage: isLight
                                  ? 'url(/src/assets/images/wood_cream_tile.jpg)'
                                  : 'url(/src/assets/images/wood_brown_tile.jpg)',
                                backgroundSize: '215% 215%',
                                backgroundPosition: offset,
                                filter: toneFilter,
                              }}
                            />
                            <span
                              className="absolute inset-0"
                              style={{
                                background: isLight
                                  ? 'linear-gradient(155deg, rgba(255,248,232,0.12) 0%, rgba(190,145,92,0.06) 100%)'
                                  : 'linear-gradient(155deg, rgba(235,180,126,0.08) 0%, rgba(36,15,4,0.14) 100%)',
                              }}
                            />
                            <span className="absolute inset-0 border-[0.5px] border-[#4B2811]/12" />
                          </span>

                          {/* Last-move warm translucent amber wood highlight */}
                          {(isLastFrom || isLastTo) && (
                            <span
                              className="absolute inset-0 pointer-events-none"
                              style={{
                                backgroundColor: isLight
                                  ? 'rgba(246, 198, 66, 0.36)'
                                  : 'rgba(242, 186, 48, 0.30)',
                              }}
                            />
                          )}

                          {/* Selected square glowing halo ring */}
                          {isSelected && (
                            <span
                              className="absolute inset-0 pointer-events-none ring-inset ring-[2.5px] ring-cyan-300 shadow-[inset_0_0_16px_rgba(34,211,238,0.55)]"
                              style={{ backgroundColor: 'rgba(56, 189, 248, 0.24)' }}
                            />
                          )}

                          {/* Check pulsing crimson/purple glow */}
                          {isCheck && (
                            <span
                              className={`absolute inset-0 pointer-events-none ring-inset ring-[3px] ring-rose-500 bg-rose-500/28 ${
                                reducedMotion ? '' : 'mm-check-pulse'
                              }`}
                            />
                          )}

                          {/* Hint source & destination glow overlays */}
                          {isHintFrom && (
                            <span
                              className="absolute inset-0 pointer-events-none ring-inset ring-[3px] ring-cyan-300 shadow-[inset_0_0_14px_rgba(34,211,238,0.65)]"
                              style={{ backgroundColor: 'rgba(56, 189, 248, 0.28)' }}
                            />
                          )}
                          {isHintTo && (
                            <span
                              className="absolute inset-0 pointer-events-none ring-inset ring-[2.5px] ring-violet-300 shadow-[inset_0_0_14px_rgba(167,139,250,0.55)]"
                              style={{ backgroundColor: 'rgba(139, 92, 246, 0.32)' }}
                            />
                          )}

                          {/* Legal move indicator dots & capture rings */}
                          {isLegalTarget && !isCaptureTarget && (
                            <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[26%] h-[26%] rounded-full bg-[#1F1006]/42 ring-1 ring-[#FFF3D8]/35 pointer-events-none z-20" />
                          )}
                          {isLegalTarget && isCaptureTarget && (
                            <span className="absolute inset-[6%] rounded-full border-[3px] sm:border-[3.5px] border-[#1F1006]/50 ring-1 ring-amber-200/45 pointer-events-none z-20" />
                          )}

                          {/* Captured piece vanish ghost animation */}
                          {ghostHere && (
                            <div
                              key={`ghost-${ghostHere.key}`}
                              className="absolute inset-0 flex items-end justify-center pointer-events-none z-20"
                              style={{ transformStyle: 'preserve-3d' }}
                            >
                              <WoodenChessPiece
                                type={ghostHere.type}
                                color={ghostHere.color}
                                isCapturedGhost
                                billboardTransform={pieceBillboardTransform}
                                reducedMotion={reducedMotion}
                              />
                            </div>
                          )}

                          {/* Independently rendered standing 3D carved wooden piece (pointer-events-none so taps always hit the exact square button even in 3D/flipped Black view) */}
                          {piece && (
                            <div
                              className={`pointer-events-none relative w-full h-full flex items-end justify-center ${
                                isSliding && slideAnim.active
                                  ? ''
                                  : reducedMotion
                                    ? ''
                                    : 'transition-transform duration-[260ms] ease-out'
                              }`}
                              style={{
                                transformStyle: 'preserve-3d',
                                transform:
                                  isSliding && slideAnim.active
                                    ? `translate3d(${slideAnim.dxPct}%, ${slideAnim.dyPct}%, 12px)`
                                    : 'translate3d(0, 0, 0)',
                              }}
                            >
                              <WoodenChessPiece
                                type={piece.type}
                                color={piece.color}
                                lifted={isSelected}
                                billboardTransform={pieceBillboardTransform}
                                reducedMotion={reducedMotion}
                              />
                            </div>
                          )}
                        </button>
                      );
                    })
                  )}

                  {/* Glowing purple-to-cyan directional hint arrow lying cleanly on the board plane */}
                  {hintArrowGeometry && (
                    <svg
                      viewBox="0 0 800 800"
                      className="absolute inset-0 w-full h-full pointer-events-none z-[45]"
                      style={{ transform: 'translateZ(2px)' }}
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id="wood-hint-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.96" />
                          <stop offset="100%" stopColor="#A855F7" stopOpacity="0.96" />
                        </linearGradient>
                        <filter id="wood-hint-glow" x="-25%" y="-25%" width="150%" height="150%">
                          <feDropShadow
                            dx="0"
                            dy="0"
                            stdDeviation="6"
                            floodColor="#22D3EE"
                            floodOpacity="0.9"
                          />
                          <feDropShadow
                            dx="0"
                            dy="0"
                            stdDeviation="10"
                            floodColor="#9333EA"
                            floodOpacity="0.8"
                          />
                        </filter>
                      </defs>
                      <g filter="url(#wood-hint-glow)">
                        <circle
                          cx={hintArrowGeometry.startCenter.x}
                          cy={hintArrowGeometry.startCenter.y}
                          r="16"
                          fill="#22D3EE"
                          fillOpacity="0.28"
                          stroke="#67E8F9"
                          strokeWidth="5"
                        />
                        <line
                          x1={hintArrowGeometry.startX}
                          y1={hintArrowGeometry.startY}
                          x2={hintArrowGeometry.shaftEndX}
                          y2={hintArrowGeometry.shaftEndY}
                          stroke="#FFFFFF"
                          strokeOpacity="0.45"
                          strokeWidth="22"
                          strokeLinecap="round"
                        />
                        <line
                          x1={hintArrowGeometry.startX}
                          y1={hintArrowGeometry.startY}
                          x2={hintArrowGeometry.shaftEndX}
                          y2={hintArrowGeometry.shaftEndY}
                          stroke="url(#wood-hint-grad)"
                          strokeWidth="15"
                          strokeLinecap="round"
                        />
                        <polygon
                          points={hintArrowGeometry.headPoints}
                          fill="#A855F7"
                          stroke="#F0ABFC"
                          strokeWidth="4"
                          strokeLinejoin="round"
                        />
                      </g>
                    </svg>
                  )}

                  {/* Subtle studio reflection gloss across the floating wooden surface */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none z-[40]"
                    style={{
                      background:
                        'linear-gradient(142deg, rgba(255,244,220,0.09) 0%, rgba(255,244,220,0) 44%, rgba(20,9,2,0.09) 100%)',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Wooden Pawn Promotion Picker Overlay (outside 3D tilt so always crisp & readable) */}
      {pendingPromo && (
        <div className="absolute inset-0 z-50 rounded-2xl bg-[#070B1E]/88 backdrop-blur-sm flex flex-col items-center justify-center p-4">
          <p className="text-sm font-bold text-[#F3DFBD] mb-3 tracking-wide">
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
                className="w-15 h-15 rounded-xl bg-[#4E2C16] hover:bg-[#6E4224] border border-[#E8CE9E]/70 p-2 cursor-pointer transition-transform active:scale-95 shadow-lg flex items-end justify-center"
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
