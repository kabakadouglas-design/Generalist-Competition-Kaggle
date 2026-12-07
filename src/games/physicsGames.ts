import { AgentAction, GameObservation, GameRuntime, GameSpec } from '../types/arena';
import { clamp, drawArenaBackground, drawCanvasHud, SeededRng } from './renderHelpers';

const W = 640;
const H = 400;

class PenaltyStrikerRuntime implements GameRuntime {
  private rng = new SeededRng(901);
  private aimX = 320;
  private keeperX = 320;
  private keeperVx = 175;
  private ball: { x: number; y: number; vx: number; vy: number } | null = null;
  private score = 0;
  private goals = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;

  reset(seed = 901): void {
    this.rng = new SeededRng(seed);
    this.aimX = 320;
    this.keeperX = 320;
    this.keeperVx = 170;
    this.ball = null;
    this.score = 0;
    this.goals = 0;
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

    this.keeperX += this.keeperVx * dt;
    if (this.keeperX < 200 || this.keeperX > 440) this.keeperVx *= -1;

    if (!this.ball) {
      if (action.pointer) this.aimX = clamp(action.pointer.x * W, 175, 465);
      else this.aimX = clamp(this.aimX + action.dx * 280 * dt, 175, 465);

      if (action.primary || action.pointerClicked) {
        const dx = this.aimX - 320;
        const dy = 74 - 335;
        const len = Math.hypot(dx, dy);
        this.ball = { x: 320, y: 335, vx: (dx / len) * 520, vy: (dy / len) * 520 };
      }
    } else {
      this.ball.x += this.ball.vx * dt;
      this.ball.y += this.ball.vy * dt;
      if (this.ball.y <= 92 && this.ball.y >= 66 && Math.abs(this.ball.x - this.keeperX) < 34) {
        this.ball = null;
      } else if (this.ball.y <= 68) {
        if (this.ball.x >= 165 && this.ball.x <= 475) {
          this.goals++;
          this.score += 90;
        }
        this.ball = null;
        this.keeperVx = Math.sign(this.keeperVx) * this.rng.range(160, 225);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#064E3B');
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 4;
    ctx.strokeRect(160, 56, 320, 44);

    ctx.fillStyle = '#EF4444';
    ctx.fillRect(this.keeperX - 28, 78, 56, 14);

    if (!this.ball) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(320, 335);
      ctx.lineTo(this.aimX, 74);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const bx = this.ball ? this.ball.x : 320;
    const by = this.ball ? this.ball.y : 335;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(bx, by, 9, 0, Math.PI * 2);
    ctx.fill();

    drawCanvasHud(ctx, w, `SCORE ${this.score} · GOALS ${this.goals}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const openX = this.keeperX > 320 ? 205 : 435;
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1100) * 100, 0, 100),
      done: this.done,
      won: this.goals > 0,
      statusText: `Goals ${this.goals}`,
      player: { x: this.aimX / W, y: 74 / H, vx: 0, vy: 0, radius: 12 / W },
      targets: [{ x: openX / W, y: 74 / H, vx: 0, vy: 0, value: 2, kind: 'goal-corner' }],
      hazards: [{ x: this.keeperX / W, y: 84 / H, vx: this.keeperVx / W, vy: 0, radius: 40 / W }],
      affordances: {
        moveX: true,
        moveY: false,
        jump: false,
        fire: true,
        timing: false,
        discrete: false,
        pointerAim: true,
      },
    };
  }
}

class LunarLanderRuntime implements GameRuntime {
  private rng = new SeededRng(902);
  private px = 180;
  private py = 75;
  private vx = 25;
  private vy = 0;
  private padX = 420;
  private score = 0;
  private landings = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;

  reset(seed = 902): void {
    this.rng = new SeededRng(seed);
    this.score = 0;
    this.landings = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.spawnLander();
  }

  private spawnLander(): void {
    this.px = this.rng.range(90, W - 90);
    this.py = 65;
    this.vx = this.rng.range(-25, 25);
    this.vy = 10;
    this.padX = this.rng.range(120, W - 120);
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.vx += action.dx * 155 * dt;
    this.vy += 125 * dt; // lunar gravity
    if (action.dy < 0 || action.primary) {
      this.vy -= 275 * dt; // main thruster
    }

    this.vx *= 0.992;
    this.px = clamp(this.px + this.vx * dt, 24, W - 24);
    this.py += this.vy * dt;
    if (this.py < 38) {
      this.py = 38;
      this.vy = 0;
    }

    if (this.py >= 344) {
      const onPad = Math.abs(this.px - this.padX) < 42;
      const soft = Math.abs(this.vy) < 95 && Math.abs(this.vx) < 75;
      if (onPad && soft) {
        this.landings++;
        this.score += 180;
        this.spawnLander();
      } else {
        this.done = true;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, 356, w, 44);

    ctx.fillStyle = '#10B981';
    ctx.fillRect(this.padX - 42, 352, 84, 8);

    ctx.fillStyle = '#60A5FA';
    ctx.beginPath();
    ctx.moveTo(this.px, this.py - 12);
    ctx.lineTo(this.px - 11, this.py + 11);
    ctx.lineTo(this.px + 11, this.py + 11);
    ctx.closePath();
    ctx.fill();

    drawCanvasHud(ctx, w, `SCORE ${this.score} · LANDINGS ${this.landings} · VY ${Math.round(this.vy)}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 900) * 100, 0, 100),
      done: this.done,
      won: this.landings > 0,
      statusText: `Landings ${this.landings}`,
      player: { x: this.px / W, y: this.py / H, vx: this.vx / W, vy: this.vy / H, radius: 12 / W },
      targets: [{ x: this.padX / W, y: 344 / H, vx: 0, vy: 0, value: 2, kind: 'landing-pad' }],
      hazards: [],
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

class PinballBumperRuntime implements GameRuntime {
  private rng = new SeededRng(903);
  private paddleX = 320;
  private bx = 320;
  private by = 180;
  private bvx = 175;
  private bvy = -140;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private bumpers = [
    { x: 200, y: 120, r: 22 },
    { x: 320, y: 95, r: 24 },
    { x: 440, y: 120, r: 22 },
    { x: 260, y: 205, r: 18 },
    { x: 380, y: 205, r: 18 },
  ];

  reset(seed = 903): void {
    this.rng = new SeededRng(seed);
    this.paddleX = 320;
    this.bx = 320;
    this.by = 260;
    this.bvx = this.rng.range(-190, 190);
    this.bvy = -220;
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

    this.paddleX = clamp(this.paddleX + action.dx * 390 * dt, 70, W - 70);
    this.bvy += 260 * dt;
    this.bx += this.bvx * dt;
    this.by += this.bvy * dt;

    if (this.bx < 16) {
      this.bx = 16;
      this.bvx = Math.abs(this.bvx);
    }
    if (this.bx > W - 16) {
      this.bx = W - 16;
      this.bvx = -Math.abs(this.bvx);
    }
    if (this.by < 40) {
      this.by = 40;
      this.bvy = Math.abs(this.bvy);
    }

    for (const b of this.bumpers) {
      const dist = Math.hypot(this.bx - b.x, this.by - b.y);
      if (dist < b.r + 8) {
        const nx = (this.bx - b.x) / (dist || 1);
        const ny = (this.by - b.y) / (dist || 1);
        this.bx = b.x + nx * (b.r + 9);
        this.by = b.y + ny * (b.r + 9);
        this.bvx = nx * 290;
        this.bvy = ny * 290;
        this.score += 35;
      }
    }

    if (this.bvy > 0 && this.by >= 346 && this.by <= 366 && Math.abs(this.bx - this.paddleX) < 62) {
      this.bvy = -340 - (action.primary ? 60 : 0);
      this.bvx = ((this.bx - this.paddleX) / 62) * 260;
      this.score += 15;
    }

    if (this.by > H + 12) {
      this.done = true;
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    for (const b of this.bumpers) {
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#3B82F6';
    ctx.fillRect(this.paddleX - 56, 352, 112, 12);

    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(this.bx, this.by, 8, 0, Math.PI * 2);
    ctx.fill();

    drawCanvasHud(ctx, w, `SCORE ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1100) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Bumper score ${this.score}`,
      player: { x: this.paddleX / W, y: 356 / H, vx: 0, vy: 0, radius: 56 / W },
      targets: [{ x: this.bx / W, y: this.by / H, vx: this.bvx / W, vy: this.bvy / H, value: 2 }],
      hazards: [],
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

export const PHYSICS_GAMES: GameSpec[] = [
  {
    id: 'penalty-striker',
    number: 28,
    title: 'Penalty Striker',
    genre: 'Physics',
    summary: 'Aim around the sliding goalkeeper to bury rapid penalty shots in the corners.',
    controlsHint: 'Mouse or A/D to aim · Click / Space to shoot',
    episodeSeconds: 35,
    createRuntime: () => new PenaltyStrikerRuntime(),
  },
  {
    id: 'lunar-lander',
    number: 29,
    title: 'Lunar Lander',
    genre: 'Physics',
    summary: 'Counteract lunar gravity and lateral drift to touch down softly on target pads.',
    controlsHint: 'W / Up to thrust · A/D to stabilize',
    episodeSeconds: 35,
    createRuntime: () => new LunarLanderRuntime(),
  },
  {
    id: 'pinball-bumper',
    number: 30,
    title: 'Pinball Bumper',
    genre: 'Physics',
    summary: 'Keep the steel ball in play under gravity to chain high-value bumper rebounds.',
    controlsHint: 'A/D or Arrows to position flipper',
    episodeSeconds: 35,
    createRuntime: () => new PinballBumperRuntime(),
  },
];
