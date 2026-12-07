import { AgentDecisionTrace, GameObservation } from '../types/arena';

export class SeededRng {
  private state: number;

  constructor(seed = 1337) {
    this.state = seed >>> 0 || 1;
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 0.99999));
  }
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function drawArenaBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  gridSize = 32,
  bg = '#0B1120'
): void {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = gridSize; x < w; x += gridSize) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = gridSize; y < h; y += gridSize) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
}

export function drawCanvasHud(
  ctx: CanvasRenderingContext2D,
  w: number,
  leftLabel: string,
  rightLabel: string
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(0, 0, w, 28);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.beginPath();
  ctx.moveTo(0, 28);
  ctx.lineTo(w, 28);
  ctx.stroke();

  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillStyle = '#E2E8F0';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(leftLabel, 12, 14);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#93C5FD';
  ctx.fillText(rightLabel, w - 12, 14);
  ctx.restore();
}

export function drawAgentOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  obs: GameObservation,
  trace: AgentDecisionTrace
): void {
  ctx.save();
  const px = obs.player.x * w;
  const py = obs.player.y * h;

  // Repulsion rings around hazards
  for (const haz of obs.hazards.slice(0, 12)) {
    const hx = haz.x * w;
    const hy = haz.y * h;
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(hx, hy, Math.max(10, haz.radius * w + 8), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // System 2 lookahead planned trajectory
  if (trace.plannedPath && trace.plannedPath.length > 1) {
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.72)';
    ctx.lineWidth = 1.75;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(trace.plannedPath[0].x * w, trace.plannedPath[0].y * h);
    for (let i = 1; i < trace.plannedPath.length; i++) {
      ctx.lineTo(trace.plannedPath[i].x * w, trace.plannedPath[i].y * h);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Target lock line
  if (trace.focusTarget) {
    const tx = trace.focusTarget.x * w;
    const ty = trace.focusTarget.y * h;
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.strokeStyle = '#60A5FA';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(tx, ty, 10, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Action vector arrow
  const vx = trace.action.dx * 28;
  const vy = trace.action.dy * 28;
  if (vx !== 0 || vy !== 0) {
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + vx, py + vy);
    ctx.stroke();
  }

  if (trace.action.primary) {
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, 16, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}
