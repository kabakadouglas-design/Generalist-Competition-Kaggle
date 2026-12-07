import React, { useEffect, useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import {
  AgentConfig,
  AgentPresetId,
  GameBenchmarkResult,
  GameSpec,
} from '../types/arena';
import {
  AGENT_PRESETS,
  DEFAULT_CUSTOM_CODE,
  UnifiedOfflineAgent,
} from '../agent/UnifiedOfflineAgent';
import { evaluateSingleGame } from '../agent/benchmarkRunner';
import { ResilientImage } from './ResilientImage';

interface AgentLabProps {
  config: AgentConfig;
  onUpdateConfig: (next: AgentConfig) => void;
  activeGame: GameSpec;
  allGames: GameSpec[];
  onSelectGame: (gameId: string) => void;
  onRunFullBenchmark: () => void;
  isBenchmarking: boolean;
}

export const AgentLab: React.FC<AgentLabProps> = ({
  config,
  onUpdateConfig,
  activeGame,
  allGames,
  onSelectGame,
  onRunFullBenchmark,
  isBenchmarking,
}) => {
  const [draftCode, setDraftCode] = useState(config.customCode);
  const [compileMessage, setCompileMessage] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<GameBenchmarkResult | null>(null);

  useEffect(() => {
    setDraftCode(config.customCode);
  }, [config.customCode]);

  const handleSelectPreset = (presetId: AgentPresetId) => {
    const preset = AGENT_PRESETS[presetId];
    const next: AgentConfig = {
      ...preset,
      customCode: presetId === 'custom' ? draftCode : preset.customCode,
    };
    onUpdateConfig(next);
    setCompileMessage(null);
  };

  const handleApplyCode = () => {
    const next: AgentConfig = {
      ...config,
      presetId: 'custom',
      name: config.presetId === 'custom' ? config.name : 'Custom JS Policy',
      customCode: draftCode,
    };
    const tester = new UnifiedOfflineAgent(next);
    const err = tester.getCompileError();
    if (err) {
      setCompileMessage(`Compile error: ${err}`);
      return;
    }
    setCompileMessage('Compiled cleanly and active across all 32 games.');
    onUpdateConfig(next);
  };

  const handleTestSingle = () => {
    const effectiveConfig: AgentConfig =
      config.presetId === 'custom' ? { ...config, customCode: draftCode } : config;
    const agent = new UnifiedOfflineAgent(effectiveConfig);
    const err = agent.getCompileError();
    if (err) {
      setCompileMessage(`Compile error: ${err}`);
      return;
    }
    const usePixels = effectiveConfig.perceptionMode === 'screen-pixels';
    const res = evaluateSingleGame(activeGame, agent, 1337, false, usePixels);
    setTestResult(res);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 text-balance">
            Offline Agent Architecture & Policy Lab
          </h2>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-2xl">
            Configure one generalist offline policy across all 32 games with zero network calls or turn-based pausing (200 ms Kaggle GGA decision cadence).
          </p>
        </div>
        <button
          type="button"
          disabled={isBenchmarking}
          onClick={onRunFullBenchmark}
          className="px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isBenchmarking ? 'Running 32-Game Suite...' : 'Run Full 32-Game Evaluation'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Preset & Kinematic Weights */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="h-44 bg-slate-900 relative overflow-hidden">
            <ResilientImage
              src="/src/assets/images/agent_policy_core_1796413010429.jpg"
              alt="Geometric sensor prism projecting trajectory rays over a coordinate grid"
              fallbackLabel="Unified Offline Policy Core"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Submission Name
              </label>
              <input
                type="text"
                value={config.name}
                onChange={(e) => onUpdateConfig({ ...config, name: e.target.value })}
                maxLength={40}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
              />
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">Starter & Policy Architectures</div>
              <div className="grid grid-cols-2 gap-2">
                {(['generalist', 'vlm-async', 'cautious', 'custom'] as AgentPresetId[]).map(
                  (id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectPreset(id)}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer whitespace-nowrap truncate ${
                        config.presetId === id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {AGENT_PRESETS[id].name}
                    </button>
                  )
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">Perception Input</div>
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ ...config, perceptionMode: 'screen-pixels' })}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    config.perceptionMode === 'screen-pixels'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Raw Screen 64×40 + Brief
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ ...config, perceptionMode: 'structured' })}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    config.perceptionMode === 'structured'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Entity State
                </button>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-4">
              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-700">
                  <span className="font-medium">Target Aggression</span>
                  <span className="font-mono tabular-nums">{config.aggression.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={config.aggression}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, aggression: parseFloat(e.target.value) })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-700">
                  <span className="font-medium">Hazard Repulsion (Caution)</span>
                  <span className="font-mono tabular-nums">{config.caution.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={config.caution}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, caution: parseFloat(e.target.value) })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-700">
                  <span className="font-medium">Velocity Lead Horizon (s)</span>
                  <span className="font-mono tabular-nums">
                    {config.predictionHorizon.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.predictionHorizon}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      predictionHorizon: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-700">
                  <span className="font-medium">Discrete Action Cadence (Hz)</span>
                  <span className="font-mono tabular-nums">{config.cadence} Hz</span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={20}
                  step={1}
                  value={config.cadence}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, cadence: parseInt(e.target.value, 10) })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-700">
                  <span className="font-medium">Lookahead Planning Depth</span>
                  <span className="font-mono tabular-nums">{config.planningDepth} steps</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={1}
                  value={config.planningDepth}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, planningDepth: parseInt(e.target.value, 10) })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-slate-700">
                  <span className="font-medium">Online Adaptation Rate</span>
                  <span className="font-mono tabular-nums">
                    {config.adaptiveLearningRate.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.adaptiveLearningRate}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      adaptiveLearningRate: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Right Column: Live Custom Policy Editor & Instant Single-Game Testbench */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Unified Policy Function
                </h3>
                <p className="text-xs text-slate-500">
                  Receives normalized observation frame and returns real-time action vector.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraftCode(DEFAULT_CUSTOM_CODE);
                    setCompileMessage('Restored default template.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Template</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyCode}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  Compile & Activate
                </button>
              </div>
            </div>

            <textarea
              aria-label="Custom offline agent JavaScript policy"
              value={draftCode}
              onChange={(e) => setDraftCode(e.target.value)}
              spellCheck={false}
              rows={15}
              className="w-full font-mono text-xs leading-relaxed bg-slate-950 text-slate-100 p-4 rounded-lg border border-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
            />

            {compileMessage && (
              <div
                className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                  compileMessage.startsWith('Compile error')
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {compileMessage}
              </div>
            )}
          </div>

          {/* Fast Deterministic Episode Testbench */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Instant Episode Testbench</h3>
                <p className="text-xs text-slate-500">
                  Simulate one full 35-second episode deterministically to measure score and latency.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Testbench game"
                  value={activeGame.id}
                  onChange={(e) => onSelectGame(e.target.value)}
                  className="text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer"
                >
                  {allGames.map((g) => (
                    <option key={g.id} value={g.id}>
                      {String(g.number).padStart(2, '0')}. {g.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleTestSingle}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Simulate Episode</span>
                </button>
              </div>
            </div>

            {testResult ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100">
                <div>
                  <div className="text-xs text-slate-500">Game</div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900 truncate">
                    {testResult.title}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Human-Norm Score</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
                    {testResult.unitScore.toFixed(3)} / 1.000
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Ticks Survived</div>
                  <div className="mt-0.5 font-mono text-base font-semibold text-slate-900 tabular-nums">
                    {testResult.ticks}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Avg Compute</div>
                  <div className="mt-0.5 font-mono text-base font-semibold text-emerald-700 tabular-nums">
                    {testResult.avgDecisionMs.toFixed(3)} ms
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                Select any of the 32 games and click Simulate Episode to inspect real compute latency and 0–1 score.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
