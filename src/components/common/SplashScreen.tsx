import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Crown } from 'lucide-react';

interface SplashScreenProps {
  onComplete?: () => void;
}

const SPLASH_SESSION_KEY = 'mm_splash_shown';
const TOTAL_DURATION_MS = 2350;
const REDUCED_DURATION_MS = 550;

// Deterministic star/orb particles in purple, violet, and electric blue
const PARTICLES = [
  { x: 14, y: 22, size: 6, color: '#38bdf8', delay: 0.1, duration: 2.2, dx: 12, dy: -24 },
  { x: 82, y: 18, size: 8, color: '#a855f7', delay: 0.2, duration: 2.4, dx: -14, dy: -20 },
  { x: 24, y: 74, size: 7, color: '#818cf8', delay: 0.05, duration: 2.1, dx: 16, dy: -28 },
  { x: 76, y: 70, size: 6, color: '#38bdf8', delay: 0.25, duration: 2.3, dx: -10, dy: -26 },
  { x: 48, y: 14, size: 5, color: '#c084fc', delay: 0.15, duration: 2.0, dx: 8, dy: -16 },
  { x: 10, y: 50, size: 5, color: '#60a5fa', delay: 0.3, duration: 2.2, dx: 18, dy: -18 },
  { x: 90, y: 48, size: 7, color: '#7c3aed', delay: 0.18, duration: 2.5, dx: -16, dy: -22 },
  { x: 34, y: 84, size: 5, color: '#22d3ee', delay: 0.35, duration: 2.0, dx: 10, dy: -30 },
  { x: 66, y: 82, size: 6, color: '#a78bfa', delay: 0.12, duration: 2.3, dx: -12, dy: -24 },
  { x: 58, y: 24, size: 4, color: '#38bdf8', delay: 0.4, duration: 1.9, dx: 6, dy: -14 },
  { x: 36, y: 28, size: 4, color: '#e879f9', delay: 0.28, duration: 2.1, dx: -8, dy: -18 },
  { x: 72, y: 36, size: 5, color: '#6366f1', delay: 0.22, duration: 2.2, dx: -10, dy: -20 },
];

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const prefersReducedMotion = useReducedMotion();

  const shouldShowInitially = useMemo(() => {
    try {
      return window.sessionStorage.getItem(SPLASH_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  }, []);

  const [visible, setVisible] = useState(shouldShowInitially);

  useEffect(() => {
    if (!visible) return;
    try {
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }

    const duration = prefersReducedMotion ? REDUCED_DURATION_MS : TOTAL_DURATION_MS;
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, duration);

    return () => window.clearTimeout(timer);
  }, [prefersReducedMotion, visible]);

  const handleSkip = () => {
    setVisible(false);
  };

  return (
    <AnimatePresence onExitComplete={onComplete}>
      {visible && (
        <motion.div
          key="mindmoves-splash"
          role="dialog"
          aria-label="Launching MindMoves"
          onClick={handleSkip}
          initial={{ opacity: 1 }}
          exit={
            prefersReducedMotion
              ? { opacity: 0, transition: { duration: 0.22 } }
              : {
                  opacity: 0,
                  scale: 1.04,
                  transition: { duration: 0.48, ease: [0.22, 1, 0.36, 1] },
                }
          }
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#060919] select-none cursor-pointer"
        >
          {/* Ambient deep navy / violet / electric blue radial aura */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 70% 50% at 50% 42%, rgba(99, 102, 241, 0.32), transparent 68%), radial-gradient(ellipse 50% 40% at 25% 70%, rgba(124, 58, 237, 0.24), transparent 62%), radial-gradient(ellipse 50% 40% at 78% 28%, rgba(56, 189, 248, 0.22), transparent 62%), linear-gradient(180deg, #090d26 0%, #050817 100%)',
            }}
          />

          {/* Subtle glowing expanding ring */}
          {!prefersReducedMotion && (
            <>
              <motion.div
                initial={{ opacity: 0, scale: 0.55 }}
                animate={{ opacity: [0, 0.45, 0], scale: [0.65, 1.45, 1.75] }}
                transition={{ duration: 2.0, ease: 'easeOut', repeat: 0 }}
                className="pointer-events-none absolute w-64 h-64 rounded-full border border-violet-400/50 shadow-[0_0_50px_rgba(124,58,237,0.4)]"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: [0, 0.35, 0], scale: [0.55, 1.25, 1.55] }}
                transition={{ duration: 1.9, delay: 0.25, ease: 'easeOut', repeat: 0 }}
                className="pointer-events-none absolute w-56 h-56 rounded-full border border-sky-400/45 shadow-[0_0_40px_rgba(56,189,248,0.35)]"
              />
            </>
          )}

          {/* Subtle glowing purple & blue floating particles */}
          {!prefersReducedMotion && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {PARTICLES.map((p, idx) => (
                <motion.span
                  key={idx}
                  initial={{ opacity: 0, x: 0, y: 0, scale: 0.4 }}
                  animate={{
                    opacity: [0, 0.9, 0.2],
                    x: [0, p.dx],
                    y: [0, p.dy],
                    scale: [0.4, 1.15, 0.6],
                  }}
                  transition={{
                    duration: p.duration,
                    delay: p.delay,
                    ease: 'easeOut',
                  }}
                  className="absolute rounded-full"
                  style={{
                    left: `${p.x}%`,
                    top: `${p.y}%`,
                    width: p.size,
                    height: p.size,
                    backgroundColor: p.color,
                    boxShadow: `0 0 ${p.size * 3}px ${p.color}`,
                  }}
                />
              ))}
            </div>
          )}

          {/* Center Logo Composition */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.84, y: 12 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            transition={{
              duration: prefersReducedMotion ? 0.25 : 0.72,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative z-10 flex flex-col items-center text-center px-6"
          >
            {/* Glowing rounded emblem showing the crisp HD Chess + Cube art */}
            <div className="relative mb-5">
              <div
                className="absolute -inset-2 rounded-[2rem] opacity-70 blur-xl"
                style={{
                  background:
                    'linear-gradient(135deg, rgba(124, 58, 237, 0.75), rgba(56, 189, 248, 0.7))',
                }}
              />
              <div className="relative w-40 sm:w-48 aspect-[16/10] rounded-3xl overflow-hidden border border-violet-300/50 shadow-[0_14px_40px_rgba(37,99,235,0.45)] bg-[#0A0F2E]">
                <img
                  src="/src/assets/images/hero_arena_hd_1797961053593.jpg"
                  alt="MindMoves Chess and Rubik's Cube"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080B20]/40 via-transparent to-white/10" />
              </div>
            </div>

            {/* Crown + Wordmark */}
            <motion.div
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -8, scale: 0.85 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: prefersReducedMotion ? 0 : 0.18, duration: 0.55 }}
              className="mb-1"
            >
              <Crown
                className="w-10 h-10 text-amber-400 fill-amber-400"
                style={{ filter: 'drop-shadow(0 0 16px rgba(251, 191, 36, 0.75))' }}
              />
            </motion.div>

            <motion.h1
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, letterSpacing: '0.14em' }}
              animate={{ opacity: 1, letterSpacing: '-0.02em' }}
              transition={{ delay: prefersReducedMotion ? 0 : 0.22, duration: 0.65, ease: 'easeOut' }}
              className="text-4xl sm:text-5xl font-extrabold leading-none"
            >
              <span className="text-white drop-shadow-[0_4px_20px_rgba(255,255,255,0.25)]">
                Mind
              </span>
              <span className="bg-gradient-to-r from-violet-300 via-purple-400 to-sky-400 bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(139,92,246,0.5)]">
                Moves
              </span>
            </motion.h1>

            <motion.p
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: prefersReducedMotion ? 0 : 0.45, duration: 0.5 }}
              className="mt-2.5 text-xs sm:text-sm font-semibold tracking-[0.18em] uppercase text-slate-300"
            >
              Learn <span className="text-violet-400 mx-1">·</span> Practice{' '}
              <span className="text-sky-400 mx-1">·</span> Play
            </motion.p>

            {/* Sleek neon progress shimmer line */}
            <div className="mt-7 w-40 h-1 rounded-full bg-white/10 overflow-hidden">
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '0%' }}
                transition={{
                  duration: prefersReducedMotion ? 0.3 : 1.9,
                  ease: [0.4, 0, 0.2, 1],
                }}
                className="h-full w-full rounded-full bg-gradient-to-r from-violet-500 via-indigo-400 to-cyan-300 shadow-[0_0_12px_rgba(56,189,248,0.8)]"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
