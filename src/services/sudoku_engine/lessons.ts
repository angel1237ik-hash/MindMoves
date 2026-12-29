import type { SudokuGrid } from './sudoku';

export interface SudokuLesson {
  id: string;
  order: number;
  title: string;
  summary: string;
  durationMin: number;
  goalText: string;
  tip: string;
  board: SudokuGrid;
  highlightCells: Array<[number, number]>;
  targetRow: number;
  targetCol: number;
  expectedValue: number;
  notesPreview?: Record<string, number[]>;
  explanation: string;
}

const VALID_SOLUTION: SudokuGrid = [
  [5, 3, 4, 6, 7, 8, 9, 1, 2],
  [6, 7, 2, 1, 9, 5, 3, 4, 8],
  [1, 9, 8, 3, 4, 2, 5, 6, 7],
  [8, 5, 9, 7, 6, 1, 4, 2, 3],
  [4, 2, 6, 8, 5, 3, 7, 9, 1],
  [7, 1, 3, 9, 2, 4, 8, 5, 6],
  [9, 6, 1, 5, 3, 7, 2, 8, 4],
  [2, 8, 7, 4, 1, 9, 6, 3, 5],
  [3, 4, 5, 2, 8, 6, 1, 7, 9],
];

function fromSolution(blanks: Array<[number, number]>): SudokuGrid {
  const g = VALID_SOLUTION.map((r) => r.slice());
  for (const [r, c] of blanks) g[r][c] = 0;
  return g;
}

export const TOTAL_SUDOKU_LESSONS = 5;

export const SUDOKU_LESSONS: SudokuLesson[] = [
  {
    id: 'sdk-lesson-rules',
    order: 1,
    title: 'The Golden Rule',
    summary: 'Every row, column, and 3×3 box holds digits 1–9 once.',
    durationMin: 2,
    goalText: 'Find the single missing number in the highlighted top row.',
    tip: 'Scan 1 through 9 across Row 1 — only one digit is missing.',
    board: fromSolution([[0, 2]]),
    highlightCells: [
      [0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [0, 7], [0, 8],
    ],
    targetRow: 0,
    targetCol: 2,
    expectedValue: 4,
    explanation: 'Row 1 already has 5, 3, 6, 7, 8, 9, 1, and 2 — so 4 is the only digit left!',
  },
  {
    id: 'sdk-lesson-box',
    order: 2,
    title: 'Last Cell in a Box',
    summary: 'Spot the final open tile inside a 3×3 block.',
    durationMin: 2,
    goalText: 'Complete the center 3×3 box by filling its last open cell.',
    tip: 'Check which digit from 1–9 does not appear inside the highlighted middle square.',
    board: fromSolution([
      [4, 4],
      [0, 0],
      [8, 8],
    ]),
    highlightCells: [
      [3, 3], [3, 4], [3, 5],
      [4, 3], [4, 4], [4, 5],
      [5, 3], [5, 4], [5, 5],
    ],
    targetRow: 4,
    targetCol: 4,
    expectedValue: 5,
    explanation: 'The center box contains 7, 6, 1, 8, 3, 9, 2, 4 — only 5 is missing.',
  },
  {
    id: 'sdk-lesson-crosshatch',
    order: 3,
    title: 'Cross-Hatching (Hidden Single)',
    summary: 'Use nearby rows and columns to trap a digit in one cell.',
    durationMin: 3,
    goalText: 'Where must the digit 8 go in the bottom-right 3×3 box?',
    tip: 'Follow the existing 8s in Row 8 and Column 9 — they eliminate every other empty spot in the bottom-right box!',
    board: fromSolution([
      [6, 6], [6, 7],
      [7, 6], [7, 7],
      [8, 6],
    ]),
    highlightCells: [
      [6, 6], [6, 7], [6, 8],
      [7, 6], [7, 7], [7, 8],
      [8, 6], [8, 7], [8, 8],
      [7, 1], [1, 8],
    ],
    targetRow: 6,
    targetCol: 7,
    expectedValue: 8,
    explanation: 'The 8 in Row 8 rules out Row 8, and the 8 in Column 9 rules out Column 9. Only Row 7, Column 8 (highlighted) can hold 8 in the bottom-right box!',
  },
  {
    id: 'sdk-lesson-naked-single',
    order: 4,
    title: 'Naked Singles',
    summary: 'Eliminate all 8 other digits for a single cell.',
    durationMin: 3,
    goalText: 'Fill the glowing cell in Row 4, Column 5.',
    tip: 'Combine digits seen in Row 4, Column 5, and the middle 3×3 box to cross out 1–9.',
    board: fromSolution([
      [3, 4],
      [0, 1],
      [1, 5],
      [6, 2],
      [8, 7],
    ]),
    highlightCells: [
      [3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [3, 5], [3, 6], [3, 7], [3, 8],
      [0, 4], [1, 4], [2, 4], [5, 4], [6, 4], [7, 4], [8, 4],
    ],
    targetRow: 3,
    targetCol: 4,
    expectedValue: 6,
    explanation: 'Every other digit except 6 is already present in Row 4, Column 5, or the center box — making 6 a Naked Single.',
  },
  {
    id: 'sdk-lesson-notes',
    order: 5,
    title: 'Pencil Notes & Elimination',
    summary: 'Use tiny candidate notes to eliminate impossible digits.',
    durationMin: 4,
    goalText: 'Use the candidate notes shown to find the forced digit for Row 1, Column 2.',
    tip: 'Check Row 1, Column 1 first — only 5 can fit there, which eliminates 5 from the glowing cell!',
    board: fromSolution([
      [0, 0],
      [0, 1],
      [3, 0],
      [3, 1],
    ]),
    highlightCells: [
      [0, 0], [0, 1], [3, 0], [3, 1],
    ],
    notesPreview: {
      '0-0': [5],
      '0-1': [3, 5],
      '3-0': [5, 8],
      '3-1': [5],
    },
    targetRow: 0,
    targetCol: 1,
    expectedValue: 3,
    explanation: 'Row 1, Column 1 only has [5] as a candidate. Once 5 is placed there, 5 is crossed off Row 1, Column 2 — leaving 3 as the only option!',
  },
];
