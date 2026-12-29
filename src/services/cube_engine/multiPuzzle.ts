import {
  type CubeBaseMove,
  type CubeMove,
  type FaceKey,
  type StickerColor,
  STICKER_HEX,
} from './cubeState';

export type PuzzleId =
  | '3x3'
  | '2x2'
  | '4x4'
  | '5x5'
  | 'mirror-silver'
  | 'mirror-gold'
  | 'pyraminx';

export type CubeFinishId =
  | 'classic'
  | 'stickerless'
  | 'carbon'
  | 'wood'
  | 'metallic'
  | 'neon';

export type WideCubeMove =
  | 'Rw' | "Rw'" | 'Rw2'
  | 'Lw' | "Lw'" | 'Lw2'
  | 'Uw' | "Uw'" | 'Uw2'
  | 'Dw' | "Dw'" | 'Dw2'
  | 'Fw' | "Fw'" | 'Fw2'
  | 'Bw' | "Bw'" | 'Bw2';

export type InnerSliceMove =
  | '2R' | "2R'" | '2R2'
  | '2L' | "2L'" | '2L2'
  | '2U' | "2U'" | '2U2'
  | '2D' | "2D'" | '2D2'
  | '2F' | "2F'" | '2F2'
  | '2B' | "2B'" | '2B2';

export type SliceCubeMove =
  | 'M' | "M'" | 'M2'
  | 'E' | "E'" | 'E2'
  | 'S' | "S'" | 'S2';

export type AnyCubeMove = CubeMove | WideCubeMove | InnerSliceMove | SliceCubeMove;

export type PyraminxMove =
  | 'U' | "U'"
  | 'L' | "L'"
  | 'R' | "R'"
  | 'B' | "B'"
  | 'u' | "u'"
  | 'l' | "l'"
  | 'r' | "r'"
  | 'b' | "b'";

export type PuzzleMeta = {
  id: PuzzleId;
  name: string;
  shortName: string;
  kind: 'cube' | 'pyraminx';
  size: number;
  mirrorStyle?: 'silver' | 'gold';
  subtitle: string;
  defaultScramble: number;
};

export const PUZZLE_LIST: PuzzleMeta[] = [
  {
    id: '3x3',
    name: '3×3 Classic',
    shortName: '3×3',
    kind: 'cube',
    size: 3,
    subtitle: 'Iconic speedcube · patterns & drills',
    defaultScramble: 10,
  },
  {
    id: '2x2',
    name: '2×2 Pocket',
    shortName: '2×2',
    kind: 'cube',
    size: 2,
    subtitle: 'Fast 8-corner mini cube',
    defaultScramble: 8,
  },
  {
    id: '4x4',
    name: '4×4 Revenge',
    shortName: '4×4',
    kind: 'cube',
    size: 4,
    subtitle: 'Wide layer turns · 56 cubies',
    defaultScramble: 14,
  },
  {
    id: '5x5',
    name: '5×5 Professor',
    shortName: '5×5',
    kind: 'cube',
    size: 5,
    subtitle: 'Big cube challenge · 98 cubies',
    defaultScramble: 16,
  },
  {
    id: 'mirror-silver',
    name: 'Mirror Bump',
    shortName: 'Mirror',
    kind: 'cube',
    size: 3,
    mirrorStyle: 'silver',
    subtitle: 'Brushed silver · solve by shape',
    defaultScramble: 9,
  },
  {
    id: 'mirror-gold',
    name: 'Gold Mirror',
    shortName: 'Gold',
    kind: 'cube',
    size: 3,
    mirrorStyle: 'gold',
    subtitle: 'Champagne gold bump blocks',
    defaultScramble: 9,
  },
  {
    id: 'pyraminx',
    name: 'Pyraminx',
    shortName: 'Pyra',
    kind: 'pyraminx',
    size: 3,
    subtitle: 'Tetrahedral pyramid · 120° turns',
    defaultScramble: 8,
  },
];

