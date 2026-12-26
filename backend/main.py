"""FastAPI server for RepFuel AI."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.database import (
    create_workout_log,
    delete_workout_log,
    get_calibration_stats,
    init_db,
    list_workout_logs,
)
from backend.food_parser import load_foods, parse_meal_text
from backend.predictor import RepFuelPredictor, load_model_report

ROOT = Path(__file__).resolve().parent.parent
EXERCISES_PATH = ROOT / "data" / "exercises.json"
FRONTEND_DIST = ROOT / "frontend" / "dist"

app = FastAPI(
    title="RepFuel AI API",
    description="Gym repetition & set-fatigue predictor powered by sports-science ML.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()
predictor = RepFuelPredictor()


class ParseMealRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)


class PredictRequest(BaseModel):
    exercise_id: str = "bench_press"
    weight_kg: float = Field(..., gt=0, le=500)
    num_sets: int = Field(default=4, ge=1, le=8)
    exercise_order: int = Field(default=1, ge=1, le=6)
    rest_seconds: int | None = Field(default=None, ge=30, le=360)
    sex: Literal["male", "female"] = "male"
    bodyweight_kg: float = Field(..., gt=25, le=220)
    training_level: Literal["beginner", "intermediate", "advanced"] = "intermediate"
    estimated_1rm_kg: float | None = Field(default=None, gt=0, le=500)
    sleep_hours: float = Field(..., ge=0, le=16)
    sleep_quality: int = Field(default=4, ge=1, le=5)
    carbs_g: float = Field(..., ge=0, le=1500)
    protein_g: float = Field(..., ge=0, le=600)
    fat_g: float = Field(..., ge=0, le=500)
    calories: float | None = Field(default=None, ge=0, le=10000)
    caffeine_mg: float = Field(default=0.0, ge=0, le=1500)
    use_personal_calibration: bool = True


class WorkoutLogRequest(BaseModel):
    exercise_id: str
    exercise_name: str
    weight_kg: float
    sex: Literal["male", "female"]
    bodyweight_kg: float
    training_level: Literal["beginner", "intermediate", "advanced"]
    sleep_hours: float
    sleep_quality: int = 4
    calories: float
    carbs_g: float
    protein_g: float
    fat_g: float
    caffeine_mg: float = 0.0
    meals_text: str = ""
    predicted_sets: list[float]
    actual_sets: list[float]
    notes: str = ""


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "model": predictor.metrics, "service": "RepFuel AI"}


@app.get("/api/exercises")
def get_exercises() -> list[dict[str, Any]]:
    with EXERCISES_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


@app.get("/api/foods")
def get_foods() -> list[dict[str, Any]]:
    return load_foods()


@app.post("/api/parse-meal")
def api_parse_meal(req: ParseMealRequest) -> dict[str, Any]:
    return parse_meal_text(req.text)


@app.post("/api/predict")
def api_predict(req: PredictRequest) -> dict[str, Any]:
    try:
        return predictor.predict_session(req.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/workouts")
def api_list_workouts() -> dict[str, Any]:
    logs = list_workout_logs(limit=150)
    calib = get_calibration_stats()
    return {"logs": logs, "calibration": calib}


@app.post("/api/workouts")
def api_create_workout(req: WorkoutLogRequest) -> dict[str, Any]:
    return create_workout_log(req.model_dump())


@app.delete("/api/workouts/{log_id}")
def api_delete_workout(log_id: int) -> dict[str, bool]:
    deleted = delete_workout_log(log_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Workout log not found")
    return {"deleted": True}


@app.get("/api/model-info")
def api_model_info() -> dict[str, Any]:
    return load_model_report()


# Serve built frontend seamlessly when present
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str) -> FileResponse:
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
