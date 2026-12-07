import React, { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  AgentConfig,
  CompetitionEntry,
  GameBenchmarkResult,
  GenreId,
} from '../types/arena';
import { GENRES } from '../games/registry';
import { computeGenreBreakdown, computeSplitMeans } from '../agent/benchmarkRunner';
import {
  downloadKaggleAgentPy,
  downloadKaggleNotebookIpynb,
} from '../agent/kaggleAgentTemplate';

interface StandingsViewProps {
  results: GameBenchmarkResult[];
  isBenchmarking: boolean;
  isResultsStale: boolean;
  benchmarkProgress: number;
  adaptiveShiftMode: boolean;
  onToggleAdaptiveShift: (enabled: boolean) => void;
  agentConfig: AgentConfig;
  leaderboard: CompetitionEntry[];
  onSubmitToLeaderboard: () => void;
  onRunBenchmark: () => void;
  onPlayGame: (gameId: string) => void;
}

export const StandingsView: React.FC<StandingsViewProps> = ({
  results,
  isBenchmarking,
  isResultsStale,
  benchmarkProgress,
  adaptiveShiftMode,
  onToggleAdaptiveShift,
  agentConfig,
  leaderboard,
  onSubmitToLeaderboard,
  onRunBenchmark,
  onPlayGame,
}) => {
  const [genreFilter, setGenreFilter] = useState<'All' | GenreId>('All');
  const [cohortFilter, setCohortFilter] = useState<'all' | 'public-16' | 'private'>('all');
  const [submittedFlag, setSubmittedFlag] = useState(false);
  const [hidePrivate, setHidePrivate] = useState(false);

  useEffect(() => {
    setSubmittedFlag(false);
  }, [results]);

  const genreBreakdown = useMemo(() => computeGenreBreakdown(results), [results]);
  const splitMeans = useMemo(() => computeSplitMeans(results), [results]);

  const avgLatency = useMemo(() => {
    if (results.length === 0) return 0;
    return results.reduce((acc, r) => acc + r.avgDecisionMs, 0) / results.length;
  }, [results]);

  const genresCleared70 = useMemo(
    () => GENRES.filter((g) => (genreBreakdown[g] ?? 0) >= 0.7).length,
    [genreBreakdown]
  );

  const filteredResults = useMemo(
    () =>
      results.filter((r) => {
        const gOk = genreFilter === 'All' || r.genre === genreFilter;
        const cOk =
          cohortFilter === 'all' ||
          (cohortFilter === 'public-16' && (r.cohort === 'practice' || r.cohort === 'public')) ||
          (cohortFilter === 'private' && r.cohort === 'private');
        return gOk && cOk;
      }),
    [results, genreFilter, cohortFilter]
  );

  // Final ranking decided by Private Leaderboard (16 hidden games)
  const sortedLeaderboard = useMemo(
    () => [...leaderboard].sort((a, b) => b.privateMean - a.privateMean),
    [leaderboard]
  );

  const handleExportSubmission = () => {
    const payload = {
      agent: {
        name: agentConfig.name,
        presetId: agentConfig.presetId,
        perceptionMode: agentConfig.perceptionMode,
        aggression: agentConfig.aggression,
        caution: agentConfig.caution,
        predictionHorizon: agentConfig.predictionHorizon,
        cadence: agentConfig.cadence,
        planningDepth: agentConfig.planningDepth,
        adaptiveLearningRate: agentConfig.adaptiveLearningRate,
        customCode: agentConfig.presetId === 'custom' ? agentConfig.customCode : undefined,
      },
      evaluation: {
        adaptiveShiftMode,
        publicMean: splitMeans.publicMean,
        privateMean: splitMeans.privateMean,
        practiceMean: splitMeans.practiceMean,
        genreBreakdown,
        results,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `polyplay32-submission-${agentConfig.presetId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportKaggleAgent = () => {
    downloadKaggleAgentPy(agentConfig);
  };

  const handleExportKaggleNotebook = () => {
    downloadKaggleNotebookIpynb(agentConfig);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 text-balance">
            Public & Private Standings (0.000 – 1.000 Scale)
          </h2>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-2xl">
            Every submission plays all 32 games. Public standings average 16 games (including the 4 practice games); Private standings average the other 16 to decide final rank.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => onToggleAdaptiveShift(false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                !adaptiveShiftMode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Standard Suite
            </button>
            <button
              type="button"
              onClick={() => onToggleAdaptiveShift(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                adaptiveShiftMode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dynamic Shift Suite
            </button>
          </div>
          <button
            type="button"
            onClick={() => setHidePrivate((v) => !v)}
            className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border whitespace-nowrap cursor-pointer ${
              hidePrivate
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {hidePrivate ? 'Kaggle Public-Only' : 'Hide Private 16'}
          </button>
          <button
            type="button"
            onClick={handleExportKaggleAgent}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export agent.py</span>
          </button>
          <button
            type="button"
            onClick={handleExportKaggleNotebook}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .ipynb</span>
          </button>
          <button
            type="button"
            disabled={isBenchmarking || results.length < 32}
            onClick={handleExportSubmission}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            disabled={isBenchmarking || results.length < 32 || submittedFlag || isResultsStale}
            onClick={() => {
              onSubmitToLeaderboard();
              setSubmittedFlag(true);
            }}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {isResultsStale ? 'Re-Evaluate to Submit' : submittedFlag ? 'Submitted' : 'Submit Run'}
          </button>
          <button
            type="button"
            disabled={isBenchmarking}
            onClick={() => {
              setSubmittedFlag(false);
              onRunBenchmark();
            }}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {isBenchmarking ? `Evaluating ${benchmarkProgress}/32` : 'Re-Evaluate All 32'}
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">Public Mean (16 Games)</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {splitMeans.publicMean.toFixed(3)}
            <span className="text-xs font-normal text-slate-400"> / 1.000</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Practice 4 mean: {splitMeans.practiceMean.toFixed(3)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Private Mean (16 Games)</div>
          <div className="mt-1 font-mono text-2xl font-bold text-blue-600 tabular-nums">
            {hidePrivate ? 'Hidden' : splitMeans.privateMean.toFixed(3)}
            {!hidePrivate && <span className="text-xs font-normal text-slate-400"> / 1.000</span>}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {hidePrivate ? 'Revealed at final ranking' : 'Final ranking metric'}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Genres Scoring 0.70+</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {genresCleared70}
            <span className="text-sm font-normal text-slate-400"> / 10</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {agentConfig.perceptionMode === 'screen-pixels' ? 'Raw Screen 64×40' : 'Entity State'}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Mean Decision Compute</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {avgLatency.toFixed(3)} ms
          </div>
          <div className="mt-0.5 text-xs text-slate-500">{agentConfig.name}</div>
        </div>
      </div>

      {/* 10-Genre Breakdown + Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900">10-Genre Proficiency (0–1 Scale)</h3>
          <div className="space-y-3">
            {GENRES.map((genre) => {
              const score = genreBreakdown[genre] ?? 0;
              const tierLabel = score >= 0.75 ? 'Strong' : score >= 0.5 ? 'Nominal' : 'Developing';
              return (
                <div key={genre} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{genre}</span>
                    <span className="font-mono text-slate-700 tabular-nums">
                      {score.toFixed(3)} · {tierLabel}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        score >= 0.75
                          ? 'bg-emerald-600'
                          : score >= 0.5
                          ? 'bg-blue-600'
                          : 'bg-amber-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(2, score * 100))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-base font-bold text-slate-900">Competition Leaderboard</h3>
            <span className="text-xs text-slate-500">Ranked by Private 16 Mean</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/60">
                  <th className="py-2.5 px-4 font-medium">Rank</th>
                  <th className="py-2.5 px-4 font-medium">Agent</th>
                  <th className="py-2.5 px-4 font-medium text-right">Public (16)</th>
                  <th className="py-2.5 px-4 font-medium text-right">Private (16)</th>
                  <th className="py-2.5 px-4 font-medium text-right">Genres 0.70+</th>
                  <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {sortedLeaderboard.map((entry, idx) => (
                  <tr
                    key={entry.id}
                    className={entry.isUserSubmission ? 'bg-blue-50/50' : 'hover:bg-slate-50'}
                  >
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                      #{idx + 1}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{entry.agentName}</div>
                      <div className="text-xs text-slate-500">
                        {entry.author} · {entry.policyFamily}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 text-right tabular-nums">
                      {entry.publicMean.toFixed(3)}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 text-right tabular-nums">
                      {hidePrivate ? '—' : entry.privateMean.toFixed(3)}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 text-right tabular-nums">
                      {entry.genresAbove70}/10
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 text-right tabular-nums">
                      {entry.avgLatencyMs.toFixed(3)} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Detailed 32-Game Results Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900">
            Per-Game Evaluation Matrix ({filteredResults.length} Games)
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter results by split cohort"
              value={cohortFilter}
              onChange={(e) => setCohortFilter(e.target.value as 'all' | 'public-16' | 'private')}
              className="text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 cursor-pointer"
            >
              <option value="all">All 32 Games</option>
              <option value="public-16">Public Leaderboard (16)</option>
              <option value="private">Private Leaderboard (16)</option>
            </select>
            <select
              aria-label="Filter results by genre"
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value as 'All' | GenreId)}
              className="text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 cursor-pointer"
            >
              <option value="All">All 10 Genres</option>
              {GENRES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/60">
                <th className="py-2.5 px-4 font-medium">#</th>
                <th className="py-2.5 px-4 font-medium">Game</th>
                <th className="py-2.5 px-4 font-medium">Genre</th>
                <th className="py-2.5 px-4 font-medium">Split</th>
                <th className="py-2.5 px-4 font-medium text-right">Raw Score</th>
                <th className="py-2.5 px-4 font-medium text-right">Score (0–1)</th>
                <th className="py-2.5 px-4 font-medium text-right">Compute / Tick</th>
                <th className="py-2.5 px-4 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredResults.map((row) => {
                const isPrivateMasked = hidePrivate && row.cohort === 'private';
                return (
                  <tr key={row.gameId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                      {String(row.number).padStart(2, '0')}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {isPrivateMasked ? `Hidden Game #${String(row.number).padStart(2, '0')}` : row.title}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {isPrivateMasked ? 'Hidden' : row.genre}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 capitalize">{row.cohort}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 text-right tabular-nums">
                      {isPrivateMasked ? '—' : row.rawScore}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 text-right tabular-nums">
                      {isPrivateMasked ? 'Hidden' : row.unitScore.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 text-right tabular-nums">
                      {row.avgDecisionMs.toFixed(3)} ms
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onPlayGame(row.gameId)}
                        className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        Watch in Arena
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
