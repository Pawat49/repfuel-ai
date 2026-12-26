import { CalibrationInfo, WorkoutLog } from '../types';

const LOGS_KEY = 'repfuel_workout_logs_v1';

export function computeE1rm(weightKg: number, reps: number): number {
  if (reps <= 1) return weightKg;
  const epley = weightKg * (1 + reps / 30);
  if (reps <= 12) {
    const brzycki = weightKg * (36 / (37 - reps));
    return Math.round(((epley + brzycki) / 2) * 10) / 10;
  }
  return Math.round(epley * 10) / 10;
}

export function getLocalLogs(): WorkoutLog[] {
  try {
    const raw = localStorage.getItem(LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalLog(
  payload: Omit<WorkoutLog, 'id' | 'created_at' | 'predicted_set1' | 'actual_set1' | 'e1rm_kg'>
): WorkoutLog {
  const existing = getLocalLogs();
  const predS1 = payload.predicted_sets[0] ?? 0;
  const actS1 = payload.actual_sets[0] ?? 0;
  const entry: WorkoutLog = {
    ...payload,
    id: Date.now(),
    created_at: new Date().toISOString(),
    predicted_set1: predS1,
    actual_set1: actS1,
    e1rm_kg: computeE1rm(payload.weight_kg, actS1),
  };
  localStorage.setItem(LOGS_KEY, JSON.stringify([entry, ...existing]));
  return entry;
}

export function deleteLocalLog(id: number): void {
  const filtered = getLocalLogs().filter((l) => l.id !== id);
  localStorage.setItem(LOGS_KEY, JSON.stringify(filtered));
}

export function getLocalCalibration(exerciseId?: string): CalibrationInfo {
  const logs = getLocalLogs();
  const specific = exerciseId
    ? logs.filter((l) => l.exercise_id === exerciseId && l.predicted_set1 > 0)
    : logs.filter((l) => l.predicted_set1 > 0);
  const source = specific.length >= 2 ? specific : logs.filter((l) => l.predicted_set1 > 0);
  if (source.length === 0) {
    return { sample_count: 0, calibration_factor: 1.0, personal_mae: null };
  }
  const ratios = source
    .slice(0, 12)
    .filter((l) => l.predicted_set1 >= 1)
    .map((l) => l.actual_set1 / l.predicted_set1);
  if (ratios.length === 0) {
    return { sample_count: source.length, calibration_factor: 1.0, personal_mae: null };
  }
  const rawRatio = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  const weight = Math.min(1, ratios.length / 6);
  const calib = Math.max(0.72, Math.min(1.3, 1 + weight * (rawRatio - 1)));
  const mae =
    source.reduce((acc, l) => acc + Math.abs(l.actual_set1 - l.predicted_set1), 0) / source.length;
  return {
    sample_count: source.length,
    calibration_factor: Math.round(calib * 1000) / 1000,
    personal_mae: Math.round(mae * 100) / 100,
  };
}
