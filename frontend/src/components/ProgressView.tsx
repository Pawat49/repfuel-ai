import { Activity, Calendar, Gauge, Target, Trash2, Trophy } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalibrationInfo, WorkoutLog } from '../types';

interface ProgressViewProps {
  logs: WorkoutLog[];
  calibration: CalibrationInfo;
  storageMode: 'api' | 'local';
  onDelete: (id: number) => void;
}

export function ProgressView({ logs, calibration, storageMode, onDelete }: ProgressViewProps) {
  const ordered = [...logs].reverse();
  const chartData = ordered.map((l, idx) => ({
    label: `${idx + 1}. ${new Date(l.created_at).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short',
    })}`,
    predicted: l.predicted_set1,
    actual: l.actual_set1,
    e1rm: l.e1rm_kg,
    exercise: l.exercise_name,
  }));

  const peakE1rm = logs.length > 0 ? Math.max(...logs.map((l) => l.e1rm_kg)) : 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="card-glass rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>จำนวนครั้งที่บันทึก</span>
            <Calendar className="h-4 w-4 text-cyanPulse" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-white">{logs.length}</div>
          <div className="mt-1 text-[11px] text-slate-500">
            {storageMode === 'api' ? 'เก็บใน SQLite Backend' : 'เก็บใน Local Storage'}
          </div>
        </div>
        <div className="card-glass rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Personal Calibration</span>
            <Gauge className="h-4 w-4 text-volt" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-volt">
            {calibration.calibration_factor.toFixed(2)}×
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            ปรับจูนโมเดลเข้ากับร่างกายคุณอัตโนมัติ
          </div>
        </div>
        <div className="card-glass rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>ความคลาดเคลื่อนเฉลี่ย (MAE)</span>
            <Target className="h-4 w-4 text-amberFuel" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-amberFuel">
            {calibration.personal_mae !== null ? `${calibration.personal_mae} reps` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">ยิ่งบันทึกเยอะ ยิ่งแม่นยำขึ้น</div>
        </div>
        <div className="card-glass rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Peak e1RM สูงสุด</span>
            <Trophy className="h-4 w-4 text-violetSleep" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-white">
            {peakE1rm > 0 ? `${peakE1rm} kg` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">ค่าประเมิน 1RM จากเซตที่บันทึก</div>
        </div>
      </div>

      {logs.length === 0 ? (
        <div className="card-glass flex flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-volt/15 text-volt">
            <Activity className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-white">ยังไม่มีประวัติการซ้อมที่บันทึก</h3>
          <p className="mt-1 max-w-md text-xs text-slate-400">
            ไปที่แท็บ &ldquo;ทำนายรอบวันนี้&rdquo; แล้วกดปุ่ม &ldquo;บันทึกผลจริงหลังเล่น&rdquo;
            เพื่อติดตามความก้าวหน้าและให้ AI เรียนรู้ความแข็งแรงจริงของคุณ
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="card-glass rounded-2xl p-5">
              <h3 className="mb-1 text-sm font-semibold text-white">
                เปรียบเทียบจำนวนครั้ง: คาดการณ์ vs เล่นจริง (Set 1)
              </h3>
              <p className="mb-4 text-xs text-slate-400">เช็กความแม่นยำของโมเดลในแต่ละวัน</p>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 5, right: 10, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E2736" />
                    <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F141D',
                        border: '1px solid #2A3548',
                        borderRadius: 12,
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line
                      type="monotone"
                      dataKey="predicted"
                      name="AI คาดการณ์"
                      stroke="#22D3EE"
                      strokeWidth={2.5}
                      strokeDasharray="4 4"
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="actual"
                      name="เล่นได้จริง"
                      stroke="#B5F23B"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card-glass rounded-2xl p-5">
              <h3 className="mb-1 text-sm font-semibold text-white">กราฟพัฒนาการ Estimated 1RM</h3>
              <p className="mb-4 text-xs text-slate-400">ติดตามความแข็งแรงสูงสุดที่เพิ่มขึ้นตามเวลา</p>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 5, right: 10, left: -14, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E2736" />
                    <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} domain={['auto', 'auto']} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F141D',
                        border: '1px solid #2A3548',
                        borderRadius: 12,
                        fontSize: 12,
                      }}
                      formatter={(val: number) => [`${val} kg`, 'e1RM']}
                    />
                    <Line
                      type="monotone"
                      dataKey="e1rm"
                      name="e1RM (kg)"
                      stroke="#A78BFA"
                      strokeWidth={2.8}
                      dot={{ r: 4, fill: '#A78BFA' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="card-glass overflow-hidden rounded-2xl p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">ประวัติการซ้อมทั้งหมด</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-borderSubtle text-slate-400">
                    <th className="pb-2 font-medium">วันที่</th>
                    <th className="pb-2 font-medium">ท่า / น้ำหนัก</th>
                    <th className="pb-2 font-medium">Set 1 (คาด/จริง)</th>
                    <th className="pb-2 font-medium">e1RM</th>
                    <th className="pb-2 font-medium">การนอน</th>
                    <th className="pb-2 font-medium">อาหารสะสม</th>
                    <th className="pb-2 text-right font-medium">ลบ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderSubtle/50">
                  {logs.map((l) => {
                    const diff = l.actual_set1 - l.predicted_set1;
                    return (
                      <tr key={l.id} className="hover:bg-surfaceHover/40">
                        <td className="py-2.5 text-slate-300">
                          {new Date(l.created_at).toLocaleDateString('th-TH', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5">
                          <div className="font-medium text-white">{l.exercise_name}</div>
                          <div className="text-[11px] text-slate-400">{l.weight_kg} kg</div>
                        </td>
                        <td className="py-2.5">
                          <span className="text-cyanPulse">{l.predicted_set1}</span> /{' '}
                          <span className="font-bold text-volt">{l.actual_set1}</span>{' '}
                          <span
                            className={`ml-1 text-[10px] ${
                              diff >= 0 ? 'text-emerald-400' : 'text-roseAlert'
                            }`}
                          >
                            ({diff >= 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1)})
                          </span>
                        </td>
                        <td className="py-2.5 font-semibold text-violetSleep">{l.e1rm_kg} kg</td>
                        <td className="py-2.5 text-slate-300">
                          {l.sleep_hours} ชม. ({l.sleep_quality}/5)
                        </td>
                        <td className="py-2.5 text-[11px] text-slate-400">
                          {Math.round(l.calories)} kcal · C {Math.round(l.carbs_g)}g · P{' '}
                          {Math.round(l.protein_g)}g · Caf {Math.round(l.caffeine_mg)}mg
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => onDelete(l.id)}
                            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-roseAlert/15 hover:text-roseAlert"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
