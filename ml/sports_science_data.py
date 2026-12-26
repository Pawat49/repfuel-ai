"""Scientifically calibrated synthetic workout dataset generator for RepFuel AI.

Grounds the generated repetitions-to-failure (RTF) distribution in peer-reviewed
sports science literature:
- %1RM -> RTF curve: blend of Epley/Brzycki equations scaled by Nuzzo et al. (2023)
  exercise-specific meta-regression slopes.
- Sex differences: Hunter (2016) & Nuzzo et al. (2023) — similar RTF at high %1RM
  (>=80%), greater submaximal fatigue resistance and smaller between-set drop-off
  in females at moderate/lighter loads.
- Caffeine ergogenic effect: Grgic et al. (2019, 2020) meta-analyses — small-to-
  moderate improvement peaking at ~3-6 mg/kg, larger relative effect in later sets.
- Sleep deprivation & caffeine rescue: Acute partial sleep restriction reduces CNS
  motor drive & RTF; caffeine partially rescues sleep-deprived performance.
- Carbohydrate & energy availability: Low carbohydrate/glycogen availability impairs
  high-intensity glycolytic sets to failure (more pronounced for compound lower-body
  movements and higher rep/volume sets).
- Intra-session fatigue: Set-by-set exponential decay modulated by rest interval,
  exercise order, sex, and caffeine.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
EXERCISES_PATH = ROOT / "data" / "exercises.json"

FEATURE_NAMES = [
    "load_ratio",
    "is_female",
    "bodyweight_kg",
    "carbs_per_kg",
    "protein_per_kg",
    "fat_per_kg",
    "kcal_per_kg",
    "caffeine_per_kg",
    "sleep_hours",
    "sleep_quality",
    "set_number",
    "exercise_order",
    "rest_seconds",
    "nuzzo_slope",
    "fatigue_decay_base",
    "glycogen_sensitivity",
    "sleep_sensitivity",
    "is_compound",
    "sleep_deficit_x_caffeine",
    "training_level_num",
]

LEVEL_MAP = {"beginner": 0, "intermediate": 1, "advanced": 2}


def load_exercises() -> list[dict[str, Any]]:
    with EXERCISES_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def estimate_1rm_from_profile(
    exercise: dict[str, Any],
    sex: str,
    bodyweight_kg: float,
    training_level: str,
) -> float:
    ratio = exercise["bw_ratio"][sex][training_level]
    return max(10.0, bodyweight_kg * ratio)


def base_rtf_from_load_ratio(load_ratio: np.ndarray, nuzzo_slope: np.ndarray) -> np.ndarray:
    """Smooth hybrid Epley + Brzycki baseline RTF scaled by exercise Nuzzo slope."""
    r = np.clip(load_ratio, 0.25, 1.08)
    # Epley inverse: reps = 30 * (1/r - 1)
    epley = np.maximum(0.0, 30.0 * (1.0 / r - 1.0))
    # Brzycki inverse: reps = 37 - 36*r
    brzycki = np.maximum(0.0, 37.0 - 36.0 * r)
    # Blend smoothly: Brzycki dominates for heavy loads (<=10 reps), Epley for lighter loads
    w_brz = np.clip((r - 0.65) / 0.25, 0.0, 1.0)
    blended = w_brz * brzycki + (1.0 - w_brz) * epley
    # Apply Nuzzo exercise-specific slope adjustment (centered around 1.0)
    reps = blended * (0.25 + 0.75 * nuzzo_slope)
    # Exact 1RM boundary sanity
    reps = np.where(r >= 1.0, np.maximum(0.0, (1.03 - r) / 0.03), reps)
    return np.clip(reps, 0.0, 40.0)


def physiological_expected_reps(
    load_ratio: np.ndarray,
    is_female: np.ndarray,
    bodyweight_kg: np.ndarray,
    carbs_per_kg: np.ndarray,
    protein_per_kg: np.ndarray,
    fat_per_kg: np.ndarray,
    kcal_per_kg: np.ndarray,
    caffeine_per_kg: np.ndarray,
    sleep_hours: np.ndarray,
    sleep_quality: np.ndarray,
    set_number: np.ndarray,
    exercise_order: np.ndarray,
    rest_seconds: np.ndarray,
    nuzzo_slope: np.ndarray,
    fatigue_decay_base: np.ndarray,
    glycogen_sensitivity: np.ndarray,
    sleep_sensitivity: np.ndarray,
    is_compound: np.ndarray,
    training_level_num: np.ndarray,
) -> tuple[np.ndarray, dict[str, np.ndarray]]:
    """Compute physiologically grounded expected RTF and modifier components."""
    base_reps = base_rtf_from_load_ratio(load_ratio, nuzzo_slope)

    # 1. Carbohydrate & glycogen availability modifier
    # Pre-workout / cumulative daily intake before session (g/kg):
    # Optimal ~2.5 - 4.5 g/kg prior to afternoon/evening training; <1.0 g/kg impairs glycolysis.
    carb_deficit = np.clip((2.2 - carbs_per_kg) / 2.2, 0.0, 1.0)
    carb_surplus = np.clip((carbs_per_kg - 2.2) / 3.0, 0.0, 1.0)
    # Higher rep sets & compound lifts rely more heavily on anaerobic glycolysis
    rep_glyco_scale = np.clip(0.55 + 0.045 * base_reps, 0.6, 1.35)
    carb_mod = (-0.115 * carb_deficit + 0.032 * carb_surplus) * glycogen_sensitivity * rep_glyco_scale

    # 2. Energy & protein availability modifier
    # Pre-workout cumulative energy < 14 kcal/kg -> under-fueled; > 34 kcal/kg -> well-fed
    kcal_deficit = np.clip((16.0 - kcal_per_kg) / 16.0, 0.0, 1.0)
    kcal_surplus = np.clip((kcal_per_kg - 20.0) / 18.0, 0.0, 1.0)
    protein_bonus = 0.018 * np.clip((protein_per_kg - 0.5) / 1.1, -0.8, 1.0)
    # Very high acute fat (>1.6 g/kg before workout) slightly slows gastric comfort
    heavy_fat_penalty = -0.022 * np.clip((fat_per_kg - 1.3) / 1.2, 0.0, 1.0)
    energy_mod = -0.055 * kcal_deficit + 0.018 * kcal_surplus + protein_bonus + heavy_fat_penalty

    # 3. Sleep & recovery modifier
    # Reference optimal sleep: 7.5 h with quality 3.8/5
    sleep_deficit_h = np.clip(7.5 - sleep_hours, 0.0, 4.5)
    sleep_bonus_h = np.clip(sleep_hours - 7.5, 0.0, 2.0)
    quality_delta = (sleep_quality - 3.5) / 1.5  # -1.67 to +1.0
    sleep_raw = (
        -0.028 * sleep_deficit_h
        - 0.008 * np.square(sleep_deficit_h) / 4.0
        + 0.014 * sleep_bonus_h
        + 0.026 * quality_delta
    )
    sleep_mod = np.clip(sleep_raw, -0.19, 0.06) * sleep_sensitivity

    # 4. Caffeine ergogenic modifier (with later-set boost & sleep-deprivation rescue!)
    # Effective dose curves up quickly, peaks around 4.5 mg/kg, gently plateaus past 6.5 mg/kg
    caf_clamped = np.clip(caffeine_per_kg, 0.0, 9.0)
    caf_dose_curve = np.where(
        caf_clamped <= 5.5,
        1.0 - np.exp(-caf_clamped / 1.8),
        (1.0 - np.exp(-5.5 / 1.8)) - 0.025 * (caf_clamped - 5.5),
    )
    # Stronger relative benefit in later sets & when sleep deprived
    later_set_amp = 1.0 + 0.14 * np.clip(set_number - 1.0, 0.0, 5.0)
    sleep_rescue_amp = 1.0 + 0.55 * np.clip(sleep_deficit_h / 3.0, 0.0, 1.0)
    caffeine_mod = 0.048 * caf_dose_curve * later_set_amp * sleep_rescue_amp

    # 5. Sex-specific submaximal endurance bonus (females resist fatigue better at lower %1RM)
    submax_factor = np.clip((0.80 - load_ratio) / 0.35, 0.0, 1.0)
    sex_endurance_mod = is_female * (0.095 * submax_factor + 0.012 * (1.0 - is_compound))

    # 6. Training level mild work-capacity bonus on higher reps
    level_mod = 0.012 * (training_level_num - 1.0)

    # 7. Intra-session exercise order fatigue (prior exercises in today's gym session)
    prior_ex = np.clip(exercise_order - 1.0, 0.0, 6.0)
    order_fatigue_rate = 0.032 + 0.012 * is_compound - 0.008 * is_female
    order_mod = -prior_ex * order_fatigue_rate

    # 8. Set-to-set fatigue decay (exponential decay across sets 1..N)
    # Longer rest (180-300s) recovers PCr; shorter rest (45-90s) increases drop-off
    rest_factor = np.clip(1.65 - (rest_seconds / 150.0) * 0.65, 0.72, 1.55)
    # Females recover slightly faster between sets; caffeine reduces drop-off slightly
    sex_decay_scale = 1.0 - 0.18 * is_female
    caf_decay_relief = 1.0 - 0.16 * caf_dose_curve
    carb_decay_penalty = 1.0 + 0.18 * carb_deficit
    eff_decay = (
        fatigue_decay_base
        * rest_factor
        * sex_decay_scale
        * caf_decay_relief
        * carb_decay_penalty
    )
    set_idx = np.clip(set_number - 1.0, 0.0, 7.0)
    set_fatigue_mult = np.exp(-eff_decay * set_idx)

    readiness_mult = np.clip(
        1.0 + carb_mod + energy_mod + sleep_mod + caffeine_mod + sex_endurance_mod + level_mod + order_mod,
        0.55,
        1.32,
    )
    expected = np.clip(base_reps * readiness_mult * set_fatigue_mult, 0.0, 42.0)

    components = {
        "base_reps": base_reps,
        "carb_mod": carb_mod,
        "energy_mod": energy_mod,
        "sleep_mod": sleep_mod,
        "caffeine_mod": caffeine_mod,
        "sex_endurance_mod": sex_endurance_mod,
        "order_mod": order_mod,
        "set_fatigue_mult": set_fatigue_mult,
        "readiness_mult": readiness_mult,
    }
    return expected, components


def generate_dataset(n_sessions: int = 7500, seed: int = 42) -> pd.DataFrame:
    """Generate ~30,000 workout-set samples grouped by lifter session."""
    rng = np.random.default_rng(seed)
    exercises = load_exercises()
    ex_count = len(exercises)

    rows: list[dict[str, Any]] = []
    for session_id in range(n_sessions):
        is_female = int(rng.random() < 0.42)
        sex = "female" if is_female else "male"
        level = str(rng.choice(["beginner", "intermediate", "advanced"], p=[0.32, 0.48, 0.20]))
        level_num = LEVEL_MAP[level]

        # Realistic bodyweight distributions by sex
        if is_female:
            bw = float(np.clip(rng.normal(58.0, 9.5), 42.0, 95.0))
        else:
            bw = float(np.clip(rng.normal(73.0, 12.0), 50.0, 125.0))

        # Meal macros (cumulative eaten before gym session)
        meal_profile = rng.choice(["fasted", "light", "moderate", "high_carb", "high_fat"], p=[0.08, 0.24, 0.36, 0.20, 0.12])
        if meal_profile == "fasted":
            carbs_per_kg = float(np.clip(rng.normal(0.35, 0.2), 0.0, 0.9))
            protein_per_kg = float(np.clip(rng.normal(0.25, 0.15), 0.0, 0.7))
            fat_per_kg = float(np.clip(rng.normal(0.15, 0.1), 0.0, 0.4))
        elif meal_profile == "light":
            carbs_per_kg = float(np.clip(rng.normal(1.2, 0.4), 0.4, 2.1))
            protein_per_kg = float(np.clip(rng.normal(0.7, 0.25), 0.2, 1.4))
            fat_per_kg = float(np.clip(rng.normal(0.45, 0.2), 0.1, 1.0))
        elif meal_profile == "moderate":
            carbs_per_kg = float(np.clip(rng.normal(2.2, 0.6), 0.9, 3.8))
            protein_per_kg = float(np.clip(rng.normal(1.2, 0.35), 0.4, 2.2))
            fat_per_kg = float(np.clip(rng.normal(0.8, 0.3), 0.25, 1.6))
        elif meal_profile == "high_carb":
            carbs_per_kg = float(np.clip(rng.normal(3.8, 0.8), 2.3, 6.0))
            protein_per_kg = float(np.clip(rng.normal(1.4, 0.4), 0.6, 2.4))
            fat_per_kg = float(np.clip(rng.normal(0.65, 0.25), 0.2, 1.3))
        else:  # high_fat
            carbs_per_kg = float(np.clip(rng.normal(1.1, 0.45), 0.2, 2.3))
            protein_per_kg = float(np.clip(rng.normal(1.3, 0.4), 0.5, 2.4))
            fat_per_kg = float(np.clip(rng.normal(1.6, 0.45), 0.9, 2.9))

        kcal_per_kg = 4.0 * carbs_per_kg + 4.0 * protein_per_kg + 9.0 * fat_per_kg

        # Caffeine: ~40% zero, ~35% coffee (1-2.5 mg/kg), ~25% pre-workout (2.5-6.5 mg/kg)
        caf_mode = rng.choice(["none", "coffee", "preworkout"], p=[0.38, 0.38, 0.24])
        if caf_mode == "none":
            caf_per_kg = 0.0
        elif caf_mode == "coffee":
            caf_per_kg = float(np.clip(rng.normal(1.4, 0.55), 0.3, 3.2))
        else:
            caf_per_kg = float(np.clip(rng.normal(3.8, 1.2), 1.5, 7.5))

        # Sleep
        sleep_hours = float(np.clip(rng.normal(6.9, 1.35), 3.0, 10.0))
        sleep_quality = float(np.clip(round(rng.normal(3.3 + (sleep_hours - 6.8) * 0.35, 0.85)), 1, 5))

        # Exercise & session setup
        ex = exercises[int(rng.integers(0, ex_count))]
        est_1rm = estimate_1rm_from_profile(ex, sex, bw, level)
        # Inter-individual strength/endurance variance factor per session
        individual_noise = float(rng.normal(0.0, 0.042))
        # Load ratio spanning heavy strength (0.95) to light endurance (0.38)
        load_ratio = float(np.clip(rng.uniform(0.38, 0.96), 0.35, 0.98))
        exercise_order = int(rng.choice([1, 2, 3, 4, 5], p=[0.38, 0.26, 0.18, 0.11, 0.07]))
        n_sets = int(rng.choice([3, 4, 5, 6], p=[0.28, 0.42, 0.20, 0.10]))
        rest_seconds = int(
            np.clip(
                rng.normal(ex["recommended_rest_sec"], 38.0),
                45.0,
                300.0,
            )
        )

        for set_num in range(1, n_sets + 1):
            rows.append(
                {
                    "session_id": session_id,
                    "exercise_id": ex["id"],
                    "load_ratio": load_ratio,
                    "is_female": is_female,
                    "bodyweight_kg": bw,
                    "carbs_per_kg": carbs_per_kg,
                    "protein_per_kg": protein_per_kg,
                    "fat_per_kg": fat_per_kg,
                    "kcal_per_kg": kcal_per_kg,
                    "caffeine_per_kg": caf_per_kg,
                    "sleep_hours": sleep_hours,
                    "sleep_quality": sleep_quality,
                    "set_number": set_num,
                    "exercise_order": exercise_order,
                    "rest_seconds": rest_seconds,
                    "nuzzo_slope": ex["nuzzo_slope"],
                    "fatigue_decay_base": ex["fatigue_decay_base"],
                    "glycogen_sensitivity": ex["glycogen_sensitivity"],
                    "sleep_sensitivity": ex["sleep_sensitivity"],
                    "is_compound": int(ex["is_compound"]),
                    "sleep_deficit_x_caffeine": max(0.0, 7.5 - sleep_hours) * caf_per_kg,
                    "training_level_num": level_num,
                    "est_1rm_kg": est_1rm,
                    "individual_noise": individual_noise,
                }
            )

    df = pd.DataFrame(rows)
    expected, _ = physiological_expected_reps(
        load_ratio=df["load_ratio"].to_numpy(),
        is_female=df["is_female"].to_numpy(),
        bodyweight_kg=df["bodyweight_kg"].to_numpy(),
        carbs_per_kg=df["carbs_per_kg"].to_numpy(),
        protein_per_kg=df["protein_per_kg"].to_numpy(),
        fat_per_kg=df["fat_per_kg"].to_numpy(),
        kcal_per_kg=df["kcal_per_kg"].to_numpy(),
        caffeine_per_kg=df["caffeine_per_kg"].to_numpy(),
        sleep_hours=df["sleep_hours"].to_numpy(),
        sleep_quality=df["sleep_quality"].to_numpy(),
        set_number=df["set_number"].to_numpy(),
        exercise_order=df["exercise_order"].to_numpy(),
        rest_seconds=df["rest_seconds"].to_numpy(),
        nuzzo_slope=df["nuzzo_slope"].to_numpy(),
        fatigue_decay_base=df["fatigue_decay_base"].to_numpy(),
        glycogen_sensitivity=df["glycogen_sensitivity"].to_numpy(),
        sleep_sensitivity=df["sleep_sensitivity"].to_numpy(),
        is_compound=df["is_compound"].to_numpy(),
        training_level_num=df["training_level_num"].to_numpy(),
    )

    # Apply realistic individual & execution noise (day-to-day readiness variance)
    session_factor = 1.0 + df["individual_noise"].to_numpy()
    set_noise = rng.normal(0.0, 0.25 + 0.042 * expected)
    target = np.clip(expected * session_factor + set_noise, 0.0, 42.0)

    df["expected_reps_clean"] = expected
    df["reps_to_failure"] = np.round(target, 2)
    df.drop(columns=["individual_noise"], inplace=True)
    return df


if __name__ == "__main__":
    sample_df = generate_dataset(n_sessions=200)
    print(f"Generated {len(sample_df)} rows across {sample_df['session_id'].nunique()} sessions")
    print(sample_df[["exercise_id", "load_ratio", "set_number", "sleep_hours", "carbs_per_kg", "caffeine_per_kg", "reps_to_failure"]].head(8))
