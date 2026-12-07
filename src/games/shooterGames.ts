import { AgentAction, GameObservation, GameRuntime, GameSpec } from '../types/arena';
import { clamp, drawArenaBackground, drawCanvasHud, SeededRng } from './renderHelpers';

const W = 640;
const H = 400;

class OrbitalBastionRuntime implements GameRuntime {
  private rng = new SeededRng(201);
  private px = 320;
  private py = 340;
  private fireCd = 0;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private bullets: Array<{ x: number; y: number }> = [];
  private enemies: Array<{ x: number; y: number; vx: number; vy: number }> = [];

  reset(seed = 201): void {
    this.rng = new SeededRng(seed);
    this.px = 320;
    this.py = 345;
    this.fireCd = 0;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.bullets = [];
    this.enemies = [];
    for (let i = 0; i < 6; i++) {
      this.enemies.push({
        x: this.rng.range(40, W - 40),
        y: this.rng.range(40, 140),
        vx: this.rng.range(-75, 75),
        vy: this.rng.range(38, 66),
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

    this.px = clamp(this.px + action.dx * 320 * dt, 24, W - 24);
    this.py = clamp(this.py + action.dy * 240 * dt, 180, H - 24);

    this.fireCd = Math.max(0, this.fireCd - dt);
    if (action.primary && this.fireCd <= 0) {
      this.bullets.push({ x: this.px, y: this.py - 14 });
      this.fireCd = 0.16;
    }

    for (const b of this.bullets) b.y -= 520 * dt;
    this.bullets = this.bullets.filter((b) => b.y > 20);

    for (const e of this.enemies) {
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.x < 24 || e.x > W - 24) e.vx *= -1;
      if (e.y > H + 16) {
        e.y = 32;
        e.x = this.rng.range(40, W - 40);
      }
      if (Math.hypot(e.x - this.px, e.y - this.py) < 22) {
        this.done = true;
        return;
      }
    }

    for (let bi = this.bullets.length - 1; bi >= 0; bi--) {
      const b = this.bullets[bi];
      for (let ei = 0; ei < this.enemies.length; ei++) {
        const e = this.enemies[ei];
        if (Math.hypot(b.x - e.x, b.y - e.y) < 18) {
          this.score += 40;
          this.bullets.splice(bi, 1);
          e.y = 30;
          e.x = this.rng.range(40, W - 40);
          e.vy = this.rng.range(42, 78);
          break;
        }
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    ctx.fillStyle = '#FBBF24';
    for (const b of this.bullets) ctx.fillRect(b.x - 2, b.y - 7, 4, 12);

    ctx.fillStyle = '#EF4444';
    for (const e of this.enemies) {
      ctx.beginPath();
      ctx.arc(e.x, e.y, 12, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#60A5FA';
    ctx.beginPath();
    ctx.moveTo(this.px, this.py - 14);
    ctx.lineTo(this.px - 12, this.py + 12);
    ctx.lineTo(this.px + 12, this.py + 12);
    ctx.closePath();
    ctx.fill();

    drawCanvasHud(ctx, w, `SCORE ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1200) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Hostiles cleared ${Math.floor(this.score / 40)}`,
      player: { x: this.px / W, y: this.py / H, vx: 0, vy: 0, radius: 13 / W },
      targets: this.enemies.map((e) => ({
        x: e.x / W,
        y: e.y / H,
        vx: e.vx / W,
        vy: e.vy / H,
        value: 1 + e.y / H,
        kind: 'enemy',
      })),
      hazards: this.enemies
        .filter((e) => e.y > 160)
        .map((e) => ({
          x: e.x / W,
          y: e.y / H,
          vx: e.vx / W,
          vy: e.vy / H,
          radius: 20 / W,
        })),
      affordances: {
        moveX: true,
        moveY: true,
        jump: false,
        fire: true,
        timing: false,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

class TrenchLineRuntime implements GameRuntime {
  private rng = new SeededRng(202);
  private py = 200;
  private fireCd = 0;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private shots: Array<{ x: number; y: number }> = [];
  private drones: Array<{ x: number; y: number; vx: number }> = [];

  reset(seed = 202): void {
    this.rng = new SeededRng(seed);
    this.py = 200;
    this.fireCd = 0;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.shots = [];
    this.drones = [];
    for (let i = 0; i < 5; i++) {
      this.drones.push({
        x: W + i * 110,
        y: this.rng.range(60, H - 50),
        vx: -this.rng.range(75, 115),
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

    this.py = clamp(this.py + action.dy * 300 * dt, 48, H - 28);
    this.fireCd = Math.max(0, this.fireCd - dt);
    if (action.primary && this.fireCd <= 0) {
      this.shots.push({ x: 76, y: this.py });
      this.fireCd = 0.16;
    }

    for (const s of this.shots) s.x += 560 * dt;
    this.shots = this.shots.filter((s) => s.x < W + 10);

    for (const d of this.drones) {
      d.x += d.vx * dt;
      if (d.x < 56) {
        this.done = true;
        return;
      }
    }

    for (let si = this.shots.length - 1; si >= 0; si--) {
      const s = this.shots[si];
      for (const d of this.drones) {
        if (Math.hypot(s.x - d.x, s.y - d.y) < 18) {
          this.score += 35;
          this.shots.splice(si, 1);
          d.x = W + this.rng.range(30, 140);
          d.y = this.rng.range(60, H - 44);
          d.vx = -this.rng.range(80, 130);
          break;
        }
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, 28, 52, h - 28);

    ctx.fillStyle = '#34D399';
    for (const s of this.shots) ctx.fillRect(s.x, s.y - 2, 12, 4);

    ctx.fillStyle = '#F87171';
    for (const d of this.drones) {
      ctx.fillRect(d.x - 11, d.y - 11, 22, 22);
    }

    ctx.fillStyle = '#60A5FA';
    ctx.fillRect(48, this.py - 12, 24, 24);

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
      statusText: `Defense score ${this.score}`,
      player: { x: 60 / W, y: this.py / H, vx: 0, vy: 0, radius: 14 / W },
      targets: this.drones.map((d) => ({
        x: d.x / W,
        y: d.y / H,
        vx: d.vx / W,
        vy: 0,
        value: 1 + (W - d.x) / W,
        kind: 'drone',
      })),
      hazards: [],
      affordances: {
        moveX: false,
        moveY: true,
        jump: false,
        fire: true,
        timing: false,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

class BulletPrismRuntime implements GameRuntime {
  private rng = new SeededRng(203);
  private px = 320;
  private py = 310;
  private fireCd = 0;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private bossX = 320;
  private bossVx = 95;
  private projectiles: Array<{ x: number; y: number; vx: number; vy: number }> = [];
  private playerShots: Array<{ x: number; y: number }> = [];

  reset(seed = 203): void {
    this.rng = new SeededRng(seed);
    this.px = 320;
    this.py = 320;
    this.fireCd = 0;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.bossX = 320;
    this.bossVx = 95;
    this.projectiles = [];
    this.playerShots = [];
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.px = clamp(this.px + action.dx * 250 * dt, 24, W - 24);
    this.py = clamp(this.py + action.dy * 220 * dt, 140, H - 24);

    this.bossX += this.bossVx * dt;
    if (this.bossX < 90 || this.bossX > W - 90) this.bossVx *= -1;

    if (this.tick % 24 === 0) {
      const count = 6;
      const baseAngle = this.tick * 0.09;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 0.2) + (i / (count - 1)) * (Math.PI * 0.6) + Math.sin(baseAngle) * 0.15;
        this.projectiles.push({
          x: this.bossX,
          y: 78,
          vx: Math.cos(ang) * 145,
          vy: Math.sin(ang) * 145,
        });
      }
    }

    this.fireCd = Math.max(0, this.fireCd - dt);
    if (action.primary && this.fireCd <= 0) {
      this.playerShots.push({ x: this.px, y: this.py - 12 });
      this.fireCd = 0.14;
    }

    for (const s of this.playerShots) s.y -= 480 * dt;
    this.playerShots = this.playerShots.filter((s) => {
      if (Math.hypot(s.x - this.bossX, s.y - 74) < 26) {
        this.score += 18;
        return false;
      }
      return s.y > 28;
    });

    for (const p of this.projectiles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (Math.hypot(p.x - this.px, p.y - this.py) < 13) {
        this.done = true;
        return;
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.x > -20 && p.x < W + 20 && p.y < H + 20);
    this.score += Math.round(dt * 12);
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');

    ctx.fillStyle = '#A855F7';
    ctx.beginPath();
    ctx.moveTo(this.bossX, 52);
    ctx.lineTo(this.bossX + 26, 74);
    ctx.lineTo(this.bossX, 96);
    ctx.lineTo(this.bossX - 26, 74);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#60A5FA';
    for (const s of this.playerShots) ctx.fillRect(s.x - 2, s.y - 6, 4, 12);

    ctx.fillStyle = '#F43F5E';
    for (const p of this.projectiles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#34D399';
    ctx.beginPath();
    ctx.arc(this.px, this.py, 9, 0, Math.PI * 2);
    ctx.fill();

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
      statusText: `Prism damage ${this.score}`,
      player: { x: this.px / W, y: this.py / H, vx: 0, vy: 0, radius: 10 / W },
      targets: [{ x: this.bossX / W, y: 0.8, vx: this.bossVx / W, vy: 0, value: 1, kind: 'boss-align' }],
      hazards: this.projectiles.map((p) => ({
        x: p.x / W,
        y: p.y / H,
        vx: p.vx / W,
        vy: p.vy / H,
        radius: 14 / W,
      })),
      affordances: {
        moveX: true,
        moveY: true,
        jump: false,
        fire: true,
        timing: false,
        discrete: false,
        pointerAim: false,
      },
    };
  }
}

class MeteorInterceptRuntime implements GameRuntime {
  private rng = new SeededRng(204);
  private aimX = 320;
  private aimY = 180;
  private fireCd = 0;
  private score = 0;
  private lives = 3;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private meteors: Array<{ x: number; y: number; vx: number; vy: number }> = [];
  private blasts: Array<{ x: number; y: number; r: number }> = [];

  reset(seed = 204): void {
    this.rng = new SeededRng(seed);
    this.aimX = 320;
    this.aimY = 180;
    this.fireCd = 0;
    this.score = 0;
    this.lives = 3;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.blasts = [];
    this.meteors = [];
    for (let i = 0; i < 4; i++) {
      this.spawnMeteor();
    }
  }

  private spawnMeteor(): void {
    this.meteors.push({
      x: this.rng.range(45, W - 45),
      y: this.rng.range(-40, 20),
      vx: this.rng.range(-30, 30),
      vy: this.rng.range(55, 92),
    });
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    if (action.pointer) {
      this.aimX = clamp(action.pointer.x * W, 20, W - 20);
      this.aimY = clamp(action.pointer.y * H, 40, H - 40);
    } else {
      this.aimX = clamp(this.aimX + action.dx * 360 * dt, 20, W - 20);
      this.aimY = clamp(this.aimY + action.dy * 300 * dt, 40, H - 40);
    }

    this.fireCd = Math.max(0, this.fireCd - dt);
    if ((action.primary || action.pointerClicked) && this.fireCd <= 0) {
      this.blasts.push({ x: this.aimX, y: this.aimY, r: 6 });
      this.fireCd = 0.22;
    }

    for (const b of this.blasts) b.r += 160 * dt;
    this.blasts = this.blasts.filter((b) => b.r < 42);

    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < 20 || m.x > W - 20) m.vx *= -1;

      const hit = this.blasts.some((b) => Math.hypot(b.x - m.x, b.y - m.y) <= b.r + 8);
      if (hit) {
        this.score += 45;
        this.meteors.splice(i, 1);
        this.spawnMeteor();
        continue;
      }

      if (m.y >= H - 28) {
        this.lives--;
        this.meteors.splice(i, 1);
        this.spawnMeteor();
        if (this.lives <= 0) {
          this.done = true;
          return;
        }
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, h - 24, w, 24);

    for (const b of this.blasts) {
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#EF4444';
    for (const m of this.meteors) {
      ctx.beginPath();
      ctx.arc(m.x, m.y, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#60A5FA';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(this.aimX, this.aimY, 13, 0, Math.PI * 2);
    ctx.moveTo(this.aimX - 18, this.aimY);
    ctx.lineTo(this.aimX + 18, this.aimY);
    ctx.moveTo(this.aimX, this.aimY - 18);
    ctx.lineTo(this.aimX, this.aimY + 18);
    ctx.stroke();

    drawCanvasHud(ctx, w, `SCORE ${this.score} · SHIELD ${this.lives}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1100) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Shields ${this.lives} · Intercepts ${Math.floor(this.score / 45)}`,
      player: { x: this.aimX / W, y: this.aimY / H, vx: 0, vy: 0, radius: 14 / W },
      targets: this.meteors.map((m) => ({
        x: m.x / W,
        y: m.y / H,
        vx: m.vx / W,
        vy: m.vy / H,
        value: 1 + m.y / H,
        kind: 'meteor',
      })),
      hazards: [],
      affordances: {
        moveX: true,
        moveY: true,
        jump: false,
        fire: true,
        timing: false,
        discrete: false,
        pointerAim: true,
      },
    };
  }
}

export const SHOOTER_GAMES: GameSpec[] = [
  {
    id: 'orbital-bastion',
    number: 4,
    title: 'Orbital Bastion',
    genre: 'Shooter',
    summary: 'Pilot a starfighter to intercept descending squadrons while dodging collisions.',
    controlsHint: 'WASD / Arrows to fly · Space to fire',
    episodeSeconds: 35,
    createRuntime: () => new OrbitalBastionRuntime(),
  },
  {
    id: 'trench-line',
    number: 5,
    title: 'Trench Line',
    genre: 'Shooter',
    summary: 'Slide along a fortified perimeter and eliminate incoming drone waves.',
    controlsHint: 'W/S or Up/Down to aim · Space to fire',
    episodeSeconds: 35,
    createRuntime: () => new TrenchLineRuntime(),
  },
  {
    id: 'bullet-prism',
    number: 6,
    title: 'Bullet Prism',
    genre: 'Shooter',
    summary: 'Weave through radial projectile curtains while returning fire at the core.',
    controlsHint: 'Arrows / WASD to weave · Space to fire',
    episodeSeconds: 35,
    createRuntime: () => new BulletPrismRuntime(),
  },
  {
    id: 'meteor-intercept',
    number: 7,
    title: 'Meteor Intercept',
    genre: 'Shooter',
    summary: 'Lead falling meteors with airburst blasts before they breach city shields.',
    controlsHint: 'Mouse or Arrows to aim · Click / Space to detonate',
    episodeSeconds: 35,
    createRuntime: () => new MeteorInterceptRuntime(),
  },
];
