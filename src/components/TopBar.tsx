import React from 'react';

export type NavTab = 'arena' | 'games' | 'data' | 'lab' | 'standings';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  isBenchmarking: boolean;
  benchmarkProgress: number;
  totalGames: number;
  onRunBenchmark: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  isBenchmarking,
  benchmarkProgress,
  totalGames,
  onRunBenchmark,
}) => {
  const navItems: Array<{ id: NavTab; label: string }> = [
    { id: 'arena', label: 'Arena' },
    { id: 'games', label: '32 Games' },
    { id: 'data', label: 'Data' },
    { id: 'lab', label: 'Agent Lab' },
    { id: 'standings', label: 'Standings' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('arena')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
        >
          PolyPlay 32
        </button>

        <nav className="flex items-center gap-5 sm:gap-7 overflow-x-auto" aria-label="Primary navigation">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`text-sm font-medium py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 ${
                  active
                    ? 'text-slate-900 border-blue-600'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            disabled={isBenchmarking}
            onClick={onRunBenchmark}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 tabular-nums"
          >
            {isBenchmarking
              ? `Evaluating ${benchmarkProgress}/${totalGames}`
              : 'Evaluate All 32'}
          </button>
        </div>
      </div>
    </header>
  );
};
