import { Activity, Flame, FlaskConical, TrendingUp } from 'lucide-react';

export type TabKey = 'predict' | 'progress' | 'science';

interface NavbarProps {
  activeTab: TabKey;
  onChangeTab: (tab: TabKey) => void;
  inferenceMode: 'python_sklearn_api' | 'in_browser_gbdt';
  logCount: number;
}

export function Navbar({ activeTab, onChangeTab, inferenceMode, logCount }: NavbarProps) {
  const tabs: { key: TabKey; label: string; icon: typeof Flame; badge?: number }[] = [
    { key: 'predict', label: 'ทำนายรอบวันนี้', icon: Flame },
    { key: 'progress', label: 'ติดตามพัฒนาการ', icon: TrendingUp, badge: logCount },
    { key: 'science', label: 'Science Lab', icon: FlaskConical },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-borderSubtle/80 bg-obsidian/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-volt text-obsidian shadow-glow">
            <Activity className="h-5 w-5 stroke-[2.6]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-lg font-bold tracking-tight text-white">
                RepFuel <span className="text-volt">AI</span>
              </h1>
              <span
                className={`hidden rounded-full px-2 py-0.5 text-[10px] font-medium sm:inline-flex ${
                  inferenceMode === 'python_sklearn_api'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-cyanPulse/15 text-cyanPulse border border-cyanPulse/30'
                }`}
              >
                {inferenceMode === 'python_sklearn_api'
                  ? '● Live FastAPI ML'
                  : '● In-Browser GBDT'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              ทำนายจำนวนครั้ง &amp; ความล้าจากสารอาหาร การนอน และวิทยาศาสตร์การกีฬา
            </p>
          </div>
        </div>

        <nav className="flex items-center gap-1 rounded-xl border border-borderSubtle bg-surface/90 p-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => onChangeTab(tab.key)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all sm:px-4 sm:text-sm ${
                  active
                    ? 'bg-volt text-obsidian shadow-sm'
                    : 'text-slate-300 hover:bg-surfaceHover hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span
                    className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                      active ? 'bg-obsidian/20 text-obsidian' : 'bg-volt/15 text-volt'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
