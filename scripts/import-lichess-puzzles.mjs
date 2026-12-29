import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { Readable, Transform } from 'node:stream';
import { Chess } from 'chess.js';

/**
 * Curated importer for the official Lichess Open Puzzle Database (CC0).
 * Source: https://database.lichess.org/#puzzles
 *
 * Streams https://database.lichess.org/lichess_db_puzzle.csv.zst via Node 22 built-in
 * zlib.createZstdDecompress(), skips leading Zstd skippable metadata frames,
 * deduplicates IDs, balances requested themes & difficulties,
 * and legality-verifies every move sequence with chess.js before saving.
 */

const SOURCE_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const OUTPUT_PATH = path.resolve('public/data/lichess_puzzles_5000.json');

const TARGET_COUNTS = {
  Beginner: 1000, // 400–1199
  Intermediate: 2000, // 1200–1799
  Advanced: 2000, // 1800+
};

const TARGET_THEMES = [
  'mateIn1',
  'mateIn2',
  'mateIn3',
  'fork',
  'pin',
  'skewer',
  'discoveredAttack',
  'doubleCheck',
  'deflection',
  'sacrifice',
  'hangingPiece',
  'endgame',
  'opening',
];

// Minimum desired puzzles per theme across the whole 5,000 set for rich filtering
const THEME_MIN_QUOTA = {
  mateIn1: 280,
  mateIn2: 280,
  mateIn3: 180,
  fork: 300,
  pin: 280,
  skewer: 150,
  discoveredAttack: 200,
  doubleCheck: 80,
  deflection: 160,
  sacrifice: 200,
  hangingPiece: 250,
  endgame: 320,
  opening: 250,
};

function getDifficulty(rating) {
  if (rating >= 400 && rating < 1200) return 'Beginner';
  if (rating >= 1200 && rating < 1800) return 'Intermediate';
  if (rating >= 1800) return 'Advanced';
  return null;
}