export interface CubeFinishMeta {
  id: CubeFinishId;
  name: string;
  description: string;
  accentClasses: [string, string, string];
}

export const CUBE_FINISHES: CubeFinishMeta[] = [
  {
    id: 'classic',
    name: 'Classic',
    description: 'Glossy black body with crisp vinyl stickers',
    accentClasses: ['bg-slate-900', 'bg-amber-500', 'bg-green-600'],
  },
  {
    id: 'stickerless',
    name: 'Stickerless',
    description: 'Modern rounded bright speedcube tiles',
    accentClasses: ['bg-yellow-300', 'bg-green-500', 'bg-blue-500'],
  },
  {
    id: 'carbon',
    name: 'Carbon Fiber',
    description: 'Woven dark graphite texture with sharp color trims',
    accentClasses: ['bg-zinc-700', 'bg-cyan-400', 'bg-rose-500'],
  },
  {
    id: 'wood',
    name: 'Crafted Wood',
    description: 'Warm stained timber grain across every block',
    accentClasses: ['bg-amber-800', 'bg-amber-500', 'bg-emerald-700'],
  },
  {
    id: 'metallic',
    name: 'Metallic Foil',
    description: 'Anodized chrome colors that catch studio light',
    accentClasses: ['bg-slate-300', 'bg-sky-400', 'bg-amber-400'],
  },
  {
    id: 'neon',
    name: 'Neon Edge',
    description: 'Matte obsidian cores with vivid electric borders',
    accentClasses: ['bg-slate-950', 'bg-cyan-400', 'bg-fuchsia-500'],
  },
];

export function getPuzzleMeta(id: PuzzleId): PuzzleMeta {
  return PUZZLE_LIST.find((p) => p.id === id) ?? PUZZLE_LIST[0];
}

// ============================================================================
// Unified N×N Cube Engine (supports 2×2, 3×3, 4×4, 5×5 + asymmetric Mirror Cube)
// Doubled integer coords: for size N, values are -(N-1), -(N-3), ..., +(N-1)
// ============================================================================

export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

const IDENTITY_MAT3: Mat3 = [
  1, 0, 0,
  0, 1, 0,
  0, 0, 1,
];

export interface CubieNState {
  id: string;
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  /** Exact integer orientation matrix (columns represent rotated local X, Y, Z axes) */
  rot: Mat3;
  stickers: Record<FaceKey, StickerColor>;
}

export interface AnyMoveSpec {
  axis: 'x' | 'y' | 'z';
  layers: number[];
  quarterTurns: 1 | -1 | 2;
}

export function getLayerCoords(size: number): number[] {
  const coords: number[] = [];
  for (let i = 0; i < size; i++) {
    coords.push(-(size - 1) + i * 2);
  }
  return coords;
}

export function decomposeAnyCubeMove(move: string): {
  prefix: string;
  base: string;
  innerSlice: boolean;
  wide: boolean;
  mod: '' | "'" | '2';
} {
  const innerSlice = move.startsWith('2');
  const trimmed = innerSlice ? move.slice(1) : move;
  const base = trimmed[0] ?? 'R';
  const rest = trimmed.slice(1);
  const wide = !innerSlice && rest.startsWith('w');
  const rawMod = wide ? rest.slice(1) : rest;
  const mod: '' | "'" | '2' = rawMod === '2' ? '2' : rawMod === "'" ? "'" : '';
  const prefix = `${innerSlice ? '2' : ''}${base}${wide ? 'w' : ''}`;
  return { prefix, base, innerSlice, wide, mod };
}

