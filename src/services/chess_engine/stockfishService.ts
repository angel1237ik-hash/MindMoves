import { Chess, type PieceSymbol, type Square } from 'chess.js';

export type StockfishStatus = 'idle' | 'initializing' | 'ready' | 'error';

export interface StockfishGoOptions {
  depth?: number;
  movetimeMs?: number;
  skillLevel?: number;
  limitStrength?: boolean;
  elo?: number;
  multiPv?: number;
  signal?: AbortSignal;
}

export interface StockfishLine {
  multipv: number;
  depth: number;
  /** Centipawn score from White's perspective */
  evalCp: number;
  /** Mate in N moves from White's perspective (+N = White mates, -N = Black mates) */
  mateIn: number | null;
  pv: string[];
}

export interface StockfishAnalysisResult {
  engineName: string;
  bestMoveUci: string | null;
  ponderUci: string | null;
  /** Best score in centipawns from White's perspective (mate mapped to ±99000..±100000) */
  evalCp: number;
  /** Mate in N moves from White's perspective, or null if not forced mate */
  mateIn: number | null;
  depth: number;
  nodes: number;
  lines: StockfishLine[];
  aborted: boolean;
}

const STOCKFISH_WORKER_URL = '/stockfish/stockfish-19-lite-single.js';
const INIT_TIMEOUT_MS = 12000;
const SEARCH_TIMEOUT_SAFETY_MS = 15000;

export const MATE_SCORE_BASE = 95000;

export function parseUciMove(uci: string | null | undefined): {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
} | null {
  if (!uci || uci === '(none)' || uci === '0000') return null;
  const trimmed = uci.trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(trimmed)) return null;
  const from = trimmed.slice(0, 2) as Square;
  const to = trimmed.slice(2, 4) as Square;
  const promotion = trimmed.length === 5 ? (trimmed[4] as PieceSymbol) : undefined;
  return { from, to, promotion };
}

function parseInfoLine(line: string, sideToMoveSign: number): {
  multipv: number;
  depth: number;
  evalCp?: number;
  mateIn?: number | null;
  nodes?: number;
  pv?: string[];
} | null {
  if (!line.startsWith('info ')) return null;
  if (line.includes(' string ')) return null;

  const depthMatch = line.match(/\bdepth (\d+)/);
  if (!depthMatch) return null;

  const depth = parseInt(depthMatch[1], 10);
  const multipvMatch = line.match(/\bmultipv (\d+)/);
  const multipv = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;

  const nodesMatch = line.match(/\bnodes (\d+)/);
  const nodes = nodesMatch ? parseInt(nodesMatch[1], 10) : undefined;

  let evalCp: number | undefined;
  let mateIn: number | null | undefined;

  const mateMatch = line.match(/\bscore mate (-?\d+)/);
  const cpMatch = line.match(/\bscore cp (-?\d+)/);

  if (mateMatch) {
    const rawMate = parseInt(mateMatch[1], 10);
    const whiteMate = sideToMoveSign * rawMate;
    mateIn = whiteMate;
    const mag = Math.max(1, Math.abs(whiteMate));
    evalCp = (whiteMate >= 0 ? 1 : -1) * (MATE_SCORE_BASE + Math.max(0, 5000 - mag * 100));
  } else if (cpMatch) {
    const rawCp = parseInt(cpMatch[1], 10);
    evalCp = sideToMoveSign * rawCp;
    mateIn = null;
  }

  const pvMatch = line.match(/\bpv (.+)$/);
  const pv = pvMatch ? pvMatch[1].trim().split(/\s+/).filter(Boolean) : undefined;

  return { multipv, depth, evalCp, mateIn, nodes, pv };
}

interface ActiveTask {
  onLine: (line: string) => void;
  cancel: () => void;
}

class StockfishEngineService {
  private worker: Worker | null = null;
  private status: StockfishStatus = 'idle';
  private engineName = 'Stockfish 19 Lite WASM';
  private lastError: string | null = null;
  private initPromise: Promise<void> | null = null;
  private activeTask: ActiveTask | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private lastConfigKey = '';

  public getStatus(): StockfishStatus {
    return this.status;
  }