function verifyMovesLegally(fen, uciMoves) {
  if (uciMoves.length < 2) return false;
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return false;
  }
  for (const uci of uciMoves) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length === 5 ? uci[4] : undefined;
    try {
      const m = chess.move({ from, to, promotion });
      if (!m) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function createSkippableFrameStripper() {
  let headerChecked = false;
  let stash = Buffer.alloc(0);
  return new Transform({
    transform(chunk, _enc, cb) {
      if (headerChecked) {
        this.push(chunk);
        return cb();
      }
      stash = Buffer.concat([stash, chunk]);
      while (stash.length >= 8) {
        const magic = stash.readUInt32LE(0);
        if (magic >= 0x184d2a50 && magic <= 0x184d2a5f) {
          const skipLen = stash.readUInt32LE(4);
          if (stash.length < 8 + skipLen) return cb();
          stash = stash.subarray(8 + skipLen);
        } else {
          headerChecked = true;
          this.push(stash);
          stash = Buffer.alloc(0);
          return cb();
        }
      }
      cb();
    },
    flush(cb) {
      if (stash.length > 0) this.push(stash);
      cb();
    },
  });
}

async function run() {
  console.log(`Streaming official Lichess puzzle DB from ${SOURCE_URL}...`);
  const controller = new AbortController();
  const res = await fetch(SOURCE_URL, { signal: controller.signal });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} fetching Lichess database`);
  }

  const stripper = createSkippableFrameStripper();
  const zstd = zlib.createZstdDecompress();
  const nodeStream = Readable.fromWeb(res.body);
  const decompressed = nodeStream.pipe(stripper).pipe(zstd);
  nodeStream.on('error', () => {});
  stripper.on('error', () => {});
  zstd.on('error', () => {});
  const rl = readline.createInterface({ input: decompressed, crlfDelay: Infinity });

  const seenIds = new Set();
  const selected = [];
  const diffCounts = { Beginner: 0, Intermediate: 0, Advanced: 0 };
  const themeCounts = Object.fromEntries(TARGET_THEMES.map((t) => [t, 0]));

  let scanned = 0;
  let rejectedIllegal = 0;
  let isHeader = true;

  const isDone = () => {
    const diffsFull =
      diffCounts.Beginner >= TARGET_COUNTS.Beginner &&
      diffCounts.Intermediate >= TARGET_COUNTS.Intermediate &&
      diffCounts.Advanced >= TARGET_COUNTS.Advanced;
    return diffsFull;
  };

  try {
    for await (const line of rl) {
      if (isHeader) {
        isHeader = false;
        continue;
      }
      scanned++;
      if (!line) continue;

      // CSV columns:
      // 0: PuzzleId, 1: FEN, 2: Moves, 3: Rating, 4: RatingDeviation,
      // 5: Popularity, 6: NbPlays, 7: Themes, 8: GameUrl, 9: OpeningTags
      const cols = line.split(',');
      if (cols.length < 9) continue;

      const id = cols[0];
      if (!id || seenIds.has(id)) continue;

      const rating = parseInt(cols[3], 10);
      const rd = parseInt(cols[4], 10);
      const pop = parseInt(cols[5], 10);
      const nbPlays = parseInt(cols[6], 10);
      if (Number.isNaN(rating) || Number.isNaN(pop)) continue;

      const diff = getDifficulty(rating);
      if (!diff || diffCounts[diff] >= TARGET_COUNTS[diff]) continue;

      const themes = cols[7] ? cols[7].split(' ').filter(Boolean) : [];
      if (themes.length === 0) continue;

      // Check whether this puzzle fills an under-represented theme quota
      const needsTheme = themes.some(
        (t) => t in THEME_MIN_QUOTA && themeCounts[t] < THEME_MIN_QUOTA[t]
      );

      // Quality gates (relax slightly for rare themes so quotas fill smoothly)
      const minPop = needsTheme ? 60 : 82;
      const minPlays = needsTheme ? 60 : 120;
      if (pop < minPop || nbPlays < minPlays) continue;

      // Once we've scanned past 250k lines, also accept non-quota puzzles even if rare themes aren't yet maxed
      const diffRemaining = TARGET_COUNTS[diff] - diffCounts[diff];
      const unmetQuotas = TARGET_THEMES.filter((t) => themeCounts[t] < THEME_MIN_QUOTA[t]);
      if (!needsTheme && unmetQuotas.length > 0 && diffRemaining < 260 && scanned < 900000) {
        continue;
      }

      const fen = cols[1];
      const movesStr = cols[2];
      const uciMoves = movesStr.split(' ').filter(Boolean);

      if (!verifyMovesLegally(fen, uciMoves)) {
        rejectedIllegal++;
        continue;
      }

      seenIds.add(id);
      diffCounts[diff]++;
      for (const t of themes) {
        if (t in themeCounts) themeCounts[t]++;
      }

      const url = cols[8] || '';
      const opening = cols[9] ? cols[9].trim() : '';

      const entry = {
        id,
        fen,
        moves: movesStr,
        rating,
        rd: Number.isNaN(rd) ? 0 : rd,
        pop,
        themes,
        url,
      };
      if (opening) entry.opening = opening;
      selected.push(entry);

      if (scanned % 200000 === 0) {
        console.log(
          `Scanned ${scanned.toLocaleString()} | Selected ${selected.length}/5000 | B:${diffCounts.Beginner} I:${diffCounts.Intermediate} A:${diffCounts.Advanced}`
        );
      }

      if (isDone()) {
        controller.abort();
        break;
      }
    }
  } catch (err) {
    if (!isDone() && err?.name !== 'AbortError') {
      throw err;
    }
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  const payload = {
    source: 'Lichess Open Puzzle Database (CC0)',
    sourceUrl: 'https://database.lichess.org/#puzzles',
    generatedAt: new Date().toISOString(),
    total: selected.length,
    counts: diffCounts,
    themeCounts,
    puzzles: selected,
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload));
  const sizeBytes = fs.statSync(OUTPUT_PATH).size;
  console.log('\n=== IMPORT COMPLETE ===');
  console.log(`Scanned rows: ${scanned.toLocaleString()}`);
  console.log(`Rejected illegal: ${rejectedIllegal}`);
  console.log(`Unique puzzles saved: ${selected.length}`);
  console.log(`By difficulty:`, diffCounts);
  console.log(`By theme:`, themeCounts);
  console.log(`File: ${OUTPUT_PATH} (${(sizeBytes / 1024 / 1024).toFixed(2)} MB)`);
}

run().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
