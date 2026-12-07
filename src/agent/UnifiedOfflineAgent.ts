import {
  AgentAction,
  AgentConfig,
  AgentDecisionTrace,
  AgentPresetId,
  GameObservation,
  ObservationEntity,
  ObservationHazard,
  ScreenFrameInput,
} from '../types/arena';
import { clamp } from '../games/renderHelpers';

export const DEFAULT_CUSTOM_CODE = `// Write a single offline policy for all 32 games.
// Available: obs.player, obs.targets, obs.hazards, obs.affordances, config
// Must return: { dx: -1|0|1, dy: -1|0|1, primary: boolean, secondary: boolean, pointer?, pointerClicked? }
const targets = obs.targets || [];
const hazards = obs.hazards || [];
let best = null;
let bestScore = -1e9;

for (const t of targets) {
  const tx = t.x + (t.vx || 0) * config.predictionHorizon * 0.45;
  const ty = t.y + (t.vy || 0) * config.predictionHorizon * 0.45;
  const dist = Math.hypot(tx - obs.player.x, ty - obs.player.y);
  let hazardRisk = 0;
  for (const h of hazards) {
    const hd = Math.hypot(tx - h.x, ty - h.y);
    if (hd < h.radius + 0.12) hazardRisk += (h.radius + 0.12 - hd) * 8 * config.caution;
  }
  const u = (t.value * (0.6 + config.aggression)) / (dist + 0.08) - hazardRisk;
  if (u > bestScore) {
    bestScore = u;
    best = { x: tx, y: ty, kind: t.kind };
  }
}

let fx = best ? best.x - obs.player.x : 0;
let fy = best ? best.y - obs.player.y : 0;
const mag = Math.hypot(fx, fy) || 1;
fx /= mag;
fy /= mag;

for (const h of hazards) {
  const hx = h.x + (h.vx || 0) * 0.18;
  const hy = h.y + (h.vy || 0) * 0.18;
  const dx = obs.player.x - hx;
  const dy = obs.player.y - hy;
  const dist = Math.hypot(dx, dy);
  const safe = h.radius + 0.14 * (0.4 + config.caution);
  if (dist < safe && dist > 0.0001) {
    const push = ((safe - dist) / safe) * (1.8 + config.caution * 2.2);
    fx += (dx / dist) * push;
    fy += (dy / dist) * push;
  }
}

const dx = fx > 0.15 ? 1 : fx < -0.15 ? -1 : 0;
const dy = fy > 0.15 ? 1 : fy < -0.15 ? -1 : 0;
const nearThreat = hazards.some(
  (h) => h.x > obs.player.x && h.x - obs.player.x < 0.16 && Math.abs(h.y - obs.player.y) < h.radius + 0.11
);
const aligned = best && (Math.abs(best.x - obs.player.x) < 0.12 || Math.abs(best.y - obs.player.y) < 0.12);
const onTiming = best && Math.hypot(best.x - obs.player.x, best.y - obs.player.y) < 0.06;

return {
  dx,
  dy,
  primary: obs.affordances.jump
    ? nearThreat
    : obs.affordances.timing
    ? Boolean(onTiming)
    : obs.affordances.fire
    ? Boolean(aligned || obs.affordances.pointerAim)
    : obs.affordances.discrete,
  secondary: false,
  pointer: best ? { x: best.x, y: best.y } : undefined,
  pointerClicked: Boolean(obs.affordances.pointerAim && best),
};`;

export const AGENT_PRESETS: Record<AgentPresetId, AgentConfig> = {
  generalist: {
    presetId: 'generalist',
    name: 'Starter: Decision Model',
    aggression: 0.65,
    caution: 0.72,
    predictionHorizon: 0.35,
    cadence: 12,
    planningDepth: 2,
    adaptiveLearningRate: 0.6,
    perceptionMode: 'structured',
    customCode: DEFAULT_CUSTOM_CODE,
  },
  'vlm-async': {
    presetId: 'vlm-async',
    name: 'Starter: Dual-Timescale Visual',
    aggression: 0.72,
    caution: 0.68,
    predictionHorizon: 0.48,
    cadence: 14,
    planningDepth: 3,
    adaptiveLearningRate: 0.75,
    perceptionMode: 'screen-pixels',
    customCode: DEFAULT_CUSTOM_CODE,
  },
  cautious: {
    presetId: 'cautious',
    name: 'Adaptive SafeCone',
    aggression: 0.44,
    caution: 0.92,
    predictionHorizon: 0.3,
    cadence: 10,
    planningDepth: 3,
    adaptiveLearningRate: 0.8,
    perceptionMode: 'structured',
    customCode: DEFAULT_CUSTOM_CODE,
  },
  custom: {
    presetId: 'custom',
    name: 'Custom JS Policy',
    aggression: 0.7,
    caution: 0.7,
    predictionHorizon: 0.4,
    cadence: 12,
    planningDepth: 2,
    adaptiveLearningRate: 0.5,
    perceptionMode: 'structured',
    customCode: DEFAULT_CUSTOM_CODE,
  },
};

type CompiledPolicyFn = (obs: GameObservation, config: AgentConfig) => AgentAction;

export class UnifiedOfflineAgent {
  private config: AgentConfig;
  private compiledCustom: CompiledPolicyFn | null = null;
  private compileError: string | null = null;

