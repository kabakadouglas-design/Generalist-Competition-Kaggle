export type GenreId =
  | 'Platformer'
  | 'Shooter'
  | 'Racing'
  | 'Puzzle'
  | 'Arcade'
  | 'Strategy'
  | 'Board & Card'
  | 'Rhythm'
  | 'Physics'
  | 'Stealth & Maze';

export type SplitCohort = 'practice' | 'public' | 'private';

export type PerceptionMode = 'screen-pixels' | 'structured';

export interface ObservationEntity {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  value: number;
  kind?: string;
}

export interface ObservationHazard {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  radius: number;
}

export interface ObservationAffordances {
  moveX: boolean;
  moveY: boolean;
  jump: boolean;
  fire: boolean;
  timing: boolean;
  discrete: boolean;
  pointerAim: boolean;
}

export interface GameObservation {
  tick: number;
  timeRemaining: number;
  score: number;
  normalizedScore: number; // 0 to 100 internal progress
  done: boolean;
  won?: boolean;
  statusText: string;
  player: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    radius: number;
  };
  targets: ObservationEntity[];
  hazards: ObservationHazard[];
  affordances: ObservationAffordances;
}

export interface ScreenFrameInput {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  brief: string;
  tick: number;
  timeRemaining: number;
  score: number;
}

export interface AgentAction {
  dx: -1 | 0 | 1;
  dy: -1 | 0 | 1;
  primary: boolean;
  secondary: boolean;
  pointer?: { x: number; y: number };
  pointerClicked?: boolean;
}

export interface GameRuntime {
  reset(seed?: number): void;
  step(dt: number, action: AgentAction): void;
  render(ctx: CanvasRenderingContext2D, width: number, height: number): void;
  observe(): GameObservation;
}

export interface GameSpec {
  id: string;
  number: number;
  title: string;
  genre: GenreId;
  summary: string;
  controlsHint: string;
  episodeSeconds: number;
  createRuntime: () => GameRuntime;
}

export type AgentPresetId =
  | 'generalist'
  | 'vlm-async'
  | 'cautious'
  | 'custom';

export interface AgentConfig {
  presetId: AgentPresetId;
  name: string;
  aggression: number; // 0..1
  caution: number; // 0..1
  predictionHorizon: number; // 0..1.2 sec
  cadence: number; // 1..20 actions/sec for discrete games
  planningDepth: number; // 0..3 rollout lookahead steps
  adaptiveLearningRate: number; // 0..1 online in-episode adaptation rate
  perceptionMode: PerceptionMode;
  customCode: string;
}

export interface AgentDecisionTrace {
  action: AgentAction;
  latencyMs: number;
  plannerLatencyMs: number;
  focusTarget: { x: number; y: number } | null;
  plannedPath: Array<{ x: number; y: number }>;
  repulsionVector: { x: number; y: number };
  attractionVector: { x: number; y: number };
  effectiveWeights: {
    aggression: number;
    caution: number;
    horizon: number;
    driftCompX: number;
    driftCompY: number;
  };
  adaptationNote: string;
  detectedTargetsCount: number;
  detectedHazardsCount: number;
}

export interface GameBenchmarkResult {
  gameId: string;
  number: number;
  title: string;
  genre: GenreId;
  cohort: SplitCohort;
  rawScore: number;
  unitScore: number; // 0.000 to 1.000 capped at human baseline (1.0)
  avgDecisionMs: number;
  ticks: number;
  won: boolean;
}

export interface CompetitionEntry {
  id: string;
  agentName: string;
  author: string;
  policyFamily: string;
  publicMean: number; // average over 16 games (4 practice + 12 public)
  privateMean: number; // average over 16 hidden games
  genresAbove70: number;
  avgLatencyMs: number;
  isUserSubmission?: boolean;
  genreBreakdown: Record<GenreId, number>;
}
