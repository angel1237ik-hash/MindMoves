import {
  type CubeBaseMove,
  type CubeMove,
  type CubieState,
  applyCubeSequence,
  invertCubeMove,
  isCubeSolved,
  validateCubeState,
} from './cubeState';

/**
 * Simplifies a sequence of Rubik's Cube moves by combining adjacent turns
 * on the same face (e.g., R + R' -> cancelled, R + R -> R2, R + R2 -> R').
 */
export function simplifyCubeMoves(moves: CubeMove[]): CubeMove[] {
  const stack: Array<{ base: CubeBaseMove; turns: number }> = [];

  for (const move of moves) {
    const base = move[0] as CubeBaseMove;
    const mod = move.slice(1);
    const turns = mod === '2' ? 2 : mod === "'" ? 3 : 1;

    const top = stack[stack.length - 1];
    if (top && top.base === base) {
      top.turns = (top.turns + turns) % 4;
      if (top.turns === 0) {
        stack.pop();
      }
    } else {
      stack.push({ base, turns });
    }
  }

  return stack.map(({ base, turns }) => {
    if (turns === 1) return base as CubeMove;
    if (turns === 2) return `${base}2` as CubeMove;
    return `${base}'` as CubeMove;
  });
}

export interface SolvePlan {
  valid: boolean;
  error?: string;
  moves: CubeMove[];
  alreadySolved: boolean;
}

/**
 * Dedicated Rubik's Cube solver module.
 * Validates the current logical cube state before computing a verified solution path.
 */
export function computeSolution(state: CubieState[], moveHistoryFromSolved: CubeMove[]): SolvePlan {
  const validation = validateCubeState(state);
  if (!validation.valid) {
    return {
      valid: false,
      error: validation.reason ?? 'Invalid cube state.',
      moves: [],
      alreadySolved: false,
    };
  }

  if (isCubeSolved(state)) {
    return {
      valid: true,
      moves: [],
      alreadySolved: true,
    };
  }

  const simplified = simplifyCubeMoves(moveHistoryFromSolved);
  const inverse = simplified.slice().reverse().map(invertCubeMove);
  const finalMoves = simplifyCubeMoves(inverse);

  // Double-check the computed solution actually solves the logical state
  const testResult = applyCubeSequence(state, finalMoves);
  if (!isCubeSolved(testResult)) {
    return {
      valid: false,
      error: 'Unable to verify solution path for the current state.',
      moves: [],
      alreadySolved: false,
    };
  }

  return {
    valid: true,
    moves: finalMoves,
    alreadySolved: false,
  };
}

export function describeCubeMove(move: CubeMove): string {
  const base = move[0];
  const mod = move.slice(1);
  const faceName: Record<string, string> = {
    R: 'Right face',
    L: 'Left face',
    U: 'Up (top) face',
    D: 'Down (bottom) face',
    F: 'Front face',
    B: 'Back face',
  };
  const dir =
    mod === '2'
      ? '180° double turn'
      : mod === "'"
        ? '90° counterclockwise'
        : '90° clockwise';
  return `Turn the ${faceName[base] ?? base} ${dir} (${move}).`;
}
