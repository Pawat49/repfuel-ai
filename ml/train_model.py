"""Train and benchmark ML models for RepFuel AI, then export artifacts.

Trains:
1. Ridge Regression (linear baseline)
2. MLP Neural Network (scikit-learn)
3. Random Forest Regressor
4. Gradient Boosting Regressor (selected for exact cross-platform JSON tree export)

Uses GroupShuffleSplit by session_id so sets from the same lifter/day never leak
across train and test folds.
"""

from __future__ import annotations

import json
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.inspection import permutation_importance
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from sports_science_data import FEATURE_NAMES, generate_dataset

ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS_DIR = ROOT / "ml" / "artifacts"
FRONTEND_DATA_DIR = ROOT / "frontend" / "src" / "data"


def export_gbr_to_json(model: GradientBoostingRegressor, feature_names: list[str]) -> dict[str, Any]:
    """Export a fitted GradientBoostingRegressor to a compact exact JSON tree format."""
    init_pred = float(model.init_.constant_.ravel()[0])
    lr = float(model.learning_rate)

    trees: list[dict[str, list[Any]]] = []
    for stage in model.estimators_:
        tree = stage[0].tree_
        trees.append(
            {
                "f": [int(x) for x in tree.feature],
                "t": [round(float(x), 5) for x in tree.threshold],
                "l": [int(x) for x in tree.children_left],
                "r": [int(x) for x in tree.children_right],
                "v": [round(float(x), 5) for x in tree.value.ravel()],
            }
        )

    return {
        "model_type": "GradientBoostingRegressor",
        "version": "1.0.0",
        "features": feature_names,
        "init_pred": round(init_pred, 6),
        "learning_rate": round(lr, 6),
        "n_estimators": len(trees),
        "trees": trees,
    }


def evaluate_predictions(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    abs_err = np.abs(y_true - y_pred)
    return {
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 4),
        "rmse": round(float(np.sqrt(mean_squared_error(y_true, y_pred))), 4),
        "r2": round(float(r2_score(y_true, y_pred)), 5),
        "within_1_rep_pct": round(float(np.mean(abs_err <= 1.0) * 100.0), 2),
        "within_2_rep_pct": round(float(np.mean(abs_err <= 2.0) * 100.0), 2),
    }