  // Online in-episode learning state
  private effAggression = 0.65;
  private effCaution = 0.72;
  private effHorizon = 0.35;
  private driftCompX = 0;
  private driftCompY = 0;
  private lastScore = 0;
  private ticksSinceScore = 0;
  private lastPlayerPos: { x: number; y: number } | null = null;
  private lastAction: AgentAction | null = null;
  private ticksSincePrimary = 99;
  private discreteStuckCount = 0;
  private lastDiscretePos: { x: number; y: number } | null = null;
  private adaptationNote = 'Baseline policy active';

  // Visual frame tracker state (when perceptionMode === 'screen-pixels')
  private prevPixelPlayer: { x: number; y: number } | null = null;
  private smoothPixelVel: { vx: number; vy: number } = { vx: 0, vy: 0 };
  private prevPixelTargets: Array<{ x: number; y: number }> = [];
  private prevPixelHazards: Array<{ x: number; y: number }> = [];
  private prevPixelBuffer: Uint8ClampedArray | null = null;
  private prevMotionClusters: Array<{ x: number; y: number }> = [];
  private prevFrameTick = 0;

  // Rolling System 2 planner cache (runs without pausing the game)
  private cachedPlannedPath: Array<{ x: number; y: number }> = [];
  private cachedSteerBias: { x: number; y: number } = { x: 0, y: 0 };
  private lastPlannerLatencyMs = 0;

  constructor(config: AgentConfig) {
    this.config = { ...config };
    this.resetEpisode();
    this.compileIfNeeded();
  }

  resetEpisode(): void {
    this.effAggression = this.config.aggression;
    this.effCaution = this.config.caution;
    this.effHorizon = this.config.predictionHorizon;
    this.driftCompX = 0;
    this.driftCompY = 0;
    this.lastScore = 0;
    this.ticksSinceScore = 0;
    this.lastPlayerPos = null;
    this.lastAction = null;
    this.ticksSincePrimary = 99;
    this.discreteStuckCount = 0;
    this.lastDiscretePos = null;
    this.prevPixelPlayer = null;
    this.smoothPixelVel = { vx: 0, vy: 0 };
    this.prevPixelTargets = [];
    this.prevPixelHazards = [];
    this.prevPixelBuffer = null;
    this.prevMotionClusters = [];
    this.prevFrameTick = 0;
    this.cachedPlannedPath = [];
    this.cachedSteerBias = { x: 0, y: 0 };
    this.lastPlannerLatencyMs = 0;
    this.adaptationNote = 'Episode initialized';
  }

  updateConfig(config: AgentConfig): void {
    const codeChanged = config.customCode !== this.config.customCode;
    const baseChanged =
      config.aggression !== this.config.aggression ||
      config.caution !== this.config.caution ||
      config.predictionHorizon !== this.config.predictionHorizon;

    this.config = { ...config };
    if (baseChanged) {
      this.effAggression = config.aggression;
      this.effCaution = config.caution;
      this.effHorizon = config.predictionHorizon;
    }
    if (codeChanged || (config.presetId === 'custom' && !this.compiledCustom)) {
      this.compileIfNeeded();
    }
  }

  getCompileError(): string | null {
    return this.compileError;
  }

  private compileIfNeeded(): void {
    if (this.config.presetId !== 'custom') {
      this.compileError = null;
      return;
    }
    try {
      const fn = new Function('obs', 'config', this.config.customCode) as CompiledPolicyFn;
      this.compiledCustom = fn;
      this.compileError = null;
    } catch (err) {
      this.compiledCustom = null;
      this.compileError = err instanceof Error ? err.message : 'Invalid policy syntax';
    }
  }

  private parseAffordancesFromBrief(brief: string): GameObservation['affordances'] {
    const lower = brief.toLowerCase();
    const hasWasdOrArrows = lower.includes('wasd') || lower.includes('arrows');
    return {
      moveX:
        hasWasdOrArrows ||
        lower.includes('a/d') ||
        lower.includes('left/right') ||
        lower.includes('left /') ||
        lower.includes('steer') ||
        lower.includes('lane') ||
        lower.includes('slide'),
      moveY:
        hasWasdOrArrows ||
        lower.includes('w/s') ||
        lower.includes('up/down') ||
        lower.includes('thrust'),
      jump: lower.includes('jump') || lower.includes('flip'),
      fire: lower.includes('fire') || lower.includes('shoot') || lower.includes('detonate'),
      timing:
        lower.includes('lock') ||
        lower.includes('overlap') ||
        lower.includes('strike') ||
        lower.includes('synchronization'),
      discrete:
        lower.includes('grid') ||
        lower.includes('4x4') ||
        lower.includes('click') ||
        lower.includes('hit') ||
        lower.includes('column') ||
        lower.includes('flanking') ||
        lower.includes('conduit') ||
        lower.includes('swap') ||
        lower.includes('crate'),
      pointerAim: lower.includes('click') || lower.includes('mouse'),
    };
  }

