import React, { useMemo, useState } from 'react';
import { Chess, type Square, type PieceSymbol } from 'chess.js';
import { ChessPiece } from './ChessPiece';

interface ChessboardProps {
  fen: string;
  flipped?: boolean;
  interactive?: boolean;
  showCoordinates?: boolean;
  showLegalMoves?: boolean;
  lastMove?: { from: string; to: string } | null;
  highlightSquares?: string[];
  hintMove?: { from: string; to: string } | null;
  playerColor?: 'w' | 'b';
  onMove?: (from: Square, to: Square, promotion?: PieceSymbol) => boolean | void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export const Chessboard: React.FC<ChessboardProps> = ({
  fen,
  flipped = false,
  interactive = true,
  showCoordinates = true,
  showLegalMoves = true,
  lastMove = null,
  highlightSquares = [],
  hintMove = null,
  playerColor,
  onMove,
}) => {
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [draggingSquare, setDraggingSquare] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: Square; to: Square; color: 'w' | 'b' } | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare || !showLegalMoves) return new Map<string, boolean>();
    const moves = chess.moves({ square: selectedSquare, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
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

    // Slight offset from piece center at start; arrowhead ends cleanly at destination center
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
      label: `${validHintMove.from}-${validHintMove.to}`,
    };
  }, [flipped, validHintMove]);

  const displayRanks = flipped ? [...RANKS].reverse() : RANKS;
  const displayFiles = flipped ? [...FILES].reverse() : FILES;

  const canSelectPiece = (square: Square) => {
    if (!interactive) return false;
    const piece = chess.get(square);
    if (!piece) return false;
    if (piece.color !== chess.turn()) return false;
    if (playerColor && piece.color !== playerColor) return false;
    return true;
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
    if (!interactive || chess.isGameOver()) return;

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

  return (
    <div className="relative w-full aspect-square max-w-[440px] mx-auto select-none">
      <div className="relative grid grid-cols-8 grid-rows-8 w-full h-full rounded-xl overflow-hidden border-2 border-amber-900/60 shadow-[0_14px_34px_rgba(0,0,0,0.65)]">
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, fIdx) => {
            const sq = `${file}${rank}` as Square;
            const fileIndex = FILES.indexOf(file);
            const rankIndex = parseInt(rank, 10) - 1;
            const isLight = (fileIndex + rankIndex) % 2 === 1;
            const piece = chess.get(sq);

            const isLastFrom = lastMove?.from === sq;
            const isLastTo = lastMove?.to === sq;
            const isSelected = selectedSquare === sq;
            const isCheck = checkedKingSquare === sq;
            const isLessonHighlight = highlightSquares.includes(sq);
            const isHintFrom = validHintMove?.from === sq;
            const isHintTo = validHintMove?.to === sq;
            const isLegalTarget = legalTargets.has(sq);
            const isCaptureTarget = legalTargets.get(sq) === true;

            let bgColor = isLight ? '#E6C9A2' : '#9B6B43';
            if (isLastFrom || isLastTo) {
              bgColor = isLight ? '#F6E06D' : '#D9B13D';
            }
            if (isSelected) {
              bgColor = '#FDE047';
            }
            if (isHintFrom) {
              bgColor = isLight ? '#A5B4FC' : '#5B21B6';
            } else if (isHintTo) {
              bgColor = isLight ? '#C4B5FD' : '#6D28D9';
            }

            return (
              <button
                key={sq}
                type="button"
                aria-label={`Square ${sq}${piece ? `, ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}` : ''}`}
                onClick={() => handleSquareClick(sq)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDrop(e, sq)}
                style={{ backgroundColor: bgColor }}
                className={`relative flex items-center justify-center w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 transition-colors ${
                  isCheck ? 'ring-inset ring-4 ring-rose-500 bg-rose-500/70' : ''
                } ${isLessonHighlight ? 'ring-inset ring-2 ring-sky-400/90' : ''} ${
                  isHintFrom
                    ? 'ring-inset ring-[3.5px] ring-cyan-300 shadow-[inset_0_0_16px_rgba(34,211,238,0.65)]'
                    : isHintTo
                      ? 'ring-inset ring-2 ring-violet-300/95 shadow-[inset_0_0_14px_rgba(167,139,250,0.45)]'
                      : ''
                }`}
              >
                {showCoordinates && fIdx === 0 && (
                  <span
                    className={`absolute top-0.5 left-1 text-[9px] font-bold leading-none pointer-events-none ${
                      isHintFrom || isHintTo
                        ? 'text-white'
                        : isLight
                          ? 'text-[#784F2A]'
                          : 'text-[#F3DFC1]'
                    }`}
                  >
                    {rank}
                  </span>
                )}
                {showCoordinates && rIdx === 7 && (
                  <span
                    className={`absolute bottom-0.5 right-1 text-[9px] font-bold leading-none pointer-events-none ${
                      isHintFrom || isHintTo
                        ? 'text-white'
                        : isLight
                          ? 'text-[#784F2A]'
                          : 'text-[#F3DFC1]'
                    }`}
                  >
                    {file}
                  </span>
                )}

                {piece && (
                  <div
                    draggable={canSelectPiece(sq)}
                    onDragStart={(e) => handleDragStart(e, sq)}
                    onDragEnd={() => setDraggingSquare(null)}
                    className={`relative z-[2] w-[86%] h-[86%] flex items-center justify-center transition-transform duration-100 ${
                      canSelectPiece(sq) ? 'cursor-grab active:cursor-grabbing hover:scale-105' : ''
                    } ${draggingSquare === sq ? 'opacity-40' : 'opacity-100'}`}
                  >
                    <ChessPiece type={piece.type} color={piece.color} />
                  </div>
                )}

                {isLegalTarget && !isCaptureTarget && (
                  <span className="absolute z-[3] w-[28%] h-[28%] rounded-full bg-slate-900/35 pointer-events-none" />
                )}
                {isLegalTarget && isCaptureTarget && (
                  <span className="absolute z-[3] inset-1 rounded-full border-[3.5px] border-slate-900/40 pointer-events-none" />
                )}
              </button>
            );
          })
        )}

        {/* Glowing Purple-to-Cyan Hint Arrow Overlay */}
        {hintArrowGeometry && (
          <svg
            key={hintArrowGeometry.label}
            viewBox="0 0 800 800"
            preserveAspectRatio="none"
            aria-hidden="true"
            data-hint-arrow={hintArrowGeometry.label}
            className="pointer-events-none absolute inset-0 z-[10] w-full h-full opacity-95"
          >
            <defs>
              <linearGradient
                id="mm-hint-arrow-grad"
                x1={hintArrowGeometry.startX}
                y1={hintArrowGeometry.startY}
                x2={hintArrowGeometry.shaftEndX}
                y2={hintArrowGeometry.shaftEndY}
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#a855f7" />
                <stop offset="55%" stopColor="#6366f1" />
                <stop offset="100%" stopColor="#22d3ee" />
              </linearGradient>
              <filter id="mm-hint-arrow-glow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#22d3ee" floodOpacity="0.85" />
                <feDropShadow dx="0" dy="0" stdDeviation="10" floodColor="#a855f7" floodOpacity="0.6" />
              </filter>
            </defs>
            {/* Dark contrast outline so the arrow pops cleanly over both light and dark squares */}
            <g opacity="0.5">
              <circle
                cx={hintArrowGeometry.startCenter.x}
                cy={hintArrowGeometry.startCenter.y}
                r="13"
                fill="#090d26"
              />
              <line
                x1={hintArrowGeometry.startX}
                y1={hintArrowGeometry.startY}
                x2={hintArrowGeometry.shaftEndX}
                y2={hintArrowGeometry.shaftEndY}
                stroke="#090d26"
                strokeWidth="22"
                strokeLinecap="round"
              />
              <polygon
                points={hintArrowGeometry.headPoints}
                fill="#090d26"
                stroke="#090d26"
                strokeWidth="7"
                strokeLinejoin="round"
              />
            </g>
            {/* Glowing primary arrow */}
            <g filter="url(#mm-hint-arrow-glow)">
              <circle
                cx={hintArrowGeometry.startCenter.x}
                cy={hintArrowGeometry.startCenter.y}
                r="9"
                fill="#a855f7"
              />
              <line
                x1={hintArrowGeometry.startX}
                y1={hintArrowGeometry.startY}
                x2={hintArrowGeometry.shaftEndX}
                y2={hintArrowGeometry.shaftEndY}
                stroke="url(#mm-hint-arrow-grad)"
                strokeWidth="15"
                strokeLinecap="round"
              />
              <polygon
                points={hintArrowGeometry.headPoints}
                fill="#22d3ee"
                stroke="#e0f2fe"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </g>
          </svg>
        )}
      </div>

      {/* Promotion Picker Modal */}
      {pendingPromo && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70 rounded-xl">
          <div className="mm-card rounded-2xl p-4 flex flex-col items-center gap-3">
            <p className="text-sm font-semibold text-white">Choose Promotion Piece</p>
            <div className="flex items-center gap-2">
              {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    onMove?.(pendingPromo.from, pendingPromo.to, p);
                    setPendingPromo(null);
                    setSelectedSquare(null);
                  }}
                  className="w-14 h-14 p-1.5 rounded-xl bg-slate-800/90 hover:bg-violet-600/80 border border-violet-400/40 transition-colors cursor-pointer"
                >
                  <ChessPiece type={p} color={pendingPromo.color} />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromo(null)}
              className="text-xs text-slate-300 hover:text-white underline cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
