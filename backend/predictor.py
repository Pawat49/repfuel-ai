"""RepFuel AI prediction service with counterfactual factor attribution."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np

from backend.database import get_calibration_stats

ROOT = Path(__file__).resolve().parent.parent
ARTIFACT_PATH = ROOT / "ml" / "artifacts" / "rep_predictor.joblib"
EXERCISES_PATH = ROOT / "data" / "exercises.json"
REPORT_PATH = ROOT / "ml" / "artifacts" / "model_report.json"

LEVEL_MAP = {"beginner": 0, "intermediate": 1, "advanced": 2}


class RepFuelPredictor:
    def __init__(self) -> None:
        artifact = joblib.load(ARTIFACT_PATH)
        self.model = artifact["model"]
        self.features: list[str] = artifact["features"]
        self.metrics: dict[str, Any] = artifact["metrics"]
        with EXERCISES_PATH.open("r", encoding="utf-8") as f:
            self.exercises: dict[str, dict[str, Any]] = {e["id"]: e for e in json.load(f)}

    def _build_vector(
        self,
        *,
        ex: dict[str, Any],
        load_ratio: float,
        is_female: int,
        bodyweight_kg: float,
        carbs_g: float,
        protein_g: float,
        fat_g: float,
        calories: float,
        caffeine_mg: float,
        sleep_hours: float,
        sleep_quality: int,
        set_number: int,
        exercise_order: int,
        rest_seconds: int,
        training_level: str,
    ) -> list[float]:
        bw = max(30.0, bodyweight_kg)
        carbs_pk = carbs_g / bw
        prot_pk = protein_g / bw
        fat_pk = fat_g / bw
        kcal_pk = calories / bw
        caf_pk = caffeine_mg / bw
        return [
            load_ratio,
            float(is_female),
            bw,
            carbs_pk,
            prot_pk,
            fat_pk,
            kcal_pk,
            caf_pk,
            sleep_hours,
            float(sleep_quality),
            float(set_number),
            float(exercise_order),
            float(rest_seconds),
            float(ex["nuzzo_slope"]),
            float(ex["fatigue_decay_base"]),
            float(ex["glycogen_sensitivity"]),
            float(ex["sleep_sensitivity"]),
            float(int(ex["is_compound"])),
            max(0.0, 7.5 - sleep_hours) * caf_pk,
            float(LEVEL_MAP.get(training_level, 1)),
        ]

    def _raw_predict(self, vec: list[float]) -> float:
        return float(np.clip(self.model.predict([vec])[0], 0.0, 42.0))

    def predict_session(self, req: dict[str, Any]) -> dict[str, Any]:
        ex_id = req["exercise_id"]
        if ex_id not in self.exercises:
            raise ValueError(f"Unknown exercise_id: {ex_id}")
        ex = self.exercises[ex_id]

        sex = req["sex"]
        is_female = 1 if sex == "female" else 0
        bw = float(req["bodyweight_kg"])
        level = req["training_level"]
        weight_kg = float(req["weight_kg"])
        n_sets = max(1, min(8, int(req["num_sets"])))
        exercise_order = max(1, min(6, int(req.get("exercise_order", 1))))
        rest_seconds = max(30, min(360, int(req.get("rest_seconds") or ex["recommended_rest_sec"])))

        sleep_hours = float(req["sleep_hours"])
        sleep_quality = max(1, min(5, int(req.get("sleep_quality", 4))))
        carbs_g = float(req["carbs_g"])
        protein_g = float(req["protein_g"])
        fat_g = float(req["fat_g"])
        calories = float(req.get("calories") or (4 * carbs_g + 4 * protein_g + 9 * fat_g))
        caffeine_mg = float(req.get("caffeine_mg", 0.0))

        # Estimate 1RM: use explicit custom 1RM if user supplied it, otherwise standard bw ratio
        custom_1rm = req.get("estimated_1rm_kg")
        if custom_1rm and float(custom_1rm) > 0:
            est_1rm = float(custom_1rm)
            one_rm_source = "user_custom"
        else:
            ratio = ex["bw_ratio"][sex][level]
            est_1rm = max(10.0, round(bw * ratio, 1))
            one_rm_source = "strength_standard"

        load_ratio = max(0.25, min(1.08, weight_kg / est_1rm))

        # Personal calibration from SQLite workout logs (if requested)
        use_calib = bool(req.get("use_personal_calibration", True))
        calib_info = get_calibration_stats(ex_id) if use_calib else {"sample_count": 0, "calibration_factor": 1.0, "personal_mae": None}
        calib_factor = float(calib_info["calibration_factor"])

        # Predict each set 1..n_sets
        base_mae = float(self.metrics.get("mae", 0.6))
        sets_out: list[dict[str, Any]] = []
        set1_raw = 0.0

        for s in range(1, n_sets + 1):
            vec = self._build_vector(
                ex=ex,
                load_ratio=load_ratio,
                is_female=is_female,
                bodyweight_kg=bw,
                carbs_g=carbs_g,
                protein_g=protein_g,
                fat_g=fat_g,
                calories=calories,
                caffeine_mg=caffeine_mg,
                sleep_hours=sleep_hours,
                sleep_quality=sleep_quality,
                set_number=s,
                exercise_order=exercise_order,
                rest_seconds=rest_seconds,
                training_level=level,
            )
            raw_pred = self._raw_predict(vec)
            cal_pred = max(0.0, min(42.0, raw_pred * calib_factor))
            if s == 1:
                set1_raw = raw_pred
                set1_cal = cal_pred
            margin = max(0.7, base_mae * (1.25 + 0.04 * cal_pred))
            low_reps = max(0, int(np.floor(cal_pred - margin)))
            high_reps = int(np.ceil(cal_pred + margin))
            drop_pct = 0.0 if s == 1 or set1_cal <= 0 else round((1.0 - cal_pred / set1_cal) * 100.0, 1)

            sets_out.append(
                {
                    "set_number": s,
                    "predicted_reps": round(cal_pred, 1),
                    "rounded_reps": max(0, int(round(cal_pred))),
                    "range_low": low_reps,
                    "range_high": high_reps,
                    "fatigue_drop_pct": max(0.0, drop_pct),
                    "volume_kg": round(max(0, int(round(cal_pred))) * weight_kg, 0),
                }
            )

        # Counterfactual factor attribution for Set 1 (vs neutral well-rested, well-fed, no-caffeine baseline)
        common_kwargs = dict(
            ex=ex,
            load_ratio=load_ratio,
            is_female=is_female,
            bodyweight_kg=bw,
            sleep_quality=4,
            set_number=1,
            exercise_order=1,
            rest_seconds=rest_seconds,
            training_level=level,
        )
        baseline_vec = self._build_vector(
            **{
                **common_kwargs,
                "carbs_g": bw * 2.4,
                "protein_g": bw * 1.1,
                "fat_g": bw * 0.65,
                "calories": bw * 20.0,
                "caffeine_mg": 0.0,
                "sleep_hours": 7.5,
            }
        )
        baseline_set1 = self._raw_predict(baseline_vec)

        def delta_for(**overrides: Any) -> float:
            kw = {
                **common_kwargs,
                "carbs_g": bw * 2.4,
                "protein_g": bw * 1.1,
                "fat_g": bw * 0.65,
                "calories": bw * 20.0,
                "caffeine_mg": 0.0,
                "sleep_hours": 7.5,
                **overrides,
            }
            return round(self._raw_predict(self._build_vector(**kw)) - baseline_set1, 2)

        carb_delta = delta_for(carbs_g=carbs_g, calories=bw * 20.0 + (carbs_g - bw * 2.4) * 4.0)
        sleep_delta = delta_for(sleep_hours=sleep_hours, sleep_quality=sleep_quality)
        caf_delta = delta_for(sleep_hours=sleep_hours, sleep_quality=sleep_quality, caffeine_mg=caffeine_mg) - sleep_delta
        order_delta = delta_for(exercise_order=exercise_order)
        energy_delta = delta_for(protein_g=protein_g, fat_g=fat_g, calories=calories, carbs_g=bw * 2.4)

        # Readiness score 0-100 combining physiological deltas
        readiness_ratio = set1_raw / max(1.0, baseline_set1)
        readiness_score = int(np.clip(round(80.0 + (readiness_ratio - 1.0) * 140.0), 25, 100))

        # Actionable Thai recommendations
        tips: list[str] = []
        carbs_pk = carbs_g / bw
        caf_pk = caffeine_mg / bw
        if carbs_pk < 1.5:
            needed = round((2.2 - carbs_pk) * bw)
            tips.append(f"คาร์บยังน้อย ({carbs_pk:.1f} g/kg) — ลองเติมกล้วยหอมหรือขนมปัง ~{needed}g คาร์บ ก่อนซ้อม 30–45 นาที อาจช่วยเพิ่มแรงและจำนวนครั้งได้")
        if sleep_hours < 6.5:
            tips.append(f"นอนน้อยกว่าปกติ ({sleep_hours:.1f} ชม.) — ระบบประสาทล้ากว่าเดิม แนะนำลด RIR/ไม่ฝืน failure ทุกเซต และพักระหว่างเซตให้นานขึ้นเล็กน้อย")
        if caf_pk >= 0.8 and caf_pk <= 5.5:
            tips.append(f"ได้รับคาเฟอีน {caffeine_mg:.0f} mg ({caf_pk:.1f} mg/kg) — อยู่ในโซนที่ช่วยลดความล้าและประคองจำนวนครั้งในเซตท้ายๆ ได้ดี")
        elif caf_pk > 6.5:
            tips.append(f"คาเฟอีนสูง ({caffeine_mg:.0f} mg / {caf_pk:.1f} mg/kg) — อาจเริ่มใจสั่นหรือรบกวนการนอนคืนนี้ ควรดื่มน้ำเยอะๆ")
        if protein_g / bw < 0.7:
            tips.append(f"โปรตีนสะสมก่อนซ้อมอยู่ที่ {protein_g:.0f}g ({protein_g/bw:.1f} g/kg) — หลังซ้อมอย่าลืมเติมโปรตีนให้ถึง ~1.6–2.0 g/kg ต่อวันเพื่อฟื้นฟูกล้ามเนื้อ")
        if load_ratio > 0.92:
            tips.append(f"น้ำหนักที่เล่นคิดเป็น {load_ratio*100:.0f}% ของ e1RM — หนักมาก แนะนำมี Spotter และวอร์มอัปแบบ Ramp-up ให้ครบ")
        if not tips:
            tips.append("โภชนาการและการพักผ่อนวันนี้อยู่ในโซนสมดุลดีมาก พร้อมดัน Progressive Overload ได้เต็มที่!")

        return {
            "exercise": ex,
            "estimated_1rm_kg": round(est_1rm, 1),
            "one_rm_source": one_rm_source,
            "load_pct_1rm": round(load_ratio * 100.0, 1),
            "readiness_score": readiness_score,
            "baseline_set1_reps": round(baseline_set1, 1),
            "sets": sets_out,
            "total_predicted_volume_kg": round(sum(s["volume_kg"] for s in sets_out), 0),
            "calibration": calib_info,
            "nutrition_per_kg": {
                "calories": round(calories, 1),
                "carbs_g": round(carbs_g, 1),
                "protein_g": round(protein_g, 1),
                "fat_g": round(fat_g, 1),
                "caffeine_mg": round(caffeine_mg, 1),
                "carbs_per_kg": round(carbs_pk, 2),
                "protein_per_kg": round(protein_g / bw, 2),
                "fat_per_kg": round(fat_g / bw, 2),
                "caffeine_per_kg": round(caf_pk, 2),
            },
            "factors": [
                {"key": "carbs", "label_th": "คาร์โบไฮเดรต & ไกลโคเจน", "label_en": "Carbs / Glycogen", "delta_reps": carb_delta, "detail": f"{carbs_g:.0f}g ({carbs_pk:.1f} g/kg)"},
                {"key": "caffeine", "label_th": "คาเฟอีน", "label_en": "Caffeine Boost", "delta_reps": round(caf_delta, 2), "detail": f"{caffeine_mg:.0f}mg ({caf_pk:.1f} mg/kg)"},
                {"key": "sleep", "label_th": "การนอน & ฟื้นตัว", "label_en": "Sleep & Recovery", "delta_reps": sleep_delta, "detail": f"{sleep_hours:.1f} ชม. (คุณภาพ {sleep_quality}/5)"},
                {"key": "energy", "label_th": "พลังงาน & โปรตีน/ไขมัน", "label_en": "Energy & Protein", "delta_reps": energy_delta, "detail": f"{calories:.0f} kcal / P {protein_g:.0f}g"},
                {"key": "order", "label_th": "ลำดับท่าในวันนี้", "label_en": "Exercise Order", "delta_reps": order_delta, "detail": f"ท่าที่ {exercise_order} ของวัน"},
            ],
            "tips": tips,
            "inference_mode": "python_sklearn_api",
        }


def load_model_report() -> dict[str, Any]:
    with REPORT_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)