export function parseAnyCubeMove(move: string, size: number): AnyMoveSpec {
  const { base, innerSlice, wide, mod } = decomposeAnyCubeMove(move);
  const signMult = mod === "'" ? -1 : 1;
  const doubleTurn = mod === '2';

  const max = size - 1;
  const innerPos = max - 2;

  let axis: 'x' | 'y' | 'z' = 'x';
  let outerSign: 1 | -1 = 1;
  let cwSign: 1 | -1 = -1;
  let isSlice = false;

  switch (base as CubeBaseMove | 'M' | 'E' | 'S') {
    case 'R': axis = 'x'; outerSign = 1; cwSign = -1; break;
    case 'L': axis = 'x'; outerSign = -1; cwSign = 1; break;
    case 'U': axis = 'y'; outerSign = 1; cwSign = -1; break;
    case 'D': axis = 'y'; outerSign = -1; cwSign = 1; break;
    case 'F': axis = 'z'; outerSign = 1; cwSign = -1; break;
    case 'B': axis = 'z'; outerSign = -1; cwSign = 1; break;
    // Standard Singmaster middle slices: M follows L, E follows D, S follows F
    case 'M': axis = 'x'; isSlice = true; cwSign = 1; break;
    case 'E': axis = 'y'; isSlice = true; cwSign = 1; break;
    case 'S': axis = 'z'; isSlice = true; cwSign = -1; break;
    default: axis = 'x'; outerSign = 1; cwSign = -1;
  }

  const layers = isSlice
    ? size % 2 === 1
      ? [0]
      : []
    : innerSlice && size >= 4
      ? [outerSign * innerPos]
      : wide && size >= 4
        ? [outerSign * max, outerSign * innerPos]
        : [outerSign * max];

  return {
    axis,
    layers,
    quarterTurns: doubleTurn ? 2 : ((cwSign * signMult) as 1 | -1),
  };
}

export function invertAnyCubeMove(move: AnyCubeMove): AnyCubeMove {
  const { prefix, mod } = decomposeAnyCubeMove(move);
  if (mod === '2') return move;
  if (mod === "'") return prefix as AnyCubeMove;
  return `${prefix}'` as AnyCubeMove;
}

