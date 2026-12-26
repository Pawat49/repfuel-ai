import { BookOpen, BrainCircuit, CheckCircle2, Database } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import modelReportData from '../data/model_report.json';
import { ModelReport } from '../types';

const report = modelReportData as ModelReport;

const FEATURE_LABEL_TH: Record<string, string> = {
  load_ratio: 'อัตราส่วนน้ำหนัก / e1RM',
  set_number: 'ลำดับเซต (1–8)',
  nuzzo_slope: 'Nuzzo %1RM Slope ของท่า',
  fatigue_decay_base: 'อัตราความล้าพื้นฐานของท่า',
  sleep_hours: 'ชั่วโมงการนอน',
  carbs_per_kg: 'คาร์บ (g/kg)',
  rest_seconds: 'เวลาพักระหว่างเซต',
  exercise_order: 'ลำดับท่าในวันนั้น',
  caffeine_per_kg: 'คาเฟอีน (mg/kg)',
  sleep_quality: 'คุณภาพการนอน',
  is_female: 'เพศ (Endurance Profile)',
  sleep_deficit_x_caffeine: 'ปฏิสัมพันธ์ อดนอน × คาเฟอีน',
  kcal_per_kg: 'พลังงานรวม (kcal/kg)',
  protein_per_kg: 'โปรตีน (g/kg)',
  fat_per_kg: 'ไขมัน (g/kg)',
  bodyweight_kg: 'น้ำหนักตัว (kg)',
  glycogen_sensitivity: 'ความไวต่อไกลโคเจน',
  sleep_sensitivity: 'ความไวต่อการนอน',
  training_level_num: 'ระดับประสบการณ์',
  is_compound: 'ท่า Compound / Isolation',
};

