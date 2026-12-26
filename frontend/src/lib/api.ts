import {
  CalibrationInfo,
  MacroTotals,
  ParsedMealItem,
  PredictRequest,
  PredictResponse,
  WorkoutLog,
} from '../types';
import { predictSessionLocal } from './localModel';
import { parseMealTextLocal } from './mealParser';
import { deleteLocalLog, getLocalCalibration, getLocalLogs, saveLocalLog } from './storage';

let apiOnline: boolean | null = null;

async function tryFetch<T>(url: string, options?: RequestInit): Promise<T | null> {
  if (apiOnline === false) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    apiOnline = true;
    return (await res.json()) as T;
  } catch {
    apiOnline = false;
    return null;
  }
}

export async function predictSession(req: PredictRequest): Promise<PredictResponse> {
  const remote = await tryFetch<PredictResponse>('/api/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  if (remote) return remote;
  return predictSessionLocal(req);
}

export async function parseMealText(
  text: string
): Promise<{ items: ParsedMealItem[]; totals: MacroTotals }> {
  const remote = await tryFetch<{ items: ParsedMealItem[]; totals: MacroTotals }>(
    '/api/parse-meal',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    }
  );
  if (remote) {
    return {
      items: remote.items.map((it) => ({
        ...it,
        uid: `${it.food_id}-${Math.random().toString(36).slice(2, 8)}`,
      })),
      totals: remote.totals,
    };
  }
  return parseMealTextLocal(text);
}

export async function fetchWorkouts(): Promise<{
  logs: WorkoutLog[];
  calibration: CalibrationInfo;
  mode: 'api' | 'local';
}> {
  const remote = await tryFetch<{ logs: WorkoutLog[]; calibration: CalibrationInfo }>(
    '/api/workouts'
  );
  if (remote) return { ...remote, mode: 'api' };
  return {
    logs: getLocalLogs(),
    calibration: getLocalCalibration(),
    mode: 'local',
  };
}

export async function createWorkoutLog(
  payload: Omit<WorkoutLog, 'id' | 'created_at' | 'predicted_set1' | 'actual_set1' | 'e1rm_kg'>
): Promise<WorkoutLog> {
  const remote = await tryFetch<WorkoutLog>('/api/workouts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (remote) return remote;
  return saveLocalLog(payload);
}

export async function removeWorkoutLog(id: number): Promise<void> {
  const remote = await tryFetch<{ deleted: boolean }>(`/api/workouts/${id}`, {
    method: 'DELETE',
  });
  if (!remote) {
    deleteLocalLog(id);
  }
}

export function resetApiCheck(): void {
  apiOnline = null;
}
