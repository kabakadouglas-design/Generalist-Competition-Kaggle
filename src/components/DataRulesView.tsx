import React, { useState } from 'react';
import { Copy, Download, Play } from 'lucide-react';
import { AgentConfig, AgentPresetId, GameSpec } from '../types/arena';
import { ALL_GAMES, PRACTICE_GAME_IDS } from '../games/registry';
import {
  downloadKaggleAgentPy,
  downloadKaggleNotebookIpynb,
  generateKaggleAgentPy,
  generateKaggleNotebookIpynb,
} from '../agent/kaggleAgentTemplate';

interface DataRulesViewProps {
  agentConfig: AgentConfig;
  onPlayGame: (gameId: string) => void;
  onLoadStarter: (presetId: AgentPresetId) => void;
}

export const DataRulesView: React.FC<DataRulesViewProps> = ({
  agentConfig,
  onPlayGame,
  onLoadStarter,
}) => {
  const [copiedCell, setCopiedCell] = useState<'none' | 'server' | 'writefile' | 'ipynb'>('none');
  const [showFullCode, setShowFullCode] = useState(false);

  const practiceGames: GameSpec[] = ALL_GAMES.filter((g) =>
    PRACTICE_GAME_IDS.has(g.id)
  );

  const handleDownloadAgentPy = () => {
    downloadKaggleAgentPy(agentConfig);
  };

  const handleDownloadNotebook = () => {
    downloadKaggleNotebookIpynb(agentConfig);
  };

  const handleCopyText = async (kind: 'server' | 'writefile' | 'ipynb') => {
    const text =
      kind === 'server'
        ? `import os\nfrom pathlib import Path\nimport sys\nif Path("/kaggle/working").exists():\n    os.chdir("/kaggle/working")\n    if "/kaggle/working" not in sys.path:\n        sys.path.insert(0, "/kaggle/working")\ntry:\n    import kaggle_evaluation.gga.gga_inference_server\nexcept ModuleNotFoundError:\n    for _p in Path("/kaggle/input").rglob("gga_inference_server.py"):\n        if _p.parent.name == "gga" and _p.parent.parent.name == "kaggle_evaluation":\n            sys.path.insert(0, str(_p.parents[2]))\n            break\nfrom kaggle_evaluation.gga.gga_inference_server import GGAInferenceServer\nserver = GGAInferenceServer()\nserver.run()`
        : kind === 'ipynb'
        ? generateKaggleNotebookIpynb(agentConfig)
        : `%%writefile /kaggle/working/agent.py\n${generateKaggleAgentPy(agentConfig)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCell(kind);
      setTimeout(() => setCopiedCell('none'), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedCell(kind);
        setTimeout(() => setCopiedCell('none'), 2000);
      } catch {
        setShowFullCode(true);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 text-balance">
            GGA Protocol, Observation Schema & Kaggle Submission
          </h2>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 max-w-3xl">
            Games run continuously at 20 FPS with a decision point every 4 frames (200 ms). A single Agent instance plays all 32 games back to back without network access, resetting state whenever obs.elapsed_s drops near 0.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadAgentPy}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download agent.py</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadNotebook}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Notebook (.ipynb)</span>
          </button>
        </div>
      </div>

      {/* 4 Sample Practice Games */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              4 Sample Games (Only Games Exposing game_id, title & genre)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              The other 28 games are never distributed: your agent receives only viewport pixels and a short objective/controls brief.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            4 Sample · 12 Public · 16 Private
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {practiceGames.map((g) => (
            <div
              key={g.id}
              className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3 bg-slate-50/50"
            >
              <div>
                <div className="font-mono text-xs text-slate-500 tabular-nums">
                  {String(g.number).padStart(2, '0')} · {g.genre}
                </div>
                <div className="mt-1 text-sm font-bold text-slate-900">{g.title}</div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{g.summary}</p>
              </div>
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 truncate">{g.controlsHint}</span>
                <button
                  type="button"
                  onClick={() => onPlayGame(g.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline shrink-0 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>Open</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Official GGA Protocol Details: Observation, 11 Actions, Scoring & Timing */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
          <div className="text-xs font-medium text-slate-500">01. gga/protocol.py Observation</div>
          <h3 className="text-lg font-bold text-slate-900">Viewport Pixels, History & Brief</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            obs.image gives the current viewport JPEG (pixel coordinates = action coordinates), obs.frames/history supply up to 8 earlier frames, obs.info holds the brief and dimensions, and obs.last_action reports refused inputs.
          </p>
          <pre className="text-[11px] font-mono bg-slate-950 text-slate-200 p-3 rounded-lg overflow-x-auto">
{`obs: {
  image, frames, history[<=8],
  info: { description, controls,
          remaining_s, width, height },
  elapsed_s, last_action
}`}
          </pre>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
          <div className="text-xs font-medium text-slate-500">02. 11 Action Tools & 200ms Cadence</div>
          <h3 className="text-lg font-bold text-slate-900">Mouse, Keyboard, Sequence & Skip</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Every reply except skip replaces running inputs. Use sequence (up to 200 timed steps) to run multi-step programs while thinking, and skip to let running actions continue.
          </p>
          <pre className="text-[11px] font-mono bg-slate-950 text-slate-200 p-3 rounded-lg overflow-x-auto">
{`Mouse:    click, move, drag, scroll
Keyboard: press_key, hold_keys,
          key_down, key_up
Program:  wait, sequence[<=200], skip`}
          </pre>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
          <div className="text-xs font-medium text-slate-500">03. Evaluation & Time Limits</div>
          <h3 className="text-lg font-bold text-slate-900">0.000 – 1.000 & Private Rank</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Progress maps to [0, 1] between doing nothing and human baseline. Startup fits in 15 min; each step() must return within 90 s. Public mean covers 16 games; hidden Private 16 decide final rank.
          </p>
          <pre className="text-[11px] font-mono bg-slate-950 text-slate-200 p-3 rounded-lg overflow-x-auto">
{`score_i = clamp((val - floor) / (human - floor), 0, 1)
public_mean  = mean(16 public games)
private_mean = mean(16 private games)`}
          </pre>
        </section>
      </div>

      {/* Kaggle Submission & Local Testing */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Kaggle Submission & Local Harness Testing
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Export your tuned /kaggle/working/agent.py with %%writefile, serve unconditionally with GGAInferenceServer, or test locally headless.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopyText('writefile')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedCell === 'writefile' ? 'Copied Cell 1 (agent.py)' : 'Copy Cell 1 (%%writefile)'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleCopyText('server')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedCell === 'server' ? 'Copied Cell 2 (Server)' : 'Copy Cell 2 (Server)'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleCopyText('ipynb')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedCell === 'ipynb' ? 'Copied .ipynb' : 'Copy .ipynb'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFullCode((v) => !v)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              {showFullCode ? 'Hide Cell 1 Code' : 'View Cell 1 Code'}
            </button>
          </div>
        </div>

        {showFullCode && (
          <textarea
            readOnly
            aria-label="Full Kaggle Cell 1 code"
            value={`%%writefile /kaggle/working/agent.py\n${generateKaggleAgentPy(agentConfig)}`}
            rows={14}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full font-mono text-[11px] leading-relaxed bg-slate-950 text-slate-100 p-4 rounded-lg border border-slate-800"
          />
        )}

        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-700">
          <li className="border border-slate-200 rounded-lg p-3 bg-slate-50/60">
            <div className="font-semibold text-slate-900">1. Create & Attach Competition</div>
            <p className="mt-1 text-slate-600">
              In Kaggle Submit, click Create Notebook. If Input says No input attached, click + Add Input → Competitions → Generalist Gaming Agent.
            </p>
          </li>
          <li className="border border-slate-200 rounded-lg p-3 bg-slate-50/60">
            <div className="font-semibold text-slate-900">2. Turn Internet Off & Import</div>
            <p className="mt-1 text-slate-600">
              Set Notebook Internet OFF in Settings, then use File → Import Notebook with gga-submission.ipynb (or paste Cells 1 & 2).
            </p>
          </li>
          <li className="border border-slate-200 rounded-lg p-3 bg-slate-50/60">
            <div className="font-semibold text-slate-900">3. Save & Run All</div>
            <p className="mt-1 text-slate-600">
              Click Save Version → Save & Run All so Kaggle finishes and writes the required placeholder submission.parquet.
            </p>
          </li>
          <li className="border border-slate-200 rounded-lg p-3 bg-slate-50/60">
            <div className="font-semibold text-slate-900">4. Submit to Competition</div>
            <p className="mt-1 text-slate-600">
              Open the completed notebook version viewer and click Submit (~6h Kaggle rerun over all 32 games).
            </p>
          </li>
        </ol>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <pre className="text-[11px] font-mono bg-slate-950 text-slate-200 p-4 rounded-lg overflow-x-auto">
{`# Local headless test (Python 3.11+)
pip install playwright==1.60.0 pillow && playwright install chromium
GGA_HEADLESS=1 python -m gga.game --game off_line --agent agent.py --minutes 1`}
          </pre>
          <pre className="text-[11px] font-mono bg-slate-950 text-slate-200 p-4 rounded-lg overflow-x-auto">
{`# Final Kaggle notebook cell (unconditional, auto-adds competition path)
import os
from pathlib import Path
import sys
if Path("/kaggle/working").exists():
    os.chdir("/kaggle/working")
    if "/kaggle/working" not in sys.path:
        sys.path.insert(0, "/kaggle/working")
try:
    import kaggle_evaluation.gga.gga_inference_server
except ModuleNotFoundError:
    for _p in Path("/kaggle/input").rglob("gga_inference_server.py"):
        if _p.parent.name == "gga" and _p.parent.parent.name == "kaggle_evaluation":
            sys.path.insert(0, str(_p.parents[2]))
            break
from kaggle_evaluation.gga.gga_inference_server import GGAInferenceServer
server = GGAInferenceServer()
server.run()`}
          </pre>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-600 pt-1">
          <div className="border border-slate-200 rounded-lg p-3">
            <div className="font-mono font-semibold text-slate-900">gga/</div>
            <p className="mt-0.5">Agent interface (gga.protocol) & local runner (gga.game).</p>
          </div>
          <div className="border border-slate-200 rounded-lg p-3">
            <div className="font-mono font-semibold text-slate-900">kaggle_evaluation/</div>
            <p className="mt-0.5">GGAInferenceServer entrypoint used for submission rerun.</p>
          </div>
          <div className="border border-slate-200 rounded-lg p-3">
            <div className="font-mono font-semibold text-slate-900">assets/</div>
            <p className="mt-0.5">The 4 distributed sample games for local testing.</p>
          </div>
          <div className="border border-slate-200 rounded-lg p-3">
            <div className="font-mono font-semibold text-slate-900">kit/</div>
            <p className="mt-0.5">Offline Playwright/Chromium & compressed-tensors wheels.</p>
          </div>
        </div>
      </section>

      {/* Two Official Starter Baselines */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">Two Starter Baselines</h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Load either baseline into the Agent Lab to tune weights, inspect raw pixel perception, or export your Kaggle agent.py.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-500">Starter Baseline A</div>
              <h4 className="mt-1 text-base font-bold text-slate-900">
                Fast Decision Model (Reflex + TTC Rollout)
              </h4>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Sub-millisecond 9-heading TTC steering, ballistic bounce interception, and lookahead trajectory planning with online near-miss adaptation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onLoadStarter('generalist')}
              className="self-start px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Load Decision Model Starter
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-500">Starter Baseline B</div>
              <h4 className="mt-1 text-base font-bold text-slate-900">
                Dual-Timescale Visual Agent (Raw Pixels + Brief)
              </h4>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Parses the raw 64×40 RGB screen buffer, frame-to-frame motion deltas, and text brief directly without accessing internal entity lists, running a 3-step rolling planner alongside fast reflex tracking.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onLoadStarter('vlm-async')}
              className="self-start px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
            >
              Load Visual Planner Starter
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
