import { AgentAction, GameObservation, GameRuntime, GameSpec } from '../types/arena';
import { clamp, drawArenaBackground, drawCanvasHud, SeededRng } from './renderHelpers';

const W = 640;
const H = 400;

class SkyHopperRuntime implements GameRuntime {
  private rng = new SeededRng(101);
  private px = 320;
  private py = 320;
  private vx = 0;
  private vy = 0;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private platforms: Array<{ x: number; y: number; w: number; hasStar: boolean }> = [];
  private hazards: Array<{ x: number; y: number; vx: number }> = [];

  reset(seed = 101): void {
    this.rng = new SeededRng(seed);
    this.px = 320;
    this.py = 310;
    this.vx = 0;
    this.vy = -340;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.platforms = [{ x: 250, y: 345, w: 140, hasStar: false }];
    for (let i = 1; i <= 7; i++) {
      this.platforms.push({
        x: this.rng.range(40, W - 140),
        y: 345 - i * 48,
        w: 96,
        hasStar: i % 2 === 0,
      });
    }
    this.hazards = [
      { x: 140, y: 180, vx: 110 },
      { x: 480, y: 95, vx: -130 },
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

    const moveSpeed = 300;
    this.vx = action.dx * moveSpeed;
    this.vy += 680 * dt;
    this.px += this.vx * dt;
    this.py += this.vy * dt;

    if (this.px < 12) this.px = 12;
    if (this.px > W - 12) this.px = W - 12;

    // Platform bounce when descending
    if (this.vy > 0) {
      for (const p of this.platforms) {
        if (
          this.px >= p.x - 10 &&
          this.px <= p.x + p.w + 10 &&
          this.py + 12 >= p.y &&
          this.py + 12 <= p.y + 18
        ) {
          this.vy = -410;
          this.score += 10;
          if (p.hasStar) {
            p.hasStar = false;
            this.score += 25;
          }
          break;
        }
      }
    }

    // Camera scroll upward
    if (this.py < 170) {
      const shift = 170 - this.py;
      this.py = 170;
      this.score += Math.round(shift * 0.25);
      for (const p of this.platforms) p.y += shift;
      for (const hz of this.hazards) hz.y += shift;
    }

    // Respawn platforms below screen
    for (const p of this.platforms) {
      if (p.y > H + 12) {
        let minY = H;
        for (const q of this.platforms) if (q.y < minY) minY = q.y;
        p.y = minY - this.rng.range(44, 58);
        p.x = this.rng.range(36, W - 136);
        p.w = this.rng.range(82, 112);
        p.hasStar = this.rng.next() > 0.45;
      }
    }

    // Update hazards
    for (const hz of this.hazards) {
      hz.x += hz.vx * dt;
      if (hz.x < 28 || hz.x > W - 28) hz.vx *= -1;
      if (hz.y > H + 24) {
        hz.y = -20;
        hz.x = this.rng.range(40, W - 40);
      }
      if (Math.hypot(this.px - hz.x, this.py - hz.y) < 20) {
        this.done = true;
        return;
      }
    }

    if (this.py > H + 20) {
      this.done = true;
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    for (const p of this.platforms) {
      ctx.fillStyle = '#10B981';
      ctx.fillRect(p.x, p.y, p.w, 8);
      if (p.hasStar) {
        ctx.fillStyle = '#FBBF24';
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2, p.y - 12, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const hz of this.hazards) {
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#60A5FA';
    ctx.beginPath();
    ctx.arc(this.px, this.py, 12, 0, Math.PI * 2);
    ctx.fill();

    drawCanvasHud(ctx, w, `SCORE ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    // Targets are landing platforms below or near player
    const targets = this.platforms
      .filter((p) => p.y > this.py - 80)
      .map((p) => ({
        x: (p.x + p.w / 2) / W,
        y: p.y / H,
        vx: 0,
        vy: 0,
        value: p.hasStar ? 1.8 : 1.0,
        kind: 'platform',
      }));

    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 850) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Altitude score ${this.score}`,
      player: { x: this.px / W, y: this.py / H, vx: this.vx / W, vy: this.vy / H, radius: 12 / W },
      targets,
      hazards: this.hazards.map((hz) => ({
        x: hz.x / W,
        y: hz.y / H,
        vx: hz.vx / W,
        vy: 0,
        radius: 14 / W,
      })),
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

class VaultRunnerRuntime implements GameRuntime {
  private rng = new SeededRng(102);
  private py = 320;
  private vy = 0;
  private grounded = true;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private speed = 260;
  private obstacles: Array<{ x: number; w: number; h: number }> = [];
  private coins: Array<{ x: number; y: number }> = [];

  reset(seed = 102): void {
    this.rng = new SeededRng(seed);
    this.py = 326;
    this.vy = 0;
    this.grounded = true;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.speed = 265;
    this.obstacles = [
      { x: 460, w: 24, h: 36 },
      { x: 740, w: 30, h: 48 },
    ];
    this.coins = [
      { x: 472, y: 245 },
      { x: 610, y: 310 },
      { x: 755, y: 230 },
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

    this.speed = Math.min(410, 265 + this.tick * 0.08);
    if ((action.primary || action.dy < 0) && this.grounded) {
      this.vy = -445;
      this.grounded = false;
    }

    this.vy += 1150 * dt;
    this.py += this.vy * dt;
    if (this.py >= 326) {
      this.py = 326;
      this.vy = 0;
      this.grounded = true;
    }

    this.score += Math.round(dt * 18);

    for (const obs of this.obstacles) {
      obs.x -= this.speed * dt;
      if (obs.x + obs.w < -20) {
        const maxX = Math.max(...this.obstacles.map((o) => o.x), W);
        obs.x = maxX + this.rng.range(210, 320);
        obs.w = this.rng.range(20, 34);
        obs.h = this.rng.range(30, 54);
      }
      if (Math.abs(110 - (obs.x + obs.w / 2)) < obs.w / 2 + 11 && this.py + 14 > 340 - obs.h) {
        this.done = true;
        return;
      }
    }

    for (const c of this.coins) {
      c.x -= this.speed * dt;
      if (c.x < -20) {
        c.x = W + this.rng.range(120, 340);
        c.y = this.rng.range(220, 315);
      }
      if (Math.hypot(110 - c.x, this.py - c.y) < 22) {
        this.score += 30;
        c.x = W + this.rng.range(140, 320);
        c.y = this.rng.range(220, 315);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, 340, w, 60);
    ctx.strokeStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(0, 340);
    ctx.lineTo(w, 340);
    ctx.stroke();

    for (const obs of this.obstacles) {
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(obs.x, 340 - obs.h, obs.w, obs.h);
    }

    for (const c of this.coins) {
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#3B82F6';
    ctx.fillRect(98, this.py - 14, 24, 28);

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
      statusText: `Distance & coins ${this.score}`,
      player: { x: 110 / W, y: this.py / H, vx: 0, vy: this.vy / H, radius: 14 / W },
      targets: this.coins.map((c) => ({
        x: c.x / W,
        y: c.y / H,
        vx: -this.speed / W,
        vy: 0,
        value: 1,
        kind: 'coin',
      })),
      hazards: this.obstacles.map((o) => ({
        x: (o.x + o.w / 2) / W,
        y: (340 - o.h / 2) / H,
        vx: -this.speed / W,
        vy: 0,
        radius: (o.w / 2 + 12) / W,
      })),
      affordances: {
        moveX: false,
        moveY: false,
        jump: true,
        fire: false,
        timing: false,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

class GravityFlipRuntime implements GameRuntime {
  private rng = new SeededRng(103);
  private py = 310;
  private dir: 1 | -1 = 1;
  private vy = 0;
  private flipCooldown = 0;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private gates: Array<{ x: number; lane: 'top' | 'bottom' }> = [];
  private orbs: Array<{ x: number; lane: 'top' | 'bottom' }> = [];

  reset(seed = 103): void {
    this.rng = new SeededRng(seed);
    this.py = 316;
    this.dir = 1;
    this.vy = 0;
    this.flipCooldown = 0;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.gates = [
      { x: 430, lane: 'bottom' },
      { x: 650, lane: 'top' },
      { x: 880, lane: 'bottom' },
    ];
    this.orbs = [
      { x: 430, lane: 'top' },
      { x: 650, lane: 'bottom' },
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

    this.flipCooldown = Math.max(0, this.flipCooldown - dt);
    const wantsFlip = action.primary || (action.dy < 0 && this.dir === 1) || (action.dy > 0 && this.dir === -1);
    if (wantsFlip && this.flipCooldown <= 0) {
      this.dir = this.dir === 1 ? -1 : 1;
      this.flipCooldown = 0.24;
    }

    this.vy += this.dir * 1650 * dt;
    this.py += this.vy * dt;
    if (this.py > 322) {
      this.py = 322;
      this.vy = 0;
    }
    if (this.py < 82) {
      this.py = 82;
      this.vy = 0;
    }

    const speed = 270;
    this.score += Math.round(dt * 20);

    for (const g of this.gates) {
      g.x -= speed * dt;
      if (g.x < -30) {
        const maxX = Math.max(...this.gates.map((x) => x.x), W);
        g.x = maxX + this.rng.range(185, 250);
        g.lane = this.rng.next() > 0.5 ? 'top' : 'bottom';
      }
      const gy = g.lane === 'top' ? 115 : 285;
      if (Math.abs(120 - g.x) < 18 && Math.abs(this.py - gy) < 52) {
        this.done = true;
        return;
      }
    }

    for (const o of this.orbs) {
      o.x -= speed * dt;
      if (o.x < -20) {
        o.x = W + this.rng.range(140, 280);
        o.lane = this.rng.next() > 0.5 ? 'top' : 'bottom';
      }
      const oy = o.lane === 'top' ? 90 : 314;
      if (Math.hypot(120 - o.x, this.py - oy) < 22) {
        this.score += 35;
        o.x = W + this.rng.range(160, 290);
        o.lane = this.rng.next() > 0.5 ? 'top' : 'bottom';
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, 0, w, 68);
    ctx.fillRect(0, 336, w, 64);

    for (const g of this.gates) {
      ctx.fillStyle = '#EF4444';
      if (g.lane === 'top') ctx.fillRect(g.x - 10, 68, 20, 96);
      else ctx.fillRect(g.x - 10, 240, 20, 96);
    }

    for (const o of this.orbs) {
      ctx.fillStyle = '#34D399';
      ctx.beginPath();
      ctx.arc(o.x, o.lane === 'top' ? 90 : 314, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#60A5FA';
    ctx.beginPath();
    ctx.arc(120, this.py, 12, 0, Math.PI * 2);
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
      statusText: `Polarity score ${this.score}`,
      player: { x: 120 / W, y: this.py / H, vx: 0, vy: this.vy / H, radius: 12 / W },
      targets: this.orbs.map((o) => ({
        x: o.x / W,
        y: (o.lane === 'top' ? 90 : 314) / H,
        vx: -270 / W,
        vy: 0,
        value: 1,
      })),
      hazards: this.gates.map((g) => ({
        x: g.x / W,
        y: (g.lane === 'top' ? 115 : 285) / H,
        vx: -270 / W,
        vy: 0,
        radius: 50 / H,
      })),
      affordances: {
        moveX: false,
        moveY: true,
        jump: true,
        fire: false,
        timing: false,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

export const PLATFORMER_GAMES: GameSpec[] = [
  {
    id: 'sky-hopper',
    number: 1,
    title: 'Sky Hopper',
    genre: 'Platformer',
    summary: 'Ascend moving platforms, grab bonus stars, and evade patrolling drones.',
    controlsHint: 'A/D or Left/Right to steer',
    episodeSeconds: 35,
    createRuntime: () => new SkyHopperRuntime(),
  },
  {
    id: 'vault-runner',
    number: 2,
    title: 'Vault Runner',
    genre: 'Platformer',
    summary: 'Time jumps across accelerating ground barriers while collecting aerial coins.',
    controlsHint: 'Space / Up / Click to jump',
    episodeSeconds: 35,
    createRuntime: () => new VaultRunnerRuntime(),
  },
  {
    id: 'gravity-flip',
    number: 3,
    title: 'Gravity Flip',
    genre: 'Platformer',
    summary: 'Invert gravity between ceiling and floor tracks to clear laser gates.',
    controlsHint: 'Space / Up / Down to flip polarity',
    episodeSeconds: 35,
    createRuntime: () => new GravityFlipRuntime(),
  },
];
