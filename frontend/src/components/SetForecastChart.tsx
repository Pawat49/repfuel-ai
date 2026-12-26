import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SetForecast } from '../types';

interface SetForecastChartProps {
  sets: SetForecast[];
  weightKg: number;
}

export function SetForecastChart({ sets, weightKg }: SetForecastChartProps) {
  const data = sets.map((s) => ({
    name: `เซต ${s.set_number}`,
    reps: s.predicted_reps,
    rounded: s.rounded_reps,
    drop: s.fatigue_drop_pct,
    range: `${s.range_low}–${s.range_high}`,
    volume: s.volume_kg,
  }));

  return (
    <div className="card-glass rounded-2xl p-5">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">คาดการณ์จำนวนครั้งแต่ละเซต</h3>
          <p className="text-xs text-slate-400">
            คำนวณการลดลงของแรงตาม Fatigue Curve &amp; เวลาพักที่น้ำหนัก {weightKg} kg
          </p>
        </div>
      </div>

      <div className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1E2736" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: '#94A3B8', fontSize: 12 }}
              axisLine={{ stroke: '#1E2736' }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: '#94A3B8', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(181, 242, 59, 0.06)' }}
              contentStyle={{
                backgroundColor: '#0F141D',
                border: '1px solid #2A3548',
                borderRadius: 12,
                fontSize: 12,
              }}
              formatter={(value: number) => [`${value} ครั้ง`, 'คาดการณ์']}
              labelFormatter={(label: string) => `${label} (${weightKg} kg)`}
            />
            <Bar dataKey="reps" radius={[8, 8, 0, 0]} maxBarSize={56}>
              {data.map((_, idx) => (
                <Cell
                  key={idx}
                  fill={idx === 0 ? '#B5F23B' : idx === 1 ? '#8EDB3E' : idx === 2 ? '#59BFA2' : '#22D3EE'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-borderSubtle text-slate-400">
              <th className="pb-2 font-medium">เซต</th>
              <th className="pb-2 font-medium">คาดการณ์</th>
              <th className="pb-2 font-medium">ช่วงที่น่าจะได้</th>
              <th className="pb-2 font-medium">ความล้าสะสม</th>
              <th className="pb-2 text-right font-medium">Volume</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borderSubtle/50">
            {sets.map((s) => (
              <tr key={s.set_number} className="transition hover:bg-surfaceHover/50">
                <td className="py-2 font-semibold text-white">Set {s.set_number}</td>
                <td className="py-2">
                  <span className="font-display text-sm font-bold text-volt">
                    {s.rounded_reps}
                  </span>{' '}
                  <span className="text-[10px] text-slate-400">({s.predicted_reps.toFixed(1)})</span>
                </td>
                <td className="py-2 text-slate-300">
                  {s.range_low}–{s.range_high} ครั้ง
                </td>
                <td className="py-2">
                  {s.set_number === 1 ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                      สดเต็มที่
                    </span>
                  ) : (
                    <span className="text-amberFuel">-{s.fatigue_drop_pct.toFixed(1)}%</span>
                  )}
                </td>
                <td className="py-2 text-right font-medium text-slate-200">
                  {s.volume_kg.toLocaleString()} kg
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
