import { AgentAction, GameObservation, GameRuntime, GameSpec } from '../types/arena';
import { clamp, drawArenaBackground, drawCanvasHud, SeededRng } from './renderHelpers';

const W = 640;
const H = 400;

class ShadowMazeRuntime implements GameRuntime {
  private rng = new SeededRng(1001);
  private px = 70;
  private py = 330;
  private key = { x: 540, y: 90, collected: false };
  private exit = { x: 555, y: 330 };
  private guards: Array<{ x: number; y: number; vx: number; vy: number }> = [];
  private score = 0;
  private clears = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;

  reset(seed = 1001): void {
    this.rng = new SeededRng(seed);
    this.score = 0;
    this.clears = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.initStage();
  }

  private initStage(): void {
    this.px = 70;
    this.py = 330;
    this.key = { x: this.rng.range(160, 560), y: this.rng.range(70, 170), collected: false };
    this.exit = { x: 560, y: 330 };
    this.guards = [
      { x: 260, y: 190, vx: 110, vy: 0 },
      { x: 420, y: 260, vx: -120, vy: 0 },
    ];
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.px = clamp(this.px + action.dx * 225 * dt, 24, W - 24);
    this.py = clamp(this.py + action.dy * 225 * dt, 44, H - 24);

    for (const g of this.guards) {
      g.x += g.vx * dt;
      if (g.x < 70 || g.x > W - 70) g.vx *= -1;
      if (Math.hypot(this.px - g.x, this.py - g.y) < 28) {
        this.done = true;
        return;
      }
    }

    if (!this.key.collected && Math.hypot(this.px - this.key.x, this.py - this.key.y) < 22) {
      this.key.collected = true;
      this.score += 80;
    }

    if (this.key.collected && Math.hypot(this.px - this.exit.x, this.py - this.exit.y) < 24) {
      this.clears++;
      this.score += 140;
      this.initStage();
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');

    if (!this.key.collected) {
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(this.key.x, this.key.y, 9, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = this.key.collected ? '#10B981' : '#475569';
    ctx.lineWidth = 3;
    ctx.strokeRect(this.exit.x - 14, this.exit.y - 14, 28, 28);

    for (const g of this.guards) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.beginPath();
      ctx.arc(g.x, g.y, 28, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(g.x, g.y, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#60A5FA';
    ctx.beginPath();
    ctx.arc(this.px, this.py, 11, 0, Math.PI * 2);
    ctx.fill();

    drawCanvasHud(ctx, w, `SCORE ${this.score} · VAULTS ${this.clears}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const goal = this.key.collected ? this.exit : this.key;
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 950) * 100, 0, 100),
      done: this.done,
      won: this.clears > 0,
      statusText: `Vaults cleared ${this.clears}`,
      player: { x: this.px / W, y: this.py / H, vx: 0, vy: 0, radius: 12 / W },
      targets: [{ x: goal.x / W, y: goal.y / H, vx: 0, vy: 0, value: 2, kind: this.key.collected ? 'exit' : 'key' }],
      hazards: this.guards.map((g) => ({ x: g.x / W, y: g.y / H, vx: g.vx / W, vy: 0, radius: 34 / W })),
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

class PacmanVaultRuntime implements GameRuntime {
  private rng = new SeededRng(1002);
  private px = 320;
  private py = 220;
  private pellets: Array<{ x: number; y: number; active: boolean }> = [];
  private sentinels: Array<{ x: number; y: number; vx: number; vy: number }> = [];
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;

  reset(seed = 1002): void {
    this.rng = new SeededRng(seed);
    this.px = 320;
    this.py = 220;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.spawnPellets();
    this.sentinels = [
      { x: 100, y: 80, vx: 95, vy: 70 },
      { x: 540, y: 80, vx: -85, vy: 80 },
      { x: 520, y: 330, vx: -90, vy: -75 },
    ];
  }

  private spawnPellets(): void {
    this.pellets = [];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 8; c++) {
        this.pellets.push({ x: 75 + c * 70, y: 74 + r * 66, active: true });
      }
    }
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.px = clamp(this.px + action.dx * 240 * dt, 24, W - 24);
    this.py = clamp(this.py + action.dy * 240 * dt, 44, H - 24);

    for (const p of this.pellets) {
      if (p.active && Math.hypot(this.px - p.x, this.py - p.y) < 18) {
        p.active = false;
        this.score += 20;
      }
    }
    if (this.pellets.every((p) => !p.active)) {
      this.score += 120;
      this.spawnPellets();
    }

    for (const s of this.sentinels) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < 28 || s.x > W - 28) s.vx *= -1;
      if (s.y < 48 || s.y > H - 24) s.vy *= -1;
      if (Math.hypot(this.px - s.x, this.py - s.y) < 22) {
        this.done = true;
        return;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    for (const p of this.pellets) {
      if (!p.active) continue;
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const s of this.sentinels) {
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 12, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#34D399';
    ctx.beginPath();
    ctx.arc(this.px, this.py, 11, 0, Math.PI * 2);
    ctx.fill();

    drawCanvasHud(ctx, w, `SCORE ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 950) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Pellets ${Math.floor(this.score / 20)}`,
      player: { x: this.px / W, y: this.py / H, vx: 0, vy: 0, radius: 12 / W },
      targets: this.pellets
        .filter((p) => p.active)
        .map((p) => ({ x: p.x / W, y: p.y / H, vx: 0, vy: 0, value: 1 })),
      hazards: this.sentinels.map((s) => ({ x: s.x / W, y: s.y / H, vx: s.vx / W, vy: s.vy / H, radius: 24 / W })),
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

export const STEALTH_GAMES: GameSpec[] = [
  {
    id: 'shadow-maze',
    number: 31,
    title: 'Shadow Maze',
    genre: 'Stealth & Maze',
    summary: 'Retrieve the gold access key and reach the vault exit outside guard radii.',
    controlsHint: 'WASD / Arrows to infiltrate',
    episodeSeconds: 35,
    createRuntime: () => new ShadowMazeRuntime(),
  },
  {
    id: 'pacman-vault',
    number: 32,
    title: 'Pacman Vault',
    genre: 'Stealth & Maze',
    summary: 'Sweep the security grid for energy pellets while evading three patrolling sentinels.',
    controlsHint: 'WASD / Arrows to navigate',
    episodeSeconds: 35,
    createRuntime: () => new PacmanVaultRuntime(),
  },
];
