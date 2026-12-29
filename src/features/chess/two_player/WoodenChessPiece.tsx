import React from 'react';
import type { PieceSymbol } from 'chess.js';

interface WoodenChessPieceProps {
  type: PieceSymbol;
  color: 'w' | 'b';
  className?: string;
  /** 'board' applies realistic Staunton height proportions; 'icon' fills container evenly */
  variant?: 'board' | 'icon';
  /** Visually lifts the piece off the wooden board when selected */
  lifted?: boolean;
  /** Optional upright 3D billboard counter-rotation transform string */
  billboardTransform?: string;
  /** Disable transition during reduced-motion mode */
  reducedMotion?: boolean;
  /** Render as fading capture vanish ghost */
  isCapturedGhost?: boolean;
}

const PIECE_HEIGHT_CLASS: Record<PieceSymbol, string> = {
  k: 'h-[104%]',
  q: 'h-[98%]',
  b: 'h-[91%]',
  n: 'h-[86%]',
  r: 'h-[82%]',
  p: 'h-[74%]',
};

const PIECE_LABELS: Record<PieceSymbol, string> = {
  k: 'King',
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
  p: 'Pawn',
};

/**
 * Photorealistic carved wooden Staunton chess piece artwork:
 * - White pieces: polished natural maple / boxwood
 * - Black pieces: rich polished dark walnut
 * Supports upright 3D counter-rotation, hover/selection lift, glowing outline, and capture vanish.
 */
export const WoodenChessPiece: React.FC<WoodenChessPieceProps> = ({
  type,
  color,
  className = '',
  variant = 'board',
  lifted = false,
  billboardTransform = '',
  reducedMotion = false,
  isCapturedGhost = false,
}) => {
  const src = `/src/assets/images/staunton_${color}_${type}.png`;
  const alt = `${color === 'w' ? 'White' : 'Black'} ${PIECE_LABELS[type]}`;

  if (variant === 'icon') {
    return (
      <img
        src={src}
        alt={alt}
        draggable={false}
        className={`object-contain object-bottom select-none pointer-events-none ${
          className || 'w-full h-full'
        }`}
        style={{
          filter:
            color === 'w'
              ? 'drop-shadow(0 1px 1.2px rgba(24, 10, 2, 0.45))'
              : 'drop-shadow(0 1px 1.4px rgba(8, 3, 1, 0.6))',
        }}
      />
    );
  }

  const liftStyle = lifted ? 'translate3d(0, -10px, 14px) scale(1.09)' : 'translate3d(0, 0, 0) scale(1)';
  const combinedTransform = billboardTransform
    ? `${billboardTransform} ${liftStyle}`
    : liftStyle;

  return (
    <div
      className={`relative w-full h-full flex items-end justify-center pointer-events-none select-none ${
        isCapturedGhost ? 'mm-capture-fade' : ''
      } ${className}`}
      style={{
        transformStyle: 'preserve-3d',
      }}
    >
      {/* Soft grounded oval contact shadow resting on the wooden square */}
      <span
        aria-hidden="true"
        className={`absolute bottom-[5%] rounded-full pointer-events-none ${
          reducedMotion ? '' : 'transition-all duration-200 ease-out'
        }`}
        style={{
          width: lifted ? '66%' : '56%',
          height: lifted ? '14%' : '12%',
          opacity: lifted ? 0.55 : 0.92,
          transform: lifted ? 'scale(1.12) translate3d(2px, 3px, 0)' : 'none',
          filter: lifted ? 'blur(2.5px)' : 'blur(1px)',
          background:
            'radial-gradient(ellipse at center, rgba(16, 6, 1, 0.66) 0%, rgba(16, 6, 1, 0.28) 55%, rgba(16, 6, 1, 0) 100%)',
        }}
      />

      {/* Upright standing 3D carved wooden Staunton piece */}
      <div
        className={`relative w-full h-full flex items-end justify-center pointer-events-none ${
          reducedMotion ? '' : 'transition-transform duration-200 ease-out'
        }`}
        style={{
          transformOrigin: '50% 90%',
          transform: combinedTransform,
        }}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className={`relative w-auto max-w-[92%] ${PIECE_HEIGHT_CLASS[type]} mb-[5%] object-contain object-bottom pointer-events-none select-none`}
          style={{
            filter: lifted
              ? color === 'w'
                ? 'drop-shadow(0 0 6px rgba(34, 211, 238, 0.85)) drop-shadow(0 8px 10px rgba(10, 4, 1, 0.62)) brightness(1.06)'
                : 'brightness(1.06) contrast(1.08) drop-shadow(0 0 6px rgba(167, 139, 250, 0.92)) drop-shadow(0 8px 10px rgba(6, 2, 0, 0.72))'
              : color === 'w'
                ? 'drop-shadow(1px 3px 3px rgba(32, 13, 3, 0.48)) drop-shadow(0 0 0.5px rgba(70, 42, 16, 0.35))'
                : 'brightness(0.95) contrast(1.08) drop-shadow(1px 3.5px 3.5px rgba(10, 3, 1, 0.72)) drop-shadow(0 0 1px rgba(242, 204, 162, 0.26))',
          }}
        />
      </div>
    </div>
  );
};