  private extractObservationFromPixels(frame: ScreenFrameInput): GameObservation {
    const { width, height, pixels, brief, tick, timeRemaining, score } = frame;
    const affordances = this.parseAffordancesFromBrief(brief);

    const frameTicks = Math.max(1, tick - this.prevFrameTick);
    const invDt = 30 / frameTicks;
    this.prevFrameTick = tick;

    // Sample playfield background color from corners (below HUD bar)
    const sampleIdx = (sx: number, sy: number) => (sy * width + sx) * 4;
    const c1 = sampleIdx(1, 2);
    const c2 = sampleIdx(width - 2, 2);
    const c3 = sampleIdx(1, height - 2);
    const bgR = Math.round((pixels[c1] + pixels[c2] + pixels[c3]) / 3);
    const bgG = Math.round((pixels[c1 + 1] + pixels[c2 + 1] + pixels[c3 + 1]) / 3);
    const bgB = Math.round((pixels[c1 + 2] + pixels[c2 + 2] + pixels[c3 + 2]) / 3);

    let sumPx = 0;
    let sumPy = 0;
    let pCount = 0;

    const rawTargets: Array<{ x: number; y: number; value: number }> = [];
    const rawHazards: Array<{ x: number; y: number }> = [];
    const rawMotion: Array<{ x: number; y: number }> = [];
    const rawSalient: Array<{ x: number; y: number }> = [];
    const hasPrev = Boolean(this.prevPixelBuffer && this.prevPixelBuffer.length === pixels.length);

    // Skip top HUD bar dynamically (~9% of frame height)
    const hudRows = Math.max(2, Math.ceil(height * 0.09));
    for (let y = hudRows; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const r = pixels[idx];
        const g = pixels[idx + 1];
        const b = pixels[idx + 2];

        const nx = (x + 0.5) / width;
        const ny = (y + 0.5) / height;

        const motion = hasPrev
          ? Math.abs(r - this.prevPixelBuffer![idx]) +
            Math.abs(g - this.prevPixelBuffer![idx + 1]) +
            Math.abs(b - this.prevPixelBuffer![idx + 2])
          : 0;
        const bgDiff = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);

        if (motion > 75) {
          rawMotion.push({ x: nx, y: ny });
        }

        // Player signature (cool cobalt/sky blue, robust to anti-aliased downsampling)
        if ((b > 165 && r < 145) || (b - bgB > 50 && b > r + 30 && b > g + 10)) {
          sumPx += nx;
          sumPy += ny;
          pCount++;
          continue;
        }

        // Hazard signature (crimson/red dominance over background)
        if ((r > 170 && g < 110 && b < 115) || (r - bgR > 55 && r > g + 38 && r > b + 38)) {
          rawHazards.push({ x: nx, y: ny });
          continue;
        }

        // Target signature (amber/gold, emerald, or bright highlight over background)
        if (
          (r > 175 && g > 130 && b < 110) ||
          (g > 145 && r < 100 && b < 165) ||
          (r - bgR > 48 && g - bgG > 38 && r > b + 28) ||
          (g - bgG > 48 && g > r + 18) ||
          (r > 215 && g > 215 && b > 215)
        ) {
          rawTargets.push({ x: nx, y: ny, value: r > 175 ? 1.4 : 1.1 });
          continue;
        }

        if (bgDiff > 135) {
          rawSalient.push({ x: nx, y: ny });
        }
      }
    }

    if (!this.prevPixelBuffer || this.prevPixelBuffer.length !== pixels.length) {
      this.prevPixelBuffer = new Uint8ClampedArray(pixels);
    } else {
      this.prevPixelBuffer.set(pixels);
    }

    // Downsample clustered pixel hits into distinct centroids
    const clusterPoints = <T extends { x: number; y: number }>(
      pts: T[],
      mergeDist: number,
      limit: number
    ): T[] => {
      const out: T[] = [];
      for (const p of pts) {
        if (!out.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < mergeDist)) {
          out.push(p);
          if (out.length >= limit) break;
        }
      }
      return out;
    };

    const motionCentroids = clusterPoints(rawMotion, 0.08, 10);
    const salientCentroids = clusterPoints(rawSalient, 0.085, 10);

    // Self-localization fallback: initialize from salient cluster or match motion cluster correlated with last action
    const prevPlayerSnap = this.prevPixelPlayer;
    let px = pCount > 0 ? sumPx / pCount : prevPlayerSnap?.x ?? salientCentroids[0]?.x ?? 0.5;
    let py = pCount > 0 ? sumPy / pCount : prevPlayerSnap?.y ?? salientCentroids[0]?.y ?? 0.5;
    if (pCount === 0 && prevPlayerSnap && this.lastAction && (this.lastAction.dx !== 0 || this.lastAction.dy !== 0)) {
      let bestCorr = 0;
      for (const mc of motionCentroids) {
        const dx = mc.x - prevPlayerSnap.x;
        const dy = mc.y - prevPlayerSnap.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.005 && dist < 0.14) {
          const corr = dx * this.lastAction.dx + dy * this.lastAction.dy;
          if (corr > bestCorr) {
            bestCorr = corr;
            px = mc.x;
            py = mc.y;
          }
        }
      }
    }

    // Quantization-safe EMA velocity (32x20 cells jump in 0.03125 increments)
    const rawPvx = prevPlayerSnap ? clamp((px - prevPlayerSnap.x) * invDt, -0.45, 0.45) : 0;
    const rawPvy = prevPlayerSnap ? clamp((py - prevPlayerSnap.y) * invDt, -0.45, 0.45) : 0;
    this.smoothPixelVel.vx = this.smoothPixelVel.vx * 0.65 + rawPvx * 0.35;
    this.smoothPixelVel.vy = this.smoothPixelVel.vy * 0.65 + rawPvy * 0.35;
    const pvx = this.smoothPixelVel.vx;
    const pvy = this.smoothPixelVel.vy;
    this.prevPixelPlayer = { x: px, y: py };

    let targetCentroids = clusterPoints(rawTargets, 0.08, 12);
    const hazardCentroids = clusterPoints(rawHazards, 0.07, 12);

    // Augment sparse color targets with motion & high-contrast foreground clusters (excluding player & afterimage)
    const nearPlayerOrTrail = (cx: number, cy: number) =>
      Math.hypot(cx - px, cy - py) <= 0.09 ||
      (prevPlayerSnap !== null && Math.hypot(cx - prevPlayerSnap.x, cy - prevPlayerSnap.y) <= 0.09);

    if (targetCentroids.length < 2) {
      for (const mc of motionCentroids) {
        if (
          !nearPlayerOrTrail(mc.x, mc.y) &&
          !hazardCentroids.some((h) => Math.hypot(h.x - mc.x, h.y - mc.y) < 0.07) &&
          !targetCentroids.some((t) => Math.hypot(t.x - mc.x, t.y - mc.y) < 0.08)
        ) {
          targetCentroids.push({ x: mc.x, y: mc.y, value: 0.95 });
          if (targetCentroids.length >= 10) break;
        }
      }
    }
    if (targetCentroids.length === 0) {
      for (const sc of salientCentroids) {
        if (
          !nearPlayerOrTrail(sc.x, sc.y) &&
          !hazardCentroids.some((h) => Math.hypot(h.x - sc.x, h.y - sc.y) < 0.07)
        ) {
          targetCentroids.push({ x: sc.x, y: sc.y, value: 0.85 });
          if (targetCentroids.length >= 8) break;
        }
      }
    }

    let targets: ObservationEntity[] = targetCentroids.map((t, idx) => {
      const prev =
        this.prevPixelTargets.find((pt) => Math.hypot(pt.x - t.x, pt.y - t.y) < 0.09) ??
        this.prevMotionClusters.find((pm) => Math.hypot(pm.x - t.x, pm.y - t.y) < 0.09);
      // Adaptive stagnation rotation: deprioritize stale cluster if score hasn't risen
      const stalePenalty =
        this.ticksSinceScore > 45 && idx === tick % Math.max(1, targetCentroids.length) ? 1.45 : 1.0;
      return {
        x: t.x,
        y: t.y,
        vx: prev ? (t.x - prev.x) * invDt : 0,
        vy: prev ? (t.y - prev.y) * invDt : 0,
        value: t.value * stalePenalty,
        kind: 'pixel-target',
      };
    });

    // For discrete grid/board games with no distinct targets yet, probe playfield grid coordinates
    if (targets.length === 0 && affordances.discrete) {
      const col = ((Math.floor(tick / 6) * 5) % 6) + 1;
      const row = ((Math.floor(tick / 18) * 3) % 4) + 1;
      targets = [
        {
          x: 0.2 + (col / 7) * 0.6,
          y: 0.25 + (row / 5) * 0.55,
          vx: 0,
          vy: 0,
          value: 1,
          kind: 'pixel-probe',
        },
      ];
    }

    const hazards: ObservationHazard[] = hazardCentroids.map((h) => {
      const prev = this.prevPixelHazards.find(
        (ph) => Math.hypot(ph.x - h.x, ph.y - h.y) < 0.09
      );
      return {
        x: h.x,
        y: h.y,
        vx: prev ? (h.x - prev.x) * invDt : 0,
        vy: prev ? (h.y - prev.y) * invDt : 0,
        radius: 0.032,
      };
    });

    this.prevPixelTargets = targetCentroids.map((t) => ({ x: t.x, y: t.y }));
    this.prevPixelHazards = hazardCentroids.map((h) => ({ x: h.x, y: h.y }));
    this.prevMotionClusters = motionCentroids;

    return {
      tick,
      timeRemaining,
      score,
      normalizedScore: 0,
      done: false,
      statusText: `Raw Screen ${width}×${height} + Motion + Brief`,
      player: { x: px, y: py, vx: pvx, vy: pvy, radius: 0.032 },
      targets,
      hazards,
      affordances,
    };
  }

  private updateOnlineAdaptation(obs: GameObservation): void {
    const lr = this.config.adaptiveLearningRate;
    if (lr <= 0.01) {
      this.effAggression = this.config.aggression;
      this.effCaution = this.config.caution;
      this.effHorizon = this.config.predictionHorizon;
      this.driftCompX = 0;
      this.driftCompY = 0;
      this.adaptationNote = 'Static weights (learning off)';
      return;
    }

    const deltaScore = obs.score - this.lastScore;
    if (deltaScore > 0) {
      this.ticksSinceScore = 0;
      this.effAggression = clamp(this.effAggression + 0.012 * lr, 0.2, 1.0);
      this.adaptationNote = 'Score gain: reinforcing pursuit';
    } else {
      this.ticksSinceScore++;
      if (this.ticksSinceScore > 95) {
        this.effAggression = clamp(this.effAggression + 0.015 * lr, 0.2, 1.0);
        this.adaptationNote = 'Low yield: expanding search radius';
        this.ticksSinceScore = 45;
      }
    }
    this.lastScore = obs.score;

    let minMargin = 999;
    let maxHazardSpeed = 0;
    for (const h of obs.hazards) {
      const d = Math.hypot(obs.player.x - h.x, obs.player.y - h.y) - (h.radius + obs.player.radius);
      if (d < minMargin) minMargin = d;
      const spd = Math.hypot(h.vx ?? 0, h.vy ?? 0);
      if (spd > maxHazardSpeed) maxHazardSpeed = spd;
    }

    if (minMargin < 0.065) {
      this.effCaution = clamp(this.effCaution + 0.035 * lr, 0.2, 1.0);
      this.effHorizon = clamp(this.effHorizon + 0.025 * lr, 0.1, 1.0);
      this.adaptationNote = 'Near-miss: raising caution & horizon';
    } else if (maxHazardSpeed > 0.38) {
      this.effHorizon = clamp(this.effHorizon + 0.01 * lr, 0.1, 1.0);
    } else {
      this.effCaution += (this.config.caution - this.effCaution) * 0.012 * lr;
      this.effAggression += (this.config.aggression - this.effAggression) * 0.01 * lr;
      this.effHorizon += (this.config.predictionHorizon - this.effHorizon) * 0.01 * lr;
    }

    if (this.lastPlayerPos && this.lastAction && (obs.affordances.moveX || obs.affordances.moveY)) {
      const obsDx = obs.player.x - this.lastPlayerPos.x;
      const obsDy = obs.player.y - this.lastPlayerPos.y;
      if (this.lastAction.dx === 0 && Math.abs(obsDx) > 0.0025 && Math.abs(obs.player.vx) < 0.05) {
        this.driftCompX = clamp(this.driftCompX - Math.sign(obsDx) * 0.06 * lr, -0.45, 0.45);
        this.adaptationNote = 'Drift shift detected: compensating';
      } else {
        this.driftCompX *= 0.985;
      }
      if (this.lastAction.dy === 0 && Math.abs(obsDy) > 0.0025 && Math.abs(obs.player.vy) < 0.05) {
        this.driftCompY = clamp(this.driftCompY - Math.sign(obsDy) * 0.06 * lr, -0.45, 0.45);
      } else {
        this.driftCompY *= 0.985;
      }
    }
    this.lastPlayerPos = { x: obs.player.x, y: obs.player.y };
  }

  private runLookaheadPlanner(
    obs: GameObservation,
    bestTarget: { x: number; y: number } | null
  ): void {
    const depth = Math.round(this.config.planningDepth);
    if (depth <= 0 || !bestTarget || obs.affordances.discrete || obs.affordances.timing) {
      this.cachedPlannedPath = bestTarget ? [{ x: obs.player.x, y: obs.player.y }, bestTarget] : [];
      this.cachedSteerBias = { x: 0, y: 0 };
      this.lastPlannerLatencyMs = 0;
      return;
    }

    const pt0 = performance.now();
    const baseAngle = Math.atan2(bestTarget.y - obs.player.y, bestTarget.x - obs.player.x);
    const candidateOffsets = [-0.65, -0.32, 0, 0.32, 0.65];
    const stepSize = 0.075;

    let bestCost = 1e9;
    let bestHeading = baseAngle;
    let bestPath: Array<{ x: number; y: number }> = [];

    for (const off of candidateOffsets) {
      const ang = baseAngle + off;
      let sx = obs.player.x;
      let sy = obs.player.y;
      const path = [{ x: sx, y: sy }];
      let cost = Math.abs(off) * 0.35;

      for (let d = 1; d <= depth; d++) {
        sx = clamp(sx + Math.cos(ang) * stepSize, 0.04, 0.96);
        sy = clamp(sy + Math.sin(ang) * stepSize, 0.06, 0.96);
        path.push({ x: sx, y: sy });

        const lookT = d * 0.16 * (0.5 + this.effHorizon);
        for (const h of obs.hazards) {
          const hx = h.x + (h.vx ?? 0) * lookT;
          const hy = h.y + (h.vy ?? 0) * lookT;
          const dist = Math.hypot(sx - hx, sy - hy);
          const safe = h.radius + 0.1 * (0.5 + this.effCaution);
          if (dist < safe) {
            cost += ((safe - dist) / safe) * (4.0 + this.effCaution * 4.5);
          }
        }
        cost += Math.hypot(bestTarget.x - sx, bestTarget.y - sy) * 0.9;
      }

      if (cost < bestCost) {
        bestCost = cost;
        bestHeading = ang;
        bestPath = path;
      }
    }

    this.cachedPlannedPath = bestPath;
    this.cachedSteerBias = {
      x: Math.cos(bestHeading) * 0.42,
      y: Math.sin(bestHeading) * 0.42,
    };
    this.lastPlannerLatencyMs = performance.now() - pt0;
  }

  decide(rawObs: GameObservation | null, screenFrame?: ScreenFrameInput): AgentDecisionTrace {
    const t0 = performance.now();
    const obs: GameObservation =
      this.config.perceptionMode === 'screen-pixels' && screenFrame
        ? this.extractObservationFromPixels(screenFrame)
        : rawObs ??
          this.extractObservationFromPixels(
            screenFrame ?? {
              width: 64,
              height: 40,
              pixels: new Uint8ClampedArray(64 * 40 * 4),
              brief: '',
              tick: 0,
              timeRemaining: 30,
              score: 0,
            }
          );

    this.updateOnlineAdaptation(obs);

    if (this.config.presetId === 'custom' && this.compiledCustom) {
      try {
        const res = this.compiledCustom(obs, this.config);
        const latencyMs = performance.now() - t0;
        const safeAction: AgentAction = {
          dx: res.dx > 0 ? 1 : res.dx < 0 ? -1 : 0,
          dy: res.dy > 0 ? 1 : res.dy < 0 ? -1 : 0,
          primary: Boolean(res.primary),
          secondary: Boolean(res.secondary),
          pointer: res.pointer,
          pointerClicked: Boolean(res.pointerClicked),
        };
        this.lastAction = safeAction;
        return {
          action: safeAction,
          latencyMs,
          plannerLatencyMs: 0,
          focusTarget: safeAction.pointer ?? null,
          plannedPath: safeAction.pointer ? [{ x: obs.player.x, y: obs.player.y }, safeAction.pointer] : [],
          repulsionVector: { x: 0, y: 0 },
          attractionVector: { x: safeAction.dx, y: safeAction.dy },
          effectiveWeights: {
            aggression: this.effAggression,
            caution: this.effCaution,
            horizon: this.effHorizon,
            driftCompX: this.driftCompX,
            driftCompY: this.driftCompY,
          },
          adaptationNote: this.adaptationNote,
          detectedTargetsCount: obs.targets.length,
          detectedHazardsCount: obs.hazards.length,
        };
      } catch (err) {
        this.compileError = err instanceof Error ? err.message : 'Runtime policy error';
      }
    }

    const trace = this.runBuiltInPolicy(obs);
    trace.latencyMs = performance.now() - t0;
    this.lastAction = trace.action;
    return trace;
  }

  private reflectBounds(val: number, min: number, max: number): number {
    const span = max - min;
    if (span <= 0) return min;
    let v = val - min;
    const period = span * 2;
    v = ((v % period) + period) % period;
    return v <= span ? min + v : max - (v - span);
  }

  private runBuiltInPolicy(obs: GameObservation): AgentDecisionTrace {
    const { player, targets, hazards, affordances } = obs;
    const aggression = this.effAggression;
    const caution = this.effCaution;
    const predictionHorizon = this.effHorizon;
    const cadence = this.config.cadence;
    this.ticksSincePrimary++;

    const is1DX = affordances.moveX && !affordances.moveY && !affordances.discrete;
    const is1DY = !affordances.moveX && affordances.moveY && !affordances.discrete;

    let bestTarget: { x: number; y: number; vx: number; vy: number; value: number; kind?: string } | null = null;
    let bestUtility = -1e9;

    for (const t of targets) {
      let tx = clamp(t.x + (t.vx ?? 0) * predictionHorizon * 0.45, 0.03, 0.97);
      let ty = clamp(t.y + (t.vy ?? 0) * predictionHorizon * 0.45, 0.05, 0.97);
      const rawDist = Math.hypot(t.x - player.x, t.y - player.y);

      if (!affordances.fire && is1DX && (t.vy ?? 0) > 0.04 && t.y < player.y) {
        const tHit = (player.y - t.y) / (t.vy ?? 1);
        if (tHit <= 0.55) {
          tx = this.reflectBounds(t.x + (t.vx ?? 0) * tHit, 0.04, 0.96);
        }
        ty = player.y;
      } else if (!affordances.fire && is1DY && (t.vx ?? 0) < -0.04 && t.x > player.x) {
        const tHit = (t.x - player.x) / -(t.vx ?? -1);
        if (tHit <= 0.55) {
          ty = this.reflectBounds(t.y + (t.vy ?? 0) * tHit, 0.06, 0.94);
        }
        tx = player.x;
      }

      const dist = !affordances.fire && (is1DX || is1DY) ? rawDist : Math.hypot(tx - player.x, ty - player.y);

      let risk = 0;
      for (const h of hazards) {
        const hx = h.x + (h.vx ?? 0) * predictionHorizon * 0.35;
        const hy = h.y + (h.vy ?? 0) * predictionHorizon * 0.35;
        const hd = Math.hypot(tx - hx, ty - hy);
        const zone = h.radius + 0.12;
        if (hd < zone) {
          risk += ((zone - hd) / zone) * (3.5 + caution * 4);
        }
      }

      let heightBoost = 1;
      if (is1DX && Math.abs(player.vy) > 0.01 && hazards.length > 0 && player.vy < -0.02) {
        heightBoost = t.y <= player.y + 0.08 ? 1.35 : 0.8;
      }

      const urgency =
        !affordances.fire && is1DX && (t.vy ?? 0) > 0.04
          ? 1 + clamp(t.y / Math.max(0.1, player.y), 0, 1.8)
          : !affordances.fire && is1DY && (t.vx ?? 0) < -0.04
          ? 1 + clamp((1 - t.x) / Math.max(0.1, 1 - player.x), 0, 1.8)
          : 1;

      const utility = (t.value * heightBoost * urgency * (0.55 + aggression)) / (dist + 0.08) - risk;
      if (utility > bestUtility) {
        bestUtility = utility;
        bestTarget = { x: tx, y: ty, vx: t.vx ?? 0, vy: t.vy ?? 0, value: t.value, kind: t.kind };
      }
    }

    if (obs.tick % 3 === 0 || this.cachedPlannedPath.length === 0) {
      this.runLookaheadPlanner(obs, bestTarget);
    }

    let attrX = 0;
    let attrY = 0;
    if (bestTarget) {
      const dx = bestTarget.x - player.x;
      const dy = bestTarget.y - player.y;
      const len = Math.hypot(dx, dy);
      if (len > 0.008) {
        attrX = dx / len + this.cachedSteerBias.x;
        attrY = dy / len + this.cachedSteerBias.y;
      }
    }

    let repX = 0;
    let repY = 0;
    for (const h of hazards) {
      const hx = h.x + (h.vx ?? 0) * predictionHorizon * 0.45;
      const hy = h.y + (h.vy ?? 0) * predictionHorizon * 0.45;
      const dx = player.x - hx;
      const dy = player.y - hy;
      const dist = Math.hypot(dx, dy);
      const safeRadius = h.radius + 0.14 * (0.35 + caution);

      if (dist < safeRadius && dist > 0.0001) {
        const strength = Math.pow((safeRadius - dist) / safeRadius, 1.4) * (1.8 + caution * 2.8);
        repX += (dx / dist) * strength;
        repY += (dy / dist) * strength;
      }
    }

    let dx: -1 | 0 | 1 = 0;
    let dy: -1 | 0 | 1 = 0;

    if (affordances.discrete && !affordances.pointerAim) {
      const stepInterval = Math.max(1, Math.round(30 / clamp(Math.max(cadence, 15), 2, 24)));
      if (obs.tick % stepInterval === 0 && bestTarget) {
        if (
          this.lastDiscretePos &&
          Math.hypot(player.x - this.lastDiscretePos.x, player.y - this.lastDiscretePos.y) < 0.004
        ) {
          this.discreteStuckCount++;
        } else {
          this.discreteStuckCount = 0;
        }
        this.lastDiscretePos = { x: player.x, y: player.y };

        const diffX = bestTarget.x - player.x;
        const diffY = bestTarget.y - player.y;
        const trySecondary = this.discreteStuckCount >= 3;
        const chooseX = trySecondary
          ? Math.abs(diffX) < Math.abs(diffY)
          : Math.abs(diffX) >= Math.abs(diffY);

        if (chooseX && Math.abs(diffX) > 0.015) {
          dx = diffX > 0 ? 1 : -1;
        } else if (!chooseX && Math.abs(diffY) > 0.015) {
          dy = diffY > 0 ? 1 : -1;
        } else if (Math.abs(diffX) > 0.015) {
          dx = diffX > 0 ? 1 : -1;
        } else if (Math.abs(diffY) > 0.015) {
          dy = diffY > 0 ? 1 : -1;
        } else if (this.discreteStuckCount > 1) {
          dx = this.discreteStuckCount % 2 === 0 ? 1 : -1;
        }
      }
    } else if (is1DX) {
      // Slight English offset when ball is just above a wide paddle to create angled rebounds
      const english =
        !affordances.fire && hazards.length === 0 && bestTarget && Math.abs(bestTarget.vx) + Math.abs(bestTarget.vy) > 0.12 && bestTarget.y < player.y
          ? Math.sin(obs.tick * 0.15) * 0.018
          : 0;
      const targetErr = bestTarget ? bestTarget.x + english - player.x : 0;
      const steer = targetErr + repX * 0.42 + this.driftCompX * 0.12;
      dx = steer > 0.012 ? 1 : steer < -0.012 ? -1 : 0;
    } else if (affordances.jump && affordances.moveY) {
      // Polarity lane runner: choose top or bottom half with lowest imminent hazard overlap
      const topBlocked = hazards.some(
        (h) => h.y < 0.5 && h.x - player.x > -0.05 && h.x - player.x < 0.25 + caution * 0.08
      );
      const botBlocked = hazards.some(
        (h) => h.y >= 0.5 && h.x - player.x > -0.05 && h.x - player.x < 0.25 + caution * 0.08
      );
      if (topBlocked && !botBlocked) {
        dy = 1;
      } else if (botBlocked && !topBlocked) {
        dy = -1;
      } else if (bestTarget) {
        dy = bestTarget.y < 0.5 ? -1 : 1;
      }
    } else if (is1DY) {
      const targetErr = bestTarget ? bestTarget.y - player.y : 0;
      const steer = targetErr + repY * 0.3 + this.driftCompY * 0.12;
      dy = steer > 0.012 ? 1 : steer < -0.012 ? -1 : 0;
    } else if (
      affordances.moveX &&
      affordances.moveY &&
      hazards.length === 0 &&
      !affordances.fire &&
      bestTarget &&
      bestTarget.y > player.y + 0.08 &&
      player.vy > 0.02
    ) {
      // Gravity-descent braking & horizontal PD landing control
      const maxSafeVy = 0.04 + Math.max(0, bestTarget.y - player.y) * 0.14;
      dy = player.vy > maxSafeVy ? -1 : 0;
      const errX = bestTarget.x - player.x - player.vx * 0.72;
      dx = errX > 0.014 ? 1 : errX < -0.014 ? -1 : 0;
    } else if (affordances.moveX || affordances.moveY) {
      // 9-heading TTC + momentum-damped utility selector
      const speed = Math.hypot(player.vx, player.vy);
      const dirs: Array<-1 | 0 | 1> = [0, -1, 1];
      const hasTrailRisk =
        speed > 0.14 &&
        hazards.some(
          (h) =>
            (h.vx ?? 0) === 0 &&
            (h.vy ?? 0) === 0 &&
            Math.hypot(h.x - player.x, h.y - player.y) < h.radius + 0.075
        );

      // Shooters with vertical movement hold safe vertical standoff below overhead enemies
      const desiredGoalY =
        affordances.fire && bestTarget && bestTarget.y < player.y - 0.18
          ? Math.max(0.76, bestTarget.y + 0.42)
          : bestTarget?.y ?? player.y;

      const velLead = speed > 0.14 && !hasTrailRisk ? 0.52 : 0.22;
      const desX = bestTarget ? bestTarget.x - player.x - player.vx * velLead : 0;
      const desY = bestTarget ? desiredGoalY - player.y - player.vy * velLead : 0;
      const desLen = Math.hypot(desX, desY) || 1;
      const unitDesX = bestTarget ? desX / desLen + this.cachedSteerBias.x * 0.28 : 0;
      const unitDesY = bestTarget ? desY / desLen + this.cachedSteerBias.y * 0.28 : 0;

      const minXBound = hasTrailRisk ? 0.065 : 0.025;
      const maxXBound = hasTrailRisk ? 0.935 : 0.975;
      const minYBound = hasTrailRisk ? 0.105 : 0.055;
      const maxYBound = hasTrailRisk ? 0.935 : 0.975;

      let bestCandScore = -1e9;
      for (const cdx of affordances.moveX ? dirs : ([0] as const)) {
        for (const cdy of affordances.moveY ? dirs : ([0] as const)) {
          // Constant-speed trail agents move strictly cardinally and never reverse 180°
          if (hasTrailRisk) {
            if (Math.abs(cdx) + Math.abs(cdy) !== 1) continue;
            if (cdx * player.vx + cdy * player.vy < -0.04) continue;
          }

          let score =
            (cdx * (unitDesX + this.driftCompX * 0.35) +
              cdy * (unitDesY + this.driftCompY * 0.35)) *
            (1.05 + aggression * 0.7);

          const times = hasTrailRisk ? [0.12, 0.24, 0.38] : [0.08, 0.18, 0.3];
          for (const t of times) {
            const sx = player.x + cdx * 0.28 * t + (cdx === 0 && !hasTrailRisk ? player.vx * 0.35 * t : 0);
            const sy = player.y + cdy * 0.28 * t + (cdy === 0 && !hasTrailRisk ? player.vy * 0.35 * t : 0);

            if (sx < minXBound || sx > maxXBound || sy < minYBound || sy > maxYBound) {
              score -= (hasTrailRisk ? 7.5 : 2.6) / (t + 0.1);
            }

            for (const h of hazards) {
              if (affordances.fire && Math.hypot(h.x - player.x, h.y - player.y) > 0.28 && (h.vy ?? 0) <= 0.15) continue;
              if (hasTrailRisk && (h.x - player.x) * cdx + (h.y - player.y) * cdy <= 0) continue;
              const hx = h.x + (h.vx ?? 0) * t;
              const hy = h.y + (h.vy ?? 0) * t;
              const dist = Math.hypot(sx - hx, sy - hy);
              const safe = h.radius + player.radius + 0.036 * (0.55 + caution);
              if (dist < safe) {
                score -= ((safe - dist) / safe) * (4.2 + caution * 4.0) / (t + 0.09);
              }
            }
          }

          if (score > bestCandScore) {
            bestCandScore = score;
            dx = cdx;
            dy = cdy;
          }
        }
      }
    }

    let primary = false;
    let pointer: { x: number; y: number } | undefined;
    let pointerClicked = false;

    if (affordances.jump) {
      const imminent = hazards.some((h) => {
        const ahead = h.x - player.x;
        return ahead > 0.01 && ahead < 0.17 + caution * 0.06 && Math.abs(h.y - player.y) < h.radius + 0.09;
      });
      if (!affordances.moveY && this.ticksSincePrimary >= 5 && imminent) {
        primary = true;
      }
    } else if (affordances.timing) {
      if (bestTarget) {
        const curDx = bestTarget.x - player.x;
        const curDy = bestTarget.y - player.y;
        const nextPx = player.x + (player.vx ?? 0) * 0.033;
        const nextPy = player.y + (player.vy ?? 0) * 0.033;
        const nextDx = bestTarget.x - nextPx;
        const nextDy = bestTarget.y - nextPy;
        const closeNow = Math.hypot(curDx, curDy) < 0.009;
        const crossX = Math.abs(player.vx ?? 0) > 0.005 && curDx * nextDx <= 0 && Math.abs(curDy) < 0.045;
        const crossY = Math.abs(player.vy ?? 0) > 0.005 && curDy * nextDy <= 0 && Math.abs(curDx) < 0.045;
        if (closeNow || crossX || crossY) {
          primary = true;
        }
      }
    } else if (affordances.pointerAim) {
      if (bestTarget) {
        pointer = { x: bestTarget.x, y: bestTarget.y };
        const stepInterval = affordances.discrete ? Math.max(1, Math.round(30 / clamp(cadence, 2, 24))) : 4;
        if (obs.tick % stepInterval === 0) {
          primary = true;
          pointerClicked = true;
        }
      }
    } else if (affordances.fire) {
      if (bestTarget) {
        const alignedX = Math.abs(bestTarget.x - player.x) < 0.14 + aggression * 0.06;
        const alignedY = Math.abs(bestTarget.y - player.y) < 0.14 + aggression * 0.06;
        primary = alignedX || alignedY || aggression > 0.6;
      }
    } else if (affordances.discrete && bestTarget) {
      const stepInterval = Math.max(1, Math.round(30 / clamp(cadence, 2, 24)));
      if (obs.tick % stepInterval === 0) {
        primary = true;
      }
    } else if (bestTarget && !affordances.discrete && Math.hypot(player.vx, player.vy) > 0.14 && hazards.length <= 1) {
      // Momentum boost when aligned toward next checkpoint and clear of immediate hazards
      const sp = Math.hypot(player.vx, player.vy) || 1;
      const tdx = bestTarget.x - player.x;
      const tdy = bestTarget.y - player.y;
      const td = Math.hypot(tdx, tdy) || 1;
      const dot = (player.vx / sp) * (tdx / td) + (player.vy / sp) * (tdy / td);
      if (dot > 0.72 && td > 0.1) {
        primary = true;
      }
    }

    if (primary) {
      this.ticksSincePrimary = 0;
    }

    return {
      action: { dx, dy, primary, secondary: false, pointer, pointerClicked },
      latencyMs: 0,
      plannerLatencyMs: this.lastPlannerLatencyMs,
      focusTarget: bestTarget ? { x: bestTarget.x, y: bestTarget.y } : null,
      plannedPath: this.cachedPlannedPath,
      repulsionVector: { x: repX, y: repY },
      attractionVector: { x: attrX, y: attrY },
      effectiveWeights: {
        aggression: this.effAggression,
        caution: this.effCaution,
        horizon: this.effHorizon,
        driftCompX: this.driftCompX,
        driftCompY: this.driftCompY,
      },
      adaptationNote: this.adaptationNote,
      detectedTargetsCount: targets.length,
      detectedHazardsCount: hazards.length,
    };
  }
}
