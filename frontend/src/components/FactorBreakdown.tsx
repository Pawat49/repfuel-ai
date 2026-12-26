import { Coffee, Dumbbell, Moon, Wheat, Zap } from 'lucide-react';
import { FactorItem } from '../types';

const ICON_MAP: Record<string, typeof Zap> = {
  carbs: Wheat,
  caffeine: Coffee,
  sleep: Moon,
  energy: Zap,
  order: Dumbbell,
};

interface FactorBreakdownProps {
  factors: FactorItem[];
  baselineSet1: number;
}

export function FactorBreakdown({ factors, baselineSet1 }: FactorBreakdownProps) {
  const maxAbs = Math.max(1.2, ...factors.map((f) => Math.abs(f.delta_reps)));

  return (
    <div className="card-glass rounded-2xl p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">ทำไมเซตแรกวันนี้ถึงได้เท่านี้?</h3>
          <p className="text-xs text-slate-400">
            เทียบกับสภาวะมาตรฐาน (นอน 7.5 ชม., คาร์บ 2.4 g/kg, ไม่มีคาเฟอีน ≈{' '}
            <span className="text-slate-200 font-medium">{baselineSet1.toFixed(1)} ครั้ง</span>)
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {factors.map((f) => {
          const Icon = ICON_MAP[f.key] ?? Zap;
          const isPositive = f.delta_reps > 0.04;
          const isNegative = f.delta_reps < -0.04;
          const pct = Math.min(100, (Math.abs(f.delta_reps) / maxAbs) * 100);

          return (
            <div key={f.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      isPositive
                        ? 'text-volt'
                        : isNegative
                        ? 'text-roseAlert'
                        : 'text-slate-400'
                    }`}
                  />
                  <span className="font-medium text-slate-200">{f.label_th}</span>
                  <span className="text-[11px] text-slate-500">· {f.detail}</span>
                </div>
                <span
                  className={`font-display font-semibold ${
                    isPositive
                      ? 'text-volt'
                      : isNegative
                      ? 'text-roseAlert'
                      : 'text-slate-400'
                  }`}
                >
                  {f.delta_reps > 0 ? `+${f.delta_reps.toFixed(2)}` : f.delta_reps.toFixed(2)} reps
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-obsidian">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    isPositive
                      ? 'bg-gradient-to-r from-voltDim to-volt'
                      : isNegative
                      ? 'bg-gradient-to-r from-rose-600 to-roseAlert'
                      : 'bg-slate-600'
                  }`}
                  style={{ width: `${Math.max(4, pct)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
