import { useMemo, useState } from 'react';
import { Coffee, Plus, Search, Sliders, Sparkles, Trash2, UtensilsCrossed } from 'lucide-react';
import { computeItemMacros, getFoodDatabase, sumMacros } from '../lib/mealParser';
import { parseMealText } from '../lib/api';
import { MacroTotals, ParsedMealItem } from '../types';

export const EXAMPLE_MEAL_TEXT =
  'มื้อเช้า กาแฟดำ 1 แก้ว ข้าว 200 g ไก่ 100 g มื้อเที่ยง ขนมปัง 50 g หมูทอด 200 g';

const MEAL_LABELS: Record<string, string> = {
  breakfast: 'มื้อเช้า',
  lunch: 'มื้อเที่ยง',
  dinner: 'มื้อเย็น',
  snack: 'ก่อนซ้อม/ว่าง',
  other: 'อื่น ๆ',
};

interface MealLoggerProps {
  mealText: string;
  onMealTextChange: (val: string) => void;
  items: ParsedMealItem[];
  onItemsChange: (items: ParsedMealItem[]) => void;
  totals: MacroTotals;
  manualOverride: boolean;
  onManualOverrideChange: (val: boolean) => void;
  manualMacros: MacroTotals;
  onManualMacrosChange: (val: MacroTotals) => void;
  bodyweightKg: number;
}