def main() -> None:
    t0 = time.time()
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    FRONTEND_DATA_DIR.mkdir(parents=True, exist_ok=True)

    print("Generating scientifically calibrated dataset (8,500 sessions)...")
    df = generate_dataset(n_sessions=8500, seed=42)
    X = df[FEATURE_NAMES].to_numpy(dtype=np.float64)
    y = df["reps_to_failure"].to_numpy(dtype=np.float64)
    groups = df["session_id"].to_numpy()

    splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=42)
    train_idx, test_idx = next(splitter.split(X, y, groups))
    X_train, X_test = X[train_idx], X[test_idx]
    y_train, y_test = y[train_idx], y[test_idx]
    print(f"Dataset size: {len(df):,} sets | Train: {len(X_train):,} | Test: {len(X_test):,}")

    candidates: dict[str, Any] = {
        "Ridge Regression (Baseline)": Pipeline(
            [("scaler", StandardScaler()), ("model", Ridge(alpha=1.0))]
        ),
        "MLP Neural Network": Pipeline(
            [
                ("scaler", StandardScaler()),
                (
                    "model",
                    MLPRegressor(
                        hidden_layer_sizes=(64, 32),
                        activation="relu",
                        max_iter=80,
                        early_stopping=True,
                        random_state=42,
                    ),
                ),
            ]
        ),
        "Random Forest": RandomForestRegressor(
            n_estimators=120,
            max_depth=14,
            min_samples_leaf=4,
            n_jobs=-1,
            random_state=42,
        ),
        "Gradient Boosting (Production)": GradientBoostingRegressor(
            n_estimators=160,
            learning_rate=0.075,
            max_depth=5,
            min_samples_leaf=14,
            subsample=0.85,
            random_state=42,
        ),
    }

    benchmark_results: list[dict[str, Any]] = []
    fitted_models: dict[str, Any] = {}
    best_pred = None

    for name, model in candidates.items():
        start = time.time()
        model.fit(X_train, y_train)
        fit_sec = round(time.time() - start, 2)
        pred = np.clip(model.predict(X_test), 0.0, 42.0)
        metrics = evaluate_predictions(y_test, pred)
        metrics["name"] = name
        metrics["train_time_sec"] = fit_sec
        benchmark_results.append(metrics)
        fitted_models[name] = model
        print(
            f"  {name:34s} | MAE={metrics['mae']:.3f} | RMSE={metrics['rmse']:.3f} "
            f"| R2={metrics['r2']:.4f} | ±1rep={metrics['within_1_rep_pct']:.1f}% ({fit_sec}s)"
        )
        if name == "Gradient Boosting (Production)":
            best_pred = pred

    prod_model: GradientBoostingRegressor = fitted_models["Gradient Boosting (Production)"]
    prod_metrics = next(m for m in benchmark_results if m["name"] == "Gradient Boosting (Production)")

    # Compute permutation feature importance on a test sample for interpretability
    sample_n = min(3000, len(X_test))
    perm_idx = np.random.default_rng(42).choice(len(X_test), size=sample_n, replace=False)
    perm = permutation_importance(
        prod_model, X_test[perm_idx], y_test[perm_idx], n_repeats=5, random_state=42, n_jobs=-1
    )
    feature_importances = sorted(
        [
            {
                "feature": fname,
                "importance": round(float(max(0.0, imp)), 5),
                "gini_importance": round(float(gini), 5),
            }
            for fname, imp, gini in zip(
                FEATURE_NAMES, perm.importances_mean, prod_model.feature_importances_
            )
        ],
        key=lambda d: d["gini_importance"],
        reverse=True,
    )

    # Error breakdown by rep range
    assert best_pred is not None
    rep_bins = [
        ("1–5 reps (Heavy Strength)", (y_test >= 1) & (y_test <= 5)),
        ("6–10 reps (Hypertrophy/Strength)", (y_test > 5) & (y_test <= 10)),
        ("11–15 reps (Moderate Endurance)", (y_test > 10) & (y_test <= 15)),
        ("16+ reps (High Endurance)", y_test > 15),
    ]
    range_breakdown = []
    for label, mask in rep_bins:
        if mask.sum() > 0:
            mae_b = float(mean_absolute_error(y_test[mask], best_pred[mask]))
            within_1 = float(np.mean(np.abs(y_test[mask] - best_pred[mask]) <= 1.0) * 100.0)
            range_breakdown.append(
                {
                    "range": label,
                    "count": int(mask.sum()),
                    "mae": round(mae_b, 3),
                    "within_1_rep_pct": round(within_1, 1),
                }
            )

    # Sample calibration scatter points (for Science Lab chart)
    rng = np.random.default_rng(123)
    scatter_idx = rng.choice(len(y_test), size=min(180, len(y_test)), replace=False)
    calibration_points = [
        {"actual": round(float(y_test[i]), 2), "predicted": round(float(best_pred[i]), 2)}
        for i in scatter_idx
    ]

    # Save joblib artifact
    joblib_path = ARTIFACTS_DIR / "rep_predictor.joblib"
    joblib.dump(
        {
            "model": prod_model,
            "features": FEATURE_NAMES,
            "metrics": prod_metrics,
        },
        joblib_path,
    )

    # Save compact exact JSON tree bundle
    bundle = export_gbr_to_json(prod_model, FEATURE_NAMES)
    bundle_path = ARTIFACTS_DIR / "model_bundle.json"
    with bundle_path.open("w", encoding="utf-8") as f:
        json.dump(bundle, f, separators=(",", ":"))
    bundle_kb = round(bundle_path.stat().st_size / 1024, 1)

    report = {
        "project": "RepFuel AI",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "total_sets": int(len(df)),
            "train_sets": int(len(X_train)),
            "test_sets": int(len(X_test)),
            "sessions": int(df["session_id"].nunique()),
            "exercises": int(df["exercise_id"].nunique()),
            "split_method": "GroupShuffleSplit (grouped by session_id to prevent leakage)",
            "source_note": (
                "Scientifically calibrated synthetic dataset anchored to peer-reviewed "
                "sports science meta-analyses. Live workout logs calibrate individual error."
            ),
        },
        "selected_model": "Gradient Boosting (Production)",
        "selected_metrics": prod_metrics,
        "benchmarks": benchmark_results,
        "feature_importances": feature_importances,
        "rep_range_accuracy": range_breakdown,
        "calibration_points": calibration_points,
        "references": [
            {
                "title": "Repetitions-to-Failure vs %1RM Meta-Regression",
                "authors": "Nuzzo, J. L. et al. (2023)",
                "journal": "Sports Medicine",
                "finding": "Exercise type strongly moderates reps-to-failure curves at identical %1RM; multi-joint leg exercises differ significantly from bench press.",
            },
            {
                "title": "Caffeine Effects on Resistance Exercise & Muscular Endurance",
                "authors": "Grgic, J. et al. (2019, 2020)",
                "journal": "ISSN Position Stand / Sports Medicine",
                "finding": "Acute caffeine (3–6 mg/kg) improves muscular endurance (repetitions to failure) with small-to-moderate effect sizes, amplified in later sets.",
            },
            {
                "title": "Sleep Deprivation & Caffeine Rescue in Resistance Training",
                "authors": "Cook, C. J., Kilduff, L. P. et al.",
                "journal": "Physiology & Behavior / Sports Science",
                "finding": "Partial sleep restriction reduces voluntary CNS drive and total repetitions; caffeine partially restores performance toward baseline.",
            },
            {
                "title": "Sex Differences in Fatigability & Muscular Endurance",
                "authors": "Hunter, S. K. (2016) / WKU & RTF Sex Studies",
                "journal": "Acta Physiologica / Exercise and Sport Sciences Reviews",
                "finding": "Similar RTF near maximal loads (~80%+ 1RM), whereas females often exhibit greater fatigue resistance and lower between-set drop-off at submaximal loads.",
            },
            {
                "title": "Carbohydrate Availability & High-Intensity Resistance Training",
                "authors": "Henselmans, M. et al. (2022) Systematic Review",
                "journal": "Sports Medicine - Open / Nutrients",
                "finding": "Adequate pre-session carbohydrate supports glycolytic flux and volume during high-effort resistance training to failure.",
            },
            {
                "title": "Submaximal 1RM Prediction Equations",
                "authors": "Brzycki (1993) & Epley (1985)",
                "journal": "JOPERD / Boyd Epley Strength Testing",
                "finding": "Classic load-repetition formulas accurate in low-to-moderate repetition brackets (<=10 reps).",
            },
        ],
        "model_bundle_kb": bundle_kb,
    }

    report_path = ARTIFACTS_DIR / "model_report.json"
    with report_path.open("w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    # Sync shared assets into frontend/src/data/ for exact offline / GitHub Pages inference
    shutil.copy2(bundle_path, FRONTEND_DATA_DIR / "model_bundle.json")
    shutil.copy2(report_path, FRONTEND_DATA_DIR / "model_report.json")
    shutil.copy2(ROOT / "data" / "foods.json", FRONTEND_DATA_DIR / "foods.json")
    shutil.copy2(ROOT / "data" / "exercises.json", FRONTEND_DATA_DIR / "exercises.json")

    elapsed = round(time.time() - t0, 2)
    print(f"\nDone in {elapsed}s! Exported model_bundle.json ({bundle_kb} KB) and synced frontend data.")


if __name__ == "__main__":
    main()
