import React, { useState } from 'react';
import { Play } from 'lucide-react';
import { GameBenchmarkResult, GameSpec, GenreId, SplitCohort } from '../types/arena';
import { GENRES, getGameCohort } from '../games/registry';
import { ResilientImage } from './ResilientImage';

interface GamesCatalogProps {
  games: GameSpec[];
  resultsByGameId: Record<string, GameBenchmarkResult>;
  activeGameId: string;
  onPlayGame: (gameId: string) => void;
}

export const GamesCatalog: React.FC<GamesCatalogProps> = ({
  games,
  resultsByGameId,
  activeGameId,
  onPlayGame,
}) => {
  const [selectedGenre, setSelectedGenre] = useState<'All' | GenreId>('All');
  const [selectedCohort, setSelectedCohort] = useState<'all' | 'practice' | 'public-16' | 'private'>('all');
  const [blindMode, setBlindMode] = useState(false);

  const filtered = games.filter((g) => {
    const genreMatch = selectedGenre === 'All' || g.genre === selectedGenre;
    const c: SplitCohort = getGameCohort(g.id);
    const cohortMatch =
      selectedCohort === 'all' ||
      (selectedCohort === 'practice' && c === 'practice') ||
      (selectedCohort === 'public-16' && (c === 'practice' || c === 'public')) ||
      (selectedCohort === 'private' && c === 'private');
    return genreMatch && cohortMatch;
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 text-balance">
            32 Benchmark Environments Across 10 Genres
          </h2>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-2xl">
            4 practice games are open for development, 12 additional games form the 16-game Public Leaderboard, and 16 hidden games form the Private Leaderboard.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setBlindMode((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
              blindMode
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {blindMode ? 'Blind Rules Active (28 Masked)' : 'Mask 28 Non-Practice Rules'}
          </button>
          <span className="text-sm font-mono text-slate-600 tabular-nums">
            {filtered.length} / 32
          </span>
        </div>
      </div>

      {/* Genre Showcase Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-5 items-stretch">
          <div className="sm:col-span-2 bg-slate-900 min-h-[160px]">
            <ResilientImage
              src="/src/assets/images/genre_action_trio_1796413010170.jpg"
              alt="Isometric diorama of racing, platformer, and shooter arenas"
              fallbackLabel="Continuous Reflex Track"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="sm:col-span-3 p-5 flex flex-col justify-center">
            <div className="text-xs font-medium text-slate-500">Continuous Reflex Track</div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">
              Platformer · Shooter · Racing · Rhythm · Physics
            </h3>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Real-time physics loops where hesitation costs survival. Tests velocity-lead interception, jump timing, and hazard repulsion.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-5 items-stretch">
          <div className="sm:col-span-2 bg-slate-100 min-h-[160px]">
            <ResilientImage
              src="/src/assets/images/genre_puzzle_strategy_1796413012457.jpg"
              alt="Minimalist hex strategy tiles and numbered puzzle blocks"
              fallbackLabel="Discrete & Spatial Track"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="sm:col-span-3 p-5 flex flex-col justify-center">
            <div className="text-xs font-medium text-slate-500">Discrete & Spatial Track</div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">
              Puzzle · Arcade · Strategy · Board & Card · Stealth
            </h3>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Evaluates candidate move utilities, territory expansion, and stealth navigation under strict single-frame compute budgets.
            </p>
          </div>
        </div>
      </div>

      {/* Cohort + Genre Filters */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'All 32 Games' },
              { id: 'practice', label: 'Practice Sample (4)' },
              { id: 'public-16', label: 'Public Leaderboard (16)' },
              { id: 'private', label: 'Private Leaderboard (16)' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedCohort(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCohort === item.id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedGenre('All')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedGenre === 'All'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
            }`}
          >
            All Genres
          </button>
          {GENRES.map((genre) => (
            <button
              key={genre}
              type="button"
              onClick={() => setSelectedGenre(genre)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedGenre === genre
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
              }`}
            >
              {genre}
            </button>
          ))}
        </div>
      </div>

      {/* 32 Games Grid (Zero-Pill Metadata) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {filtered.map((g) => {
          const res = resultsByGameId[g.id];
          const isActive = g.id === activeGameId;
          const cohort = getGameCohort(g.id);
          const cohortText =
            cohort === 'practice' ? 'Practice' : cohort === 'public' ? 'Public' : 'Private';
          const masked = blindMode && cohort !== 'practice';

          return (
            <article
              key={g.id}
              className={`bg-white border rounded-xl p-4 flex flex-col justify-between gap-4 transition-colors ${
                isActive ? 'border-blue-600' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono tabular-nums">
                    {String(g.number).padStart(2, '0')} · {masked ? 'Unseen' : g.genre} · {cohortText}
                  </span>
                  {res && (
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {res.unitScore.toFixed(3)}
                    </span>
                  )}
                </div>
                <h3 className="mt-1.5 text-base font-bold text-slate-900">
                  {masked ? `Hidden Game #${String(g.number).padStart(2, '0')}` : g.title}
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed line-clamp-2">
                  {masked
                    ? 'Rules and physics stay hidden until evaluation; agent receives brief + screen frames.'
                    : g.summary}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 truncate">
                  {masked ? 'Brief provided at runtime' : g.controlsHint}
                </span>
                <button
                  type="button"
                  onClick={() => onPlayGame(g.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>Launch</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