export function MealLogger({
  mealText,
  onMealTextChange,
  items,
  onItemsChange,
  totals,
  manualOverride,
  onManualOverrideChange,
  manualMacros,
  onManualMacrosChange,
  bodyweightKg,
}: MealLoggerProps) {
  const [parsing, setParsing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showPicker, setShowPicker] = useState(false);

  const foods = useMemo(() => getFoodDatabase(), []);
  const filteredFoods = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return foods.slice(0, 14);
    return foods
      .filter(
        (f) =>
          f.name_th.toLowerCase().includes(q) ||
          f.name_en.toLowerCase().includes(q) ||
          f.aliases.some((a) => a.toLowerCase().includes(q))
      )
      .slice(0, 14);
  }, [foods, searchQuery]);

  async function handleParse(customText?: string) {
    const text = customText ?? mealText;
    if (!text.trim()) return;
    setParsing(true);
    try {
      const res = await parseMealText(text);
      onItemsChange(res.items);
      onManualOverrideChange(false);
    } finally {
      setParsing(false);
    }
  }

  function handleLoadExample() {
    onMealTextChange(EXAMPLE_MEAL_TEXT);
    handleParse(EXAMPLE_MEAL_TEXT);
  }

  function handleUpdateGrams(uid: string | undefined, grams: number) {
    const safeGrams = Math.max(5, Math.min(2000, grams || 0));
    const next = items.map((it) => {
      if (it.uid !== uid) return it;
      const db = foods.find((f) => f.id === it.food_id);
      if (!db) return it;
      return { ...computeItemMacros(db, safeGrams, it.meal), uid: it.uid };
    });
    onItemsChange(next);
  }

  function handleRemoveItem(uid: string | undefined) {
    onItemsChange(items.filter((it) => it.uid !== uid));
  }

  function handleAddFood(foodId: string) {
    const db = foods.find((f) => f.id === foodId);
    if (!db) return;
    const item = computeItemMacros(db, db.default_grams, 'snack');
    onItemsChange([...items, item]);
    onManualOverrideChange(false);
    setShowPicker(false);
    setSearchQuery('');
  }

  const displayTotals = manualOverride ? manualMacros : sumMacros(items);

  return (
    <section className="card-glass rounded-2xl p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amberFuel/15 text-amberFuel">
            <UtensilsCrossed className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">อาหารที่กินก่อนเข้ายิมวันนี้</h2>
            <p className="text-xs text-slate-400">พิมพ์ภาษาไทย/อังกฤษได้อิสระ เช่น ข้าว 200 g ไก่ 100 g</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleLoadExample}
            className="rounded-lg border border-borderSubtle bg-surfaceHover px-2.5 py-1 text-xs font-medium text-volt transition hover:border-volt/50"
          >
            ตัวอย่าง
          </button>
          <button
            type="button"
            onClick={() => onManualOverrideChange(!manualOverride)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              manualOverride
                ? 'border-cyanPulse/50 bg-cyanPulse/15 text-cyanPulse'
                : 'border-borderSubtle bg-surface text-slate-300 hover:text-white'
            }`}
          >
            <Sliders className="h-3 w-3" />
            กรอก Macro เอง
          </button>
        </div>
      </div>

      {!manualOverride ? (
        <>
          <div className="space-y-2.5">
            <textarea
              value={mealText}
              onChange={(e) => onMealTextChange(e.target.value)}
              rows={3}
              placeholder="เช่น มื้อเช้า กาแฟดำ ข้าว 200 g ไก่ 100 g มื้อเที่ยง ขนมปัง 50 g หมูทอด 200 g"
              className="w-full rounded-xl border border-borderSubtle bg-obsidian/70 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-volt/60 focus:ring-2 focus:ring-volt/15"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleParse()}
                disabled={parsing}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-volt px-4 py-2 text-sm font-semibold text-obsidian transition hover:bg-voltDim active:scale-[0.99] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {parsing ? 'กำลังวิเคราะห์...' : 'วิเคราะห์สารอาหารอัตโนมัติ'}
              </button>
              <button
                type="button"
                onClick={() => setShowPicker(!showPicker)}
                className="flex items-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceHover px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-500"
              >
                <Plus className="h-4 w-4 text-volt" />
                เพิ่มอาหาร
              </button>
            </div>
          </div>

          {showPicker && (
            <div className="mt-3 rounded-xl border border-borderSubtle bg-obsidian/90 p-3">
              <div className="relative mb-2">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหาเมนู เช่น กล้วย, เวย์, ไข่ต้ม, ลาเต้, กะเพรา..."
                  className="w-full rounded-lg border border-borderSubtle bg-surface py-1.5 pl-8 pr-3 text-xs text-slate-100 outline-none focus:border-volt/60"
                />
              </div>
              <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {filteredFoods.map((food) => (
                  <button
                    key={food.id}
                    type="button"
                    onClick={() => handleAddFood(food.id)}
                    className="flex items-center justify-between rounded-lg border border-borderSubtle/70 bg-surface px-2.5 py-1.5 text-left transition hover:border-volt/50 hover:bg-surfaceHover"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate text-xs font-medium text-slate-100">{food.name_th}</div>
                      <div className="text-[10px] text-slate-400">{food.serving_label}</div>
                    </div>
                    <span className="shrink-0 rounded bg-obsidian px-1.5 py-0.5 text-[10px] text-volt">
                      +{Math.round((food.kcal_per_100g * food.default_grams) / 100)} kcal
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Parsed food items list */}
          {items.length > 0 && (
            <div className="mt-3.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                <span>รายการที่คำนวณได้ ({items.length} รายการ) — ปรับน้ำหนักได้</span>
                <button
                  type="button"
                  onClick={() => onItemsChange([])}
                  className="text-slate-500 transition hover:text-roseAlert"
                >
                  ล้างทั้งหมด
                </button>
              </div>
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {items.map((it) => (
                  <div
                    key={it.uid}
                    className="flex items-center justify-between gap-2 rounded-xl border border-borderSubtle/80 bg-obsidian/55 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-surfaceHover px-1.5 py-0.5 text-[10px] text-slate-300">
                          {MEAL_LABELS[it.meal] ?? 'อื่น ๆ'}
                        </span>
                        <span className="truncate font-medium text-slate-100">{it.name_th}</span>
                        {it.caffeine_mg > 5 && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amberFuel/15 px-1.5 py-0.5 text-[10px] text-amberFuel">
                            <Coffee className="h-2.5 w-2.5" />
                            {Math.round(it.caffeine_mg)}mg
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {Math.round(it.calories)} kcal · C {it.carbs_g.toFixed(1)}g · P{' '}
                        {it.protein_g.toFixed(1)}g · F {it.fat_g.toFixed(1)}g
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={5}
                        max={2000}
                        step={10}
                        value={Math.round(it.grams)}
                        onChange={(e) => handleUpdateGrams(it.uid, Number(e.target.value))}
                        className="w-16 rounded-lg border border-borderSubtle bg-surface px-2 py-1 text-right text-xs text-white outline-none focus:border-volt/60"
                      />
                      <span className="text-[10px] text-slate-500">g/ml</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(it.uid)}
                        className="rounded-lg p-1 text-slate-500 transition hover:bg-roseAlert/15 hover:text-roseAlert"
                        title="ลบรายการ"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            { key: 'carbs_g', label: 'คาร์บ (g)', color: 'text-amberFuel' },
            { key: 'protein_g', label: 'โปรตีน (g)', color: 'text-cyanPulse' },
            { key: 'fat_g', label: 'ไขมัน (g)', color: 'text-roseAlert' },
            { key: 'caffeine_mg', label: 'คาเฟอีน (mg)', color: 'text-volt' },
            { key: 'calories', label: 'พลังงาน (kcal)', color: 'text-white' },
          ].map((field) => (
            <label key={field.key} className="block">
              <span className={`mb-1 block text-xs font-medium ${field.color}`}>{field.label}</span>
              <input
                type="number"
                min={0}
                value={manualMacros[field.key as keyof MacroTotals]}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  const next = { ...manualMacros, [field.key]: val };
                  if (field.key !== 'calories') {
                    next.calories = Math.round(
                      next.carbs_g * 4 + next.protein_g * 4 + next.fat_g * 9
                    );
                  }
                  onManualMacrosChange(next);
                }}
                className="w-full rounded-xl border border-borderSubtle bg-obsidian px-3 py-2 text-sm text-white outline-none focus:border-volt/60"
              />
            </label>
          ))}
        </div>
      )}

      {/* Summary Macro Pills */}
      <div className="mt-4 grid grid-cols-5 gap-2 rounded-xl border border-borderSubtle/80 bg-obsidian/70 p-2.5 text-center">
        <div>
          <div className="font-display text-sm font-bold text-white">
            {Math.round(displayTotals.calories)}
          </div>
          <div className="text-[10px] text-slate-400">kcal</div>
        </div>
        <div>
          <div className="font-display text-sm font-bold text-amberFuel">
            {displayTotals.carbs_g.toFixed(0)}g
          </div>
          <div className="text-[10px] text-slate-400">
            C ({(displayTotals.carbs_g / Math.max(30, bodyweightKg)).toFixed(1)}/kg)
          </div>
        </div>
        <div>
          <div className="font-display text-sm font-bold text-cyanPulse">
            {displayTotals.protein_g.toFixed(0)}g
          </div>
          <div className="text-[10px] text-slate-400">
            P ({(displayTotals.protein_g / Math.max(30, bodyweightKg)).toFixed(1)}/kg)
          </div>
        </div>
        <div>
          <div className="font-display text-sm font-bold text-roseAlert">
            {displayTotals.fat_g.toFixed(0)}g
          </div>
          <div className="text-[10px] text-slate-400">Fat</div>
        </div>
        <div>
          <div className="font-display text-sm font-bold text-volt">
            {displayTotals.caffeine_mg.toFixed(0)}
          </div>
          <div className="text-[10px] text-slate-400">mg คาเฟอีน</div>
        </div>
      </div>
    </section>
  );
}
