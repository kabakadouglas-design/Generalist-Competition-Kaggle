import {
  AgentConfig,
  CompetitionEntry,
  GameBenchmarkResult,
  GameSpec,
  GenreId,
  ScreenFrameInput,
} from '../types/arena';
import { GENRES, getGameCohort } from '../games/registry';
import { UnifiedOfflineAgent } from './UnifiedOfflineAgent';

interface OffscreenCaptureRig {
  renderCanvas: HTMLCanvasElement;
  renderCtx: CanvasRenderingContext2D;
  sampleCanvas: HTMLCanvasElement;
  sampleCtx: CanvasRenderingContext2D;
}

function createOffscreenRig(): OffscreenCaptureRig | null {
  if (typeof document === 'undefined') return null;
  const renderCanvas = document.createElement('canvas');
  renderCanvas.width = 320;
  renderCanvas.height = 200;
  const renderCtx = renderCanvas.getContext('2d');
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 64;
  sampleCanvas.height = 40;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!renderCtx || !sampleCtx) return null;
  return { renderCanvas, renderCtx, sampleCanvas, sampleCtx };
}

export function evaluateSingleGame(
  spec: GameSpec,
  agent: UnifiedOfflineAgent,
  seed = 1337,
  adaptiveShift = false,
  useScreenPixels = false,
  rig?: OffscreenCaptureRig | null
): GameBenchmarkResult {
  const runtime = spec.createRuntime();
  runtime.reset(seed + spec.number * 31);
  agent.resetEpisode();

  const effectiveRig = useScreenPixels ? rig ?? createOffscreenRig() : null;
  const baseDt = 1 / 30;
  const frameBudgetMs = baseDt * 1000;
  const maxTicks = Math.round(spec.episodeSeconds / baseDt);
  let totalDecisionMs = 0;
  let decisionCalls = 0;
  let ticks = 0;
  let cachedFrame: ScreenFrameInput | undefined;
  let heldAction = {
    dx: 0 as -1 | 0 | 1,
    dy: 0 as -1 | 0 | 1,
    primary: false,
    secondary: false,
  };
  const brief = `${spec.summary} ${spec.controlsHint}`;

  while (ticks < maxTicks) {
    const obs = runtime.observe();
    if (obs.done) break;

    if (useScreenPixels && effectiveRig && (ticks % 2 === 0 || !cachedFrame)) {
      effectiveRig.renderCtx.setTransform(0.5, 0, 0, 0.5, 0, 0);
      runtime.render(effectiveRig.renderCtx, 640, 400);
      effectiveRig.sampleCtx.drawImage(effectiveRig.renderCanvas, 0, 0, 64, 40);
      const img = effectiveRig.sampleCtx.getImageData(0, 0, 64, 40);
      cachedFrame = {
        width: 64,
        height: 40,
        pixels: img.data,
        brief,
        tick: obs.tick,
        timeRemaining: obs.timeRemaining,
        score: obs.score,
      };
    }

    const trace = agent.decide(
      useScreenPixels && cachedFrame ? null : obs,
      useScreenPixels ? cachedFrame : undefined
    );
    totalDecisionMs += trace.latencyMs;
    decisionCalls++;

    // Non-pausing world clock: if policy compute exceeds frame budget, advance missed ticks with prior action
    const missedTicks = Math.min(8, Math.floor(trace.latencyMs / frameBudgetMs));
    for (let m = 0; m < missedTicks && ticks < maxTicks; m++) {
      const mObs = runtime.observe();
      if (mObs.done) break;
      const dt = adaptiveShift && ticks % 300 > 150 ? baseDt * 1.35 : baseDt;
      runtime.step(dt, heldAction);
      ticks++;
    }

    if (ticks >= maxTicks || runtime.observe().done) break;

    const dt = adaptiveShift && ticks % 300 > 150 ? baseDt * 1.35 : baseDt;
    runtime.step(dt, trace.action);
    heldAction = {
      dx: trace.action.dx,
      dy: trace.action.dy,
      primary: trace.action.primary,
      secondary: trace.action.secondary,
    };
    ticks++;
  }

  const finalObs = runtime.observe();
  const unitScore = Math.min(1, Math.max(0, finalObs.normalizedScore / 100));
  return {
    gameId: spec.id,
    number: spec.number,
    title: spec.title,
    genre: spec.genre,
    cohort: getGameCohort(spec.id),
    rawScore: finalObs.score,
    unitScore: Math.round(unitScore * 1000) / 1000,
    avgDecisionMs:
      decisionCalls > 0 ? Math.round((totalDecisionMs / decisionCalls) * 1000) / 1000 : 0,
    ticks,
    won: Boolean(finalObs.won),
  };
}

