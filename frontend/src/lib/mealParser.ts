import foodsData from '../data/foods.json';
import { FoodItemDB, MacroTotals, ParsedMealItem } from '../types';

const foods = foodsData as FoodItemDB[];

const UNIT_MULTIPLIERS: Record<string, number> = {
  g: 1,
  gm: 1,
  gram: 1,
  grams: 1,
  กรัม: 1,
  'ก.': 1,
  kg: 1000,
  กิโล: 1000,
  ml: 1,
  มล: 1,
  'มล.': 1,
};

const SERVING_UNITS = new Set([
  'แก้ว', 'จาน', 'ชาม', 'ฟอง', 'ลูก', 'ชิ้น', 'แผ่น', 'สกู๊ป', 'ช็อต',
  'ขวด', 'กระป๋อง', 'กล่อง', 'ถ้วย', 'แท่ง', 'ไม้', 'ห่อ',
  'cup', 'cups', 'scoop', 'scoops', 'plate', 'bowl', 'slice', 'slices',
  'egg', 'eggs', 'piece', 'pieces', 'shot', 'shots', 'can', 'bottle',
]);

const MEAL_MARKERS: [string, string[]][] = [
  ['breakfast', ['มื้อเช้า', 'ตอนเช้า', 'เช้า', 'breakfast']],
  ['lunch', ['มื้อเที่ยง', 'ตอนเที่ยง', 'เที่ยง', 'มื้อกลางวัน', 'กลางวัน', 'lunch']],
  ['dinner', ['มื้อเย็น', 'ตอนเย็น', 'เย็น', 'dinner']],
  ['snack', ['มื้อว่าง', 'ของว่าง', 'ก่อนเล่น', 'ก่อนซ้อม', 'pre-workout', 'snack']],
];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeItemMacros(food: FoodItemDB, grams: number, meal = 'other'): ParsedMealItem {
  const factor = grams / 100;
  return {
    uid: `${food.id}-${Math.random().toString(36).slice(2, 8)}`,
    food_id: food.id,
    name_th: food.name_th,
    name_en: food.name_en,
    category: food.category,
    meal,
    grams: round1(grams),
    calories: round1(food.kcal_per_100g * factor),
    carbs_g: round1(food.carbs_per_100g * factor),
    protein_g: round1(food.protein_per_100g * factor),
    fat_g: round1(food.fat_per_100g * factor),
    caffeine_mg: round1(food.caffeine_mg_per_100g * factor),
    sugar_g: round1(food.sugar_per_100g * factor),
    fiber_g: round1(food.fiber_per_100g * factor),
  };
}

export function sumMacros(items: ParsedMealItem[]): MacroTotals {
  return {
    calories: round1(items.reduce((s, it) => s + it.calories, 0)),
    carbs_g: round1(items.reduce((s, it) => s + it.carbs_g, 0)),
    protein_g: round1(items.reduce((s, it) => s + it.protein_g, 0)),
    fat_g: round1(items.reduce((s, it) => s + it.fat_g, 0)),
    caffeine_mg: round1(items.reduce((s, it) => s + it.caffeine_mg, 0)),
    sugar_g: round1(items.reduce((s, it) => s + it.sugar_g, 0)),
    fiber_g: round1(items.reduce((s, it) => s + it.fiber_g, 0)),
  };
}

export function parseMealTextLocal(text: string): { items: ParsedMealItem[]; totals: MacroTotals } {
  const aliasIndex: { alias: string; food: FoodItemDB }[] = [];
  for (const food of foods) {
    for (const a of food.aliases || []) aliasIndex.push({ alias: a.toLowerCase(), food });
    aliasIndex.push({ alias: food.name_th.toLowerCase(), food });
    aliasIndex.push({ alias: food.name_en.toLowerCase(), food });
  }
  aliasIndex.sort((a, b) => b.alias.length - a.alias.length);

  const lower = text.toLowerCase();
  const markerHits: { pos: number; key: string }[] = [];
  for (const [key, kws] of MEAL_MARKERS) {
    for (const kw of kws) {
      let from = 0;
      while (true) {
        const idx = lower.indexOf(kw, from);
        if (idx === -1) break;
        markerHits.push({ pos: idx, key });
        from = idx + kw.length;
      }
    }
  }
  markerHits.sort((a, b) => a.pos - b.pos);

  const mealAt = (pos: number) => {
    let current = 'breakfast';
    for (const hit of markerHits) {
      if (hit.pos <= pos) current = hit.key;
      else break;
    }
    return current;
  };

  const occupied = new Array<boolean>(lower.length).fill(false);
  const matches: { start: number; end: number; food: FoodItemDB }[] = [];

  for (const { alias, food } of aliasIndex) {
    let start = 0;
    while (true) {
      const idx = lower.indexOf(alias, start);
      if (idx === -1) break;
      const end = idx + alias.length;
      const free = !occupied.slice(idx, end).some(Boolean);
      if (free) {
        const isAsciiWord = /^[a-z]+$/.test(alias);
        if (isAsciiWord) {
          const beforeOk = idx === 0 || !/[a-z]/.test(lower[idx - 1]);
          const afterOk = end === lower.length || !/[a-z]/.test(lower[end]);
          if (!beforeOk || !afterOk) {
            start = idx + 1;
            continue;
          }
        }
        for (let k = idx; k < end; k++) occupied[k] = true;
        matches.push({ start: idx, end, food });
      }
      start = end;
    }
  }
  matches.sort((a, b) => a.start - b.start);

  const qtyRe =
    /^\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(g|gm|grams?|กรัม|ก\.|kg|กิโล|ml|มล\.?|แก้ว|จาน|ชาม|ฟอง|ลูก|ชิ้น|แผ่น|สกู๊ป|ช็อต|ขวด|กระป๋อง|กล่อง|ถ้วย|แท่ง|ไม้|ห่อ|cups?|scoops?|plates?|bowls?|slices?|eggs?|pieces?|shots?|can|bottle)?/i;

  const items = matches.map((m, i) => {
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : lower.length;
    const tail = lower.slice(m.end, Math.min(nextStart, m.end + 28));
    let grams = m.food.default_grams;
    const hit = tail.match(qtyRe);
    if (hit) {
      const num = parseFloat(hit[1]);
      const unit = (hit[2] || '').toLowerCase();
      if (unit in UNIT_MULTIPLIERS) {
        grams = num * UNIT_MULTIPLIERS[unit];
      } else if (SERVING_UNITS.has(unit)) {
        grams = num * m.food.default_grams;
      } else if (num >= 15 && ['carb', 'protein', 'thai_dish', 'fruit', 'veggie'].includes(m.food.category)) {
        grams = num;
      } else {
        grams = num * m.food.default_grams;
      }
    }
    grams = Math.max(5, Math.min(2000, grams));
    return computeItemMacros(m.food, grams, mealAt(m.start));
  });

  return { items, totals: sumMacros(items) };
}

export function getFoodDatabase(): FoodItemDB[] {
  return foods;
}