export function ScienceLabView() {
  const topFeatures = report.feature_importances.slice(0, 10).map((f) => ({
    name: FEATURE_LABEL_TH[f.feature] ?? f.feature,
    value: Number((f.gini_importance * 100).toFixed(1)),
  }));

  return (
    <div className="space-y-6">
      {/* Transparency banner */}
      <div className="card-glass rounded-2xl border-l-4 border-l-volt p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-volt/15 px-2.5 py-0.5 text-[11px] font-semibold text-volt">
              <BrainCircuit className="h-3.5 w-3.5" />
              Model Transparency &amp; Scientific Grounding
            </div>
            <h2 className="text-lg font-bold text-white">
              เบื้องหลังการเทรนโมเดล RepFuel AI
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              โมเดลหลักใช้ <strong className="text-white">{report.selected_model}</strong>{' '}
              เทรนบนชุดข้อมูลจำลองเชิงสรีรวิทยา{' '}
              <strong className="text-volt">{report.dataset.total_sets.toLocaleString()} เซต</strong>{' '}
              ({report.dataset.sessions.toLocaleString()} sessions, {report.dataset.exercises}{' '}
              ท่าออกกำลังกาย) ที่อ้างอิงพารามิเตอร์จากงานวิจัย Meta-Analysis ทางวิทยาศาสตร์การกีฬา
              แบ่งชุด Train/Test แบบ <code className="text-cyanPulse">GroupShuffleSplit</code>{' '}
              เพื่อป้องกัน Data Leakage และส่งออกต้นไม้การตัดสินใจจริงขนาดเพียง{' '}
              <strong className="text-white">{report.model_bundle_kb} KB</strong>{' '}
              เพื่อรันได้แม่นยำตรงกันทั้งใน Python API และในเบราว์เซอร์ (ความต่าง &lt; 0.00001 rep)
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 rounded-xl border border-borderSubtle bg-obsidian/70 px-4 py-3 text-center">
            <div>
              <div className="font-display text-lg font-bold text-volt">
                {report.selected_metrics.r2.toFixed(3)}
              </div>
              <div className="text-[10px] text-slate-400">R² Score</div>
            </div>
            <div>
              <div className="font-display text-lg font-bold text-cyanPulse">
                {report.selected_metrics.mae.toFixed(2)}
              </div>
              <div className="text-[10px] text-slate-400">MAE (reps)</div>
            </div>
            <div>
              <div className="font-display text-lg font-bold text-white">
                {report.selected_metrics.within_1_rep_pct}%
              </div>
              <div className="text-[10px] text-slate-400">±1 rep acc</div>
            </div>
          </div>
        </div>
      </div>

      {/* Benchmark Table */}
      <div className="card-glass rounded-2xl p-5">
        <div className="mb-3 flex items-center gap-2">
          <Database className="h-4 w-4 text-cyanPulse" />
          <h3 className="text-sm font-semibold text-white">ผลเปรียบเทียบโมเดลบน Test Set (Unseen Sessions)</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-borderSubtle text-slate-400">
                <th className="pb-2 font-medium">โมเดล</th>
                <th className="pb-2 font-medium">MAE (reps)</th>
                <th className="pb-2 font-medium">RMSE</th>
                <th className="pb-2 font-medium">R²</th>
                <th className="pb-2 font-medium">แม่นยำ ±1 rep</th>
                <th className="pb-2 font-medium">แม่นยำ ±2 reps</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderSubtle/50">
              {report.benchmarks.map((b) => {
                const isSelected = b.name === report.selected_model;
                return (
                  <tr
                    key={b.name}
                    className={isSelected ? 'bg-volt/10' : 'hover:bg-surfaceHover/40'}
                  >
                    <td className="py-2.5 font-medium text-white">
                      <div className="flex items-center gap-1.5">
                        {isSelected && <CheckCircle2 className="h-3.5 w-3.5 text-volt" />}
                        <span>{b.name}</span>
                      </div>
                    </td>
                    <td className={`py-2.5 font-display font-semibold ${isSelected ? 'text-volt' : 'text-slate-200'}`}>
                      {b.mae.toFixed(3)}
                    </td>
                    <td className="py-2.5 text-slate-300">{b.rmse.toFixed(3)}</td>
                    <td className="py-2.5 text-slate-200">{b.r2.toFixed(4)}</td>
                    <td className="py-2.5 text-cyanPulse">{b.within_1_rep_pct.toFixed(1)}%</td>
                    <td className="py-2.5 text-slate-300">{b.within_2_rep_pct.toFixed(1)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card-glass rounded-2xl p-5">
          <h3 className="mb-1 text-sm font-semibold text-white">
            Calibration: ค่าจริง vs ค่าที่โมเดลทำนาย
          </h3>
          <p className="mb-3 text-xs text-slate-400">ตัวอย่างจาก Test Set ที่โมเดลไม่เคยเห็นมาก่อน</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 10, left: -16, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2736" />
                <XAxis
                  type="number"
                  dataKey="actual"
                  name="จริง"
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  label={{ value: 'Actual Reps', position: 'insideBottom', offset: -4, fill: '#64748B', fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="predicted"
                  name="ทำนาย"
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  contentStyle={{
                    backgroundColor: '#0F141D',
                    border: '1px solid #2A3548',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Scatter
                  name="Test Set"
                  data={report.calibration_points}
                  fill="#B5F23B"
                  fillOpacity={0.65}
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-glass rounded-2xl p-5">
          <h3 className="mb-1 text-sm font-semibold text-white">ปัจจัยที่มีผลต่อจำนวนครั้งมากที่สุด</h3>
          <p className="mb-3 text-xs text-slate-400">Feature Importance (Gini Gain %) จาก Gradient Boosting</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topFeatures}
                layout="vertical"
                margin={{ top: 0, right: 16, left: 24, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2736" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#94A3B8', fontSize: 10 }} unit="%" />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={138}
                  tick={{ fill: '#CBD5E1', fontSize: 10 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F141D',
                    border: '1px solid #2A3548',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  formatter={(v: number) => [`${v}%`, 'ความสำคัญ']}
                />
                <Bar dataKey="value" fill="#22D3EE" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Scientific References */}
      <div className="card-glass rounded-2xl p-5">
        <div className="mb-3 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-volt" />
          <h3 className="text-sm font-semibold text-white">เอกสารอ้างอิงทางวิทยาศาสตร์การกีฬา</h3>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {report.references.map((ref) => (
            <div
              key={ref.title}
              className="rounded-xl border border-borderSubtle/80 bg-obsidian/60 p-3.5"
            >
              <div className="text-xs font-semibold text-white">{ref.title}</div>
              <div className="mt-0.5 text-[11px] text-volt">
                {ref.authors} · <span className="text-slate-400">{ref.journal}</span>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{ref.finding}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
