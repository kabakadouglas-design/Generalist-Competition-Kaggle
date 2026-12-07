import { AgentAction, GameObservation, GameRuntime, GameSpec } from '../types/arena';
import { clamp, drawArenaBackground, drawCanvasHud, SeededRng } from './renderHelpers';

const W = 640;
const H = 400;

class BrickBreakerRuntime implements GameRuntime {
  private paddleX = 320;
  private bx = 320;
  private by = 270;
  private bvx = 185;
  private bvy = -215;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private bricks: Array<{ x: number; y: number; alive: boolean }> = [];

  reset(_seed = 501): void {
    this.paddleX = 320;
    this.bx = 320;
    this.by = 280;
    this.bvx = 180;
    this.bvy = -220;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.bricks = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 9; c++) {
        this.bricks.push({ x: 56 + c * 60, y: 58 + r * 26, alive: true });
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

    this.paddleX = clamp(this.paddleX + action.dx * 390 * dt, 55, W - 55);
    this.bx += this.bvx * dt;
    this.by += this.bvy * dt;

    if (this.bx < 12) {
      this.bx = 12;
      this.bvx = Math.abs(this.bvx);
    }
    if (this.bx > W - 12) {
      this.bx = W - 12;
      this.bvx = -Math.abs(this.bvx);
    }
    if (this.by < 38) {
      this.by = 38;
      this.bvy = Math.abs(this.bvy);
    }

    if (this.bvy > 0 && this.by >= 346 && this.by <= 362 && Math.abs(this.bx - this.paddleX) <= 56) {
      this.bvy = -Math.abs(this.bvy);
      this.bvx = ((this.bx - this.paddleX) / 56) * 260;
      this.score += 5;
    }

    for (const br of this.bricks) {
      if (!br.alive) continue;
      if (this.bx >= br.x - 6 && this.bx <= br.x + 56 && this.by >= br.y - 6 && this.by <= br.y + 22) {
        br.alive = false;
        this.bvy *= -1;
        this.score += 30;
        break;
      }
    }

    if (this.bricks.every((b) => !b.alive)) {
      this.score += 200;
      for (const b of this.bricks) b.alive = true;
    }

    if (this.by > H + 12) {
      this.done = true;
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    const rowColors = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6'];
    this.bricks.forEach((b, idx) => {
      if (!b.alive) return;
      ctx.fillStyle = rowColors[Math.floor(idx / 9) % 4];
      ctx.fillRect(b.x, b.y, 50, 16);
    });

    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(this.paddleX - 48, 352, 96, 10);

    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.arc(this.bx, this.by, 7, 0, Math.PI * 2);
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
      statusText: `Rally score ${this.score}`,
      player: { x: this.paddleX / W, y: 356 / H, vx: 0, vy: 0, radius: 48 / W },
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

class SerpentGridRuntime implements GameRuntime {
  private rng = new SeededRng(502);
  private cols = 20;
  private rows = 12;
  private snake: Array<{ x: number; y: number }> = [];
  private dir = { x: 1, y: 0 };
  private food = { x: 14, y: 6 };
  private stepAcc = 0;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;

  reset(seed = 502): void {
    this.rng = new SeededRng(seed);
    this.snake = [
      { x: 7, y: 6 },
      { x: 6, y: 6 },
      { x: 5, y: 6 },
    ];
    this.dir = { x: 1, y: 0 };
    this.food = { x: 14, y: 6 };
    this.stepAcc = 0;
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

    if (action.dx !== 0 && this.dir.x === 0) this.dir = { x: action.dx, y: 0 };
    else if (action.dy !== 0 && this.dir.y === 0) this.dir = { x: 0, y: action.dy };

    this.stepAcc += dt;
    if (this.stepAcc < 0.11) return;
    this.stepAcc = 0;

    const head = { x: this.snake[0].x + this.dir.x, y: this.snake[0].y + this.dir.y };
    if (head.x < 0 || head.x >= this.cols || head.y < 0 || head.y >= this.rows) {
      this.done = true;
      return;
    }
    if (this.snake.some((s) => s.x === head.x && s.y === head.y)) {
      this.done = true;
      return;
    }

    this.snake.unshift(head);
    if (head.x === this.food.x && head.y === this.food.y) {
      this.score += 50;
      for (let tries = 0; tries < 30; tries++) {
        const nx = this.rng.int(0, this.cols - 1);
        const ny = this.rng.int(0, this.rows - 1);
        if (!this.snake.some((s) => s.x === nx && s.y === ny)) {
          this.food = { x: nx, y: ny };
          break;
        }
      }
    } else {
      this.snake.pop();
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    const cw = (w - 40) / this.cols;
    const ch = (h - 52) / this.rows;
    const ox = 20;
    const oy = 38;

    ctx.strokeStyle = 'rgba(148,163,184,0.18)';
    ctx.strokeRect(ox, oy, cw * this.cols, ch * this.rows);

    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(ox + (this.food.x + 0.5) * cw, oy + (this.food.y + 0.5) * ch, Math.min(cw, ch) * 0.34, 0, Math.PI * 2);
    ctx.fill();

    this.snake.forEach((s, idx) => {
      ctx.fillStyle = idx === 0 ? '#60A5FA' : '#10B981';
      ctx.fillRect(ox + s.x * cw + 2, oy + s.y * ch + 2, cw - 4, ch - 4);
    });

    drawCanvasHud(ctx, w, `SCORE ${this.score} · LEN ${this.snake.length}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const head = this.snake[0];
    const cw = (W - 40) / this.cols;
    const ch = (H - 52) / this.rows;
    const toNormX = (gx: number) => (20 + (gx + 0.5) * cw) / W;
    const toNormY = (gy: number) => (38 + (gy + 0.5) * ch) / H;

    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 850) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Length ${this.snake.length}`,
      player: { x: toNormX(head.x), y: toNormY(head.y), vx: this.dir.x * 0.2, vy: this.dir.y * 0.2, radius: cw / 2 / W },
      targets: [{ x: toNormX(this.food.x), y: toNormY(this.food.y), vx: 0, vy: 0, value: 1.5 }],
      hazards: this.snake.slice(1).map((s) => ({ x: toNormX(s.x), y: toNormY(s.y), vx: 0, vy: 0, radius: (cw * 0.65) / W })),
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

class PongDuelRuntime implements GameRuntime {
  private py = 200;
  private botY = 200;
  private bx = 320;
  private by = 200;
  private bvx = 250;
  private bvy = 140;
  private score = 0;
  private opponentScore = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;

  reset(_seed = 503): void {
    this.py = 200;
    this.botY = 200;
    this.bx = 320;
    this.by = 200;
    this.bvx = -255;
    this.bvy = 135;
    this.score = 0;
    this.opponentScore = 0;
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

    this.py = clamp(this.py + action.dy * 320 * dt, 66, H - 40);
    const botDiff = this.by - this.botY;
    this.botY = clamp(this.botY + clamp(botDiff * 4, -210, 210) * dt, 66, H - 40);

    this.bx += this.bvx * dt;
    this.by += this.bvy * dt;

    if (this.by < 36) {
      this.by = 36;
      this.bvy = Math.abs(this.bvy);
    }
    if (this.by > H - 10) {
      this.by = H - 10;
      this.bvy = -Math.abs(this.bvy);
    }

    if (this.bvx < 0 && this.bx <= 44 && this.bx >= 26 && Math.abs(this.by - this.py) <= 42) {
      this.bvx = Math.abs(this.bvx) * 1.04;
      this.bvy = ((this.by - this.py) / 42) * 240;
      this.score += 20;
    }

    if (this.bvx > 0 && this.bx >= W - 44 && this.bx <= W - 26 && Math.abs(this.by - this.botY) <= 42) {
      this.bvx = -Math.abs(this.bvx);
    }

    if (this.bx < 0) {
      this.opponentScore++;
      this.bx = 320;
      this.by = 200;
      this.bvx = 240;
    }
    if (this.bx > W) {
      this.score += 100;
      this.bx = 320;
      this.by = 200;
      this.bvx = -240;
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(w / 2, 28);
    ctx.lineTo(w / 2, h);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#60A5FA';
    ctx.fillRect(28, this.py - 36, 10, 72);

    ctx.fillStyle = '#F87171';
    ctx.fillRect(w - 38, this.botY - 36, 10, 72);

    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.arc(this.bx, this.by, 7, 0, Math.PI * 2);
    ctx.fill();

    drawCanvasHud(ctx, w, `SCORE ${this.score} · OPP ${this.opponentScore}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 750) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0 && this.score >= this.opponentScore * 50,
      statusText: `Rally ${this.score} pts`,
      player: { x: 33 / W, y: this.py / H, vx: 0, vy: 0, radius: 36 / H },
      targets: [{ x: this.bx / W, y: this.by / H, vx: this.bvx / W, vy: this.bvy / H, value: 2 }],
      hazards: [],
      affordances: {
        moveX: false,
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

class StarCatcherRuntime implements GameRuntime {
  private rng = new SeededRng(504);
  private px = 320;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private items: Array<{ x: number; y: number; vy: number; isBomb: boolean }> = [];

  reset(seed = 504): void {
    this.rng = new SeededRng(seed);
    this.px = 320;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.items = [];
    for (let i = 0; i < 6; i++) {
      this.items.push({
        x: this.rng.range(36, W - 36),
        y: this.rng.range(-120, 120),
        vy: this.rng.range(120, 195),
        isBomb: i % 3 === 0,
      });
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

    this.px = clamp(this.px + action.dx * 360 * dt, 38, W - 38);

    for (const it of this.items) {
      it.y += it.vy * dt;
      if (it.y >= 342 && it.y <= 368 && Math.abs(it.x - this.px) < 38) {
        if (it.isBomb) {
          this.done = true;
          return;
        }
        this.score += 35;
        it.y = -20;
        it.x = this.rng.range(36, W - 36);
        it.isBomb = this.rng.next() < 0.34;
      } else if (it.y > H + 14) {
        it.y = -20;
        it.x = this.rng.range(36, W - 36);
        it.isBomb = this.rng.next() < 0.34;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    for (const it of this.items) {
      ctx.fillStyle = it.isBomb ? '#EF4444' : '#FBBF24';
      ctx.beginPath();
      ctx.arc(it.x, it.y, it.isBomb ? 9 : 7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#60A5FA';
    ctx.fillRect(this.px - 34, 348, 68, 12);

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
      statusText: `Stars caught ${Math.floor(this.score / 35)}`,
      player: { x: this.px / W, y: 354 / H, vx: 0, vy: 0, radius: 34 / W },
      targets: this.items
        .filter((i) => !i.isBomb)
        .map((i) => ({ x: i.x / W, y: i.y / H, vx: 0, vy: i.vy / H, value: 1 + i.y / H })),
      hazards: this.items
        .filter((i) => i.isBomb && i.y > 160)
        .map((i) => ({ x: i.x / W, y: i.y / H, vx: 0, vy: i.vy / H, radius: 24 / W })),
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

export const ARCADE_GAMES: GameSpec[] = [
  {
    id: 'brick-breaker',
    number: 15,
    title: 'Brick Breaker',
    genre: 'Arcade',
    summary: 'Deflect the energy ball to clear four tiers of bricks without dropping it.',
    controlsHint: 'A/D or Arrows to slide paddle',
    episodeSeconds: 35,
    createRuntime: () => new BrickBreakerRuntime(),
  },
  {
    id: 'serpent-grid',
    number: 16,
    title: 'Serpent Grid',
    genre: 'Arcade',
    summary: 'Consume target cells to grow longer while avoiding walls and your own tail.',
    controlsHint: 'WASD / Arrows to steer',
    episodeSeconds: 35,
    createRuntime: () => new SerpentGridRuntime(),
  },
  {
    id: 'pong-duel',
    number: 17,
    title: 'Pong Duel',
    genre: 'Arcade',
    summary: 'Out-rally an automated defender in high-velocity paddle combat.',
    controlsHint: 'W/S or Up/Down to move paddle',
    episodeSeconds: 35,
    createRuntime: () => new PongDuelRuntime(),
  },
  {
    id: 'star-catcher',
    number: 18,
    title: 'Star Catcher',
    genre: 'Arcade',
    summary: 'Catch falling golden stars while dodging red explosive mines.',
    controlsHint: 'A/D or Arrows to slide basket',
    episodeSeconds: 35,
    createRuntime: () => new StarCatcherRuntime(),
  },
];