  public getEngineName(): string {
    return this.engineName;
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  public async init(): Promise<void> {
    if (this.status === 'ready' && this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.status = 'initializing';
    this.lastError = null;

    this.initPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      let uciOkSeen = false;
      let readyOkSeen = false;

      const finishErr = (err: Error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.status = 'error';
        this.lastError = err.message;
        this.initPromise = null;
        this.destroyWorker();
        reject(err);
      };

      const finishOk = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.status = 'ready';
        this.lastError = null;
        resolve();
      };

      const offlineNote =
        typeof navigator !== 'undefined' && !navigator.onLine
          ? ' Chess engine files may not be cached yet — connect to the internet once to finish caching.'
          : '';

      const timer = window.setTimeout(() => {
        finishErr(new Error(`Stockfish WASM initialization timed out.${offlineNote}`));
      }, INIT_TIMEOUT_MS);

      let worker: Worker;
      try {
        worker = new Worker(STOCKFISH_WORKER_URL);
      } catch (e) {
        const base = e instanceof Error ? e.message : 'Failed to spawn Stockfish worker.';
        finishErr(new Error(`${base}${offlineNote}`));
        return;
      }

      this.worker = worker;

      worker.onerror = (ev) => {
        const msg = ev.message || `Stockfish Web Worker encountered an error.${offlineNote}`;
        if (this.activeTask) {
          this.activeTask.cancel();
        }
        if (!settled) {
          finishErr(new Error(msg));
        } else {
          this.status = 'error';
          this.lastError = msg;
        }
      };

      worker.onmessage = (ev: MessageEvent<unknown>) => {
        const text = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

        for (const line of lines) {
          if (line.startsWith('id name ')) {
            this.engineName = line.slice('id name '.length).trim();
          }

          if (!settled) {
            if (line === 'uciok') {
              uciOkSeen = true;
              worker.postMessage('isready');
            } else if (line === 'readyok' && uciOkSeen) {
              readyOkSeen = true;
              finishOk();
            }
          }

          if (this.activeTask && (readyOkSeen || settled)) {
            this.activeTask.onLine(line);
          }
        }
      };

      worker.postMessage('uci');
    });

