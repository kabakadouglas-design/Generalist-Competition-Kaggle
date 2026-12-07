import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Pause, Play, RotateCcw } from 'lucide-react';
import {
  AgentAction,
  AgentConfig,
  AgentDecisionTrace,
  GameObservation,
  GameSpec,
  ScreenFrameInput,
} from '../types/arena';
import { getGameCohort } from '../games/registry';
import { UnifiedOfflineAgent } from '../agent/UnifiedOfflineAgent';
import { drawAgentOverlay } from '../games/renderHelpers';

interface ArenaStageProps {
  game: GameSpec;
  allGames: GameSpec[];
  onSelectGame: (gameId: string) => void;
  agentConfig: AgentConfig;
  onUpdateAgentConfig: (next: AgentConfig) => void;
  onOpenLab: () => void;
}

export const ArenaStage: React.FC<ArenaStageProps> = ({
  game,
  allGames,
  onSelectGame,
  agentConfig,
  onUpdateAgentConfig,
  onOpenLab,
}) => {
  const [controlMode, setControlMode] = useState<'agent' | 'human'>('agent');
  const [paused, setPaused] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [envShift, setEnvShift] = useState<'steady' | 'surge' | 'dynamic'>('steady');
  const [snapshot, setSnapshot] = useState<{
    obs: GameObservation;
    trace: AgentDecisionTrace | null;
    effectiveDtScale: number;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const retinaPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const runtimeRef = useRef(game.createRuntime());
  const agentRef = useRef(new UnifiedOfflineAgent(agentConfig));
  const controlModeRef = useRef(controlMode);
  const pausedRef = useRef(paused);
  const showOverlayRef = useRef(showOverlay);
  const envShiftRef = useRef(envShift);
  const perceptionRef = useRef(agentConfig.perceptionMode);

  const keysRef = useRef<Set<string>>(new Set());
  const pointerRef = useRef<{ x: number; y: number } | undefined>(undefined);
  const pointerClickQueuedRef = useRef(false);

  controlModeRef.current = controlMode;
  pausedRef.current = paused;
  showOverlayRef.current = showOverlay;
  envShiftRef.current = envShift;
  perceptionRef.current = agentConfig.perceptionMode;

  useEffect(() => {
    agentRef.current.updateConfig(agentConfig);
  }, [agentConfig]);

  const handleReset = () => {
    runtimeRef.current = game.createRuntime();
    runtimeRef.current.reset(1337 + game.number * 31);
    agentRef.current.resetEpisode();
    setPaused(false);
  };

  useEffect(() => {
    runtimeRef.current = game.createRuntime();
    runtimeRef.current.reset(1337 + game.number * 31);
    agentRef.current.resetEpisode();
    setPaused(false);
    setSnapshot({ obs: runtimeRef.current.observe(), trace: null, effectiveDtScale: 1 });
  }, [game]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', ' '].includes(e.key) &&
        controlModeRef.current === 'human'
      ) {
        e.preventDefault();
      }
      keysRef.current.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    if (!sampleCanvasRef.current && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 40;
      sampleCanvasRef.current = c;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let frameCounter = 0;
    const briefText = `${game.summary} ${game.controlsHint}`;

    const loop = (now: number) => {
      const baseDt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const rt = runtimeRef.current;
      const canvas = canvasRef.current;
      let latestTrace: AgentDecisionTrace | null = null;
      let dtScale = 1.0;

      if (!pausedRef.current) {
        const currentObs = rt.observe();
        if (envShiftRef.current === 'surge') {
          dtScale = 1.35;
        } else if (envShiftRef.current === 'dynamic') {
          dtScale = currentObs.tick % 360 > 180 ? 1.4 : 0.85;
        }

        if (!currentObs.done) {
          let action: AgentAction;
          if (controlModeRef.current === 'agent') {
            let screenFrame: ScreenFrameInput | undefined;
            if (
              perceptionRef.current === 'screen-pixels' &&
              canvas &&
              sampleCanvasRef.current
            ) {
              const mainCtx = canvas.getContext('2d');
              const sCtx = sampleCanvasRef.current.getContext('2d', {
                willReadFrequently: true,
              });
              if (mainCtx && sCtx) {
                rt.render(mainCtx, canvas.width, canvas.height);
                sCtx.drawImage(canvas, 0, 0, 64, 40);
                const img = sCtx.getImageData(0, 0, 64, 40);
                screenFrame = {
                  width: 64,
                  height: 40,
                  pixels: img.data,
                  brief: briefText,
                  tick: currentObs.tick,
                  timeRemaining: currentObs.timeRemaining,
                  score: currentObs.score,
                };
                if (retinaPreviewRef.current) {
                  const rCtx = retinaPreviewRef.current.getContext('2d');
                  if (rCtx) {
                    rCtx.imageSmoothingEnabled = false;
                    rCtx.drawImage(
                      sampleCanvasRef.current,
                      0,
                      0,
                      retinaPreviewRef.current.width,
                      retinaPreviewRef.current.height
                    );
                  }
                }
              }
            }
            latestTrace = agentRef.current.decide(
              perceptionRef.current === 'screen-pixels' && screenFrame ? null : currentObs,
              screenFrame
            );
            action = latestTrace.action;
          } else {
            const keys = keysRef.current;
            const left = keys.has('arrowleft') || keys.has('a');
            const right = keys.has('arrowright') || keys.has('d');
            const up = keys.has('arrowup') || keys.has('w');
            const down = keys.has('arrowdown') || keys.has('s');
            action = {
              dx: right && !left ? 1 : left && !right ? -1 : 0,
              dy: down && !up ? 1 : up && !down ? -1 : 0,
              primary: keys.has(' ') || keys.has('enter'),
              secondary: keys.has('shift'),
              pointer: pointerRef.current,
              pointerClicked: pointerClickQueuedRef.current,
            };
            pointerClickQueuedRef.current = false;
          }
          rt.step(Math.min(0.06, baseDt * dtScale), action);
        }
      }

      const postObs = rt.observe();
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          rt.render(ctx, canvas.width, canvas.height);
          if (controlModeRef.current === 'agent' && showOverlayRef.current && latestTrace) {
            drawAgentOverlay(ctx, canvas.width, canvas.height, postObs, latestTrace);
          }
        }
      }

      frameCounter++;
      if (frameCounter % 4 === 0 || postObs.done) {
        setSnapshot({ obs: postObs, trace: latestTrace, effectiveDtScale: dtScale });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [game]);

  const updatePointer = (e: React.MouseEvent<HTMLCanvasElement>, clicked: boolean) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
    if (clicked) {
      pointerClickQueuedRef.current = true;
    }
  };

  const obs = snapshot?.obs;
  const trace = snapshot?.trace;
  const unitScore = obs ? Math.min(1, Math.max(0, obs.normalizedScore / 100)) : 0;
  const cohort = getGameCohort(game.id);
  const cohortLabel =
    cohort === 'practice' ? 'Practice Sample' : cohort === 'public' ? 'Public Eval' : 'Private Eval';

  return (
    <section aria-label="Interactive Game Arena" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Workspace Toolbar */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-xs font-medium text-slate-500 tabular-nums shrink-0">
            {String(game.number).padStart(2, '0')} / 32
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <select
            aria-label="Select game"
            value={game.id}
            onChange={(e) => onSelectGame(e.target.value)}
            className="text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 max-w-[260px] truncate"
          >
            {allGames.map((g) => (
              <option key={g.id} value={g.id}>
                {String(g.number).padStart(2, '0')}. {g.title} ({g.genre})
              </option>
            ))}
          </select>
          <span className="hidden md:inline text-xs text-slate-500 truncate">
            {cohortLabel} · {game.controlsHint}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setControlMode('agent')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                controlMode === 'agent'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Offline Agent
            </button>
            <button
              type="button"
              onClick={() => setControlMode('human')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                controlMode === 'human'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Human Play
            </button>
          </div>

          {controlMode === 'agent' && (
            <button
              type="button"
              onClick={() => setShowOverlay((v) => !v)}
              title="Toggle policy perception vectors"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>Policy Vectors</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restart</span>
          </button>
        </div>
      </div>

      {/* Main Split: Canvas Stage + Real-Time Observation Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-8 p-4 sm:p-6 bg-slate-950 flex flex-col items-center justify-center relative">
          <canvas
            ref={canvasRef}
            width={640}
            height={400}
            onMouseMove={(e) => updatePointer(e, false)}
            onMouseDown={(e) => updatePointer(e, true)}
            className="w-full max-w-[640px] aspect-[16/10] rounded-lg border border-slate-800 cursor-crosshair block"
          />

          {obs?.done && (
            <div className="mt-4 w-full max-w-[640px] flex items-center justify-between gap-4 px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-100">
              <div className="text-xs sm:text-sm">
                <span className="font-semibold">Episode complete</span>
                <span className="text-slate-400 mx-2">·</span>
                <span className="font-mono tabular-nums">Raw {obs.score}</span>
                <span className="text-slate-400 mx-2">·</span>
                <span className="font-mono tabular-nums text-emerald-400">
                  Score {unitScore.toFixed(3)} / 1.000
                </span>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-md hover:bg-blue-500 cursor-pointer whitespace-nowrap shrink-0"
              >
                Play Again
              </button>
            </div>
          )}

          {controlMode === 'human' && (
            <div className="mt-3 w-full max-w-[640px] flex items-center justify-between text-xs text-slate-400">
              <span>{game.controlsHint}</span>
              <div className="flex items-center gap-1.5">
                {(['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight', ' '] as const).map((k) => {
                  const label =
                    k === 'ArrowLeft'
                      ? 'Left'
                      : k === 'ArrowRight'
                      ? 'Right'
                      : k === 'ArrowUp'
                      ? 'Up'
                      : k === 'ArrowDown'
                      ? 'Down'
                      : 'Action';
                  return (
                    <button
                      key={label}
                      type="button"
                      onPointerDown={() => keysRef.current.add(k.toLowerCase())}
                      onPointerUp={() => keysRef.current.delete(k.toLowerCase())}
                      onPointerLeave={() => keysRef.current.delete(k.toLowerCase())}
                      className="px-2.5 py-1 bg-slate-900 border border-slate-700 text-slate-200 rounded hover:bg-slate-800 cursor-pointer select-none"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Side: Live Observation & Policy State */}
        <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 p-5 sm:p-6 flex flex-col justify-between gap-5 bg-white">
          <div className="space-y-4">
            <div>
              <div className="text-xs font-medium text-slate-500">
                {game.genre} · {cohortLabel} · {game.episodeSeconds}s
              </div>
              <h2 className="mt-1 text-xl font-bold text-slate-900">{game.title}</h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                {game.summary}
              </p>
            </div>

            <div className="border-t border-slate-200 pt-4 grid grid-cols-2 gap-y-3 gap-x-4">
              <div>
                <div className="text-xs text-slate-500">Human-Norm Score</div>
                <div className="mt-0.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                  {unitScore.toFixed(3)}
                  <span className="text-xs font-normal text-slate-400"> / 1.000</span>
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Reflex / Planner</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {controlMode === 'agent' && trace
                    ? `${trace.latencyMs.toFixed(2)}ms · Plan ${trace.plannerLatencyMs.toFixed(2)}ms`
                    : 'Manual'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Perceived Entities</div>
                <div className="mt-0.5 font-mono text-xs font-medium text-slate-800 tabular-nums">
                  {controlMode === 'agent' && trace
                    ? `${trace.detectedTargetsCount} targets · ${trace.detectedHazardsCount} hazards`
                    : obs
                    ? `${obs.targets.length} targets · ${obs.hazards.length} hazards`
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">GGA Protocol Output</div>
                <div className="mt-0.5 font-mono text-[11px] font-medium text-slate-800 tabular-nums truncate">
                  {controlMode === 'agent' && trace
                    ? trace.action.pointerClicked && trace.action.pointer
                      ? `click(${Math.round(trace.action.pointer.x * 640)}, ${Math.round(trace.action.pointer.y * 400)})`
                      : trace.action.dx !== 0 || trace.action.dy !== 0 || trace.action.primary
                      ? `hold_keys([${[
                          trace.action.dx < 0 ? 'Left' : trace.action.dx > 0 ? 'Right' : '',
                          trace.action.dy < 0 ? 'Up' : trace.action.dy > 0 ? 'Down' : '',
                          trace.action.primary ? 'Space' : '',
                        ]
                          .filter(Boolean)
                          .join(',')}])`
                      : 'skip()'
                    : 'Keyboard / Pointer'}
                </div>
              </div>
            </div>

            {/* Perception Source Switch + 32x20 Raw Screen Retina Preview */}
            <div className="border-t border-slate-200 pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Agent Input Mode</span>
                <button
                  type="button"
                  onClick={onOpenLab}
                  className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Edit in Lab
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAgentConfig({ ...agentConfig, perceptionMode: 'screen-pixels' })
                  }
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    agentConfig.perceptionMode === 'screen-pixels'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Raw Screen 64×40
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAgentConfig({ ...agentConfig, perceptionMode: 'structured' })
                  }
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    agentConfig.perceptionMode === 'structured'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Entity State
                </button>
              </div>

              {agentConfig.perceptionMode === 'screen-pixels' && (
                <div className="flex items-center gap-3 pt-1">
                  <canvas
                    ref={retinaPreviewRef}
                    width={96}
                    height={60}
                    className="w-24 h-[60px] rounded border border-slate-300 bg-slate-950 shrink-0"
                  />
                  <div className="text-[11px] text-slate-600 leading-snug">
                    Downsampled 64×40 RGB frame + motion & brief parsed locally in real time.
                  </div>
                </div>
              )}
            </div>

            {/* Online Adaptation & Ongoing Shift Controls */}
            <div className="border-t border-slate-200 pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  In-Episode Adaptation
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  Tempo {(snapshot?.effectiveDtScale ?? 1).toFixed(2)}×
                </span>
              </div>

              {controlMode === 'agent' && trace ? (
                <div className="space-y-1 text-xs">
                  <div className="flex items-center justify-between text-slate-700 font-mono tabular-nums">
                    <span>Aggression {trace.effectiveWeights.aggression.toFixed(2)}</span>
                    <span>Caution {trace.effectiveWeights.caution.toFixed(2)}</span>
                  </div>
                  <div className="text-[11px] text-slate-600">{trace.adaptationNote}</div>
                </div>
              ) : (
                <div className="text-xs text-slate-500">
                  Switch to Offline Agent to inspect online learning.
                </div>
              )}

              <div className="pt-1">
                <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                  Ongoing Environment Dynamics
                </div>
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  {(
                    [
                      { id: 'steady', label: 'Steady' },
                      { id: 'surge', label: '1.35× Surge' },
                      { id: 'dynamic', label: 'Dynamic' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEnvShift(opt.id)}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        envShift === opt.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3 text-xs text-slate-500 leading-relaxed">
            Active Policy: <span className="font-semibold text-slate-800">{agentConfig.name}</span>
          </div>
        </aside>
      </div>
    </section>
  );
};
