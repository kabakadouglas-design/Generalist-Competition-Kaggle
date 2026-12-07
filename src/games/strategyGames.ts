import { AgentAction, GameObservation, GameRuntime, GameSpec } from '../types/arena';
import { clamp, drawArenaBackground, drawCanvasHud, SeededRng } from './renderHelpers';

const W = 640;
const H = 400;

class HexCaptureRuntime implements GameRuntime {
  private rng = new SeededRng(601);
  private size = 5;
  private grid: number[][] = []; // 0 empty, 1 player, 2 rival
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private actCd = 0;
  private rivalCd = 0;

  reset(seed = 601): void {
    this.rng = new SeededRng(seed);
    this.grid = Array.from({ length: this.size }, () => Array(this.size).fill(0));
    this.grid[0][0] = 1;
    this.grid[4][4] = 2;
    this.score = 40;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.actCd = 0;
    this.rivalCd = 0.6;
  }

  private countOwner(owner: number): number {
    return this.grid.flat().filter((v) => v === owner).length;
  }

  private flipNeighbors(r: number, c: number, owner: number): number {
    let flipped = 0;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < this.size && nc >= 0 && nc < this.size && this.grid[nr][nc] !== 0 && this.grid[nr][nc] !== owner) {
        this.grid[nr][nc] = owner;
        flipped++;
      }
    }
    return flipped;
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.actCd = Math.max(0, this.actCd - dt);
    this.rivalCd -= dt;

    if ((action.pointerClicked || action.primary) && action.pointer && this.actCd <= 0) {
      const cell = 54;
      const ox = (W - this.size * cell) / 2;
      const oy = 68;
      const c = Math.floor((action.pointer.x * W - ox) / cell);
      const r = Math.floor((action.pointer.y * H - oy) / cell);
      if (r >= 0 && r < this.size && c >= 0 && c < this.size && this.grid[r][c] === 0) {
        this.grid[r][c] = 1;
        const fl = this.flipNeighbors(r, c, 1);
        this.score += 30 + fl * 25;
        this.actCd = 0.25;
      }
    }

    if (this.rivalCd <= 0) {
      this.rivalCd = 0.65;
      const empties: Array<[number, number]> = [];
      for (let r = 0; r < this.size; r++) for (let c = 0; c < this.size; c++) if (this.grid[r][c] === 0) empties.push([r, c]);
      if (empties.length > 0) {
        const [rr, rc] = empties[this.rng.int(0, empties.length - 1)];
        this.grid[rr][rc] = 2;
        this.flipNeighbors(rr, rc, 2);
      } else {
        // Reset board for continuous skirmish rounds
        const pCount = this.countOwner(1);
        const rCount = this.countOwner(2);
        if (pCount > rCount) this.score += 150;
        this.grid = Array.from({ length: this.size }, () => Array(this.size).fill(0));
        this.grid[0][0] = 1;
        this.grid[4][4] = 2;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    const cell = 54;
    const ox = (w - this.size * cell) / 2;
    const oy = 68;

    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        const x = ox + c * cell;
        const y = oy + r * cell;
        const v = this.grid[r][c];
        ctx.fillStyle = v === 1 ? '#2563EB' : v === 2 ? '#DC2626' : '#1E293B';
        ctx.fillRect(x + 3, y + 3, cell - 6, cell - 6);
      }
    }

    drawCanvasHud(ctx, w, `YOU ${this.countOwner(1)} · RIVAL ${this.countOwner(2)} · PTS ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const cell = 54;
    const ox = (W - this.size * cell) / 2;
    const oy = 68;
    const targets: GameObservation['targets'] = [];
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (this.grid[r][c] === 0) {
          let adjRival = 0;
          for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < this.size && nc >= 0 && nc < this.size && this.grid[nr][nc] === 2) adjRival++;
          }
          targets.push({
            x: (ox + (c + 0.5) * cell) / W,
            y: (oy + (r + 0.5) * cell) / H,
            value: 1 + adjRival * 1.4,
            kind: 'claim-cell',
          });
        }
      }
    }

    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1100) * 100, 0, 100),
      done: this.done,
      won: this.countOwner(1) >= this.countOwner(2),
      statusText: `Control ${this.countOwner(1)} vs ${this.countOwner(2)}`,
      player: { x: 0.5, y: 0.5, vx: 0, vy: 0, radius: 0.03 },
      targets,
      hazards: [],
      affordances: {
        moveX: false,
        moveY: false,
        jump: false,
        fire: false,
        timing: false,
        discrete: true,
        pointerAim: true,
      },
    };
  }
}

class TowerGuardRuntime implements GameRuntime {
  private rng = new SeededRng(602);
  private turrets: Array<{ x: number; y: number; cd: number }> = [];
  private creeps: Array<{ x: number; y: number; hp: number; speed: number }> = [];
  private score = 0;
  private gold = 60;
  private lives = 5;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private spawnCd = 0.6;
  private actCd = 0;

  reset(seed = 602): void {
    this.rng = new SeededRng(seed);
    this.turrets = [{ x: 220, y: 155, cd: 0 }];
    this.creeps = [];
    this.score = 0;
    this.gold = 60;
    this.lives = 5;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.spawnCd = 0.4;
    this.actCd = 0;
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.actCd = Math.max(0, this.actCd - dt);
    if ((action.pointerClicked || action.primary) && action.pointer && this.gold >= 30 && this.actCd <= 0) {
      const px = clamp(action.pointer.x * W, 60, W - 60);
      const py = clamp(action.pointer.y * H, 65, H - 50);
      if (Math.abs(py - 210) > 28 && this.turrets.length < 8) {
        this.turrets.push({ x: px, y: py, cd: 0 });
        this.gold -= 30;
        this.actCd = 0.35;
      }
    }

    this.spawnCd -= dt;
    if (this.spawnCd <= 0) {
      this.creeps.push({ x: -10, y: 210, hp: 3, speed: this.rng.range(62, 92) });
      this.spawnCd = 1.05;
    }

    for (const t of this.turrets) {
      t.cd = Math.max(0, t.cd - dt);
      if (t.cd <= 0 && this.creeps.length > 0) {
        const target = this.creeps.find((c) => Math.hypot(c.x - t.x, c.y - t.y) < 165);
        if (target) {
          target.hp -= 1;
          t.cd = 0.38;
        }
      }
    }

    for (let i = this.creeps.length - 1; i >= 0; i--) {
      const c = this.creeps[i];
      if (c.hp <= 0) {
        this.score += 35;
        this.gold += 14;
        this.creeps.splice(i, 1);
        continue;
      }
      c.x += c.speed * dt;
      if (c.x > W + 10) {
        this.lives--;
        this.creeps.splice(i, 1);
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
    ctx.fillRect(0, 190, w, 40);

    for (const t of this.turrets) {
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.2)';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 140, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#3B82F6';
      ctx.fillRect(t.x - 10, t.y - 10, 20, 20);
    }

    for (const c of this.creeps) {
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    drawCanvasHud(ctx, w, `SCORE ${this.score} · GOLD ${this.gold} · LIVES ${this.lives}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const slots = [
      { x: 140, y: 150 },
      { x: 320, y: 150 },
      { x: 460, y: 150 },
      { x: 180, y: 265 },
      { x: 360, y: 265 },
      { x: 520, y: 265 },
    ];
    const openSlots = slots.filter(
      (s) => !this.turrets.some((t) => Math.hypot(t.x - s.x, t.y - s.y) < 32)
    );

    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 950) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0 && this.lives > 0,
      statusText: `Turrets ${this.turrets.length} · Gold ${this.gold}`,
      player: { x: 0.5, y: 0.5, vx: 0, vy: 0, radius: 0.03 },
      targets:
        this.gold >= 30
          ? openSlots.map((s) => ({ x: s.x / W, y: s.y / H, value: 1.5, kind: 'build-turret' }))
          : [],
      hazards: this.creeps.map((c) => ({ x: c.x / W, y: c.y / H, vx: c.speed / W, vy: 0, radius: 14 / W })),
      affordances: {
        moveX: false,
        moveY: false,
        jump: false,
        fire: false,
        timing: false,
        discrete: true,
        pointerAim: true,
      },
    };
  }
}

