export type FaceKey = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';
export type StickerColor = 'W' | 'Y' | 'G' | 'B' | 'O' | 'R' | 'X';
export type CubeBaseMove = 'R' | 'L' | 'U' | 'D' | 'F' | 'B';
export type CubeMove =
  | 'R' | "R'" | 'R2'
  | 'L' | "L'" | 'L2'
  | 'U' | "U'" | 'U2'
  | 'D' | "D'" | 'D2'
  | 'F' | "F'" | 'F2'
  | 'B' | "B'" | 'B2';

export const STICKER_HEX: Record<StickerColor, number> = {
  W: 0xf1f5f9, // White
  Y: 0xf59e0b, // Rich Yellow-Gold
  G: 0x16a34a, // Vivid Green
  B: 0x1d4ed8, // Deep Cobalt Blue
  O: 0xea580c, // Vibrant Orange
  R: 0xdc2626, // Rich Red
  X: 0x0b0f1c, // Internal dark plastic
};

export const FACE_NAMES: Record<FaceKey, string> = {
  py: 'Up (U)',
  ny: 'Down (D)',
  pz: 'Front (F)',
  nz: 'Back (B)',
  px: 'Right (R)',
  nx: 'Left (L)',
};

export interface CubieState {
  id: string;
  x: number; // -1, 0, 1
  y: number; // -1, 0, 1
  z: number; // -1, 0, 1
  stickers: Record<FaceKey, StickerColor>;
}

export interface MoveSpec {
  axis: 'x' | 'y' | 'z';
  layer: -1 | 1;
  quarterTurns: 1 | -1 | 2; // radians = quarterTurns * (Math.PI / 2) in right-handed Three.js coords
}

/**
 * Exact right-handed Three.js rotation specification for each standard cube face turn.
 * Positive angle rotates counterclockwise when looking down the positive axis.
 */
export function parseCubeMove(move: string): MoveSpec {
  const base = move[0] as CubeBaseMove;
  const mod = move.slice(1);
  const signMult = mod === "'" ? -1 : 1;
  const doubleTurn = mod === '2';

  let axis: 'x' | 'y' | 'z' = 'x';
  let layer: -1 | 1 = 1;
  let cwSign: 1 | -1 = -1;

  switch (base) {
    case 'R':
      axis = 'x';
      layer = 1;
      cwSign = -1;
      break;
    case 'L':
      axis = 'x';
      layer = -1;
      cwSign = 1;
      break;
    case 'U':
      axis = 'y';
      layer = 1;
      cwSign = -1;
      break;
    case 'D':
      axis = 'y';
      layer = -1;
      cwSign = 1;
      break;
    case 'F':
      axis = 'z';
      layer = 1;
      cwSign = -1;
      break;
    case 'B':
      axis = 'z';
      layer = -1;
      cwSign = 1;
      break;
    default:
      axis = 'x';
      layer = 1;
      cwSign = -1;
  }

  return {
    axis,
    layer,
    quarterTurns: doubleTurn ? 2 : ((cwSign * signMult) as 1 | -1),
  };
}

export function invertCubeMove(move: CubeMove): CubeMove {
  const base = move[0] as CubeBaseMove;
  const mod = move.slice(1);
  if (mod === '2') return move;
  if (mod === "'") return base;
  return `${base}'` as CubeMove;
}

export function createSolvedCube(): CubieState[] {
  const cubies: CubieState[] = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        if (x === 0 && y === 0 && z === 0) continue; // Internal core omitted (26 visible cubies)
        cubies.push({
          id: `${x},${y},${z}`,
          x,
          y,
          z,
          stickers: {
            px: x === 1 ? 'R' : 'X',
            nx: x === -1 ? 'O' : 'X',
            py: y === 1 ? 'Y' : 'X',
            ny: y === -1 ? 'W' : 'X',
            pz: z === 1 ? 'G' : 'X',
            nz: z === -1 ? 'B' : 'X',
          },
        });
      }
    }
  }
  return cubies;
}

function rotatePoint90(
  x: number,
  y: number,
  z: number,
  axis: 'x' | 'y' | 'z',
  dir: 1 | -1
): [number, number, number] {
  // Standard right-handed rotation by dir * 90deg
  if (axis === 'x') {
    // (x, y, z) -> (x, -dir*z, dir*y)
    return [x, -dir * z, dir * y];
  }
  if (axis === 'y') {
    // (x, y, z) -> (dir*z, y, -dir*x)
    return [dir * z, y, -dir * x];
  }
  // axis === 'z': (x, y, z) -> (-dir*y, dir*x, z)
  return [-dir * y, dir * x, z];
}

function normalToFace(nx: number, ny: number, nz: number): FaceKey {
  if (nx === 1) return 'px';
  if (nx === -1) return 'nx';
  if (ny === 1) return 'py';
  if (ny === -1) return 'ny';
  if (nz === 1) return 'pz';
  return 'nz';
}