    return this.initPromise;
  }

  private destroyWorker(): void {
    if (this.worker) {
      try {
        this.worker.postMessage('quit');
      } catch {
        // ignore quit errors
      }
      try {
        this.worker.terminate();
      } catch {
        // ignore terminate errors
      }
      this.worker = null;
    }
    this.activeTask = null;
    this.lastConfigKey = '';
  }

  public stop(): void {
    if (this.worker) {
      try {
        this.worker.postMessage('stop');
      } catch {
        // ignore stop errors
      }
    }
  }

  public terminate(): void {
    if (this.activeTask) {
      this.activeTask.cancel();
    }
    this.destroyWorker();
    this.status = 'idle';
    this.initPromise = null;
  }

  public async newGame(): Promise<void> {
    await this.enqueue(async () => {
      await this.init();
      if (!this.worker) return;
      this.worker.postMessage('ucinewgame');
      await this.waitForReady();
    });
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private waitForReady(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('Stockfish worker not initialized.'));
        return;
      }

      let done = false;
      const timer = window.setTimeout(() => {
        if (done) return;
        done = true;
        this.activeTask = null;
        reject(new Error('Stockfish readyok timed out.'));
      }, 6000);

      this.activeTask = {
        onLine: (line) => {
          if (line === 'readyok' && !done) {
            done = true;
            window.clearTimeout(timer);
            this.activeTask = null;
            resolve();
          }
        },
        cancel: () => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          this.activeTask = null;
          resolve();
        },
      };

      this.worker.postMessage('isready');
    });
  }

  private async applyStrengthOptions(options: StockfishGoOptions): Promise<void> {
    if (!this.worker) return;
    const skillLevel = Math.max(0, Math.min(20, options.skillLevel ?? 20));
    const limitStrength = Boolean(options.limitStrength);
    const elo = Math.max(1320, Math.min(3190, options.elo ?? 1350));
    const multiPv = Math.max(1, Math.min(5, options.multiPv ?? 1));

    const key = `${skillLevel}|${limitStrength}|${limitStrength ? elo : 'max'}|${multiPv}`;
    if (key === this.lastConfigKey) return;

    this.worker.postMessage(`setoption name Skill Level value ${skillLevel}`);
    this.worker.postMessage(`setoption name UCI_LimitStrength value ${limitStrength ? 'true' : 'false'}`);
    if (limitStrength) {
      this.worker.postMessage(`setoption name UCI_Elo value ${elo}`);
    }
    this.worker.postMessage(`setoption name MultiPV value ${multiPv}`);

    this.lastConfigKey = key;
    await this.waitForReady();
  }

  /**
   * Runs a real asynchronous UCI Stockfish analysis on the given FEN.
   * Returns scores normalized to White's perspective.
   */
  public analyzeFen(fen: string, options: StockfishGoOptions = {}): Promise<StockfishAnalysisResult> {
    return this.enqueue(async () => {
      const chess = new Chess(fen);
      const sideToMoveSign = chess.turn() === 'w' ? 1 : -1;

      // Terminal position handling: checkmate / stalemate / draw
      if (chess.isCheckmate()) {
        return {
          engineName: this.engineName,
          bestMoveUci: null,
          ponderUci: null,
          evalCp: chess.turn() === 'w' ? -100000 : 100000,
          mateIn: chess.turn() === 'w' ? 0 : -0,
          depth: 0,
          nodes: 0,
          lines: [],
          aborted: false,
        };
      }
      if (
        chess.isStalemate() ||
        chess.isInsufficientMaterial() ||
        chess.isThreefoldRepetition() ||
        chess.isDraw()
      ) {
        return {
          engineName: this.engineName,
          bestMoveUci: null,
          ponderUci: null,
          evalCp: 0,
          mateIn: null,
          depth: 0,
          nodes: 0,
          lines: [],
          aborted: false,
        };
      }

      if (options.signal?.aborted) {
        return {
          engineName: this.engineName,
          bestMoveUci: null,
          ponderUci: null,
          evalCp: 0,
          mateIn: null,
          depth: 0,
          nodes: 0,
          lines: [],
          aborted: true,
        };
      }

      await this.init();
      if (!this.worker) {
        throw new Error('Stockfish worker failed to initialize.');
      }

      await this.applyStrengthOptions(options);

      if (options.signal?.aborted) {
        return {
          engineName: this.engineName,
          bestMoveUci: null,
          ponderUci: null,
          evalCp: 0,
          mateIn: null,
          depth: 0,
          nodes: 0,
          lines: [],
          aborted: true,
        };
      }

      const depth = options.depth ?? 10;
      const movetimeMs = options.movetimeMs;

      return new Promise<StockfishAnalysisResult>((resolve, reject) => {
        const lineMap = new Map<number, StockfishLine>();
        let latestDepth = 0;
        let latestNodes = 0;
        let settled = false;
        let aborted = false;

        const onAbort = () => {
          if (settled) return;
          aborted = true;
          try {
            this.worker?.postMessage('stop');
          } catch {
            // ignore
          }
        };

        options.signal?.addEventListener('abort', onAbort, { once: true });

        const cleanup = () => {
          window.clearTimeout(timer);
          options.signal?.removeEventListener('abort', onAbort);
          this.activeTask = null;
        };

        const timer = window.setTimeout(() => {
          if (settled) return;
          try {
            this.worker?.postMessage('stop');
          } catch {
            // ignore
          }
          // Safety net if worker never emits bestmove
          window.setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(new Error('Stockfish search timed out without responding.'));
          }, 1500);
        }, Math.max(SEARCH_TIMEOUT_SAFETY_MS, (movetimeMs ?? 3000) + 8000));

        this.activeTask = {
          onLine: (line) => {
            if (settled) return;

            if (line.startsWith('info ')) {
              const parsed = parseInfoLine(line, sideToMoveSign);
              if (!parsed) return;
              if (parsed.depth > latestDepth) latestDepth = parsed.depth;
              if (typeof parsed.nodes === 'number') latestNodes = parsed.nodes;

              if (typeof parsed.evalCp === 'number' || (parsed.pv && parsed.pv.length > 0)) {
                const prev = lineMap.get(parsed.multipv);
                lineMap.set(parsed.multipv, {
                  multipv: parsed.multipv,
                  depth: parsed.depth,
                  evalCp: parsed.evalCp ?? prev?.evalCp ?? 0,
                  mateIn: parsed.mateIn !== undefined ? parsed.mateIn : (prev?.mateIn ?? null),
                  pv: parsed.pv ?? prev?.pv ?? [],
                });
              }
              return;
            }

            if (line.startsWith('bestmove ')) {
              settled = true;
              cleanup();
              const parts = line.split(/\s+/);
              const rawBest = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
              const ponderIdx = parts.indexOf('ponder');
              const rawPonder =
                ponderIdx >= 0 && parts[ponderIdx + 1] ? parts[ponderIdx + 1] : null;

              const lines = Array.from(lineMap.values()).sort((a, b) => a.multipv - b.multipv);
              const primary = lines[0];

              resolve({
                engineName: this.engineName,
                bestMoveUci: rawBest,
                ponderUci: rawPonder,
                evalCp: primary?.evalCp ?? 0,
                mateIn: primary?.mateIn ?? null,
                depth: primary?.depth ?? latestDepth,
                nodes: latestNodes,
                lines,
                aborted,
              });
            }
          },
          cancel: () => {
            if (settled) return;
            settled = true;
            aborted = true;
            cleanup();
            resolve({
              engineName: this.engineName,
              bestMoveUci: null,
              ponderUci: null,
              evalCp: 0,
              mateIn: null,
              depth: latestDepth,
              nodes: latestNodes,
              lines: [],
              aborted: true,
            });
          },
        };

        if (!this.worker) {
          settled = true;
          cleanup();
          reject(new Error('Stockfish worker disappeared during search.'));
          return;
        }

        this.worker.postMessage(`position fen ${fen}`);
        if (movetimeMs && movetimeMs > 0) {
          this.worker.postMessage(`go depth ${depth} movetime ${movetimeMs}`);
        } else {
          this.worker.postMessage(`go depth ${depth}`);
        }
      });
    });
  }
}

export const stockfishService = new StockfishEngineService();
