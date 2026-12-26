"""Verify Python joblib model vs exported JSON tree parity and test user's example."""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np

from sports_science_data import FEATURE_NAMES, load_exercises

ROOT = Path(__file__).resolve().parent.parent


def predict_json_tree(bundle: dict, x: list[float]) -> float:
    pred = float(bundle["init_pred"])
    lr = float(bundle["learning_rate"])
    for tree in bundle["trees"]:
        node = 0
        while tree["l"][node] != -1:
            feat_idx = tree["f"][node]
            if x[feat_idx] <= tree["t"][node]:
                node = tree["l"][node]
            else:
                node = tree["r"][node]
        pred += lr * tree["v"][node]
    return float(np.clip(pred, 0.0, 42.0))


def main() -> None:
    artifact = joblib.load(ROOT / "ml" / "artifacts" / "rep_predictor.joblib")
    model = artifact["model"]
    with (ROOT / "ml" / "artifacts" / "model_bundle.json").open("r", encoding="utf-8") as f:
        bundle = json.load(f)

    # User's example:
    # Breakfast: Black coffee (240ml: 96mg caffeine, 0g C), Rice 200g (56.4g C, 5.4g P, 0.6g F), Chicken 100g (31g P, 3.6g F)
    # Lunch: Bread 50g (24.5g C, 4.5g P, 1.6g F), Fried pork 200g (15g C, 46g P, 46g F)
    # Total: 95.9g C, 86.9g P, 51.8g F, ~1200 kcal, 96mg caffeine
    # Male, 70kg, Intermediate (est Bench 1RM ~73.5kg), Sleep 7h (quality 4/5)
    # Exercise: Bench Press 50kg, Set 1, Exercise 1 of the day, 180s rest
    ex = next(e for e in load_exercises() if e["id"] == "bench_press")
    bw = 70.0
    est_1rm = bw * ex["bw_ratio"]["male"]["intermediate"]
    carbs_g, protein_g, fat_g, caf_mg = 95.9, 86.9, 51.8, 96.0
    kcal = 4 * carbs_g + 4 * protein_g + 9 * fat_g
    sleep_h = 7.0

    row = [
        50.0 / est_1rm,           # load_ratio
        0.0,                      # is_female
        bw,                       # bodyweight_kg
        carbs_g / bw,             # carbs_per_kg
        protein_g / bw,           # protein_per_kg
        fat_g / bw,               # fat_per_kg
        kcal / bw,                # kcal_per_kg
        caf_mg / bw,              # caffeine_per_kg
        sleep_h,                  # sleep_hours
        4.0,                      # sleep_quality
        1.0,                      # set_number
        1.0,                      # exercise_order
        180.0,                    # rest_seconds
        ex["nuzzo_slope"],
        ex["fatigue_decay_base"],
        ex["glycogen_sensitivity"],
        ex["sleep_sensitivity"],
        1.0,                      # is_compound
        max(0.0, 7.5 - sleep_h) * (caf_mg / bw),
        1.0,                      # training_level_num (intermediate)
    ]

    max_diff = 0.0
    for set_num in range(1, 5):
        r = row.copy()
        r[FEATURE_NAMES.index("set_number")] = float(set_num)
        py_pred = float(np.clip(model.predict([r])[0], 0.0, 42.0))
        js_pred = predict_json_tree(bundle, r)
        diff = abs(py_pred - js_pred)
        max_diff = max(max_diff, diff)
        print(f"Set {set_num}: Python={py_pred:.3f} reps | JSON-tree={js_pred:.3f} reps | diff={diff:.6f}")

    assert max_diff < 1e-3, f"Parity mismatch! max_diff={max_diff}"
    print(f"\nParity verified! Max difference between scikit-learn & JSON tree engine: {max_diff:.6f} reps")


if __name__ == "__main__":
    main()
