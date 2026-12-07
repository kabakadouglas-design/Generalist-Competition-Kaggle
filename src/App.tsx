import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { ALL_GAMES, GENRES } from './games/registry';
import { AGENT_PRESETS } from './agent/UnifiedOfflineAgent';
import { downloadKaggleNotebookIpynb } from './agent/kaggleAgentTemplate';
import {
  computeGenreBreakdown,
  computeSplitMeans,
  INITIAL_LEADERBOARD,
  runSuiteBenchmark,
} from './agent/benchmarkRunner';
import {
  AgentConfig,
  AgentPresetId,
  CompetitionEntry,
  GameBenchmarkResult,
} from './types/arena';
import { NavTab, TopBar } from './components/TopBar';
import { ArenaStage } from './components/ArenaStage';
import { GamesCatalog } from './components/GamesCatalog';
import { DataRulesView } from './components/DataRulesView';
import { AgentLab } from './components/AgentLab';
import { StandingsView } from './components/StandingsView';
import { ResilientImage } from './components/ResilientImage';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('arena');
  const [activeGameId, setActiveGameId] = useState<string>(ALL_GAMES[0].id);
  const [agentConfig, setAgentConfig] = useState<AgentConfig>(AGENT_PRESETS.generalist);
  const [results, setResults] = useState<GameBenchmarkResult[]>([]);
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [benchmarkProgress, setBenchmarkProgress] = useState(0);
  const [adaptiveShiftMode, setAdaptiveShiftMode] = useState(false);
  const [leaderboard, setLeaderboard] = useState<CompetitionEntry[]>(INITIAL_LEADERBOARD);
  const [evaluatedSignature, setEvaluatedSignature] = useState<string>('');

  const arenaSectionRef = useRef<HTMLDivElement | null>(null);

  const currentSignature = useMemo(
    () =>
      JSON.stringify({
        presetId: agentConfig.presetId,
        name: agentConfig.name,
        perceptionMode: agentConfig.perceptionMode,
        aggression: agentConfig.aggression,
        caution: agentConfig.caution,
        predictionHorizon: agentConfig.predictionHorizon,
        cadence: agentConfig.cadence,
        planningDepth: agentConfig.planningDepth,
        adaptiveLearningRate: agentConfig.adaptiveLearningRate,
        customCode: agentConfig.presetId === 'custom' ? agentConfig.customCode : '',
        adaptiveShiftMode,
      }),
    [agentConfig, adaptiveShiftMode]
  );

  const activeGame = useMemo(
    () => ALL_GAMES.find((g) => g.id === activeGameId) ?? ALL_GAMES[0],
    [activeGameId]
  );

  const resultsByGameId = useMemo(() => {
    const map: Record<string, GameBenchmarkResult> = {};
    for (const r of results) map[r.gameId] = r;
    return map;
  }, [results]);

  const handleRunBenchmark = useCallback(
    async (jumpToStandings = false, overrideShift?: boolean) => {
      if (isBenchmarking) return;
      const useShift = overrideShift !== undefined ? overrideShift : adaptiveShiftMode;
      setIsBenchmarking(true);
      setBenchmarkProgress(0);
      if (jumpToStandings) setActiveTab('standings');

      const nextResults = await runSuiteBenchmark(
        ALL_GAMES,
        agentConfig,
        (completed) => {
          setBenchmarkProgress(completed);
        },
        useShift
      );
      setResults(nextResults);
      setEvaluatedSignature(
        JSON.stringify({
          presetId: agentConfig.presetId,
          name: agentConfig.name,
          perceptionMode: agentConfig.perceptionMode,
          aggression: agentConfig.aggression,
          caution: agentConfig.caution,
          predictionHorizon: agentConfig.predictionHorizon,
          cadence: agentConfig.cadence,
          planningDepth: agentConfig.planningDepth,
          adaptiveLearningRate: agentConfig.adaptiveLearningRate,
          customCode: agentConfig.presetId === 'custom' ? agentConfig.customCode : '',
          adaptiveShiftMode: useShift,
        })
      );
      setIsBenchmarking(false);
    },
    [adaptiveShiftMode, agentConfig, isBenchmarking]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsBenchmarking(true);
      const initial = await runSuiteBenchmark(
        ALL_GAMES,
        AGENT_PRESETS.generalist,
        (completed) => {
          if (!cancelled) setBenchmarkProgress(completed);
        }
      );
      if (!cancelled) {
        setResults(initial);
        const initCfg = AGENT_PRESETS.generalist;
        setEvaluatedSignature(
          JSON.stringify({
            presetId: initCfg.presetId,
            name: initCfg.name,
            perceptionMode: initCfg.perceptionMode,
            aggression: initCfg.aggression,
            caution: initCfg.caution,
            predictionHorizon: initCfg.predictionHorizon,
            cadence: initCfg.cadence,
            planningDepth: initCfg.planningDepth,
            adaptiveLearningRate: initCfg.adaptiveLearningRate,
            customCode: '',
            adaptiveShiftMode: false,
          })
        );
        setIsBenchmarking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handlePlayGame = (gameId: string) => {
    setActiveGameId(gameId);
    setActiveTab('arena');
    requestAnimationFrame(() => {
      arenaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleLoadStarter = (presetId: AgentPresetId) => {
    setAgentConfig(AGENT_PRESETS[presetId]);
    setActiveTab('lab');
  };

  const handleSubmitToLeaderboard = () => {
    if (results.length < 32) return;
    const split = computeSplitMeans(results);
    const avgLatencyMs =
      Math.round((results.reduce((a, r) => a + r.avgDecisionMs, 0) / results.length) * 1000) /
      1000;
    const breakdown = computeGenreBreakdown(results);
    const genresAbove70 = GENRES.filter((g) => (breakdown[g] ?? 0) >= 0.7).length;

    const submission: CompetitionEntry = {
      id: `user-${Date.now()}`,
      agentName: agentConfig.name || 'Unnamed Offline Agent',
      author: 'Kabaka Douglas',
      policyFamily:
        agentConfig.presetId === 'custom'
          ? 'Custom JS Policy'
          : AGENT_PRESETS[agentConfig.presetId].name,
      publicMean: split.publicMean,
      privateMean: split.privateMean,
      genresAbove70,
      avgLatencyMs,
      isUserSubmission: true,
      genreBreakdown: breakdown,
    };

    setLeaderboard((prev) => [submission, ...prev]);
  };

  const splitMeans = useMemo(() => computeSplitMeans(results), [results]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F6F8] text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isBenchmarking={isBenchmarking}
        benchmarkProgress={benchmarkProgress}
        totalGames={ALL_GAMES.length}
        onRunBenchmark={() => handleRunBenchmark(true)}
      />

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {activeTab === 'arena' && (
          <>
            {/* Editorial 2-Column Hero Split */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="text-xs font-medium text-slate-500">
                    Real-Time Browser Game Agent Competition · 4 Practice · 28 Hidden
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 leading-[1.12] text-balance">
                    One offline agent across 32 browser games and 10 genres.
                  </h1>
                  <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                    Games keep running without pausing (20 FPS / 200 ms GGA decision cadence). Observe raw viewport frames and short briefs, balance fast reflex control with rolling planning, and adapt to ongoing changes.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      arenaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }
                    className="px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Watch Live Arena
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('data')}
                    className="px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Read Data & Rules
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadKaggleNotebookIpynb(agentConfig)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download gga-submission.ipynb</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 min-h-[240px] lg:min-h-[320px] bg-slate-900">
                <ResilientImage
                  src="/src/assets/images/arena_hero_showcase_1796413009267.jpg"
                  alt="Isometric competition stage showing racing circuits, platformers, puzzles, and starfighter games"
                  fallbackLabel="32-Game Generalist Arena"
                  className="w-full h-full object-cover"
                />
              </div>
            </section>

            {/* Full-Width 4-Column Summary Strip */}
            <section
              aria-label="Competition parameters"
              className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200"
            >
              <div className="px-5 py-4">
                <div className="text-xs text-slate-500">Benchmark Split</div>
                <div className="mt-1 font-mono text-lg sm:text-xl font-bold text-slate-900 tabular-nums">
                  4 Practice · 28 Eval
                </div>
              </div>
              <div className="px-5 py-4">
                <div className="text-xs text-slate-500">Leaderboard Splits</div>
                <div className="mt-1 font-mono text-lg sm:text-xl font-bold text-slate-900 tabular-nums">
                  16 Public · 16 Private
                </div>
              </div>
              <div className="px-5 py-4">
                <div className="text-xs text-slate-500">Scoring Scale</div>
                <div className="mt-1 font-mono text-lg sm:text-xl font-bold text-slate-900 tabular-nums">
                  0.000 – 1.000
                </div>
              </div>
              <div className="px-5 py-4">
                <div className="text-xs text-slate-500">Active Public / Private</div>
                <div className="mt-1 font-mono text-lg sm:text-xl font-bold text-blue-600 tabular-nums">
                  {results.length === 32
                    ? `${splitMeans.publicMean.toFixed(3)} / ${splitMeans.privateMean.toFixed(3)}`
                    : 'Evaluating...'}
                </div>
              </div>
            </section>

            <div ref={arenaSectionRef} className="scroll-mt-20">
              <ArenaStage
                game={activeGame}
                allGames={ALL_GAMES}
                onSelectGame={setActiveGameId}
                agentConfig={agentConfig}
                onUpdateAgentConfig={setAgentConfig}
                onOpenLab={() => setActiveTab('lab')}
              />
            </div>
          </>
        )}

        {activeTab === 'games' && (
          <GamesCatalog
            games={ALL_GAMES}
            resultsByGameId={resultsByGameId}
            activeGameId={activeGameId}
            onPlayGame={handlePlayGame}
          />
        )}

        {activeTab === 'data' && (
          <DataRulesView
            agentConfig={agentConfig}
            onPlayGame={handlePlayGame}
            onLoadStarter={handleLoadStarter}
          />
        )}

        {activeTab === 'lab' && (
          <AgentLab
            config={agentConfig}
            onUpdateConfig={setAgentConfig}
            activeGame={activeGame}
            allGames={ALL_GAMES}
            onSelectGame={setActiveGameId}
            onRunFullBenchmark={() => handleRunBenchmark(true)}
            isBenchmarking={isBenchmarking}
          />
        )}

        {activeTab === 'standings' && (
          <StandingsView
            results={results}
            isBenchmarking={isBenchmarking}
            isResultsStale={evaluatedSignature !== '' && currentSignature !== evaluatedSignature}
            benchmarkProgress={benchmarkProgress}
            adaptiveShiftMode={adaptiveShiftMode}
            onToggleAdaptiveShift={(enabled) => {
              setAdaptiveShiftMode(enabled);
              handleRunBenchmark(false, enabled);
            }}
            agentConfig={agentConfig}
            leaderboard={leaderboard}
            onSubmitToLeaderboard={handleSubmitToLeaderboard}
            onRunBenchmark={() => handleRunBenchmark(false)}
            onPlayGame={handlePlayGame}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>PolyPlay 32 · Single-Agent Generalist Competition Suite</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveTab('data')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Data & Rules
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('games')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Browse All 32 Games
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('lab')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Agent Lab
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('standings')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Standings
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