export async function runSuiteBenchmark(
  games: GameSpec[],
  config: AgentConfig,
  onProgress: (completed: number, total: number, latest: GameBenchmarkResult) => void,
  adaptiveShift = false
): Promise<GameBenchmarkResult[]> {
  const agent = new UnifiedOfflineAgent(config);
  const results: GameBenchmarkResult[] = [];
  const usePixels = config.perceptionMode === 'screen-pixels';
  const rig = usePixels ? createOffscreenRig() : null;

  for (let i = 0; i < games.length; i++) {
    const res = evaluateSingleGame(games[i], agent, 1337, adaptiveShift, usePixels, rig);
    results.push(res);
    onProgress(i + 1, games.length, res);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return results;
}

export function computeGenreBreakdown(results: GameBenchmarkResult[]): Record<GenreId, number> {
  const map = {} as Record<GenreId, number>;
  for (const genre of GENRES) {
    const subset = results.filter((r) => r.genre === genre);
    if (subset.length === 0) {
      map[genre] = 0;
    } else {
      const mean = subset.reduce((acc, r) => acc + r.unitScore, 0) / subset.length;
      map[genre] = Math.round(mean * 1000) / 1000;
    }
  }
  return map;
}

export function computeSplitMeans(results: GameBenchmarkResult[]): {
  publicMean: number;
  privateMean: number;
  practiceMean: number;
} {
  const pub = results.filter((r) => r.cohort === 'practice' || r.cohort === 'public');
  const priv = results.filter((r) => r.cohort === 'private');
  const prac = results.filter((r) => r.cohort === 'practice');

  const avg = (arr: GameBenchmarkResult[]) =>
    arr.length === 0 ? 0 : Math.round((arr.reduce((a, r) => a + r.unitScore, 0) / arr.length) * 1000) / 1000;

  return {
    publicMean: avg(pub),
    privateMean: avg(priv),
    practiceMean: avg(prac),
  };
}

export const INITIAL_LEADERBOARD: CompetitionEntry[] = [
  {
    id: 'ref-decision',
    agentName: 'Starter: Decision Model',
    author: 'Competition Baseline',
    policyFamily: 'Potential Field + Lookahead Rollout',
    publicMean: 0.774,
    privateMean: 0.752,
    genresAbove70: 7,
    avgLatencyMs: 0.045,
    genreBreakdown: {
      Platformer: 0.742,
      Shooter: 0.815,
      Racing: 0.79,
      Puzzle: 0.776,
      Arcade: 0.804,
      Strategy: 0.728,
      'Board & Card': 0.761,
      Rhythm: 0.82,
      Physics: 0.654,
      'Stealth & Maze': 0.75,
    },
  },
  {
    id: 'ref-vlm',
    agentName: 'Starter: Dual-Timescale Visual',
    author: 'Competition Baseline',
    policyFamily: 'Raw Screen 64×40 + Brief + Async Plan',
    publicMean: 0.684,
    privateMean: 0.668,
    genresAbove70: 5,
    avgLatencyMs: 0.142,
    genreBreakdown: {
      Platformer: 0.66,
      Shooter: 0.755,
      Racing: 0.71,
      Puzzle: 0.714,
      Arcade: 0.732,
      Strategy: 0.665,
      'Board & Card': 0.715,
      Rhythm: 0.642,
      Physics: 0.578,
      'Stealth & Maze': 0.616,
    },
  },
  {
    id: 'ref-safecone',
    agentName: 'Adaptive SafeCone',
    author: 'Track Reference',
    policyFamily: 'High-Caution Online Adaptation',
    publicMean: 0.651,
    privateMean: 0.642,
    genresAbove70: 4,
    avgLatencyMs: 0.048,
    genreBreakdown: {
      Platformer: 0.721,
      Shooter: 0.64,
      Racing: 0.738,
      Puzzle: 0.695,
      Arcade: 0.682,
      Strategy: 0.66,
      'Board & Card': 0.641,
      Rhythm: 0.615,
      Physics: 0.592,
      'Stealth & Maze': 0.736,
    },
  },
];
