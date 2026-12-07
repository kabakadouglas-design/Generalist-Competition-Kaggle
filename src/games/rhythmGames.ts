import { AgentAction, GameObservation, GameRuntime, GameSpec } from '../types/arena';
import { clamp, drawArenaBackground, drawCanvasHud, SeededRng } from './renderHelpers';

const W = 640;
const H = 400;

class PulseLanesRuntime implements GameRuntime {
  private rng = new SeededRng(801);
  private lane = 1;
  private notes: Array<{ lane: number; y: number; hit: boolean }> = [];
  private score = 0;
  private combo = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private spawnCd = 0.45;
  private moveCd = 0;
  private hitCd = 0;

  reset(seed = 801): void {
    this.rng = new SeededRng(seed);
    this.lane = 1;
    this.notes = [{ lane: 1, y: 120, hit: false }, { lane: 2, y: 40, hit: false }];
    this.score = 0;
    this.combo = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.spawnCd = 0.45;
    this.moveCd = 0;
    this.hitCd = 0;
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.moveCd = Math.max(0, this.moveCd - dt);
    this.hitCd = Math.max(0, this.hitCd - dt);

    if (action.dx !== 0 && this.moveCd <= 0) {
      this.lane = clamp(this.lane + action.dx, 0, 3);
      this.moveCd = 0.1;
    }

    this.spawnCd -= dt;
    if (this.spawnCd <= 0) {
      this.notes.push({ lane: this.rng.int(0, 3), y: 28, hit: false });
      this.spawnCd = 0.48;
    }

    for (const n of this.notes) n.y += 190 * dt;

    if (action.primary && this.hitCd <= 0) {
      this.hitCd = 0.16;
      const hitNote = this.notes.find((n) => !n.hit && n.lane === this.lane && Math.abs(n.y - 332) < 34);
      if (hitNote) {
        hitNote.hit = true;
        this.combo++;
        this.score += 30 + Math.min(30, this.combo * 3);
      } else {
        this.combo = 0;
      }
    }

    this.notes = this.notes.filter((n) => {
      if (n.hit) return false;
      if (n.y > H + 10) {
        this.combo = 0;
        return false;
      }
      return true;
    });
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    const laneW = 86;
    const ox = (w - laneW * 4) / 2;

    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i === this.lane ? 'rgba(59,130,246,0.16)' : 'rgba(30,41,59,0.5)';
      ctx.fillRect(ox + i * laneW + 3, 28, laneW - 6, h - 28);
    }

    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ox, 332);
    ctx.lineTo(ox + laneW * 4, 332);
    ctx.stroke();

    for (const n of this.notes) {
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(ox + n.lane * laneW + 12, n.y - 9, laneW - 24, 18);
    }

    ctx.fillStyle = '#60A5FA';
    ctx.fillRect(ox + this.lane * laneW + 10, 324, laneW - 20, 16);

    drawCanvasHud(ctx, w, `SCORE ${this.score} · COMBO ${this.combo}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const laneW = 86;
    const ox = (W - laneW * 4) / 2;
    const active = this.notes.filter((n) => !n.hit && n.y < 360).sort((a, b) => b.y - a.y);

    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1200) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Combo ${this.combo}`,
      player: { x: (ox + (this.lane + 0.5) * laneW) / W, y: 332 / H, vx: 0, vy: 0, radius: 24 / W },
      targets: active.map((n) => ({
        x: (ox + (n.lane + 0.5) * laneW) / W,
        y: n.y / H,
        vx: 0,
        vy: 190 / H,
        value: 1 + n.y / H,
        kind: 'beat-note',
      })),
      hazards: [],
      affordances: {
        moveX: true,
        moveY: false,
        jump: false,
        fire: false,
        timing: true,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

class PendulumLockRuntime implements GameRuntime {
  private rng = new SeededRng(802);
  private pos = 0.5;
  private vel = 0.95;
  private target = 0.68;
  private score = 0;
  private hits = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private cd = 0;

  reset(seed = 802): void {
    this.rng = new SeededRng(seed);
    this.pos = 0.2;
    this.vel = 0.9;
    this.target = 0.65;
    this.score = 0;
    this.hits = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.cd = 0;
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.pos += this.vel * dt;
    if (this.pos >= 0.9 || this.pos <= 0.1) {
      this.vel *= -1;
      this.pos = clamp(this.pos, 0.1, 0.9);
    }

    this.cd = Math.max(0, this.cd - dt);
    if ((action.primary || action.pointerClicked) && this.cd <= 0) {
      this.cd = 0.25;
      const err = Math.abs(this.pos - this.target);
      if (err < 0.055) {
        this.hits++;
        this.score += Math.round((0.06 - err) * 1400) + 40;
        this.target = this.rng.range(0.18, 0.82);
        this.vel = Math.sign(this.vel) * Math.min(1.65, Math.abs(this.vel) + 0.05);
      } else {
        this.score = Math.max(0, this.score - 10);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(64, 186, w - 128, 28);

    const tx = this.target * w;
    ctx.fillStyle = '#10B981';
    ctx.fillRect(tx - 24, 182, 48, 36);

    const px = this.pos * w;
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(px - 6, 172, 12, 56);

    drawCanvasHud(ctx, w, `SCORE ${this.score} · LOCKS ${this.hits}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1100) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Locks ${this.hits}`,
      player: { x: this.pos, y: 0.5, vx: this.vel, vy: 0, radius: 0.03 },
      targets: [{ x: this.target, y: 0.5, vx: 0, vy: 0, value: 2, kind: 'timing-zone' }],
      hazards: [],
      affordances: {
        moveX: false,
        moveY: false,
        jump: false,
        fire: false,
        timing: true,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

class RingSyncRuntime implements GameRuntime {
  private rng = new SeededRng(803);
  private radius = 150;
  private targetRadius = 52;
  private shrinkRate = 115;
  private score = 0;
  private syncs = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private cd = 0;

  reset(seed = 803): void {
    this.rng = new SeededRng(seed);
    this.radius = 155;
    this.targetRadius = 52;
    this.shrinkRate = 115;
    this.score = 0;
    this.syncs = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.cd = 0;
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.radius -= this.shrinkRate * dt;
    if (this.radius < 18) {
      this.radius = 155;
      this.targetRadius = this.rng.range(38, 72);
    }

    this.cd = Math.max(0, this.cd - dt);
    if ((action.primary || action.pointerClicked) && this.cd <= 0) {
      this.cd = 0.25;
      const err = Math.abs(this.radius - this.targetRadius);
      if (err < 16) {
        this.syncs++;
        this.score += Math.round((18 - err) * 5) + 35;
        this.radius = 155;
        this.targetRadius = this.rng.range(38, 74);
        this.shrinkRate = Math.min(185, this.shrinkRate + 4);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 + 12, this.targetRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#60A5FA';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 + 12, this.radius, 0, Math.PI * 2);
    ctx.stroke();

    drawCanvasHud(ctx, w, `SCORE ${this.score} · SYNCS ${this.syncs}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1100) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Syncs ${this.syncs}`,
      player: { x: this.radius / W, y: 0.5, vx: -this.shrinkRate / W, vy: 0, radius: 0.02 },
      targets: [{ x: this.targetRadius / W, y: 0.5, vx: 0, vy: 0, value: 2, kind: 'timing-ring' }],
      hazards: [],
      affordances: {
        moveX: false,
        moveY: false,
        jump: false,
        fire: false,
        timing: true,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

export const RHYTHM_GAMES: GameSpec[] = [
  {
    id: 'pulse-lanes',
    number: 25,
    title: 'Pulse Lanes',
    genre: 'Rhythm',
    summary: 'Shift across four rhythm tracks and strike falling pulse markers on the line.',
    controlsHint: 'A/D or Arrows to switch lane · Space to strike',
    episodeSeconds: 35,
    createRuntime: () => new PulseLanesRuntime(),
  },
  {
    id: 'pendulum-lock',
    number: 26,
    title: 'Pendulum Lock',
    genre: 'Rhythm',
    summary: 'Snap the sweeping indicator inside shifting emerald synchronization zones.',
    controlsHint: 'Space / Click to lock target',
    episodeSeconds: 35,
    createRuntime: () => new PendulumLockRuntime(),
  },
  {
    id: 'ring-sync',
    number: 27,
    title: 'Ring Sync',
    genre: 'Rhythm',
    summary: 'Trigger resonance at the exact instant the shrinking ring crosses the target circle.',
    controlsHint: 'Space / Click on ring overlap',
    episodeSeconds: 35,
    createRuntime: () => new RingSyncRuntime(),
  },
];
