import { AgentAction, GameObservation, GameRuntime, GameSpec } from '../types/arena';
import { clamp, drawArenaBackground, drawCanvasHud, SeededRng } from './renderHelpers';

const W = 640;
const H = 400;

class Slide2048Runtime implements GameRuntime {
  private rng = new SeededRng(401);
  private grid: number[][] = [];
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private moveCooldown = 0;

  reset(seed = 401): void {
    this.rng = new SeededRng(seed);
    this.grid = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.moveCooldown = 0;
    this.spawn();
    this.spawn();
  }

  private spawn(): void {
    const empties: Array<[number, number]> = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (this.grid[r][c] === 0) empties.push([r, c]);
      }
    }
    if (empties.length === 0) return;
    const [r, c] = empties[this.rng.int(0, empties.length - 1)];
    this.grid[r][c] = this.rng.next() < 0.85 ? 2 : 4;
  }

  private simulateSlide(board: number[][], dx: number, dy: number): { next: number[][]; gained: number; moved: boolean } {
    const next = board.map((row) => [...row]);
    let gained = 0;
    let moved = false;

    const slideLine = (line: number[]): number[] => {
      const compact = line.filter((v) => v !== 0);
      const out: number[] = [];
      for (let i = 0; i < compact.length; i++) {
        if (i + 1 < compact.length && compact[i] === compact[i + 1]) {
          const val = compact[i] * 2;
          out.push(val);
          gained += val;
          i++;
        } else {
          out.push(compact[i]);
        }
      }
      while (out.length < 4) out.push(0);
      return out;
    };

    if (dx !== 0) {
      for (let r = 0; r < 4; r++) {
        const line = dx < 0 ? [...next[r]] : [...next[r]].reverse();
        const sl = slideLine(line);
        const finalLine = dx < 0 ? sl : sl.reverse();
        for (let c = 0; c < 4; c++) {
          if (next[r][c] !== finalLine[c]) moved = true;
          next[r][c] = finalLine[c];
        }
      }
    } else if (dy !== 0) {
      for (let c = 0; c < 4; c++) {
        const col = [next[0][c], next[1][c], next[2][c], next[3][c]];
        const line = dy < 0 ? col : [...col].reverse();
        const sl = slideLine(line);
        const finalCol = dy < 0 ? sl : sl.reverse();
        for (let r = 0; r < 4; r++) {
          if (next[r][c] !== finalCol[r]) moved = true;
          next[r][c] = finalCol[r];
        }
      }
    }

    return { next, gained, moved };
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.moveCooldown = Math.max(0, this.moveCooldown - dt);
    if (this.moveCooldown > 0) return;

    let dx = action.dx;
    let dy = action.dy;
    if (dx !== 0 && dy !== 0) dy = 0;
    if (dx === 0 && dy === 0) return;

    const res = this.simulateSlide(this.grid, dx, dy);
    if (res.moved) {
      this.grid = res.next;
      this.score += res.gained + 4;
      this.spawn();
      this.moveCooldown = 0.08;
    }

    // Check any legal moves left
    const hasMove = ([-1, 1] as const).some(
      (d) => this.simulateSlide(this.grid, d, 0).moved || this.simulateSlide(this.grid, 0, d).moved
    );
    if (!hasMove) this.done = true;
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    const size = 72;
    const gap = 8;
    const ox = (w - (size * 4 + gap * 3)) / 2;
    const oy = 56;

    const palette: Record<number, string> = {
      0: '#1E293B',
      2: '#334155',
      4: '#475569',
      8: '#2563EB',
      16: '#1D4ED8',
      32: '#059669',
      64: '#D97706',
      128: '#DC2626',
      256: '#7C3AED',
    };

    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const val = this.grid[r][c];
        const x = ox + c * (size + gap);
        const y = oy + r * (size + gap);
        ctx.fillStyle = palette[val] ?? '#0EA5E9';
        ctx.fillRect(x, y, size, size);
        if (val > 0) {
          ctx.fillStyle = '#F8FAFC';
          ctx.font = '700 22px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(val), x + size / 2, y + size / 2);
        }
      }
    }

    drawCanvasHud(ctx, w, `SCORE ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const dirs = [
      { dx: 0, dy: -1 },
      { dx: -1, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
    ];
    const targets = dirs
      .map((d) => {
        const sim = this.simulateSlide(this.grid, d.dx, d.dy);
        if (!sim.moved) return null;
        const emptyCount = sim.next.flat().filter((v) => v === 0).length;
        const cornerBonus = sim.next[0][0] >= 16 ? 1.5 : 0.4;
        return {
          x: 0.5 + d.dx * 0.25,
          y: 0.5 + d.dy * 0.25,
          value: 1 + sim.gained * 0.08 + emptyCount * 0.35 + cornerBonus,
          kind: 'slide-dir',
        };
      })
      .filter((t): t is NonNullable<typeof t> => t !== null);

    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1200) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Merge score ${this.score}`,
      player: { x: 0.5, y: 0.5, vx: 0, vy: 0, radius: 0.04 },
      targets,
      hazards: [],
      affordances: {
        moveX: true,
        moveY: true,
        jump: false,
        fire: false,
        timing: false,
        discrete: true,
        pointerAim: false,
      },
    };
  }
}

