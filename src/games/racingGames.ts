import { AgentAction, GameObservation, GameRuntime, GameSpec } from '../types/arena';
import { clamp, drawArenaBackground, drawCanvasHud, SeededRng } from './renderHelpers';

const W = 640;
const H = 400;

class ApexDriftRuntime implements GameRuntime {
  private px = 320;
  private py = 320;
  private angle = 0;
  private speed = 155;
  private wpIdx = 0;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private waypoints = [
    { x: 500, y: 315 },
    { x: 550, y: 200 },
    { x: 495, y: 90 },
    { x: 320, y: 82 },
    { x: 145, y: 95 },
    { x: 92, y: 200 },
    { x: 150, y: 315 },
    { x: 320, y: 320 },
  ];

  reset(_seed = 301): void {
    this.px = 320;
    this.py = 320;
    this.angle = 0;
    this.speed = 165;
    this.wpIdx = 0;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    const wp = this.waypoints[this.wpIdx];
    if (action.dx !== 0) {
      this.angle += action.dx * 3.0 * dt;
    } else if (action.dy !== 0) {
      // Allow top-down directional nudging too
      const desired = Math.atan2(action.dy, action.dx || 0.01);
      const diff = Math.atan2(Math.sin(desired - this.angle), Math.cos(desired - this.angle));
      this.angle += clamp(diff * 4, -3, 3) * dt;
    }

    if (action.primary) this.speed = Math.min(235, this.speed + 90 * dt);
    else this.speed = Math.max(155, this.speed - 60 * dt);

    // Subtle track assist if player presses combined directional vector
    if (action.dx !== 0 && action.dy !== 0) {
      const desired = Math.atan2(action.dy, action.dx);
      const diff = Math.atan2(Math.sin(desired - this.angle), Math.cos(desired - this.angle));
      this.angle += clamp(diff * 3.5, -3, 3) * dt;
    }

    this.px += Math.cos(this.angle) * this.speed * dt;
    this.py += Math.sin(this.angle) * this.speed * dt;

    // Keep inside track bounds (ellipse distance check)
    const nx = (this.px - 320) / 245;
    const ny = (this.py - 200) / 145;
    const dist = Math.hypot(nx, ny);
    if (dist > 1.08 || dist < 0.42) {
      this.speed = 95;
      this.px = clamp(this.px, 44, W - 44);
      this.py = clamp(this.py, 48, H - 36);
    }

    if (Math.hypot(this.px - wp.x, this.py - wp.y) < 42) {
      this.score += 50;
      this.wpIdx = (this.wpIdx + 1) % this.waypoints.length;
    }
    this.score += Math.round(dt * 8);
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');

    // Outer & inner track
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 64;
    ctx.beginPath();
    ctx.ellipse(320, 200, 215, 118, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.ellipse(320, 200, 215, 118, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const wp = this.waypoints[this.wpIdx];
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(wp.x, wp.y, 18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(this.px, this.py);
    ctx.rotate(this.angle);
    ctx.fillStyle = '#3B82F6';
    ctx.fillRect(-12, -7, 24, 14);
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(6, -5, 5, 10);
    ctx.restore();

    drawCanvasHud(ctx, w, `SCORE ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const wp = this.waypoints[this.wpIdx];
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1100) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Circuit score ${this.score}`,
      player: {
        x: this.px / W,
        y: this.py / H,
        vx: (Math.cos(this.angle) * this.speed) / W,
        vy: (Math.sin(this.angle) * this.speed) / H,
        radius: 12 / W,
      },
      targets: [{ x: wp.x / W, y: wp.y / H, vx: 0, vy: 0, value: 1.5, kind: 'checkpoint' }],
      hazards: [{ x: 320 / W, y: 200 / H, vx: 0, vy: 0, radius: 75 / H }],
      affordances: {
        moveX: true,
        moveY: true,
        jump: false,
        fire: false,
        timing: false,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

class HighwaySlalomRuntime implements GameRuntime {
  private rng = new SeededRng(302);
  private px = 320;
  private py = 325;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private cars: Array<{ x: number; y: number; speed: number }> = [];
  private boosts: Array<{ x: number; y: number }> = [];

  reset(seed = 302): void {
    this.rng = new SeededRng(seed);
    this.px = 320;
    this.py = 325;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.cars = [
      { x: 210, y: 80, speed: 185 },
      { x: 320, y: -40, speed: 210 },
      { x: 430, y: 150, speed: 175 },
    ];
    this.boosts = [{ x: 265, y: 40 }];
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.px = clamp(this.px + action.dx * 280 * dt, 155, 485);
    this.py = clamp(this.py + action.dy * 150 * dt, 220, 355);
    this.score += Math.round(dt * 22);

    for (const c of this.cars) {
      c.y += c.speed * dt;
      if (c.y > H + 30) {
        c.y = -36;
        const lanes = [195, 275, 365, 445];
        c.x = lanes[this.rng.int(0, 3)];
        c.speed = this.rng.range(175, 245);
      }
      if (Math.abs(this.px - c.x) < 24 && Math.abs(this.py - c.y) < 34) {
        this.done = true;
        return;
      }
    }

    for (const b of this.boosts) {
      b.y += 170 * dt;
      if (b.y > H + 20) {
        b.y = -40;
        b.x = this.rng.range(175, 465);
      }
      if (Math.hypot(this.px - b.x, this.py - b.y) < 24) {
        this.score += 35;
        b.y = -50;
        b.x = this.rng.range(175, 465);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(140, 28, 360, h - 28);

    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
    ctx.setLineDash([14, 14]);
    for (const lx of [235, 320, 405]) {
      ctx.beginPath();
      ctx.moveTo(lx, 28);
      ctx.lineTo(lx, h);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    for (const b of this.boosts) {
      ctx.fillStyle = '#10B981';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 9, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const c of this.cars) {
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(c.x - 13, c.y - 20, 26, 40);
    }

    ctx.fillStyle = '#60A5FA';
    ctx.fillRect(this.px - 13, this.py - 20, 26, 40);

    drawCanvasHud(ctx, w, `SCORE ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1000) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Slalom score ${this.score}`,
      player: { x: this.px / W, y: this.py / H, vx: 0, vy: 0, radius: 15 / W },
      targets: this.boosts.map((b) => ({ x: b.x / W, y: b.y / H, vx: 0, vy: 170 / H, value: 1 })),
      hazards: this.cars.map((c) => ({
        x: c.x / W,
        y: c.y / H,
        vx: 0,
        vy: c.speed / H,
        radius: 26 / W,
      })),
      affordances: {
        moveX: true,
        moveY: true,
        jump: false,
        fire: false,
        timing: false,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

class CanyonRallyRuntime implements GameRuntime {
  private px = 320;
  private roadCenter = 320;
  private phase = 0;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;

  reset(_seed = 303): void {
    this.px = 320;
    this.roadCenter = 320;
    this.phase = 0;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.phase += dt * 1.45;
    this.roadCenter = 320 + Math.sin(this.phase) * 145 + Math.cos(this.phase * 0.55) * 45;
    this.px = clamp(this.px + action.dx * 290 * dt, 40, W - 40);

    const distFromCenter = Math.abs(this.px - this.roadCenter);
    if (distFromCenter > 78) {
      this.done = true;
      return;
    }
    this.score += Math.round(dt * (distFromCenter < 35 ? 32 : 18));
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#1C1917');
    for (let y = 28; y < h; y += 16) {
      const lookPhase = this.phase + (320 - y) * 0.004;
      const cx = 320 + Math.sin(lookPhase) * 145 + Math.cos(lookPhase * 0.55) * 45;
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - 76, y, 152, 17);
      ctx.fillStyle = '#475569';
      ctx.fillRect(cx - 2, y, 4, 10);
    }

    ctx.fillStyle = '#60A5FA';
    ctx.fillRect(this.px - 11, 315, 22, 34);

    drawCanvasHud(ctx, w, `SCORE ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const lookPhase = this.phase + 0.14;
    const aheadX = 320 + Math.sin(lookPhase) * 145 + Math.cos(lookPhase * 0.55) * 45;
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1000) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Rally score ${this.score}`,
      player: { x: this.px / W, y: 332 / H, vx: 0, vy: 0, radius: 12 / W },
      targets: [{ x: aheadX / W, y: 270 / H, vx: 0, vy: 0, value: 1.5, kind: 'apex' }],
      hazards: [
        { x: (this.roadCenter - 86) / W, y: 332 / H, vx: 0, vy: 0, radius: 18 / W },
        { x: (this.roadCenter + 86) / W, y: 332 / H, vx: 0, vy: 0, radius: 18 / W },
      ],
      affordances: {
        moveX: true,
        moveY: false,
        jump: false,
        fire: false,
        timing: false,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

export const RACING_GAMES: GameSpec[] = [
  {
    id: 'apex-drift',
    number: 8,
    title: 'Apex Drift',
    genre: 'Racing',
    summary: 'Steer around an oval speedway and clip sequential apex gates.',
    controlsHint: 'A/D or Arrows to steer · Space to boost',
    episodeSeconds: 35,
    createRuntime: () => new ApexDriftRuntime(),
  },
  {
    id: 'highway-slalom',
    number: 9,
    title: 'Highway Slalom',
    genre: 'Racing',
    summary: 'Weave through multi-lane highway traffic while collecting emerald boosts.',
    controlsHint: 'Arrows / WASD to change lanes',
    episodeSeconds: 35,
    createRuntime: () => new HighwaySlalomRuntime(),
  },
  {
    id: 'canyon-rally',
    number: 10,
    title: 'Canyon Rally',
    genre: 'Racing',
    summary: 'Hold the racing line through rapid sinusoidal canyon switchbacks.',
    controlsHint: 'A/D or Left/Right to steer',
    episodeSeconds: 35,
    createRuntime: () => new CanyonRallyRuntime(),
  },
];
