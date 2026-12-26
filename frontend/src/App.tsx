import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Dumbbell,
  Flame,
  Info,
  Lightbulb,
  Moon,
  Save,
  User,
} from 'lucide-react';
import exercisesData from './data/exercises.json';
import { FactorBreakdown } from './components/FactorBreakdown';
import { EXAMPLE_MEAL_TEXT, MealLogger } from './components/MealLogger';
import { Navbar, TabKey } from './components/Navbar';
import { ProgressView } from './components/ProgressView';
import { ScienceLabView } from './components/ScienceLabView';
import { SetForecastChart } from './components/SetForecastChart';
import {
  createWorkoutLog,
  fetchWorkouts,
  predictSession,
  removeWorkoutLog,
} from './lib/api';
import { predictSessionLocal } from './lib/localModel';
import { parseMealTextLocal, sumMacros } from './lib/mealParser';
import {
  CalibrationInfo,
  Exercise,
  MacroTotals,
  ParsedMealItem,
  PredictResponse,
  Sex,
  TrainingLevel,
  WorkoutLog,
} from './types';

const exercises = exercisesData as Exercise[];

const LEVEL_OPTIONS: { value: TrainingLevel; label: string; hint: string }[] = [
  { value: 'beginner', label: 'มือใหม่', hint: '< 6 เดือน' },
  { value: 'intermediate', label: 'กลาง', hint: '6–24 เดือน' },
  { value: 'advanced', label: 'ขั้นสูง', hint: '2+ ปี' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('predict');

  // Athlete profile
  const [sex, setSex] = useState<Sex>('male');
  const [bodyweightKg, setBodyweightKg] = useState<number>(70);
  const [trainingLevel, setTrainingLevel] = useState<TrainingLevel>('intermediate');
  const [custom1rm, setCustom1rm] = useState<string>('');

  // Exercise & session config
  const [exerciseId, setExerciseId] = useState<string>('bench_press');
  const [weightKg, setWeightKg] = useState<number>(50);
  const [numSets, setNumSets] = useState<number>(4);
  const [exerciseOrder, setExerciseOrder] = useState<number>(1);
  const [restSeconds, setRestSeconds] = useState<number>(180);

  // Sleep & recovery
  const [sleepHours, setSleepHours] = useState<number>(7.0);
  const [sleepQuality, setSleepQuality] = useState<number>(4);

  // Meals (pre-loaded with user's exact example!)
  const initialParsed = useMemo(() => parseMealTextLocal(EXAMPLE_MEAL_TEXT), []);
  const [mealText, setMealText] = useState<string>(EXAMPLE_MEAL_TEXT);
  const [mealItems, setMealItems] = useState<ParsedMealItem[]>(initialParsed.items);
  const [manualOverride, setManualOverride] = useState<boolean>(false);
  const [manualMacros, setManualMacros] = useState<MacroTotals>(initialParsed.totals);

  const activeTotals = useMemo(
    () => (manualOverride ? manualMacros : sumMacros(mealItems)),
    [manualOverride, manualMacros, mealItems]
  );

  // Prediction state (seeded synchronously from exact in-browser GBDT for zero flicker!)
  const [prediction, setPrediction] = useState<PredictResponse>(() =>
    predictSessionLocal({
      exercise_id: 'bench_press',
      weight_kg: 50,
      num_sets: 4,
      exercise_order: 1,
      rest_seconds: 180,
      sex: 'male',
      bodyweight_kg: 70,
      training_level: 'intermediate',
      sleep_hours: 7.0,
      sleep_quality: 4,
      carbs_g: initialParsed.totals.carbs_g,
      protein_g: initialParsed.totals.protein_g,
      fat_g: initialParsed.totals.fat_g,
      calories: initialParsed.totals.calories,
      caffeine_mg: initialParsed.totals.caffeine_mg,
      use_personal_calibration: true,
    })
  );

  // Workout logs
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [calibration, setCalibration] = useState<CalibrationInfo>({
    sample_count: 0,
    calibration_factor: 1.0,
    personal_mae: null,
  });
  const [storageMode, setStorageMode] = useState<'api' | 'local'>('local');

  // Actual workout logging modal/inline drawer
  const [showLogForm, setShowLogForm] = useState(false);
  const [actualInputs, setActualInputs] = useState<string[]>([]);
  const [logSavedToast, setLogSavedToast] = useState(false);
  const [useCalibration, setUseCalibration] = useState(true);

  const selectedExercise = useMemo(
    () => exercises.find((e) => e.id === exerciseId) ?? exercises[0],
    [exerciseId]
  );

  // Load workouts on mount
  useEffect(() => {
    fetchWorkouts().then((res) => {
      setLogs(res.logs);
      setCalibration(res.calibration);
      setStorageMode(res.mode);
    });
  }, []);

  // Re-run prediction smoothly whenever inputs change
  useEffect(() => {
    const parsed1rm = custom1rm.trim() ? Number(custom1rm) : null;
    const req = {
      exercise_id: exerciseId,
      weight_kg: Math.max(2.5, weightKg),
      num_sets: numSets,
      exercise_order: exerciseOrder,
      rest_seconds: restSeconds,
      sex,
      bodyweight_kg: Math.max(30, bodyweightKg),
      training_level: trainingLevel,
      estimated_1rm_kg: parsed1rm && parsed1rm > 0 ? parsed1rm : null,
      sleep_hours: sleepHours,
      sleep_quality: sleepQuality,
      carbs_g: activeTotals.carbs_g,
      protein_g: activeTotals.protein_g,
      fat_g: activeTotals.fat_g,
      calories: activeTotals.calories,
      caffeine_mg: activeTotals.caffeine_mg,
      use_personal_calibration: useCalibration,
    };

    const timer = setTimeout(() => {
      predictSession(req).then((res) => setPrediction(res));
    }, 90);
    return () => clearTimeout(timer);
  }, [
    exerciseId,
    weightKg,
    numSets,
    exerciseOrder,
    restSeconds,
    sex,
    bodyweightKg,
    trainingLevel,
    custom1rm,
    sleepHours,
    sleepQuality,
    activeTotals,
    useCalibration,
    logs.length,
  ]);

  function handleExerciseChange(newId: string) {
    setExerciseId(newId);
    const ex = exercises.find((e) => e.id === newId);
    if (ex) {
      setWeightKg(ex.default_weight_kg);
      setRestSeconds(ex.recommended_rest_sec);
    }
  }

  function handleOpenLogForm() {
    setActualInputs(prediction.sets.map((s) => String(s.rounded_reps)));
    setShowLogForm(!showLogForm);
  }

  async function handleSaveWorkoutLog() {
    const actualSets = actualInputs.map((v) => Math.max(0, Number(v) || 0));
    await createWorkoutLog({
      exercise_id: exerciseId,
      exercise_name: selectedExercise.name_th,
      weight_kg: weightKg,
      sex,
      bodyweight_kg: bodyweightKg,
      training_level: trainingLevel,
      sleep_hours: sleepHours,
      sleep_quality: sleepQuality,
      calories: activeTotals.calories,
      carbs_g: activeTotals.carbs_g,
      protein_g: activeTotals.protein_g,
      fat_g: activeTotals.fat_g,
      caffeine_mg: activeTotals.caffeine_mg,
      meals_text: mealText,
      predicted_sets: prediction.sets.map((s) => s.predicted_reps),
      actual_sets: actualSets,
      notes: '',
    });
    const refreshed = await fetchWorkouts();
    setLogs(refreshed.logs);
    setCalibration(refreshed.calibration);
    setStorageMode(refreshed.mode);
    setShowLogForm(false);
    setLogSavedToast(true);
    setTimeout(() => setLogSavedToast(false), 3200);
  }

  async function handleDeleteLog(id: number) {
    await removeWorkoutLog(id);
    const refreshed = await fetchWorkouts();
    setLogs(refreshed.logs);
    setCalibration(refreshed.calibration);
  }

  const set1 = prediction.sets[0];
  const readinessColor =
    prediction.readiness_score >= 82
      ? 'text-volt'
      : prediction.readiness_score >= 65
      ? 'text-amberFuel'
      : 'text-roseAlert';

  return (
    <div className="min-h-screen pb-14">
      <Navbar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        inferenceMode={prediction.inference_mode}
        logCount={logs.length}
      />

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {logSavedToast && (
          <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/90 px-4 py-3 text-xs font-medium text-emerald-200 shadow-xl backdrop-blur-md">
            <CheckCircle2 className="h-4 w-4 text-volt" />
            บันทึกผลการซ้อมแล้ว! AI นำไปปรับจูน Calibration ของคุณเรียบร้อย
          </div>
        )}

        {activeTab === 'predict' && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* LEFT COLUMN: INPUTS */}
            <div className="space-y-5 lg:col-span-6">
              {/* 1. Profile Card */}
              <section className="card-glass rounded-2xl p-5">
                <div className="mb-3.5 flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyanPulse/15 text-cyanPulse">
                    <User className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-white">ข้อมูลร่างกายของคุณ</h2>
                    <p className="text-xs text-slate-400">
                      ใช้ประเมินความแข็งแรงพื้นฐานและอัตราการทนความล้าตามเพศ
                    </p>
                  </div>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <span className="mb-1.5 block text-xs text-slate-400">เพศ</span>
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-borderSubtle bg-obsidian p-1">
                      {(
                        [
                          { v: 'male', label: 'ชาย (Male)' },
                          { v: 'female', label: 'หญิง (Female)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.v}
                          type="button"
                          onClick={() => setSex(opt.v)}
                          className={`rounded-lg py-1.5 text-xs font-medium transition ${
                            sex === opt.v
                              ? 'bg-volt text-obsidian'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block">
                    <span className="mb-1.5 block text-xs text-slate-400">น้ำหนักตัว (kg)</span>
                    <input
                      type="number"
                      min={35}
                      max={180}
                      step={0.5}
                      value={bodyweightKg}
                      onChange={(e) => setBodyweightKg(Number(e.target.value) || 60)}
                      className="w-full rounded-xl border border-borderSubtle bg-obsidian px-3.5 py-2 text-sm font-semibold text-white outline-none focus:border-volt/60"
                    />
                  </label>
                </div>

                <div className="mt-3.5 grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <span className="mb-1.5 block text-xs text-slate-400">ประสบการณ์เวทเทรนนิ่ง</span>
                    <div className="grid grid-cols-3 gap-1 rounded-xl border border-borderSubtle bg-obsidian p-1">
                      {LEVEL_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setTrainingLevel(opt.value)}
                          className={`rounded-lg py-1.5 text-center text-[11px] font-medium transition ${
                            trainingLevel === opt.value
                              ? 'bg-surfaceHover text-volt ring-1 ring-volt/40'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <div>{opt.label}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block">
                    <span className="mb-1.5 flex items-center justify-between text-xs text-slate-400">
                      <span>1RM ของท่านี้ (ไม่บังคับ)</span>
                      <span className="text-[10px] text-slate-500">
                        ค่าประเมิน: {prediction.estimated_1rm_kg} kg
                      </span>
                    </span>
                    <input
                      type="number"
                      min={10}
                      max={400}
                      step={2.5}
                      value={custom1rm}
                      onChange={(e) => setCustom1rm(e.target.value)}
                      placeholder={`Auto (${prediction.estimated_1rm_kg} kg)`}
                      className="w-full rounded-xl border border-borderSubtle bg-obsidian px-3.5 py-2 text-sm text-white placeholder-slate-600 outline-none focus:border-volt/60"
                    />
                  </label>
                </div>
              </section>

              {/* 2. Exercise & Set Config */}
              <section className="card-glass rounded-2xl p-5">
                <div className="mb-3.5 flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-volt/15 text-volt">
                    <Dumbbell className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-white">ท่าออกกำลังกายและน้ำหนักที่เล่น</h2>
                    <p className="text-xs text-slate-400">
                      เลือกท่า น้ำหนัก จำนวนเซต และลำดับท่าในวันนั้น
                    </p>
                  </div>
                </div>

                <div className="space-y-3.5">
                  <label className="block">
                    <span className="mb-1.5 block text-xs text-slate-400">ท่าออกกำลังกาย</span>
                    <select
                      value={exerciseId}
                      onChange={(e) => handleExerciseChange(e.target.value)}
                      className="w-full rounded-xl border border-borderSubtle bg-obsidian px-3.5 py-2.5 text-sm font-medium text-white outline-none focus:border-volt/60"
                    >
                      {exercises.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.name_th}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <label className="block">
                      <span className="mb-1 block text-xs text-slate-400">น้ำหนัก (kg)</span>
                      <input
                        type="number"
                        min={2.5}
                        max={400}
                        step={2.5}
                        value={weightKg}
                        onChange={(e) => setWeightKg(Number(e.target.value) || 20)}
                        className="w-full rounded-xl border border-borderSubtle bg-obsidian px-3 py-2 text-sm font-bold text-volt outline-none focus:border-volt/60"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs text-slate-400">จำนวนเซต</span>
                      <select
                        value={numSets}
                        onChange={(e) => setNumSets(Number(e.target.value))}
                        className="w-full rounded-xl border border-borderSubtle bg-obsidian px-3 py-2 text-sm text-white outline-none focus:border-volt/60"
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                          <option key={n} value={n}>
                            {n} เซต
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs text-slate-400">ท่าที่ของวัน</span>
                      <select
                        value={exerciseOrder}
                        onChange={(e) => setExerciseOrder(Number(e.target.value))}
                        className="w-full rounded-xl border border-borderSubtle bg-obsidian px-3 py-2 text-sm text-white outline-none focus:border-volt/60"
                      >
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            ท่าที่ {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs text-slate-400">พัก (วินาที)</span>
                      <input
                        type="number"
                        min={30}
                        max={360}
                        step={15}
                        value={restSeconds}
                        onChange={(e) => setRestSeconds(Number(e.target.value) || 120)}
                        className="w-full rounded-xl border border-borderSubtle bg-obsidian px-3 py-2 text-sm text-white outline-none focus:border-volt/60"
                      />
                    </label>
                  </div>
                </div>
              </section>

              {/* 3. Sleep & Recovery */}
              <section className="card-glass rounded-2xl p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violetSleep/15 text-violetSleep">
                      <Moon className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-white">การนอนเมื่อคืน</h2>
                      <p className="text-xs text-slate-400">มีผลโดยตรงต่อ CNS Drive และความล้าสะสม</p>
                    </div>
                  </div>
                  <span className="font-display text-lg font-bold text-violetSleep">
                    {sleepHours.toFixed(1)} ชม.
                  </span>
                </div>

                <input
                  type="range"
                  min={3}
                  max={10}
                  step={0.5}
                  value={sleepHours}
                  onChange={(e) => setSleepHours(Number(e.target.value))}
                  className="rep-slider w-full"
                />
                <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                  <span>3 ชม. (อดนอนหนัก)</span>
                  <span>7.5 ชม. (พอดี)</span>
                  <span>10 ชม.</span>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs text-slate-400">คุณภาพการนอน</span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setSleepQuality(q)}
                        className={`h-7 w-7 rounded-lg text-xs font-semibold transition ${
                          sleepQuality === q
                            ? 'bg-violetSleep text-obsidian'
                            : 'border border-borderSubtle bg-obsidian text-slate-400 hover:text-white'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* 4. Smart Meal Logger */}
              <MealLogger
                mealText={mealText}
                onMealTextChange={setMealText}
                items={mealItems}
                onItemsChange={setMealItems}
                totals={activeTotals}
                manualOverride={manualOverride}
                onManualOverrideChange={setManualOverride}
                manualMacros={manualMacros}
                onManualMacrosChange={setManualMacros}
                bodyweightKg={bodyweightKg}
              />
            </div>

            {/* RIGHT COLUMN: LIVE PREDICTION DASHBOARD */}
            <div className="space-y-5 lg:col-span-6">
              {/* HERO PREDICTION CARD */}
              <div className="card-glass relative overflow-hidden rounded-3xl border border-volt/25 p-6 shadow-glow">
                <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-volt/10 blur-3xl" />

                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-volt/15 px-2.5 py-0.5 text-[11px] font-semibold text-volt">
                      <Flame className="h-3.5 w-3.5" />
                      เซตที่ 1 · ท่าที่ {exerciseOrder} ของวัน
                    </div>
                    <h2 className="mt-2 text-lg font-bold text-white">
                      {selectedExercise.name_th}
                    </h2>
                    <p className="text-xs text-slate-400">
                      น้ำหนัก <strong className="text-slate-200">{weightKg} kg</strong> (
                      <span className="text-cyanPulse">{prediction.load_pct_1rm}% ของ e1RM</span>{' '}
                      {prediction.estimated_1rm_kg} kg)
                    </p>
                  </div>

                  <div className="rounded-2xl border border-borderSubtle bg-obsidian/80 px-4 py-2.5 text-center">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Readiness
                    </div>
                    <div className={`font-display text-2xl font-bold ${readinessColor}`}>
                      {prediction.readiness_score}
                      <span className="text-xs text-slate-500">/100</span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-borderSubtle/70 pt-5">
                  <div>
                    <div className="text-xs text-slate-400">คาดว่าจะยกได้ (ถึง Failure)</div>
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-display text-6xl font-bold tracking-tight text-volt">
                        {set1.rounded_reps}
                      </span>
                      <span className="text-lg font-medium text-slate-300">ครั้ง</span>
                      <span className="rounded-full border border-borderSubtle bg-surface px-2.5 py-0.5 text-xs text-slate-300">
                        ค่าแม่น: {set1.predicted_reps.toFixed(1)} · ช่วง {set1.range_low}–
                        {set1.range_high}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-[11px] text-slate-400">Volume รวม {numSets} เซต</div>
                    <div className="font-display text-xl font-bold text-white">
                      {prediction.total_predicted_volume_kg.toLocaleString()}{' '}
                      <span className="text-xs font-normal text-slate-400">kg</span>
                    </div>
                  </div>
                </div>

                {/* Personal calibration toggle */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle/80 bg-obsidian/55 px-3 py-2 text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Info className="h-3.5 w-3.5 text-cyanPulse" />
                    {prediction.calibration.sample_count > 0 ? (
                      <span>
                        ปรับจูนด้วยประวัติของคุณแล้ว ({prediction.calibration.sample_count} ครั้ง ·{' '}
                        <strong className="text-volt">
                          {prediction.calibration.calibration_factor.toFixed(2)}×
                        </strong>
                        )
                      </span>
                    ) : (
                      <span>ยังไม่มีประวัติส่วนตัว — ใช้ค่าเฉลี่ยจากโมเดลวิทยาศาสตร์การกีฬา</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenLogForm}
                    className="inline-flex items-center gap-1 rounded-lg bg-surfaceHover px-2.5 py-1 font-medium text-volt transition hover:bg-volt hover:text-obsidian"
                  >
                    <Save className="h-3 w-3" />
                    บันทึกผลจริงหลังเล่น
                  </button>
                </div>

                {/* Inline actual workout logger */}
                {showLogForm && (
                  <div className="mt-3 rounded-2xl border border-volt/30 bg-obsidian/90 p-4">
                    <div className="mb-2 text-xs font-semibold text-white">
                      กรอกจำนวนครั้งที่เล่นได้จริงแต่ละเซต (เพื่อให้ AI เรียนรู้ร่างกายคุณ)
                    </div>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {prediction.sets.map((s, idx) => (
                        <label key={s.set_number} className="block text-center">
                          <span className="mb-1 block text-[10px] text-slate-400">
                            Set {s.set_number}
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            value={actualInputs[idx] ?? ''}
                            onChange={(e) => {
                              const next = [...actualInputs];
                              next[idx] = e.target.value;
                              setActualInputs(next);
                            }}
                            className="w-full rounded-lg border border-borderSubtle bg-surface px-2 py-1.5 text-center text-sm font-bold text-volt outline-none focus:border-volt"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowLogForm(false)}
                        className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveWorkoutLog}
                        className="rounded-lg bg-volt px-4 py-1.5 text-xs font-semibold text-obsidian hover:bg-voltDim"
                      >
                        บันทึกเข้า Progress Tracker
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Set-by-set chart & table */}
              <SetForecastChart sets={prediction.sets} weightKg={weightKg} />

              {/* Factor breakdown */}
              <FactorBreakdown
                factors={prediction.factors}
                baselineSet1={prediction.baseline_set1_reps}
              />

              {/* Actionable Tips */}
              <div className="card-glass rounded-2xl p-5">
                <div className="mb-2.5 flex items-center gap-2">
                  <Lightbulb className="h-4 w-4 text-amberFuel" />
                  <h3 className="text-sm font-semibold text-white">คำแนะนำสำหรับเซสชันวันนี้</h3>
                </div>
                <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
                  {prediction.tips.map((tip, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 rounded-xl border border-borderSubtle/70 bg-obsidian/50 px-3 py-2"
                    >
                      <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-volt" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'progress' && (
          <ProgressView
            logs={logs}
            calibration={calibration}
            storageMode={storageMode}
            onDelete={handleDeleteLog}
          />
        )}

        {activeTab === 'science' && <ScienceLabView />}
      </main>
    </div>
  );
}