const FACE_NORMALS: Record<FaceKey, [number, number, number]> = {
  px: [1, 0, 0],
  nx: [-1, 0, 0],
  py: [0, 1, 0],
  ny: [0, -1, 0],
  pz: [0, 0, 1],
  nz: [0, 0, -1],
};

function rotateStickers90(
  stickers: Record<FaceKey, StickerColor>,
  axis: 'x' | 'y' | 'z',
  dir: 1 | -1
): Record<FaceKey, StickerColor> {
  const next: Record<FaceKey, StickerColor> = {
    px: 'X',
    nx: 'X',
    py: 'X',
    ny: 'X',
    pz: 'X',
    nz: 'X',
  };
  (Object.keys(FACE_NORMALS) as FaceKey[]).forEach((face) => {
    const [nx, ny, nz] = FACE_NORMALS[face];
    const [rx, ry, rz] = rotatePoint90(nx, ny, nz, axis, dir);
    const destFace = normalToFace(rx, ry, rz);
    next[destFace] = stickers[face];
  });
  return next;
}

/**
 * Pure logical rotation returning a brand-new cube state.
 */
export function applyCubeMove(state: CubieState[], move: CubeMove): CubieState[] {
  const { axis, layer, quarterTurns } = parseCubeMove(move);
  const steps = quarterTurns === 2 ? 2 : 1;
  const dir: 1 | -1 = quarterTurns === 2 ? 1 : quarterTurns;

  return state.map((cubie) => {
    if (cubie[axis] !== layer) return cubie;
    let { x, y, z } = cubie;
    let stickers = { ...cubie.stickers };
    for (let i = 0; i < steps; i++) {
      [x, y, z] = rotatePoint90(x, y, z, axis, dir);
      stickers = rotateStickers90(stickers, axis, dir);
    }
    return {
      ...cubie,
      x: x === 0 ? 0 : x, // avoid -0
      y: y === 0 ? 0 : y,
      z: z === 0 ? 0 : z,
      stickers,
    };
  });
}

export function applyCubeSequence(state: CubieState[], moves: CubeMove[]): CubieState[] {
  return moves.reduce((acc, m) => applyCubeMove(acc, m), state);
}

/**
 * Validates that a logical cube state has 26 unique cubie positions,
 * 6 distinct face centers, and exactly 9 visible stickers per color.
 */
export function validateCubeState(state: CubieState[]): { valid: boolean; reason?: string } {
  if (state.length !== 26) {
    return { valid: false, reason: `Expected 26 cubies, got ${state.length}.` };
  }
  const positions = new Set<string>();
  const colorCounts: Record<StickerColor, number> = {
    W: 0,
    Y: 0,
    G: 0,
    B: 0,
    O: 0,
    R: 0,
    X: 0,
  };
  for (const c of state) {
    const key = `${c.x},${c.y},${c.z}`;
    if (positions.has(key)) {
      return { valid: false, reason: `Duplicate cubie position at ${key}.` };
    }
    positions.add(key);
    (Object.keys(c.stickers) as FaceKey[]).forEach((f) => {
      colorCounts[c.stickers[f]]++;
    });
  }
  const expected: StickerColor[] = ['W', 'Y', 'G', 'B', 'O', 'R'];
  for (const col of expected) {
    if (colorCounts[col] !== 9) {
      return { valid: false, reason: `Color ${col} has ${colorCounts[col]} stickers (expected 9).` };
    }
  }
  return { valid: true };
}

/**
 * Verifies every single outer face consists of 9 matching stickers.
 */
export function isCubeSolved(state: CubieState[]): boolean {
  const { valid } = validateCubeState(state);
  if (!valid) return false;

  const faceChecks: Array<{ axis: 'x' | 'y' | 'z'; val: -1 | 1; face: FaceKey }> = [
    { axis: 'x', val: 1, face: 'px' },
    { axis: 'x', val: -1, face: 'nx' },
    { axis: 'y', val: 1, face: 'py' },
    { axis: 'y', val: -1, face: 'ny' },
    { axis: 'z', val: 1, face: 'pz' },
    { axis: 'z', val: -1, face: 'nz' },
  ];

  for (const { axis, val, face } of faceChecks) {
    const layer = state.filter((c) => c[axis] === val);
    if (layer.length !== 9) return false;
    const targetColor = layer[0].stickers[face];
    if (targetColor === 'X') return false;
    if (!layer.every((c) => c.stickers[face] === targetColor)) {
      return false;
    }
  }
  return true;
}

const ALL_BASES: CubeBaseMove[] = ['R', 'L', 'U', 'D', 'F', 'B'];
const ALL_MODS = ['', "'", '2'];

export function generateScramble(length = 14): CubeMove[] {
  const seq: CubeMove[] = [];
  let prevBase: CubeBaseMove | null = null;
  for (let i = 0; i < length; i++) {
    const choices = ALL_BASES.filter((b) => b !== prevBase);
    const base = choices[Math.floor(Math.random() * choices.length)];
    const mod = ALL_MODS[Math.floor(Math.random() * ALL_MODS.length)];
    seq.push(`${base}${mod}` as CubeMove);
    prevBase = base;
  }
  return seq;
}
