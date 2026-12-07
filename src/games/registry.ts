import { GameSpec, GenreId, SplitCohort } from '../types/arena';
import { PLATFORMER_GAMES } from './platformerGames';
import { SHOOTER_GAMES } from './shooterGames';
import { RACING_GAMES } from './racingGames';
import { PUZZLE_GAMES } from './puzzleGames';
import { ARCADE_GAMES } from './arcadeGames';
import { STRATEGY_GAMES } from './strategyGames';
import { BOARD_GAMES } from './boardGames';
import { RHYTHM_GAMES } from './rhythmGames';
import { PHYSICS_GAMES } from './physicsGames';
import { STEALTH_GAMES } from './stealthGames';

export const GENRES: GenreId[] = [
  'Platformer',
  'Shooter',
  'Racing',
  'Puzzle',
  'Arcade',
  'Strategy',
  'Board & Card',
  'Rhythm',
  'Physics',
  'Stealth & Maze',
];

export const ALL_GAMES: GameSpec[] = [
  ...PLATFORMER_GAMES,
  ...SHOOTER_GAMES,
  ...RACING_GAMES,
  ...PUZZLE_GAMES,
  ...ARCADE_GAMES,
  ...STRATEGY_GAMES,
  ...BOARD_GAMES,
  ...RHYTHM_GAMES,
  ...PHYSICS_GAMES,
  ...STEALTH_GAMES,
].sort((a, b) => a.number - b.number);

export const PRACTICE_GAME_IDS = new Set<string>([
  'sky-hopper',
  'orbital-bastion',
  'apex-drift',
  'slide-2048',
]);

export const PUBLIC_EVAL_GAME_IDS = new Set<string>([
  'vault-runner',
  'trench-line',
  'highway-slalom',
  'gem-cascade',
  'brick-breaker',
  'serpent-grid',
  'hex-capture',
  'tower-guard',
  'connect-four',
  'pulse-lanes',
  'penalty-striker',
  'shadow-maze',
]);

export function getGameCohort(gameId: string): SplitCohort {
  if (PRACTICE_GAME_IDS.has(gameId)) return 'practice';
  if (PUBLIC_EVAL_GAME_IDS.has(gameId)) return 'public';
  return 'private';
}
