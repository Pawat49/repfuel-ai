import exercisesData from '../data/exercises.json';
import modelBundleData from '../data/model_bundle.json';
import modelReportData from '../data/model_report.json';
import { Exercise, PredictRequest, PredictResponse, TrainingLevel } from '../types';
import { getLocalCalibration } from './storage';

interface TreeNode {
  f: number[];
  t: number[];
  l: number[];
  r: number[];
  v: number[];
}

interface ModelBundle {
  model_type: string;
  version: string;
  features: string[];
  init_pred: number;
  learning_rate: number;
  n_estimators: number;
  trees: TreeNode[];
}

const LEVEL_MAP: Record<TrainingLevel, number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2,
};

const bundle = modelBundleData as ModelBundle;
const exercises = exercisesData as Exercise[];
const baseMae = modelReportData.selected_metrics.mae;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round(val: number, digits = 1): number {
  const factor = Math.pow(10, digits);
  return Math.round(val * factor) / factor;
}

export function predictRawTree(vec: number[]): number {
  let pred = bundle.init_pred;
  const lr = bundle.learning_rate;
  for (let i = 0; i < bundle.trees.length; i++) {
    const tree = bundle.trees[i];
    let node = 0;
    while (tree.l[node] !== -1) {
      const fIdx = tree.f[node];
      node = vec[fIdx] <= tree.t[node] ? tree.l[node] : tree.r[node];
    }
    pred += lr * tree.v[node];
  }
  return clamp(pred, 0, 42);
}