class ResourceRushRuntime implements GameRuntime {
  private rng = new SeededRng(603);
  private px = 320;
  private py = 200;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private crystals: Array<{ x: number; y: number }> = [];
  private sentries: Array<{ x: number; y: number; vx: number; vy: number }> = [];

  reset(seed = 603): void {
    this.rng = new SeededRng(seed);
    this.px = 320;
    this.py = 200;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.crystals = Array.from({ length: 4 }, () => ({
      x: this.rng.range(48, W - 48),
      y: this.rng.range(54, H - 36),
    }));
    this.sentries = [
      { x: 100, y: 90, vx: 95, vy: 75 },
      { x: 540, y: 310, vx: -90, vy: -80 },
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

    this.px = clamp(this.px + action.dx * 250 * dt, 24, W - 24);
    this.py = clamp(this.py + action.dy * 250 * dt, 44, H - 24);

    for (const c of this.crystals) {
      if (Math.hypot(this.px - c.x, this.py - c.y) < 22) {
        this.score += 40;
        c.x = this.rng.range(48, W - 48);
        c.y = this.rng.range(54, H - 36);
      }
    }

    for (const s of this.sentries) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < 24 || s.x > W - 24) s.vx *= -1;
      if (s.y < 46 || s.y > H - 24) s.vy *= -1;
      if (Math.hypot(this.px - s.x, this.py - s.y) < 20) {
        this.done = true;
        return;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    for (const c of this.crystals) {
      ctx.fillStyle = '#10B981';
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - 9);
      ctx.lineTo(c.x + 8, c.y);
      ctx.lineTo(c.x, c.y + 9);
      ctx.lineTo(c.x - 8, c.y);
      ctx.closePath();
      ctx.fill();
    }

    for (const s of this.sentries) {
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#60A5FA';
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
      normalizedScore: clamp((this.score / 1000) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Crystals harvested ${Math.floor(this.score / 40)}`,
      player: { x: this.px / W, y: this.py / H, vx: 0, vy: 0, radius: 12 / W },
      targets: this.crystals.map((c) => ({ x: c.x / W, y: c.y / H, vx: 0, vy: 0, value: 1.5 })),
      hazards: this.sentries.map((s) => ({ x: s.x / W, y: s.y / H, vx: s.vx / W, vy: s.vy / H, radius: 22 / W })),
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

export const STRATEGY_GAMES: GameSpec[] = [
  {
    id: 'hex-capture',
    number: 19,
    title: 'Hex Capture',
    genre: 'Strategy',
    summary: 'Claim territory nodes and convert adjacent rival cells in rapid skirmishes.',
    controlsHint: 'Click open cells to claim & convert',
    episodeSeconds: 35,
    createRuntime: () => new HexCaptureRuntime(),
  },
  {
    id: 'tower-guard',
    number: 20,
    title: 'Tower Guard',
    genre: 'Strategy',
    summary: 'Deploy perimeter defense turrets along the corridor to stop enemy creeps.',
    controlsHint: 'Click flanking zones to build turrets (30 gold)',
    episodeSeconds: 35,
    createRuntime: () => new TowerGuardRuntime(),
  },
  {
    id: 'resource-rush',
    number: 21,
    title: 'Resource Rush',
    genre: 'Strategy',
    summary: 'Harvest emerald energy crystals while evading patrolling interceptor drones.',
    controlsHint: 'WASD / Arrows to harvest and evade',
    episodeSeconds: 35,
    createRuntime: () => new ResourceRushRuntime(),
  },
];
