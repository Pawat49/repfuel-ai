"""SQLite storage for workout logs, predictions, and personal calibration."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).resolve().parent / "repfuel.db"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS workout_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                exercise_id TEXT NOT NULL,
                exercise_name TEXT NOT NULL,
                weight_kg REAL NOT NULL,
                sex TEXT NOT NULL,
                bodyweight_kg REAL NOT NULL,
                training_level TEXT NOT NULL,
                sleep_hours REAL NOT NULL,
                sleep_quality INTEGER NOT NULL,
                calories REAL NOT NULL,
                carbs_g REAL NOT NULL,
                protein_g REAL NOT NULL,
                fat_g REAL NOT NULL,
                caffeine_mg REAL NOT NULL,
                meals_text TEXT,
                predicted_sets_json TEXT NOT NULL,
                actual_sets_json TEXT NOT NULL,
                predicted_set1 REAL NOT NULL,
                actual_set1 REAL NOT NULL,
                e1rm_kg REAL NOT NULL,
                notes TEXT
            )
            """
        )
        conn.commit()


def compute_e1rm(weight_kg: float, reps: float) -> float:
    """Epley/Brzycki average for realistic estimated 1RM."""
    if reps <= 0:
        return weight_kg
    if reps == 1:
        return weight_kg
    epley = weight_kg * (1.0 + reps / 30.0)
    if reps <= 12:
        brzycki = weight_kg * (36.0 / (37.0 - reps))
        return round((epley + brzycki) / 2.0, 1)
    return round(epley, 1)


def create_workout_log(payload: dict[str, Any]) -> dict[str, Any]:
    init_db()
    predicted_sets: list[float] = [float(x) for x in payload["predicted_sets"]]
    actual_sets: list[float] = [float(x) for x in payload["actual_sets"]]
    pred_s1 = predicted_sets[0] if predicted_sets else 0.0
    act_s1 = actual_sets[0] if actual_sets else 0.0
    e1rm = compute_e1rm(float(payload["weight_kg"]), act_s1)
    now = datetime.now(timezone.utc).isoformat()

    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO workout_logs (
                created_at, exercise_id, exercise_name, weight_kg, sex, bodyweight_kg,
                training_level, sleep_hours, sleep_quality, calories, carbs_g, protein_g,
                fat_g, caffeine_mg, meals_text, predicted_sets_json, actual_sets_json,
                predicted_set1, actual_set1, e1rm_kg, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                now,
                payload["exercise_id"],
                payload["exercise_name"],
                float(payload["weight_kg"]),
                payload["sex"],
                float(payload["bodyweight_kg"]),
                payload["training_level"],
                float(payload["sleep_hours"]),
                int(payload["sleep_quality"]),
                float(payload["calories"]),
                float(payload["carbs_g"]),
                float(payload["protein_g"]),
                float(payload["fat_g"]),
                float(payload["caffeine_mg"]),
                payload.get("meals_text", ""),
                json.dumps(predicted_sets),
                json.dumps(actual_sets),
                pred_s1,
                act_s1,
                e1rm,
                payload.get("notes", ""),
            ),
        )
        conn.commit()
        row_id = cur.lastrowid
    return get_workout_log(int(row_id))  # type: ignore[return-value]


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "created_at": row["created_at"],
        "exercise_id": row["exercise_id"],
        "exercise_name": row["exercise_name"],
        "weight_kg": row["weight_kg"],
        "sex": row["sex"],
        "bodyweight_kg": row["bodyweight_kg"],
        "training_level": row["training_level"],
        "sleep_hours": row["sleep_hours"],
        "sleep_quality": row["sleep_quality"],
        "calories": row["calories"],
        "carbs_g": row["carbs_g"],
        "protein_g": row["protein_g"],
        "fat_g": row["fat_g"],
        "caffeine_mg": row["caffeine_mg"],
        "meals_text": row["meals_text"],
        "predicted_sets": json.loads(row["predicted_sets_json"]),
        "actual_sets": json.loads(row["actual_sets_json"]),
        "predicted_set1": row["predicted_set1"],
        "actual_set1": row["actual_set1"],
        "e1rm_kg": row["e1rm_kg"],
        "notes": row["notes"],
    }


def get_workout_log(log_id: int) -> dict[str, Any] | None:
    init_db()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM workout_logs WHERE id = ?", (log_id,)).fetchone()
    return _row_to_dict(row) if row else None


def list_workout_logs(limit: int = 100) -> list[dict[str, Any]]:
    init_db()
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM workout_logs ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
    return [_row_to_dict(r) for r in rows]


def delete_workout_log(log_id: int) -> bool:
    init_db()
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM workout_logs WHERE id = ?", (log_id,))
        conn.commit()
    return cur.rowcount > 0


def get_calibration_stats(exercise_id: str | None = None) -> dict[str, Any]:
    """Compute personal prediction error and multiplicative calibration ratio."""
    logs = list_workout_logs(limit=200)
    if exercise_id:
        filtered = [l for l in logs if l["exercise_id"] == exercise_id and l["predicted_set1"] > 0]
    else:
        filtered = [l for l in logs if l["predicted_set1"] > 0]

    # Fall back to global logs if <2 exercise-specific entries
    source = filtered if len(filtered) >= 2 else [l for l in logs if l["predicted_set1"] > 0]
    if not source:
        return {"sample_count": 0, "calibration_factor": 1.0, "personal_mae": None}

    ratios = [l["actual_set1"] / l["predicted_set1"] for l in source[:12] if l["predicted_set1"] >= 1.0]
    if not ratios:
        return {"sample_count": len(source), "calibration_factor": 1.0, "personal_mae": None}

    raw_ratio = sum(ratios) / len(ratios)
    # Shrinkage toward 1.0 so small samples never wildly swing predictions
    weight = min(1.0, len(ratios) / 6.0)
    calib = max(0.72, min(1.30, 1.0 + weight * (raw_ratio - 1.0)))
    mae = sum(abs(l["actual_set1"] - l["predicted_set1"]) for l in source) / len(source)

    return {
        "sample_count": len(source),
        "calibration_factor": round(calib, 3),
        "personal_mae": round(mae, 2),
    }