export function createSolvedNCube(size: number): CubieNState[] {
  const coords = getLayerCoords(size);
  const max = size - 1;
  const cubies: CubieNState[] = [];
  for (const x of coords) {
    for (const y of coords) {
      for (const z of coords) {
        if (Math.abs(x) < max && Math.abs(y) < max && Math.abs(z) < max) continue;
        cubies.push({
          id: `${x},${y},${z}`,
          x,
          y,
          z,
          hx: x,
          hy: y,
          hz: z,
          rot: [...IDENTITY_MAT3] as Mat3,
          stickers: {
            px: x === max ? 'R' : 'X',
            nx: x === -max ? 'O' : 'X',
            py: y === max ? 'Y' : 'X',
            ny: y === -max ? 'W' : 'X',
            pz: z === max ? 'G' : 'X',
            nz: z === -max ? 'B' : 'X',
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
  if (axis === 'x') return [x, -dir * z, dir * y];
  if (axis === 'y') return [dir * z, y, -dir * x];
  return [-dir * y, dir * x, z];
}

function rotateMat3By90(m: Mat3, axis: 'x' | 'y' | 'z', dir: 1 | -1): Mat3 {
  // Rotate each column vector (basis axis) by exact right-handed 90deg
  const [c0x, c0y, c0z] = rotatePoint90(m[0], m[3], m[6], axis, dir);
  const [c1x, c1y, c1z] = rotatePoint90(m[1], m[4], m[7], axis, dir);
  const [c2x, c2y, c2z] = rotatePoint90(m[2], m[5], m[8], axis, dir);
  return [
    c0x === 0 ? 0 : c0x, c1x === 0 ? 0 : c1x, c2x === 0 ? 0 : c2x,
    c0y === 0 ? 0 : c0y, c1y === 0 ? 0 : c1y, c2y === 0 ? 0 : c2y,
    c0z === 0 ? 0 : c0z, c1z === 0 ? 0 : c1z, c2z === 0 ? 0 : c2z,
  ];
}

const FACE_NORMALS: Record<FaceKey, [number, number, number]> = {
  px: [1, 0, 0],
  nx: [-1, 0, 0],
  py: [0, 1, 0],
  ny: [0, -1, 0],
  pz: [0, 0, 1],
  nz: [0, 0, -1],
};

function normalToFace(nx: number, ny: number, nz: number): FaceKey {
  if (nx === 1) return 'px';
  if (nx === -1) return 'nx';
  if (ny === 1) return 'py';
  if (ny === -1) return 'ny';
  if (nz === 1) return 'pz';
  return 'nz';
}

function rotateStickers90(
  stickers: Record<FaceKey, StickerColor>,
  axis: 'x' | 'y' | 'z',
  dir: 1 | -1
): Record<FaceKey, StickerColor> {
  const next: Record<FaceKey, StickerColor> = {
    px: 'X', nx: 'X', py: 'X', ny: 'X', pz: 'X', nz: 'X',
  };
  (Object.keys(FACE_NORMALS) as FaceKey[]).forEach((face) => {
    const [nx, ny, nz] = FACE_NORMALS[face];
    const [rx, ry, rz] = rotatePoint90(nx, ny, nz, axis, dir);
    next[normalToFace(rx, ry, rz)] = stickers[face];
  });
  return next;
}

export function applyAnyCubeMove(
  state: CubieNState[],
  move: AnyCubeMove,
  size: number
): CubieNState[] {
  const { axis, layers, quarterTurns } = parseAnyCubeMove(move, size);
  const steps = quarterTurns === 2 ? 2 : 1;
  const dir: 1 | -1 = quarterTurns === 2 ? 1 : quarterTurns;

  return state.map((c) => {
    if (!layers.includes(c[axis])) return c;
    let { x, y, z } = c;
    let rot: Mat3 = [...c.rot] as Mat3;
    let stickers = { ...c.stickers };
    for (let i = 0; i < steps; i++) {
      [x, y, z] = rotatePoint90(x, y, z, axis, dir);
      rot = rotateMat3By90(rot, axis, dir);
      stickers = rotateStickers90(stickers, axis, dir);
    }
    return {
      ...c,
      x: x === 0 ? 0 : x,
      y: y === 0 ? 0 : y,
      z: z === 0 ? 0 : z,
      rot,
      stickers,
    };
  });
}

export function isNCubeSolved(state: CubieNState[], size: number): boolean {
  const max = size - 1;
  const faceChecks: Array<{ axis: 'x' | 'y' | 'z'; val: number; face: FaceKey }> = [
    { axis: 'x', val: max, face: 'px' },
    { axis: 'x', val: -max, face: 'nx' },
    { axis: 'y', val: max, face: 'py' },
    { axis: 'y', val: -max, face: 'ny' },
    { axis: 'z', val: max, face: 'pz' },
    { axis: 'z', val: -max, face: 'nz' },
  ];
  for (const { axis, val, face } of faceChecks) {
    const layer = state.filter((c) => c[axis] === val);
    if (layer.length !== size * size) return false;
    const first = layer[0].stickers[face];
    if (first === 'X') return false;
    if (!layer.every((c) => c.stickers[face] === first)) return false;
  }
  return true;
}

const FACE_KEYS: FaceKey[] = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

/**
 * Compares two N×N cube states by actual cubie identity, orientation, and face stickers
 * at each grid coordinate so both standard and Mirror Bump cubes validate exactly.
 */
export function areCubeStatesEqual(a: CubieNState[], b: CubieNState[]): boolean {
  if (a.length !== b.length) return false;
  const byPos = new Map<string, CubieNState>();
  for (const c of a) byPos.set(`${c.x},${c.y},${c.z}`, c);
  for (const cb of b) {
    const ca = byPos.get(`${cb.x},${cb.y},${cb.z}`);
    if (!ca) return false;
    for (const k of FACE_KEYS) {
      if (ca.stickers[k] !== cb.stickers[k]) return false;
    }
    if (ca.id !== cb.id) {
      if (ca.stickers.px === 'X' && ca.stickers.nx === 'X' && ca.stickers.py === 'X' &&
          ca.stickers.ny === 'X' && ca.stickers.pz === 'X' && ca.stickers.nz === 'X') {
        return false;
      }
    }
    for (let i = 0; i < 9; i++) {
      if (ca.rot[i] !== cb.rot[i]) return false;
    }
  }
  return true;
}

export function arePyraStatesEqual(a: PyraminxSticker[], b: PyraminxSticker[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].color !== b[i].color) return false;
  }
  return true;
}

export function simplifyAnyCubeMoves(moves: AnyCubeMove[]): AnyCubeMove[] {
  const stack: Array<{ key: string; turns: number }> = [];
  for (const mv of moves) {
    const { prefix: key, mod } = decomposeAnyCubeMove(mv);
    const turns = mod === '2' ? 2 : mod === "'" ? 3 : 1;
    const top = stack[stack.length - 1];
    if (top && top.key === key) {
      top.turns = (top.turns + turns) % 4;
      if (top.turns === 0) stack.pop();
    } else {
      stack.push({ key, turns });
    }
  }
  return stack.map(({ key, turns }) => {
    if (turns === 1) return key as AnyCubeMove;
    if (turns === 2) return `${key}2` as AnyCubeMove;
    return `${key}'` as AnyCubeMove;
  });
}

export function computeAnyCubeSolution(
  state: CubieNState[],
  historyFromSolved: AnyCubeMove[],
  size: number
): AnyCubeMove[] {
  if (isNCubeSolved(state, size)) return [];
  const simplified = simplifyAnyCubeMoves(historyFromSolved);
  return simplifyAnyCubeMoves(simplified.slice().reverse().map(invertAnyCubeMove));
}

export function generateScrambleForSize(size: number, length: number): AnyCubeMove[] {
  const bases: string[] =
    size >= 4
      ? ['R', 'L', 'U', 'D', 'F', 'B', 'Rw', 'Uw', 'Fw']
      : size === 2
        ? ['R', 'U', 'F']
        : ['R', 'L', 'U', 'D', 'F', 'B'];
  const mods = ['', "'", '2'];
  const seq: AnyCubeMove[] = [];
  let prevBase = '';
  for (let i = 0; i < length; i++) {
    const choices = bases.filter((b) => b[0] !== prevBase);
    const base = choices[Math.floor(Math.random() * choices.length)];
    const mod = mods[Math.floor(Math.random() * mods.length)];
    seq.push(`${base}${mod}` as AnyCubeMove);
    prevBase = base[0];
  }
  return seq;
}

export function getMirrorLayerDims(): {
  xSizes: [number, number, number];
  ySizes: [number, number, number];
  zSizes: [number, number, number];
  xCenters: [number, number, number];
  yCenters: [number, number, number];
  zCenters: [number, number, number];
} {
  // Asymmetric Mirror Bump dimensions summing cleanly to 3.0 per axis
  const xSizes: [number, number, number] = [0.62, 1.0, 1.38];
  const ySizes: [number, number, number] = [0.56, 1.0, 1.44];
  const zSizes: [number, number, number] = [0.68, 1.0, 1.32];
  const centersOf = (s: [number, number, number]): [number, number, number] => {
    const total = s[0] + s[1] + s[2];
    const c0 = -total / 2 + s[0] / 2;
    const c1 = -total / 2 + s[0] + s[1] / 2;
    const c2 = -total / 2 + s[0] + s[1] + s[2] / 2;
    return [c0, c1, c2];
  };
  return {
    xSizes,
    ySizes,
    zSizes,
    xCenters: centersOf(xSizes),
    yCenters: centersOf(ySizes),
    zCenters: centersOf(zSizes),
  };
}

export function describeAnyMove(move: string): string {
  const { base, innerSlice, wide, mod } = decomposeAnyCubeMove(move);
  if (base === 'M') {
    const dir = mod === '2' ? '180°' : mod === "'" ? 'upward' : 'downward';
    return `Turn the Middle vertical slice ${dir} (${move}).`;
  }
  if (base === 'E') {
    const dir = mod === '2' ? '180°' : mod === "'" ? 'left' : 'right';
    return `Turn the Middle horizontal slice ${dir} (${move}).`;
  }
  if (base === 'S') {
    const dir = mod === '2' ? '180°' : mod === "'" ? 'counterclockwise' : 'clockwise';
    return `Turn the Middle depth slice ${dir} (${move}).`;
  }
  const names: Record<string, string> = {
    R: 'Right', L: 'Left', U: 'Top (U)', D: 'Bottom (D)', F: 'Front', B: 'Back',
  };
  const label = `${names[base] ?? base}${innerSlice ? ' inner layer' : wide ? ' 2 layers' : ' face'}`;
  const dir = mod === '2' ? '180°' : mod === "'" ? 'counterclockwise' : 'clockwise';
  return `Turn the ${label} ${dir} (${move}).`;
}

// ============================================================================
// Exact 3D Pyraminx Engine (tetrahedral puzzle, 36 triangular stickers, 4 faces)
// ============================================================================

export type PyraminxVertex = 'U' | 'L' | 'R' | 'B';
export type PyraminxColor = 'Y' | 'G' | 'R' | 'B'; // 4 vivid faces

const SQRT2 = Math.SQRT2;
const SQRT6 = Math.sqrt(6);

// Exact unit regular tetrahedron vertices centered at origin
export const PYRA_VERTICES: Record<PyraminxVertex, [number, number, number]> = {
  U: [0, 1, 0],
  L: [-SQRT6 / 3, -1 / 3, SQRT2 / 3],
  R: [SQRT6 / 3, -1 / 3, SQRT2 / 3],
  B: [0, -1 / 3, -2 * SQRT2 / 3],
};

// 4 faces opposite each vertex
export const PYRA_FACES: Array<{
  id: string;
  color: PyraminxColor;
  verts: [PyraminxVertex, PyraminxVertex, PyraminxVertex];
}> = [
  { id: 'front', color: 'G', verts: ['U', 'L', 'R'] },
  { id: 'right', color: 'R', verts: ['U', 'R', 'B'] },
  { id: 'left', color: 'B', verts: ['U', 'B', 'L'] },
  { id: 'bottom', color: 'Y', verts: ['L', 'B', 'R'] },
];

export const PYRA_COLOR_HEX: Record<PyraminxColor, number> = {
  G: 0x16a34a,
  R: 0xdc2626,
  B: 0x2563eb,
  Y: 0xf59e0b,
};

export interface PyraminxSticker {
  id: number;
  faceIndex: number;
  /** Exact 3D triangle corners on unit tetrahedron scaled to visual radius */
  a: [number, number, number];
  b: [number, number, number];
  c: [number, number, number];
  center: [number, number, number];
  normal: [number, number, number];
  color: PyraminxColor;
}

const PYRA_RADIUS = 2.65;

function scale3(v: [number, number, number], s: number): [number, number, number] {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function add3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function norm3(a: [number, number, number]): [number, number, number] {
  const len = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

function rotateAroundAxis(
  p: [number, number, number],
  axis: [number, number, number],
  angleRad: number
): [number, number, number] {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const d = dot3(axis, p);
  const cr = cross3(axis, p);
  return [
    p[0] * cos + cr[0] * sin + axis[0] * d * (1 - cos),
    p[1] * cos + cr[1] * sin + axis[1] * d * (1 - cos),
    p[2] * cos + cr[2] * sin + axis[2] * d * (1 - cos),
  ];
}

/** Barycentric point helper on triangle (A, B, C) divided into 3 rows */
function bary(
  va: [number, number, number],
  vb: [number, number, number],
  vc: [number, number, number],
  i: number,
  j: number,
  k: number
): [number, number, number] {
  return [
    (va[0] * i + vb[0] * j + vc[0] * k) / 3,
    (va[1] * i + vb[1] * j + vc[1] * k) / 3,
    (va[2] * i + vb[2] * j + vc[2] * k) / 3,
  ];
}

export function createSolvedPyraminx(): PyraminxSticker[] {
  const stickers: PyraminxSticker[] = [];
  let id = 0;

  PYRA_FACES.forEach((face, faceIndex) => {
    const va = scale3(PYRA_VERTICES[face.verts[0]], PYRA_RADIUS);
    const vb = scale3(PYRA_VERTICES[face.verts[1]], PYRA_RADIUS);
    const vc = scale3(PYRA_VERTICES[face.verts[2]], PYRA_RADIUS);
    const rawN = cross3(sub3(vb, va), sub3(vc, va));
    const faceMid = scale3(add3(add3(va, vb), vc), 1 / 3);
    const n = dot3(rawN, faceMid) >= 0 ? norm3(rawN) : norm3(scale3(rawN, -1));

    const pushTri = (
      p1: [number, number, number],
      p2: [number, number, number],
      p3: [number, number, number]
    ) => {
      const center = scale3(add3(add3(p1, p2), p3), 1 / 3);
      // Ensure outward winding matches normal
      const w = cross3(sub3(p2, p1), sub3(p3, p1));
      const [a, b, c] = dot3(w, n) >= 0 ? [p1, p2, p3] : [p1, p3, p2];
      stickers.push({ id: id++, faceIndex, a, b, c, center, normal: n, color: face.color });
    };

    // Subdivide triangle into 9 identical small equilateral triangles (N=3)
    for (let r = 0; r < 3; r++) {
      for (let q = 0; q <= r; q++) {
        // Upright triangle
        const i0 = 3 - r;
        const j0 = r - q;
        const k0 = q;
        pushTri(
          bary(va, vb, vc, i0, j0, k0),
          bary(va, vb, vc, i0 - 1, j0 + 1, k0),
          bary(va, vb, vc, i0 - 1, j0, k0 + 1)
        );
        // Inverted triangle between adjacent uprights
        if (q < r) {
          pushTri(
            bary(va, vb, vc, i0, j0, k0),
            bary(va, vb, vc, i0 - 1, j0, k0 + 1),
            bary(va, vb, vc, i0, j0 - 1, k0 + 1)
          );
        }
      }
    }
  });

  return stickers;
}

export function getPyraminxMoveSpec(move: PyraminxMove): {
  vertex: PyraminxVertex;
  axis: [number, number, number];
  isTip: boolean;
  angleRad: number;
  threshold: number;
} {
  const isTip = move[0] === move[0].toLowerCase();
  const vertex = move[0].toUpperCase() as PyraminxVertex;
  const prime = move.endsWith("'");
  // Clockwise looking at the vertex from outside is negative right-handed rotation
  const angleRad = (prime ? 1 : -1) * ((2 * Math.PI) / 3);
  const axis = PYRA_VERTICES[vertex];
  // On unit tetrahedron: vertex dot = +1, opposite face dot = -1/3.
  // Tip row centroids sit around dot > +0.55; 2-layer body centroids sit around dot > +0.02
  const threshold = (isTip ? 0.52 : 0.02) * PYRA_RADIUS;
  return { vertex, axis, isTip, angleRad, threshold };
}

export function invertPyraminxMove(move: PyraminxMove): PyraminxMove {
  return move.endsWith("'") ? (move[0] as PyraminxMove) : (`${move}'` as PyraminxMove);
}

/**
 * Permutes sticker colors (keeping exact canonical slot geometry) for a 120° layer/tip turn.
 */
export function applyPyraminxMove(
  stickers: PyraminxSticker[],
  move: PyraminxMove
): PyraminxSticker[] {
  const { axis, angleRad, threshold } = getPyraminxMoveSpec(move);
  const next = stickers.map((s) => ({ ...s }));

  const rotatingIndices: number[] = [];
  for (let i = 0; i < stickers.length; i++) {
    if (dot3(stickers[i].center, axis) > threshold) {
      rotatingIndices.push(i);
    }
  }

  for (const idx of rotatingIndices) {
    const src = stickers[idx];
    const rotatedCenter = rotateAroundAxis(src.center, axis, angleRad);
    let bestIdx = idx;
    let bestDist = Infinity;
    for (const candIdx of rotatingIndices) {
      const c = stickers[candIdx].center;
      const d =
        (rotatedCenter[0] - c[0]) ** 2 +
        (rotatedCenter[1] - c[1]) ** 2 +
        (rotatedCenter[2] - c[2]) ** 2;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = candIdx;
      }
    }
    next[bestIdx].color = src.color;
  }

  return next;
}

export function isPyraminxSolved(stickers: PyraminxSticker[]): boolean {
  for (let f = 0; f < 4; f++) {
    const face = stickers.filter((s) => s.faceIndex === f);
    if (face.length !== 9) return false;
    const col = face[0].color;
    if (!face.every((s) => s.color === col)) return false;
  }
  return true;
}

export function simplifyPyraminxMoves(moves: PyraminxMove[]): PyraminxMove[] {
  const stack: Array<{ key: string; turns: number }> = [];
  for (const mv of moves) {
    const key = mv[0];
    const turns = mv.endsWith("'") ? 2 : 1; // mod 3
    const top = stack[stack.length - 1];
    if (top && top.key === key) {
      top.turns = (top.turns + turns) % 3;
      if (top.turns === 0) stack.pop();
    } else {
      stack.push({ key, turns });
    }
  }
  return stack.map(({ key, turns }) =>
    turns === 1 ? (key as PyraminxMove) : (`${key}'` as PyraminxMove)
  );
}

export function computePyraminxSolution(
  stickers: PyraminxSticker[],
  historyFromSolved: PyraminxMove[]
): PyraminxMove[] {
  if (isPyraminxSolved(stickers)) return [];
  const simplified = simplifyPyraminxMoves(historyFromSolved);
  return simplifyPyraminxMoves(simplified.slice().reverse().map(invertPyraminxMove));
}

export function generatePyraminxScramble(length = 8): PyraminxMove[] {
  const bases: PyraminxVertex[] = ['U', 'L', 'R', 'B'];
  const seq: PyraminxMove[] = [];
  let prev = '';
  for (let i = 0; i < length; i++) {
    const choices = bases.filter((b) => b !== prev);
    const v = choices[Math.floor(Math.random() * choices.length)];
    const prime = Math.random() < 0.5 ? "'" : '';
    seq.push(`${v}${prime}` as PyraminxMove);
    prev = v;
  }
  return seq;
}

export function getFinishStickerHex(color: StickerColor, finish: CubeFinishId): number {
  if (finish === 'stickerless') {
    const map: Record<StickerColor, number> = {
      W: 0xffffff, Y: 0xfde047, G: 0x22c55e, B: 0x3b82f6, O: 0xfb923c, R: 0xef4444, X: 0x0b0f1c,
    };
    return map[color];
  }
  if (finish === 'neon') {
    const map: Record<StickerColor, number> = {
      W: 0xe2e8f0, Y: 0xfacc15, G: 0x10b981, B: 0x06b6d4, O: 0xf97316, R: 0xf43f5e, X: 0x020617,
    };
    return map[color];
  }
  if (finish === 'metallic') {
    const map: Record<StickerColor, number> = {
      W: 0xe5e7eb, Y: 0xfbbf24, G: 0x34d399, B: 0x38bdf8, O: 0xfb923c, R: 0xf87171, X: 0x0f172a,
    };
    return map[color];
  }
  return STICKER_HEX[color];
}