class GemCascadeRuntime implements GameRuntime {
  private rng = new SeededRng(402);
  private board: number[][] = [];
  private selected: { r: number; c: number } | null = null;
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private actCd = 0;

  reset(seed = 402): void {
    this.rng = new SeededRng(seed);
    this.board = Array.from({ length: 6 }, () =>
      Array.from({ length: 6 }, () => this.rng.int(1, 5))
    );
    this.resolveMatches(false);
    this.selected = null;
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.actCd = 0;
  }

  private findMatches(b: number[][]): boolean[][] {
    const mark = Array.from({ length: 6 }, () => Array(6).fill(false));
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 4; c++) {
        const v = b[r][c];
        if (v > 0 && b[r][c + 1] === v && b[r][c + 2] === v) {
          mark[r][c] = mark[r][c + 1] = mark[r][c + 2] = true;
        }
      }
    }
    for (let c = 0; c < 6; c++) {
      for (let r = 0; r < 4; r++) {
        const v = b[r][c];
        if (v > 0 && b[r + 1][c] === v && b[r + 2][c] === v) {
          mark[r][c] = mark[r + 1][c] = mark[r + 2][c] = true;
        }
      }
    }
    return mark;
  }

  private resolveMatches(award: boolean): number {
    let total = 0;
    for (let iter = 0; iter < 6; iter++) {
      const mark = this.findMatches(this.board);
      let cleared = 0;
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          if (mark[r][c]) {
            this.board[r][c] = 0;
            cleared++;
          }
        }
      }
      if (cleared === 0) break;
      total += cleared;
      if (award) this.score += cleared * 20;
      for (let c = 0; c < 6; c++) {
        const col = [];
        for (let r = 5; r >= 0; r--) if (this.board[r][c] > 0) col.push(this.board[r][c]);
        while (col.length < 6) col.push(this.rng.int(1, 5));
        for (let r = 0; r < 6; r++) this.board[5 - r][c] = col[r];
      }
    }
    return total;
  }

  private trySwap(r1: number, c1: number, r2: number, c2: number): boolean {
    const tmp = this.board[r1][c1];
    this.board[r1][c1] = this.board[r2][c2];
    this.board[r2][c2] = tmp;
    const mark = this.findMatches(this.board);
    const matched = mark.some((row) => row.some(Boolean));
    if (!matched) {
      this.board[r2][c2] = this.board[r1][c1];
      this.board[r1][c1] = tmp;
      return false;
    }
    this.resolveMatches(true);
    return true;
  }

  private findSwapCandidates(): Array<{ r1: number; c1: number; r2: number; c2: number; count: number }> {
    const out: Array<{ r1: number; c1: number; r2: number; c2: number; count: number }> = [];
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const dirs = [[0, 1], [1, 0]];
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 6 || nc >= 6) continue;
          const copy = this.board.map((row) => [...row]);
          const t = copy[r][c];
          copy[r][c] = copy[nr][nc];
          copy[nr][nc] = t;
          const m = this.findMatches(copy);
          const count = m.flat().filter(Boolean).length;
          if (count > 0) out.push({ r1: r, c1: c, r2: nr, c2: nc, count });
        }
      }
    }
    return out;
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
    if ((action.pointerClicked || action.primary) && action.pointer && this.actCd <= 0) {
      const ox = (W - 6 * 50) / 2;
      const oy = 55;
      const px = action.pointer.x * W;
      const py = action.pointer.y * H;
      const c = Math.floor((px - ox) / 50);
      const r = Math.floor((py - oy) / 50);
      if (r >= 0 && r < 6 && c >= 0 && c < 6) {
        if (!this.selected) {
          this.selected = { r, c };
        } else {
          if (Math.abs(this.selected.r - r) + Math.abs(this.selected.c - c) === 1) {
            this.trySwap(this.selected.r, this.selected.c, r, c);
            this.selected = null;
            this.actCd = 0.08;
          } else {
            this.selected = { r, c };
          }
        }
      }
    }

    // Reshuffle if deadlocked
    if (this.findSwapCandidates().length === 0) {
      for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) this.board[r][c] = this.rng.int(1, 5);
      this.resolveMatches(false);
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    const size = 50;
    const ox = (w - 6 * size) / 2;
    const oy = 55;
    const colors = ['', '#EF4444', '#3B82F6', '#10B981', '#F59E0B', '#A855F7'];

    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const x = ox + c * size;
        const y = oy + r * size;
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(x + 2, y + 2, size - 4, size - 4);

        ctx.fillStyle = colors[this.board[r][c]] || '#64748B';
        ctx.beginPath();
        ctx.arc(x + size / 2, y + size / 2, 15, 0, Math.PI * 2);
        ctx.fill();

        if (this.selected && this.selected.r === r && this.selected.c === c) {
          ctx.strokeStyle = '#F8FAFC';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(x + 3, y + 3, size - 6, size - 6);
        }
      }
    }

    drawCanvasHud(ctx, w, `SCORE ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const ox = (W - 6 * 50) / 2;
    const oy = 55;
    const candidates = this.findSwapCandidates();
    const targets: GameObservation['targets'] = [];
    if (this.selected) {
      const match = candidates.find(
        (m) => (m.r1 === this.selected!.r && m.c1 === this.selected!.c) || (m.r2 === this.selected!.r && m.c2 === this.selected!.c)
      );
      if (match) {
        const tr = match.r1 === this.selected.r && match.c1 === this.selected.c ? match.r2 : match.r1;
        const tc = match.r1 === this.selected.r && match.c1 === this.selected.c ? match.c2 : match.c1;
        targets.push({
          x: (ox + (tc + 0.5) * 50) / W,
          y: (oy + (tr + 0.5) * 50) / H,
          value: match.count * 2,
          kind: 'swap-second',
        });
      }
    }
    if (targets.length === 0) {
      for (const m of candidates) {
        targets.push({
          x: (ox + (m.c1 + 0.5) * 50) / W,
          y: (oy + (m.r1 + 0.5) * 50) / H,
          value: m.count,
          kind: 'swap-first',
        });
      }
    }

    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1200) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Combo score ${this.score}`,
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

class PipeCircuitRuntime implements GameRuntime {
  private rng = new SeededRng(403);
  private size = 4;
  private rot: number[][] = [];
  private targetRot: number[][] = [];
  private score = 0;
  private rounds = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private actCd = 0;

  reset(seed = 403): void {
    this.rng = new SeededRng(seed);
    this.score = 0;
    this.rounds = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.actCd = 0;
    this.initPuzzle();
  }

  private initPuzzle(): void {
    this.targetRot = Array.from({ length: this.size }, () =>
      Array.from({ length: this.size }, () => this.rng.int(0, 3))
    );
    this.rot = this.targetRot.map((row) =>
      row.map((t) => (t + this.rng.int(1, 3)) % 4)
    );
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
    if ((action.pointerClicked || action.primary) && action.pointer && this.actCd <= 0) {
      const cell = 64;
      const ox = (W - this.size * cell) / 2;
      const oy = 70;
      const c = Math.floor((action.pointer.x * W - ox) / cell);
      const r = Math.floor((action.pointer.y * H - oy) / cell);
      if (r >= 0 && r < this.size && c >= 0 && c < this.size) {
        this.rot[r][c] = (this.rot[r][c] + 1) % 4;
        if (this.rot[r][c] === this.targetRot[r][c]) this.score += 15;
        this.actCd = 0.06;

        let solved = true;
        for (let i = 0; i < this.size; i++) {
          for (let j = 0; j < this.size; j++) {
            if (this.rot[i][j] !== this.targetRot[i][j]) solved = false;
          }
        }
        if (solved) {
          this.rounds++;
          this.score += 150;
          this.initPuzzle();
        }
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    const cell = 64;
    const ox = (w - this.size * cell) / 2;
    const oy = 70;

    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        const x = ox + c * cell;
        const y = oy + r * cell;
        const aligned = this.rot[r][c] === this.targetRot[r][c];
        ctx.fillStyle = aligned ? '#064E3B' : '#1E293B';
        ctx.fillRect(x + 3, y + 3, cell - 6, cell - 6);

        ctx.save();
        ctx.translate(x + cell / 2, y + cell / 2);
        ctx.rotate((this.rot[r][c] * Math.PI) / 2);
        ctx.strokeStyle = aligned ? '#34D399' : '#60A5FA';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(22, 0);
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -22);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawCanvasHud(ctx, w, `SCORE ${this.score} · CIRCUITS ${this.rounds}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const cell = 64;
    const ox = (W - this.size * cell) / 2;
    const oy = 70;
    const targets: GameObservation['targets'] = [];
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (this.rot[r][c] !== this.targetRot[r][c]) {
          targets.push({
            x: (ox + (c + 0.5) * cell) / W,
            y: (oy + (r + 0.5) * cell) / H,
            value: 1,
            kind: 'rotate-tile',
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
      won: this.timeLeft <= 0,
      statusText: `Circuits solved ${this.rounds}`,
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

class SokobanPushRuntime implements GameRuntime {
  private rng = new SeededRng(404);
  private px = 2;
  private py = 2;
  private crate = { x: 4, y: 3 };
  private goal = { x: 6, y: 4 };
  private cols = 9;
  private rows = 7;
  private score = 0;
  private cleared = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private moveCd = 0;

  reset(seed = 404): void {
    this.rng = new SeededRng(seed);
    this.score = 0;
    this.cleared = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.moveCd = 0;
    this.spawnLevel();
  }

  private spawnLevel(): void {
    this.goal = { x: this.rng.int(1, 7), y: this.rng.int(1, 5) };
    this.crate = { x: this.rng.int(2, 6), y: this.rng.int(2, 4) };
    if (this.crate.x === this.goal.x && this.crate.y === this.goal.y) this.crate.x = 3;
    this.px = this.rng.int(1, 7);
    this.py = this.rng.int(1, 5);
    if (this.px === this.crate.x && this.py === this.crate.y) this.px = 1;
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
    if (this.moveCd > 0) return;

    let dx = action.dx;
    let dy = action.dy;
    if (dx !== 0 && dy !== 0) dy = 0;
    if (dx === 0 && dy === 0) return;

    const nx = this.px + dx;
    const ny = this.py + dy;
    if (nx < 0 || nx >= this.cols || ny < 0 || ny >= this.rows) return;

    if (nx === this.crate.x && ny === this.crate.y) {
      const cx = this.crate.x + dx;
      const cy = this.crate.y + dy;
      if (cx < 0 || cx >= this.cols || cy < 0 || cy >= this.rows) return;
      this.crate.x = cx;
      this.crate.y = cy;
      this.px = nx;
      this.py = ny;
      this.score += 10;
      if (this.crate.x === this.goal.x && this.crate.y === this.goal.y) {
        this.cleared++;
        this.score += 120;
        this.spawnLevel();
      }
    } else {
      this.px = nx;
      this.py = ny;
    }
    this.moveCd = 0.08;
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    const cell = 46;
    const ox = (w - this.cols * cell) / 2;
    const oy = 48;

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(ox + c * cell + 2, oy + r * cell + 2, cell - 4, cell - 4);
      }
    }

    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 3;
    ctx.strokeRect(ox + this.goal.x * cell + 8, oy + this.goal.y * cell + 8, cell - 16, cell - 16);

    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(ox + this.crate.x * cell + 7, oy + this.crate.y * cell + 7, cell - 14, cell - 14);

    ctx.fillStyle = '#60A5FA';
    ctx.beginPath();
    ctx.arc(ox + (this.px + 0.5) * cell, oy + (this.py + 0.5) * cell, 13, 0, Math.PI * 2);
    ctx.fill();

    drawCanvasHud(ctx, w, `SCORE ${this.score} · CLEARED ${this.cleared}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const cell = 46;
    const ox = (W - this.cols * cell) / 2;
    const oy = 48;
    const dxGoal = Math.sign(this.goal.x - this.crate.x);
    const dyGoal = Math.sign(this.goal.y - this.crate.y);
    const wantX = dxGoal !== 0;
    const pushX = wantX ? this.crate.x - dxGoal : this.crate.x;
    const pushY = wantX ? this.crate.y : this.crate.y - dyGoal;
    const aligned = this.px === pushX && this.py === pushY;
    const tx = aligned ? this.crate.x : pushX;
    const ty = aligned ? this.crate.y : pushY;

    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1000) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Crates delivered ${this.cleared}`,
      player: { x: (ox + (this.px + 0.5) * cell) / W, y: (oy + (this.py + 0.5) * cell) / H, vx: 0, vy: 0, radius: 14 / W },
      targets: [
        {
          x: (ox + (clamp(tx, 0, this.cols - 1) + 0.5) * cell) / W,
          y: (oy + (clamp(ty, 0, this.rows - 1) + 0.5) * cell) / H,
          value: 1.5,
          kind: 'push-pos',
        },
      ],
      hazards: [],
      affordances: {
        moveX: true,
        moveY: true,
        jump: false,
        fire: false,
        timing: false,
        discrete: true,
        pointerAim: false,
      },
    };
  }
}

export const PUZZLE_GAMES: GameSpec[] = [
  {
    id: 'slide-2048',
    number: 11,
    title: 'Slide 2048',
    genre: 'Puzzle',
    summary: 'Combine matching numeric tiles across a 4x4 grid without locking the board.',
    controlsHint: 'WASD / Arrows to slide tiles',
    episodeSeconds: 35,
    createRuntime: () => new Slide2048Runtime(),
  },
  {
    id: 'gem-cascade',
    number: 12,
    title: 'Gem Cascade',
    genre: 'Puzzle',
    summary: 'Swap adjacent gems to form three-in-a-row chains and trigger cascades.',
    controlsHint: 'Click two adjacent gems to swap',
    episodeSeconds: 35,
    createRuntime: () => new GemCascadeRuntime(),
  },
  {
    id: 'pipe-circuit',
    number: 13,
    title: 'Pipe Circuit',
    genre: 'Puzzle',
    summary: 'Rotate circuit conduit nodes into alignment to complete rapid power boards.',
    controlsHint: 'Click conduit tiles to rotate 90°',
    episodeSeconds: 35,
    createRuntime: () => new PipeCircuitRuntime(),
  },
  {
    id: 'sokoban-push',
    number: 14,
    title: 'Sokoban Push',
    genre: 'Puzzle',
    summary: 'Navigate behind supply crates and push them onto emerald docking pads.',
    controlsHint: 'WASD / Arrows to move and push',
    episodeSeconds: 35,
    createRuntime: () => new SokobanPushRuntime(),
  },
];