export function predictSessionLocal(req: PredictRequest): PredictResponse {
  const ex = exercises.find((e) => e.id === req.exercise_id) ?? exercises[0];
  const isFemale = req.sex === 'female' ? 1 : 0;
  const bw = Math.max(30, req.bodyweight_kg);
  const weightKg = req.weight_kg;
  const numSets = clamp(Math.round(req.num_sets), 1, 8);
  const exerciseOrder = clamp(Math.round(req.exercise_order || 1), 1, 6);
  const restSeconds = clamp(Math.round(req.rest_seconds || ex.recommended_rest_sec), 30, 360);
  const sleepHours = req.sleep_hours;
  const sleepQuality = clamp(Math.round(req.sleep_quality || 4), 1, 5);
  const carbsG = req.carbs_g;
  const proteinG = req.protein_g;
  const fatG = req.fat_g;
  const calories = req.calories && req.calories > 0 ? req.calories : 4 * carbsG + 4 * proteinG + 9 * fatG;
  const caffeineMg = req.caffeine_mg || 0;

  let est1rm: number;
  let oneRmSource: string;
  if (req.estimated_1rm_kg && req.estimated_1rm_kg > 0) {
    est1rm = req.estimated_1rm_kg;
    oneRmSource = 'user_custom';
  } else {
    est1rm = Math.max(10, round(bw * ex.bw_ratio[req.sex][req.training_level], 1));
    oneRmSource = 'strength_standard';
  }

  const loadRatio = clamp(weightKg / est1rm, 0.25, 1.08);
  const calibInfo = req.use_personal_calibration
    ? getLocalCalibration(ex.id)
    : { sample_count: 0, calibration_factor: 1.0, personal_mae: null };
  const calibFactor = calibInfo.calibration_factor;

  const buildVec = (overrides: {
    carbsG?: number;
    proteinG?: number;
    fatG?: number;
    calories?: number;
    caffeineMg?: number;
    sleepHours?: number;
    sleepQuality?: number;
    setNumber?: number;
    exerciseOrder?: number;
  }) => {
    const cG = overrides.carbsG ?? carbsG;
    const pG = overrides.proteinG ?? proteinG;
    const fG = overrides.fatG ?? fatG;
    const cal = overrides.calories ?? calories;
    const caf = overrides.caffeineMg ?? caffeineMg;
    const sH = overrides.sleepHours ?? sleepHours;
    const sQ = overrides.sleepQuality ?? sleepQuality;
    const sN = overrides.setNumber ?? 1;
    const eO = overrides.exerciseOrder ?? exerciseOrder;
    const cafPk = caf / bw;
    return [
      loadRatio,
      isFemale,
      bw,
      cG / bw,
      pG / bw,
      fG / bw,
      cal / bw,
      cafPk,
      sH,
      sQ,
      sN,
      eO,
      restSeconds,
      ex.nuzzo_slope,
      ex.fatigue_decay_base,
      ex.glycogen_sensitivity,
      ex.sleep_sensitivity,
      ex.is_compound ? 1 : 0,
      Math.max(0, 7.5 - sH) * cafPk,
      LEVEL_MAP[req.training_level] ?? 1,
    ];
  };

  const sets = [];
  let set1Raw = 0;
  let set1Cal = 0;
  for (let s = 1; s <= numSets; s++) {
    const rawPred = predictRawTree(buildVec({ setNumber: s }));
    const calPred = clamp(rawPred * calibFactor, 0, 42);
    if (s === 1) {
      set1Raw = rawPred;
      set1Cal = calPred;
    }
    const margin = Math.max(0.7, baseMae * (1.25 + 0.04 * calPred));
    const roundedReps = Math.max(0, Math.round(calPred));
    const dropPct = s === 1 || set1Cal <= 0 ? 0 : round((1 - calPred / set1Cal) * 100, 1);
    sets.push({
      set_number: s,
      predicted_reps: round(calPred, 1),
      rounded_reps: roundedReps,
      range_low: Math.max(0, Math.floor(calPred - margin)),
      range_high: Math.ceil(calPred + margin),
      fatigue_drop_pct: Math.max(0, dropPct),
      volume_kg: Math.round(roundedReps * weightKg),
    });
  }

  // Counterfactual factor attribution vs well-rested, well-fed, no-caffeine Set 1
  const baselineDefaults = {
    carbsG: bw * 2.4,
    proteinG: bw * 1.1,
    fatG: bw * 0.65,
    calories: bw * 20.0,
    caffeineMg: 0,
    sleepHours: 7.5,
    sleepQuality: 4,
    setNumber: 1,
    exerciseOrder: 1,
  };
  const baselineSet1 = predictRawTree(buildVec(baselineDefaults));
  const deltaFor = (ov: Parameters<typeof buildVec>[0]) =>
    round(predictRawTree(buildVec({ ...baselineDefaults, ...ov })) - baselineSet1, 2);

  const carbDelta = deltaFor({ carbsG, calories: bw * 20.0 + (carbsG - bw * 2.4) * 4.0 });
  const sleepDelta = deltaFor({ sleepHours, sleepQuality });
  const cafDelta = round(deltaFor({ sleepHours, sleepQuality, caffeineMg }) - sleepDelta, 2);
  const orderDelta = deltaFor({ exerciseOrder });
  const energyDelta = deltaFor({ proteinG, fatG, calories, carbsG: bw * 2.4 });

  const readinessRatio = set1Raw / Math.max(1, baselineSet1);
  const readinessScore = clamp(Math.round(80 + (readinessRatio - 1) * 140), 25, 100);

  const carbsPk = carbsG / bw;
  const cafPk = caffeineMg / bw;
  const tips: string[] = [];
  if (carbsPk < 1.5) {
    const needed = Math.round((2.2 - carbsPk) * bw);
    tips.push(
      `คาร์บยังน้อย (${carbsPk.toFixed(1)} g/kg) — ลองเติมกล้วยหอมหรือขนมปัง ~${needed}g คาร์บ ก่อนซ้อม 30–45 นาที อาจช่วยเพิ่มแรงและจำนวนครั้งได้`
    );
  }
  if (sleepHours < 6.5) {
    tips.push(
      `นอนน้อยกว่าปกติ (${sleepHours.toFixed(1)} ชม.) — ระบบประสาทล้ากว่าเดิม แนะนำลด RIR/ไม่ฝืน failure ทุกเซต และพักระหว่างเซตให้นานขึ้นเล็กน้อย`
    );
  }
  if (cafPk >= 0.8 && cafPk <= 5.5) {
    tips.push(
      `ได้รับคาเฟอีน ${caffeineMg.toFixed(0)} mg (${cafPk.toFixed(1)} mg/kg) — อยู่ในโซนที่ช่วยลดความล้าและประคองจำนวนครั้งในเซตท้ายๆ ได้ดี`
    );
  } else if (cafPk > 6.5) {
    tips.push(
      `คาเฟอีนสูง (${caffeineMg.toFixed(0)} mg / ${cafPk.toFixed(1)} mg/kg) — อาจเริ่มใจสั่นหรือรบกวนการนอนคืนนี้ ควรดื่มน้ำเยอะๆ`
    );
  }
  if (proteinG / bw < 0.7) {
    tips.push(
      `โปรตีนสะสมก่อนซ้อมอยู่ที่ ${proteinG.toFixed(0)}g (${(proteinG / bw).toFixed(1)} g/kg) — หลังซ้อมอย่าลืมเติมโปรตีนให้ถึง ~1.6–2.0 g/kg ต่อวันเพื่อฟื้นฟูกล้ามเนื้อ`
    );
  }
  if (loadRatio > 0.92) {
    tips.push(
      `น้ำหนักที่เล่นคิดเป็น ${(loadRatio * 100).toFixed(0)}% ของ e1RM — หนักมาก แนะนำมี Spotter และวอร์มอัปแบบ Ramp-up ให้ครบ`
    );
  }
  if (tips.length === 0) {
    tips.push('โภชนาการและการพักผ่อนวันนี้อยู่ในโซนสมดุลดีมาก พร้อมดัน Progressive Overload ได้เต็มที่!');
  }

  return {
    exercise: ex,
    estimated_1rm_kg: round(est1rm, 1),
    one_rm_source: oneRmSource,
    load_pct_1rm: round(loadRatio * 100, 1),
    readiness_score: readinessScore,
    baseline_set1_reps: round(baselineSet1, 1),
    sets,
    total_predicted_volume_kg: sets.reduce((acc, s) => acc + s.volume_kg, 0),
    calibration: calibInfo,
    nutrition_per_kg: {
      calories: round(calories, 1),
      carbs_g: round(carbsG, 1),
      protein_g: round(proteinG, 1),
      fat_g: round(fatG, 1),
      caffeine_mg: round(caffeineMg, 1),
      carbs_per_kg: round(carbsPk, 2),
      protein_per_kg: round(proteinG / bw, 2),
      fat_per_kg: round(fatG / bw, 2),
      caffeine_per_kg: round(cafPk, 2),
    },
    factors: [
      { key: 'carbs', label_th: 'คาร์โบไฮเดรต & ไกลโคเจน', label_en: 'Carbs / Glycogen', delta_reps: carbDelta, detail: `${carbsG.toFixed(0)}g (${carbsPk.toFixed(1)} g/kg)` },
      { key: 'caffeine', label_th: 'คาเฟอีน', label_en: 'Caffeine Boost', delta_reps: cafDelta, detail: `${caffeineMg.toFixed(0)}mg (${cafPk.toFixed(1)} mg/kg)` },
      { key: 'sleep', label_th: 'การนอน & ฟื้นตัว', label_en: 'Sleep & Recovery', delta_reps: sleepDelta, detail: `${sleepHours.toFixed(1)} ชม. (คุณภาพ ${sleepQuality}/5)` },
      { key: 'energy', label_th: 'พลังงาน & โปรตีน/ไขมัน', label_en: 'Energy & Protein', delta_reps: energyDelta, detail: `${calories.toFixed(0)} kcal / P ${proteinG.toFixed(0)}g` },
      { key: 'order', label_th: 'ลำดับท่าในวันนี้', label_en: 'Exercise Order', delta_reps: orderDelta, detail: `ท่าที่ ${exerciseOrder} ของวัน` },
    ],
    tips,
    inference_mode: 'in_browser_gbdt',
  };
}
