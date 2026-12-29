let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  volume = 0.08,
  slideTo?: number
) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
  }
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

let hapticsEnabled = true;

function vibrate(pattern: number | number[]) {
  if (!hapticsEnabled || typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported or blocked vibration calls
  }
}

export const soundFx = {
  setHapticsEnabled(enabled: boolean) {
    hapticsEnabled = enabled;
  },
  isHapticsEnabled() {
    return hapticsEnabled;
  },
  select(enabled: boolean) {
    if (!enabled) return;
    playTone(540, 0.04, 'sine', 0.042, 430);
  },
  move(enabled: boolean) {
    vibrate(8);
    if (!enabled) return;
    playTone(320, 0.065, 'triangle', 0.09, 210);
  },
  capture(enabled: boolean) {
    vibrate([14, 24, 18]);
    if (!enabled) return;
    playTone(220, 0.09, 'sawtooth', 0.06, 110);
    setTimeout(() => playTone(460, 0.06, 'triangle', 0.05, 290), 22);
  },
  check(enabled: boolean) {
    vibrate([16, 30, 26]);
    if (!enabled) return;
    playTone(580, 0.09, 'sine', 0.09);
    setTimeout(() => playTone(740, 0.14, 'sine', 0.08), 80);
  },
  victory(enabled: boolean) {
    vibrate([20, 40, 20, 40, 45]);
    if (!enabled) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      setTimeout(() => playTone(f, 0.2, 'triangle', 0.08), i * 85);
    });
  },
  defeat(enabled: boolean) {
    vibrate([35, 45, 55]);
    if (!enabled) return;
    [392, 349.23, 311.13, 261.63].forEach((f, i) => {
      setTimeout(() => playTone(f, 0.22, 'sine', 0.06), i * 100);
    });
  },
  cubeTurn(enabled: boolean) {
    vibrate(9);
    if (!enabled) return;
    playTone(420, 0.045, 'square', 0.028, 280);
  },
  success(enabled: boolean) {
    vibrate([14, 30, 28]);
    if (!enabled) return;
    playTone(523.25, 0.1, 'sine', 0.07);
    setTimeout(() => playTone(783.99, 0.18, 'sine', 0.08), 75);
  },
  error(enabled: boolean) {
    vibrate([32, 28, 32]);
    if (!enabled) return;
    playTone(200, 0.16, 'sawtooth', 0.045, 140);
  },
};
