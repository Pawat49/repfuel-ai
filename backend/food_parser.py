"""Smart Thai & English natural-language meal parser for RepFuel AI."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
FOODS_PATH = ROOT / "data" / "foods.json"

UNIT_MULTIPLIERS: dict[str, float] = {
    "g": 1.0,
    "gm": 1.0,
    "gram": 1.0,
    "grams": 1.0,
    "กรัม": 1.0,
    "ก.": 1.0,
    "kg": 1000.0,
    "กิโล": 1000.0,
    "ml": 1.0,
    "มล": 1.0,
    "มล.": 1.0,
}

SERVING_UNITS = {
    "แก้ว",
    "จาน",
    "ชาม",
    "ฟอง",
    "ลูก",
    "ชิ้น",
    "แผ่น",
    "สกู๊ป",
    "ช็อต",
    "ขวด",
    "กระป๋อง",
    "กล่อง",
    "ถ้วย",
    "แท่ง",
    "ไม้",
    "ห่อ",
    "cup",
    "cups",
    "scoop",
    "scoops",
    "plate",
    "bowl",
    "slice",
    "slices",
    "egg",
    "eggs",
    "piece",
    "pieces",
    "shot",
    "shots",
    "can",
    "bottle",
}

MEAL_MARKERS = [
    ("breakfast", ("มื้อเช้า", "ตอนเช้า", "เช้า", "breakfast")),
    ("lunch", ("มื้อเที่ยง", "ตอนเที่ยง", "เที่ยง", "มื้อกลางวัน", "กลางวัน", "lunch")),
    ("dinner", ("มื้อเย็น", "ตอนเย็น", "เย็น", "dinner")),
    ("snack", ("มื้อว่าง", "ของว่าง", "ก่อนเล่น", "ก่อนซ้อม", "pre-workout", "snack")),
]


def load_foods() -> list[dict[str, Any]]:
    with FOODS_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def compute_item_macros(food: dict[str, Any], grams: float, meal_label: str = "other") -> dict[str, Any]:
    factor = grams / 100.0
    return {
        "food_id": food["id"],
        "name_th": food["name_th"],
        "name_en": food["name_en"],
        "category": food["category"],
        "meal": meal_label,
        "grams": round(grams, 1),
        "calories": round(food["kcal_per_100g"] * factor, 1),
        "carbs_g": round(food["carbs_per_100g"] * factor, 1),
        "protein_g": round(food["protein_per_100g"] * factor, 1),
        "fat_g": round(food["fat_per_100g"] * factor, 1),
        "caffeine_mg": round(food["caffeine_mg_per_100g"] * factor, 1),
        "sugar_g": round(food["sugar_per_100g"] * factor, 1),
        "fiber_g": round(food["fiber_per_100g"] * factor, 1),
    }


def parse_meal_text(text: str) -> dict[str, Any]:
    """Parse free-form Thai/English meal logs into structured items and macro totals."""
    foods = load_foods()
    # Build (alias_lower, food) sorted longest-first to avoid partial shadows (e.g. ข้าวผัด vs ข้าว)
    alias_index: list[tuple[str, dict[str, Any]]] = []
    for food in foods:
        for alias in food.get("aliases", []):
            alias_index.append((alias.lower(), food))
        alias_index.append((food["name_th"].lower(), food))
        alias_index.append((food["name_en"].lower(), food))
    alias_index.sort(key=lambda pair: len(pair[0]), reverse=True)

    lower_text = text.lower()
    # Detect meal marker spans
    marker_hits: list[tuple[int, str]] = []
    for meal_key, keywords in MEAL_MARKERS:
        for kw in keywords:
            for m in re.finditer(re.escape(kw), lower_text):
                marker_hits.append((m.start(), meal_key))
    marker_hits.sort(key=lambda x: x[0])

    def meal_at(pos: int) -> str:
        current = "breakfast"
        for m_pos, m_key in marker_hits:
            if m_pos <= pos:
                current = m_key
            else:
                break
        return current

    # Scan text left-to-right matching food aliases non-overlappingly
    occupied = [False] * len(lower_text)
    matches: list[tuple[int, int, dict[str, Any]]] = []

    for alias, food in alias_index:
        start = 0
        while True:
            idx = lower_text.find(alias, start)
            if idx == -1:
                break
            end = idx + len(alias)
            if not any(occupied[idx:end]):
                # Avoid matching short English alias inside another English word
                if alias.isascii() and alias.isalpha():
                    before_ok = idx == 0 or not lower_text[idx - 1].isalpha()
                    after_ok = end == len(lower_text) or not lower_text[end].isalpha()
                    if not (before_ok and after_ok):
                        start = idx + 1
                        continue
                for k in range(idx, end):
                    occupied[k] = True
                matches.append((idx, end, food))
            start = end

    matches.sort(key=lambda m: m[0])

    qty_pattern = re.compile(
        r"^\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(g|gm|grams?|กรัม|ก\.|kg|กิโล|ml|มล\.?|แก้ว|จาน|ชาม|ฟอง|ลูก|ชิ้น|แผ่น|สกู๊ป|ช็อต|ขวด|กระป๋อง|กล่อง|ถ้วย|แท่ง|ไม้|ห่อ|cups?|scoops?|plates?|bowls?|slices?|eggs?|pieces?|shots?|can|bottle)?",
        re.IGNORECASE,
    )

    items: list[dict[str, Any]] = []
    for i, (start, end, food) in enumerate(matches):
        next_start = matches[i + 1][0] if i + 1 < len(matches) else len(lower_text)
        tail = lower_text[end:min(next_start, end + 28)]
        grams = float(food["default_grams"])

        m = qty_pattern.match(tail)
        if m:
            num = float(m.group(1))
            unit = (m.group(2) or "").lower()
            if unit in UNIT_MULTIPLIERS:
                grams = num * UNIT_MULTIPLIERS[unit]
            elif unit in SERVING_UNITS:
                grams = num * float(food["default_grams"])
            elif num >= 15 and food["category"] in ("carb", "protein", "thai_dish", "fruit", "veggie"):
                # Heuristic: e.g. "ข้าว 200" without explicit "g"
                grams = num
            else:
                grams = num * float(food["default_grams"])

        # Clamp absurd typo weights gently
        grams = max(5.0, min(2000.0, grams))
        items.append(compute_item_macros(food, grams, meal_at(start)))

    totals = {
        "calories": round(sum(it["calories"] for it in items), 1),
        "carbs_g": round(sum(it["carbs_g"] for it in items), 1),
        "protein_g": round(sum(it["protein_g"] for it in items), 1),
        "fat_g": round(sum(it["fat_g"] for it in items), 1),
        "caffeine_mg": round(sum(it["caffeine_mg"] for it in items), 1),
        "sugar_g": round(sum(it["sugar_g"] for it in items), 1),
        "fiber_g": round(sum(it["fiber_g"] for it in items), 1),
    }

    return {"items": items, "totals": totals}
