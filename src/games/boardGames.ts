import { AgentAction, GameObservation, GameRuntime, GameSpec } from '../types/arena';
import { clamp, drawArenaBackground, drawCanvasHud, SeededRng } from './renderHelpers';

const W = 640;
const H = 400;

class ConnectFourRuntime implements GameRuntime {
  private rng = new SeededRng(701);
  private board: number[][] = [];
  private score = 0;
  private wins = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private turnCd = 0;

  reset(seed = 701): void {
    this.rng = new SeededRng(seed);
    this.board = Array.from({ length: 6 }, () => Array(7).fill(0));
    this.score = 0;
    this.wins = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.turnCd = 0;
  }

  private dropRow(col: number): number {
    for (let r = 5; r >= 0; r--) if (this.board[r][col] === 0) return r;
    return -1;
  }

  private hasFour(player: number): boolean {
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 7; c++) {
        if (this.board[r][c] !== player) continue;
        for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
          let k = 1;
          while (
            k < 4 &&
            r + dr * k >= 0 &&
            r + dr * k < 6 &&
            c + dc * k >= 0 &&
            c + dc * k < 7 &&
            this.board[r + dr * k][c + dc * k] === player
          ) {
            k++;
          }
          if (k === 4) return true;
        }
      }
    }
    return false;
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.turnCd = Math.max(0, this.turnCd - dt);
    if ((action.pointerClicked || action.primary) && action.pointer && this.turnCd <= 0) {
      const cell = 48;
      const ox = (W - 7 * cell) / 2;
      const col = Math.floor((action.pointer.x * W - ox) / cell);
      if (col >= 0 && col < 7) {
        const row = this.dropRow(col);
        if (row >= 0) {
          this.board[row][col] = 1;
          this.score += 15;
          this.turnCd = 0.16;

          if (this.hasFour(1)) {
            this.wins++;
            this.score += 180;
            this.board = Array.from({ length: 6 }, () => Array(7).fill(0));
            return;
          }

          // Opponent move
          const validCols = [0, 1, 2, 3, 4, 5, 6].filter((c) => this.dropRow(c) >= 0);
          if (validCols.length === 0) {
            this.board = Array.from({ length: 6 }, () => Array(7).fill(0));
            return;
          }
          const oppCol = validCols[this.rng.int(0, validCols.length - 1)];
          const oppRow = this.dropRow(oppCol);
          this.board[oppRow][oppCol] = 2;
          if (this.hasFour(2)) {
            this.board = Array.from({ length: 6 }, () => Array(7).fill(0));
          }
        }
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    const cell = 48;
    const ox = (w - 7 * cell) / 2;
    const oy = 64;
    ctx.fillStyle = '#1E3A8A';
    ctx.fillRect(ox - 6, oy - 6, 7 * cell + 12, 6 * cell + 12);

    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 7; c++) {
        const v = this.board[r][c];
        ctx.fillStyle = v === 1 ? '#FBBF24' : v === 2 ? '#EF4444' : '#0B1120';
        ctx.beginPath();
        ctx.arc(ox + (c + 0.5) * cell, oy + (r + 0.5) * cell, 17, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawCanvasHud(ctx, w, `SCORE ${this.score} · WINS ${this.wins}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const cell = 48;
    const ox = (W - 7 * cell) / 2;
    const oy = 64;
    const targets: GameObservation['targets'] = [];
    for (let c = 0; c < 7; c++) {
      const r = this.dropRow(c);
      if (r >= 0) {
        let val = 1 + (3 - Math.abs(3 - c)) * 0.25;
        // Check immediate winning move
        this.board[r][c] = 1;
        if (this.hasFour(1)) val += 8;
        this.board[r][c] = 0;
        // Check block opponent
        this.board[r][c] = 2;
        if (this.hasFour(2)) val += 5;
        this.board[r][c] = 0;

        targets.push({
          x: (ox + (c + 0.5) * cell) / W,
          y: (oy + (r + 0.5) * cell) / H,
          value: val,
          kind: 'drop-col',
        });
      }
    }

    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1000) * 100, 0, 100),
      done: this.done,
      won: this.wins > 0,
      statusText: `Wins ${this.wins}`,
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

class ReversiFlipRuntime implements GameRuntime {
  private rng = new SeededRng(702);
  private size = 6;
  private board: number[][] = [];
  private score = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private cd = 0;

  reset(seed = 702): void {
    this.rng = new SeededRng(seed);
    this.score = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.cd = 0;
    this.initBoard();
  }

  private initBoard(): void {
    this.board = Array.from({ length: this.size }, () => Array(this.size).fill(0));
    this.board[2][2] = 2;
    this.board[3][3] = 2;
    this.board[2][3] = 1;
    this.board[3][2] = 1;
  }

  private flipsForMove(r: number, c: number, player: number): Array<[number, number]> {
    if (this.board[r][c] !== 0) return [];
    const opp = player === 1 ? 2 : 1;
    const total: Array<[number, number]> = [];
    for (const dr of [-1, 0, 1]) {
      for (const dc of [-1, 0, 1]) {
        if (dr === 0 && dc === 0) continue;
        const line: Array<[number, number]> = [];
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < this.size && nc >= 0 && nc < this.size && this.board[nr][nc] === opp) {
          line.push([nr, nc]);
          nr += dr;
          nc += dc;
        }
        if (line.length > 0 && nr >= 0 && nr < this.size && nc >= 0 && nc < this.size && this.board[nr][nc] === player) {
          total.push(...line);
        }
      }
    }
    return total;
  }

  private validMoves(player: number): Array<{ r: number; c: number; flips: Array<[number, number]> }> {
    const out: Array<{ r: number; c: number; flips: Array<[number, number]> }> = [];
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        const flips = this.flipsForMove(r, c, player);
        if (flips.length > 0) out.push({ r, c, flips });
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

    this.cd = Math.max(0, this.cd - dt);
    if ((action.pointerClicked || action.primary) && action.pointer && this.cd <= 0) {
      const cell = 50;
      const ox = (W - this.size * cell) / 2;
      const oy = 56;
      const c = Math.floor((action.pointer.x * W - ox) / cell);
      const r = Math.floor((action.pointer.y * H - oy) / cell);
      if (r >= 0 && r < this.size && c >= 0 && c < this.size) {
        const flips = this.flipsForMove(r, c, 1);
        if (flips.length > 0) {
          this.board[r][c] = 1;
          for (const [fr, fc] of flips) this.board[fr][fc] = 1;
          this.score += 15 + flips.length * 18;
          this.cd = 0.14;

          const oppMoves = this.validMoves(2);
          if (oppMoves.length > 0) {
            const pick = oppMoves[this.rng.int(0, oppMoves.length - 1)];
            this.board[pick.r][pick.c] = 2;
            for (const [fr, fc] of pick.flips) this.board[fr][fc] = 2;
          }
          if (this.validMoves(1).length === 0 && this.validMoves(2).length === 0) {
            this.score += 100;
            this.initBoard();
          }
        }
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#0B1120');
    const cell = 50;
    const ox = (w - this.size * cell) / 2;
    const oy = 56;

    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        const x = ox + c * cell;
        const y = oy + r * cell;
        ctx.fillStyle = '#065F46';
        ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
        const v = this.board[r][c];
        if (v !== 0) {
          ctx.fillStyle = v === 1 ? '#F8FAFC' : '#0F172A';
          ctx.beginPath();
          ctx.arc(x + cell / 2, y + cell / 2, 16, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    drawCanvasHud(ctx, w, `SCORE ${this.score}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const cell = 50;
    const ox = (W - this.size * cell) / 2;
    const oy = 56;
    const moves = this.validMoves(1);
    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1000) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Disc flips score ${this.score}`,
      player: { x: 0.5, y: 0.5, vx: 0, vy: 0, radius: 0.03 },
      targets: moves.map((m) => {
        const corner = (m.r === 0 || m.r === 5) && (m.c === 0 || m.c === 5) ? 4 : 0;
        return {
          x: (ox + (m.c + 0.5) * cell) / W,
          y: (oy + (m.r + 0.5) * cell) / H,
          value: 1 + m.flips.length + corner,
          kind: 'reversi-move',
        };
      }),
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

class Blackjack21Runtime implements GameRuntime {
  private rng = new SeededRng(703);
  private playerHand: number[] = [];
  private dealerHand: number[] = [];
  private score = 0;
  private rounds = 0;
  private tick = 0;
  private timeLeft = 35;
  private done = false;
  private cd = 0;

  reset(seed = 703): void {
    this.rng = new SeededRng(seed);
    this.score = 0;
    this.rounds = 0;
    this.tick = 0;
    this.timeLeft = 35;
    this.done = false;
    this.cd = 0;
    this.deal();
  }

  private drawCard(): number {
    const r = this.rng.int(2, 13);
    return Math.min(10, r);
  }

  private sumHand(h: number[]): number {
    return h.reduce((a, b) => a + b, 0);
  }

  private deal(): void {
    this.playerHand = [this.drawCard(), this.drawCard()];
    this.dealerHand = [this.drawCard(), this.drawCard()];
  }

  private stand(): void {
    while (this.sumHand(this.dealerHand) < 17) {
      this.dealerHand.push(this.drawCard());
    }
    const p = this.sumHand(this.playerHand);
    const d = this.sumHand(this.dealerHand);
    this.rounds++;
    if (p <= 21 && (d > 21 || p > d)) this.score += 100;
    else if (p === d && p <= 21) this.score += 35;
    this.deal();
  }

  step(dt: number, action: AgentAction): void {
    if (this.done) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.done = true;
      return;
    }

    this.cd = Math.max(0, this.cd - dt);
    if (this.cd > 0) return;

    const clickHit = action.pointerClicked && action.pointer && action.pointer.x < 0.5;
    const clickStand = action.pointerClicked && action.pointer && action.pointer.x >= 0.5;

    if (action.dx < 0 || clickHit || (action.primary && !action.pointer)) {
      this.playerHand.push(this.drawCard());
      this.cd = 0.22;
      if (this.sumHand(this.playerHand) > 21) {
        this.rounds++;
        this.deal();
      }
    } else if (action.dx > 0 || action.secondary || clickStand) {
      this.stand();
      this.cd = 0.22;
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    drawArenaBackground(ctx, w, h, 32, '#064E3B');
    const drawCards = (cards: number[], y: number, label: string) => {
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${label}: ${this.sumHand(cards)}`, 140, y - 16);
      cards.forEach((c, idx) => {
        const x = 140 + idx * 54;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x, y, 44, 64);
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(c), x + 22, y + 36);
      });
    };

    drawCards(this.dealerHand, 86, 'Dealer');
    drawCards(this.playerHand, 206, 'Player');

    ctx.fillStyle = '#2563EB';
    ctx.fillRect(140, 314, 150, 42);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(340, 314, 150, 42);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HIT (Left)', 215, 338);
    ctx.fillText('STAND (Right)', 415, 338);

    drawCanvasHud(ctx, w, `SCORE ${this.score} · HANDS ${this.rounds}`, `TIME ${this.timeLeft.toFixed(1)}s`);
  }

  observe(): GameObservation {
    const total = this.sumHand(this.playerHand);
    const hitValue = total < 16 ? 2.5 : total === 16 ? 1.2 : 0.2;
    const standValue = total >= 17 ? 2.5 : total >= 15 ? 1.1 : 0.3;

    return {
      tick: this.tick,
      timeRemaining: this.timeLeft,
      score: this.score,
      normalizedScore: clamp((this.score / 1000) * 100, 0, 100),
      done: this.done,
      won: this.timeLeft <= 0,
      statusText: `Hand ${total} · Score ${this.score}`,
      player: { x: 0.5, y: 0.5, vx: 0, vy: 0, radius: 0.03 },
      targets: [
        { x: 215 / W, y: 335 / H, value: hitValue, kind: 'hit' },
        { x: 415 / W, y: 335 / H, value: standValue, kind: 'stand' },
      ],
      hazards: [],
      affordances: {
        moveX: true,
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

export const BOARD_GAMES: GameSpec[] = [
  {
    id: 'connect-four',
    number: 22,
    title: 'Connect Four',
    genre: 'Board & Card',
    summary: 'Drop discs into seven vertical columns to complete lines of four.',
    controlsHint: 'Click a column to drop disc',
    episodeSeconds: 35,
    createRuntime: () => new ConnectFourRuntime(),
  },
  {
    id: 'reversi-flip',
    number: 23,
    title: 'Reversi Flip',
    genre: 'Board & Card',
    summary: 'Outflank opponent discs on a 6x6 board to maximize flips and corners.',
    controlsHint: 'Click valid flanking cells',
    episodeSeconds: 35,
    createRuntime: () => new ReversiFlipRuntime(),
  },
  {
    id: 'blackjack-21',
    number: 24,
    title: 'Blackjack 21',
    genre: 'Board & Card',
    summary: 'Decide rapidly when to hit or stand across fast consecutive hands.',
    controlsHint: 'Left / Click HIT · Right / Click STAND',
    episodeSeconds: 35,
    createRuntime: () => new Blackjack21Runtime(),
  },
];
