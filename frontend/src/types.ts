export type Sex = 'male' | 'female';
export type TrainingLevel = 'beginner' | 'intermediate' | 'advanced';

export interface Exercise {
  id: string;
  name_th: string;
  name_en: string;
  category: string;
  is_compound: boolean;
  nuzzo_slope: number;
  fatigue_decay_base: number;
  glycogen_sensitivity: number;
  sleep_sensitivity: number;
  bw_ratio: Record<Sex, Record<TrainingLevel, number>>;
  default_weight_kg: number;
  recommended_rest_sec: number;
}

export interface FoodItemDB {
  id: string;
  name_th: string;
  name_en: string;
  aliases: string[];
  category: string;
  default_grams: number;
  serving_label: string;
  kcal_per_100g: number;
  carbs_per_100g: number;
  protein_per_100g: number;
  fat_per_100g: number;
  caffeine_mg_per_100g: number;
  sugar_per_100g: number;
  fiber_per_100g: number;
}

export interface ParsedMealItem {
  uid?: string;
  food_id: string;
  name_th: string;
  name_en: string;
  category: string;
  meal: string;
  grams: number;
  calories: number;
  carbs_g: number;
  protein_g: number;
  fat_g: number;
  caffeine_mg: number;
  sugar_g: number;
  fiber_g: number;
}

export interface MacroTotals {
  calories: number;
  carbs_g: number;
  protein_g: number;
  fat_g: number;
  caffeine_mg: number;
  sugar_g: number;
  fiber_g: number;
}

export interface PredictRequest {
  exercise_id: string;
  weight_kg: number;
  num_sets: number;
  exercise_order: number;
  rest_seconds: number;
  sex: Sex;
  bodyweight_kg: number;
  training_level: TrainingLevel;
  estimated_1rm_kg?: number | null;
  sleep_hours: number;
  sleep_quality: number;
  carbs_g: number;
  protein_g: number;
  fat_g: number;
  calories?: number;
  caffeine_mg: number;
  use_personal_calibration: boolean;
}

export interface SetForecast {
  set_number: number;
  predicted_reps: number;
  rounded_reps: number;
  range_low: number;
  range_high: number;
  fatigue_drop_pct: number;
  volume_kg: number;
}

export interface FactorItem {
  key: string;
  label_th: string;
  label_en: string;
  delta_reps: number;
  detail: string;
}

export interface CalibrationInfo {
  sample_count: number;
  calibration_factor: number;
  personal_mae: number | null;
}

export interface PredictResponse {
  exercise: Exercise;
  estimated_1rm_kg: number;
  one_rm_source: string;
  load_pct_1rm: number;
  readiness_score: number;
  baseline_set1_reps: number;
  sets: SetForecast[];
  total_predicted_volume_kg: number;
  calibration: CalibrationInfo;
  nutrition_per_kg: {
    calories: number;
    carbs_g: number;
    protein_g: number;
    fat_g: number;
    caffeine_mg: number;
    carbs_per_kg: number;
    protein_per_kg: number;
    fat_per_kg: number;
    caffeine_per_kg: number;
  };
  factors: FactorItem[];
  tips: string[];
  inference_mode: 'python_sklearn_api' | 'in_browser_gbdt';
}

export interface WorkoutLog {
  id: number;
  created_at: string;
  exercise_id: string;
  exercise_name: string;
  weight_kg: number;
  sex: Sex;
  bodyweight_kg: number;
  training_level: TrainingLevel;
  sleep_hours: number;
  sleep_quality: number;
  calories: number;
  carbs_g: number;
  protein_g: number;
  fat_g: number;
  caffeine_mg: number;
  meals_text: string;
  predicted_sets: number[];
  actual_sets: number[];
  predicted_set1: number;
  actual_set1: number;
  e1rm_kg: number;
  notes: string;
}

export interface ModelBenchmark {
  name: string;
  mae: number;
  rmse: number;
  r2: number;
  within_1_rep_pct: number;
  within_2_rep_pct: number;
  train_time_sec: number;
}

export interface ModelReport {
  project: string;
  trained_at: string;
  dataset: {
    total_sets: number;
    train_sets: number;
    test_sets: number;
    sessions: number;
    exercises: number;
    split_method: string;
    source_note: string;
  };
  selected_model: string;
  selected_metrics: {
    mae: number;
    rmse: number;
    r2: number;
    within_1_rep_pct: number;
    within_2_rep_pct: number;
  };
  benchmarks: ModelBenchmark[];
  feature_importances: { feature: string; importance: number; gini_importance: number }[];
  rep_range_accuracy: { range: string; count: number; mae: number; within_1_rep_pct: number }[];
  calibration_points: { actual: number; predicted: number }[];
  references: { title: string; authors: string; journal: string; finding: string }[];
  model_bundle_kb: number;
}
