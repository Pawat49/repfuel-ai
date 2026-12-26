# RepFuel AI — Gym Repetition & Set-Fatigue Predictor

> A full-stack, science-grounded web application that predicts **how many repetitions you can perform in each set (Reps-to-Failure)** for a given gym exercise and working weight based on **total nutrition eaten that day, caffeine, sleep, sex, bodyweight, training level, set count, rest time, and exercise order** — and tracks your real gym progress over time to continuously calibrate to your body.

![Python](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/Frontend-React%2018%20%2B%20TypeScript-61DAFB?logo=react&logoColor=black)
![ML](https://img.shields.io/badge/ML-Gradient%20Boosting%20(R%C2%B2%200.983)-B5F23B)
![License](https://img.shields.io/badge/License-MIT-slate)

---

## Table of Contents

1. [What This Project Does (Example)](#1-what-this-project-does-example)
2. [How to Build This Project Step by Step](#2-how-to-build-this-project-step-by-step)
3. [Knowledge & Theory Used](#3-knowledge--theory-used)
4. [Tools & Technologies Used](#4-tools--technologies-used)
5. [Why We Chose This Approach for Every Problem](#5-why-we-chose-this-approach-for-every-problem)
6. [Model Benchmarks & Parity Verification](#6-model-benchmarks--parity-verification)
7. [Project Structure](#7-project-structure)
8. [Quickstart Guide (Run Locally)](#8-quickstart-guide-run-locally)
9. [Deploying to GitHub Pages](#9-deploying-to-github-pages)
10. [Scientific References](#10-scientific-references)

---

## 1. What This Project Does (Example)

Suppose you log:
- **Meals eaten today:**
  `มื้อเช้า กาแฟดำ 1 แก้ว ข้าว 200 g ไก่ 100 g มื้อเที่ยง ขนมปัง 50 g หมูทอด 200 g`
  → Parsed automatically into **1,222.3 kcal | 95.9 g Carbs | 87.6 g Protein | 51.8 g Fat | 96 mg Caffeine**
- **Sleep:** `7.0 hours` (quality `4/5`)
- **Profile:** Male, `70 kg`, Intermediate level (estimated Bench Press 1RM = `73.5 kg`)
- **Workout:** `Barbell Bench Press`, `50 kg` (`68%` of e1RM), `4 sets`, Exercise `#1` of the day, `180 s` rest

**RepFuel AI outputs:**
| Set | Predicted Reps | Expected Range | Fatigue Drop | Volume |
|---|---:|---:|---:|---:|
| **Set 1** | **13** (`13.3`) | 11–15 reps | Fresh | 650 kg |
| **Set 2** | **12** (`11.7`) | 10–14 reps | -12.0% | 600 kg |
| **Set 3** | **10** (`10.3`) | 8–12 reps | -22.6% | 500 kg |
| **Set 4** | **9** (`9.1`) | 7–11 reps | -31.6% | 450 kg |

Plus a **Factor Attribution Breakdown** (explaining *why* Set 1 changed vs. a well-rested, well-fed baseline):
- **Carbs / Glycogen:** `-0.89 reps` (1.37 g/kg is slightly below optimal 2.2+ g/kg)
- **Caffeine Boost:** `+0.24 reps` (96 mg = 1.37 mg/kg from black coffee)
- **Sleep & Recovery:** `-0.18 reps` (7.0 h vs. 7.5 h reference)
- **Energy & Protein:** `0.00 reps` (well balanced)
- **Exercise Order:** `0.00 reps` (first movement of the day)

---

## 2. How to Build This Project Step by Step

If you want to recreate or extend this project from scratch, follow these exact 7 stages:

### Step 1: Gather Domain Knowledge & Curate Structured Data (`data/`)
1. Define exercise physiological profiles in [`data/exercises.json`](data/exercises.json) — 10 major lifts (Bench Press, Squat, Deadlift, OHP, RDL, Barbell Row, Lat Pulldown, Leg Press, Incline DB Press, Bicep Curl). Each stores:
   - Strength standards by sex & experience level (`bw_ratio`)
   - Meta-regression `%1RM → RTF` slope (`nuzzo_slope`)
   - Fatigue decay constant (`fatigue_decay_base`)
   - Sensitivity to glycogen depletion & sleep loss
   - Recommended rest time
2. Build a curated Thai & international gym food nutrition table in [`data/foods.json`](data/foods.json) (55+ common foods including black coffee, rice, chicken breast, bread, fried pork, Thai single-plate meals, fruits, dairy, supplements) with values per 100 g/ml (`kcal`, `carbs`, `protein`, `fat`, `caffeine`, `sugar`, `fiber`) and bilingual search aliases.

### Step 2: Engineer a Scientifically Calibrated Dataset (`ml/sports_science_data.py`)
1. Model baseline repetitions-to-failure from `%1RM` using a smooth blend of **Brzycki** (accurate at heavy loads ≤10 reps) and **Epley** (moderate/higher reps), scaled by each exercise's **Nuzzo et al. (2023)** slope.
2. Layer peer-reviewed physiological modifiers:
   - Carbohydrate/glycogen availability (`g/kg`) scaled by exercise glycogen sensitivity & rep count
   - Energy (`kcal/kg`), protein (`g/kg`), and heavy acute fat (`g/kg`)
   - Sleep duration & quality deficit (CNS fatigue curve)
   - Caffeine ergogenic curve (`mg/kg`) with **amplification in later sets** and **sleep-deprivation rescue interaction**
   - Sex-specific submaximal endurance & between-set recovery differences
   - Exponential intra-session set-to-set fatigue decay driven by rest seconds & exercise order
3. Generate **8,500 lifter sessions → 35,084 workout sets** with realistic inter-individual variance and day-to-day execution noise so models must generalize rather than memorize noiseless curves.

### Step 3: Train, Benchmark, and Export the ML Model (`ml/train_model.py`)
1. Split data using `GroupShuffleSplit` **grouped by `session_id`** (80% train / 20% test) so sets from the same lifter/session never leak across train and test sets.
2. Benchmark 4 diverse model families on the unseen test fold:
   - `Ridge Regression` (linear baseline)
   - `MLPRegressor` (neural network)
   - `RandomForestRegressor` (bagged trees)
   - `GradientBoostingRegressor` (boosted trees — selected for production)
3. Compute `MAE`, `RMSE`, `R²`, `±1 rep accuracy`, `±2 rep accuracy`, permutation feature importances, and calibration scatter points.
4. Save:
   - `ml/artifacts/rep_predictor.joblib` for the Python FastAPI backend
   - `ml/artifacts/model_bundle.json` (~220 KB) containing the **exact exported decision trees** so the browser can run bit-for-bit identical predictions offline!
   - `ml/artifacts/model_report.json` to power the interactive Science Lab page.
5. Verify parity with `ml/test_inference.py` — confirmed max difference between `scikit-learn` and the JSON tree walker is **`0.000004 reps`**.

### Step 4: Build the Backend API & Database (`backend/`)
1. **`backend/food_parser.py`**: Thai/English free-text meal parser using longest-alias-first greedy non-overlapping matching, meal-time marker tracking (`มื้อเช้า`, `มื้อเที่ยง`, `มื้อเย็น`, `ก่อนซ้อม`), and unit conversion (`g`, `กรัม`, `kg`, `ml`, `แก้ว`, `จาน`, `ฟอง`, `สกู๊ป`, etc.).
2. **`backend/database.py`**: SQLite schema (`workout_logs`) storing workout inputs, predicted sets, actual sets performed, `e1RM` calculation (Epley/Brzycki average), and **shrinkage-regularized personal calibration ratio**.
3. **`backend/predictor.py`**: Loads the `.joblib` model, predicts every set `1..N`, computes **counterfactual factor attribution** (comparing against a neutral well-fed, well-rested, zero-caffeine baseline), calculates a 0–100 Readiness Score, and generates actionable Thai coaching tips.
4. **`backend/main.py`**: Exposes clean REST endpoints via FastAPI (`/api/health`, `/api/exercises`, `/api/foods`, `/api/parse-meal`, `/api/predict`, `/api/workouts`, `/api/model-info`) and automatically serves the built frontend when `frontend/dist` exists.

### Step 5: Build the Dual-Mode Frontend (`frontend/`)
1. Mirror the exact JSON tree runner (`src/lib/localModel.ts`), meal parser (`src/lib/mealParser.ts`), and `localStorage` persistence (`src/lib/storage.ts`) in TypeScript.
2. Wrap calls inside `src/lib/api.ts`: automatically talks to the live FastAPI server when available, and **seamlessly falls back to the exact in-browser GBDT model** when hosted statically (e.g., GitHub Pages).
3. Design a crisp, athletic dark-mode UI (`IBM Plex Sans Thai` + `Space Grotesk` typography) split across 3 tabs:
   - **ทำนายรอบวันนี้ (Predictor)**: Profile, Exercise/Set config, Sleep slider, Smart Thai Meal Logger, Hero Prediction Card, Set-by-Set Forecast Chart, Factor Breakdown waterfall bars, Coaching Tips, and inline "Log Actual Reps" drawer.
   - **ติดตามพัฒนาการ (Progress Tracker)**: KPI summary cards, Predicted vs. Actual trend chart, `e1RM` progression chart, full workout history table.
   - **Science Lab**: Dataset transparency, benchmark comparison table, calibration scatter plot, top feature importances bar chart, and scientific references.

### Step 6: Verify Everything End-to-End
1. Run `python ml/train_model.py` and `python ml/test_inference.py` (parity check `< 1e-3`).
2. Test FastAPI endpoints (`TestClient` smoke check for `/api/health`, `/api/parse-meal`, `/api/predict`, `/api/model-info`).
3. Run `npm run build` in `frontend/` to confirm zero TypeScript or Vite bundling errors.

### Step 7: Version Control & Continuous Deployment (`.github/workflows/deploy.yml`)
1. Commit all source code, trained artifacts, and documentation to GitHub.
2. Include a GitHub Actions workflow that automatically builds `frontend/` and publishes it to **GitHub Pages** on every push to `main`.

---

## 3. Knowledge & Theory Used

### A. Sports Science & Exercise Physiology
| Domain Concept | Scientific Basis | How It's Applied |
|---|---|---|
| `%1RM` → Reps-to-Failure Curve | **Brzycki (1993)**, **Epley (1985)**, **Nuzzo et al. (2023)** | Smooth hybrid curve weighted by load ratio (`Brzycki` for heavy sets, `Epley` for moderate/light sets), scaled by exercise-specific slope (e.g., Leg Press allows more reps at the same `%1RM` than Bench Press). |
| Carbohydrate & Glycogen Availability | **Henselmans et al. (2022)** | Low pre-session carbs (`<1.5–2.2 g/kg`) limit anaerobic glycolytic flux during sets to failure — modeled stronger on compound lower-body lifts & higher rep ranges. |
| Caffeine Ergogenic Effect | **Grgic et al. (2019, 2020)** | Adenosine antagonism boosts muscular endurance peaking around `3–6 mg/kg`, with stronger relative benefit in **later sets**. |
| Sleep Deprivation & Caffeine Rescue | Sleep restriction resistance-training studies | Acute sleep loss (`<7.5 h`) reduces CNS motor drive; interaction feature `sleep_deficit_x_caffeine` lets the model capture how caffeine rescues part of the sleep deficit. |
| Sex Differences in Fatigability | **Hunter (2016)** & RTF sex-difference studies | Similar RTF at heavy loads (`≥80% 1RM`), but females exhibit modestly greater fatigue resistance and lower between-set repetition drop-off at submaximal loads. |
| Intra-Session Fatigue Decay | PCr resynthesis & neuromuscular fatigue | Exponential decay across sets `1..N` modulated by rest interval (60s vs 180s), sex, caffeine, carb deficit, and prior exercises in the same session. |

### B. Machine Learning & Statistics
- **Group-based validation (`GroupShuffleSplit`)**: Prevents data leakage because multiple sets from the same lifter/session share the same fatigue/noise baseline.
- **Gradient Boosted Decision Trees (`GradientBoostingRegressor`)**: Captures non-linear interactions (e.g., `sleep_hours × caffeine_per_kg`, `load_ratio × is_female`, `carbs_per_kg × set_number`) far better than linear models.
- **Counterfactual Attribution (What-If Sensitivity)**: Instead of black-box output, measures `f(x_with_factor) - f(x_neutral_baseline)` for each physiological variable so users see concrete `+/- reps` explanations.
- **Shrinkage-Regularized Personal Calibration**: Uses an empirical Bayes–style shrinkage factor:
  ```text
  w = min(1, n / 6)
  calib = clamp(1 + w * (mean(actual / predicted) - 1), 0.72, 1.30)
  ```
  So 1 unusual bad gym day won't wildly distort your future predictions, while 6+ logged sessions adapt smoothly to your real body!
- **Permutation Feature Importance**: Evaluates how strongly each feature truly drives test-fold error reduction.

### C. Natural Language Processing (Practical Thai/English Parsing)
- **Longest-Alias-First Greedy Non-Overlapping Matching**: Crucial for Thai because Thai has no spaces between words and shorter words are substrings of longer ones (e.g., matching `ข้าวผัด` or `ข้าวมันไก่` *before* plain `ข้าว`, matching `หมูทอด` *before* `หมู`).
- **Word-boundary guards** for English ASCII tokens so short words like `egg` don't match inside unrelated strings.
- **Stateful Meal Marker Tracking**: Tracks section headings (`มื้อเช้า`, `มื้อเที่ยง`, `มื้อเย็น`, `ก่อนซ้อม`) left-to-right across the text.

---

## 4. Tools & Technologies Used

| Layer | Tools | Role |
|---|---|---|
| **Data & ML** | Python 3.11, `NumPy`, `Pandas`, `SciPy`, `scikit-learn`, `joblib` | Dataset simulation, feature engineering, model benchmarking, permutation importance, model export |
| **Backend API** | `FastAPI`, `Uvicorn`, `Pydantic`, `SQLite3` | REST API, request validation, Thai/English food parsing, prediction engine, persistent workout history |
| **Frontend UI** | `React 18`, `TypeScript`, `Vite`, `Tailwind CSS`, `Recharts`, `lucide-react` | Responsive dark athletic web app, interactive charts (bar, line, scatter), live macro logging |
| **Fonts** | `IBM Plex Sans Thai`, `Space Grotesk`, `Inter` | Clean bilingual Thai/English readability + sharp tabular numerals for gym metrics |
| **CI/CD & Hosting** | `Git`, `GitHub`, `GitHub Actions`, `GitHub Pages` | Version control & automatic static deployment |

---

## 5. Why We Chose This Approach for Every Problem

### Problem 1: *"There is no open public dataset containing daily Thai meals + sleep + caffeine + set-by-set reps to failure."*
- **Decision:** Build a **literature-calibrated synthetic training dataset** grounded in peer-reviewed meta-analyses, *plus* an explicit **online personal calibration layer** using the user's real workout logs.
- **Why not scrape random gym logs?** Public strength datasets (e.g., OpenPowerlifting) have no nutrition, sleep, or caffeine columns. Combining domain-grounded simulation with transparent disclosure + real user calibration gives immediate day-1 accuracy *and* converges toward each lifter's true physiology over time.

### Problem 2: *"A pure linear formula misses real interactions (e.g., caffeine helps MORE when sleep-deprived and in later sets)."*
- **Decision:** Benchmarked Ridge vs. Random Forest vs. MLP vs. Gradient Boosting and chose **Gradient Boosting** with an explicit interaction feature (`sleep_deficit_x_caffeine`).
- **Why?** Ridge scored only **R² = 0.9119 (MAE = 2.39 reps)** because it cannot model non-linear `%1RM` curves or fatigue interactions. Gradient Boosting dropped error by **61%** to **MAE = 0.924 reps (R² = 0.9829)**.

### Problem 3: *"Most ML student projects break when deployed on GitHub Pages because static hosting cannot run Python."*
- **Decision:** Export the fitted `scikit-learn GradientBoostingRegressor` into a compact **219.6 KB JSON tree structure** (`model_bundle.json`) and write a 15-line exact tree walker in TypeScript.
- **Why this beats rewriting approximate formulas?** Parity testing confirms **`0.000004 reps` max difference** between Python `scikit-learn` and TypeScript — so users get the *exact same trained ML model* whether running locally with FastAPI or live on GitHub Pages without a server!
- **Why GBDT over MLP for JSON export?** MLP had a virtually identical MAE (`0.915` vs `0.924`), and GBDT trees are dead-simple, zero-dependency, deterministic, interpretable via Gini/permutation importance, and serialize cleanly into tiny JSON arrays.

### Problem 4: *"Users hate filling out 20 macro fields manually every time they eat Thai food."*
- **Decision:** Built a **Thai/English free-text meal parser** backed by a curated 55+ item database with inline gram editing and a manual macro override toggle.
- **Why not call a paid LLM API?** An external LLM adds API keys, cost, latency, privacy concerns, and rate limits. Our deterministic longest-alias parser runs in **< 2 ms**, works **100% offline**, needs zero API keys, and lets users verify/tweak exact grams immediately.

### Problem 5: *"Preventing overfitting / misleading accuracy scores."*
- **Decision:** Split train/test with **`GroupShuffleSplit` by `session_id`** instead of random row splitting.
- **Why?** If Set 1 of a lifter is in train and Set 2 is in test, the model cheats by memorizing that lifter's session noise. Grouping by session ensures our reported **MAE = 0.924 reps** measures true generalization to unseen people and workout days.

### Problem 6: *"Users shouldn't just get a mystery number like '13 reps' — they need to trust it and act on it."*
- **Decision:** Added **counterfactual factor attribution bars**, **confidence range (`11–15 reps`)**, **actionable coaching tips**, and a full **Science Lab tab** exposing dataset details, benchmark errors, calibration scatter plot, and citations.

### Problem 7: *"Simple, zero-setup local storage for progress tracking."*
- **Decision:** Use **SQLite** in the FastAPI backend (zero external DB setup) and mirror the exact schema to **`localStorage`** in static/offline mode.
- **Why?** No Docker, PostgreSQL, or cloud account required to run the full stack in under 30 seconds.

---

## 6. Model Benchmarks & Parity Verification

Evaluated on **7,011 unseen test sets** (from 1,700 held-out sessions):

| Model | MAE (reps) | RMSE | R² | ±1 rep acc | ±2 reps acc | Train Time |
|---|---:|---:|---:|---:|---:|---:|
| Ridge Regression (Baseline) | 2.389 | 3.032 | 0.9119 | 22.5% | 48.6% | 0.03s |
| Random Forest | 1.149 | 1.657 | 0.9737 | 60.5% | 81.8% | 5.19s |
| MLP Neural Network | 0.915 | 1.324 | 0.9832 | 68.6% | 88.6% | 4.47s |
| **Gradient Boosting (Production)** | **0.924** | **1.335** | **0.9829** | **68.1%** | **88.0%** | 15.13s |

**Cross-Runtime Parity (`ml/test_inference.py`):**
```text
Set 1: Python=13.311 reps | JSON-tree=13.311 reps | diff=0.000001
Set 2: Python=11.709 reps | JSON-tree=11.709 reps | diff=0.000002
Set 3: Python=10.328 reps | JSON-tree=10.328 reps | diff=0.000003
Set 4: Python=9.147 reps  | JSON-tree=9.147 reps  | diff=0.000004
Parity verified! Max difference: 0.000004 reps
```

*(Full metrics, rep-range breakdowns, and scatter points live in [`ml/artifacts/model_report.json`](ml/artifacts/model_report.json).)*

---

## 7. Project Structure

```text
repfuel-ai/
├── .github/workflows/deploy.yml   # Automated GitHub Pages deployment
├── data/
│   ├── exercises.json             # 10 exercise physiological profiles
│   └── foods.json                 # 55+ Thai & international foods (macros + caffeine)
├── ml/
│   ├── sports_science_data.py     # Literature-calibrated synthetic dataset generator
│   ├── train_model.py             # Benchmarking, evaluation & JSON tree exporter
│   ├── test_inference.py          # Python vs JSON-tree parity verification
│   └── artifacts/
│       ├── rep_predictor.joblib   # Trained scikit-learn GBDT model
│       ├── model_bundle.json      # Compact exact tree ensemble (219.6 KB)
│       └── model_report.json      # Evaluation metrics, importances & citations
├── backend/
│   ├── __init__.py
│   ├── main.py                    # FastAPI app + SPA static serving
│   ├── predictor.py               # Inference + counterfactual factor attribution
│   ├── food_parser.py             # Thai/English free-text meal parser
│   └── database.py                # SQLite workout logs & personal calibration
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   └── src/
│       ├── App.tsx                # Main dashboard orchestrator
│       ├── types.ts               # Shared TypeScript interfaces
│       ├── data/                  # Synced JSON assets for offline/GitHub Pages mode
│       ├── lib/
│       │   ├── api.ts             # Smart client (FastAPI with automatic local fallback)
│       │   ├── localModel.ts      # Exact in-browser GBDT tree runner
│       │   ├── mealParser.ts      # Offline Thai/English meal parser
│       │   └── storage.ts         # localStorage workout logs & calibration
│       └── components/
│           ├── Navbar.tsx
│           ├── MealLogger.tsx
│           ├── SetForecastChart.tsx
│           ├── FactorBreakdown.tsx
│           ├── ProgressView.tsx
│           └── ScienceLabView.tsx
├── requirements.txt
├── start.ps1                      # One-command Windows launcher
├── LICENSE
└── README.md
```

---

## 8. Quickstart Guide (Run Locally)

### Prerequisites
- Python `3.10+`
- Node.js `18+` & `npm`

### 1. Clone the repository
```bash
git clone https://github.com/Pawat49/repfuel-ai.git
cd repfuel-ai
```

### 2. Install Python dependencies (and optionally retrain the model)
```bash
pip install -r requirements.txt

# Optional — pre-trained artifacts are already committed
python ml/train_model.py
python ml/test_inference.py
```

### 3. Start the FastAPI Backend
```bash
uvicorn backend.main:app --reload --port 8000
```
- Interactive API docs: `http://127.0.0.1:8000/docs`

### 4. Start the React Frontend
```bash
cd frontend
npm install
npm run dev
```
- Open the web app: `http://localhost:5173`

*(Windows shortcut: run `./start.ps1` from the project root to launch both backend and frontend together.)*

### Production Single-Server Mode
If you build the frontend once (`cd frontend && npm run build`), FastAPI automatically serves both the UI and API at `http://127.0.0.1:8000`!

---

## 9. Deploying to GitHub Pages

1. Push this repository to GitHub (`main` branch).
2. Go to **Repository Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) automatically builds `frontend/` and deploys the live site.
4. Because `frontend/src/data/model_bundle.json` contains the exact exported ML trees, the deployed GitHub Pages site runs real Gradient Boosting inference with **zero backend required**!

---

## 10. Scientific References

1. **Nuzzo, J. L., Pinto, M. D., Nosaka, K., & Steele, J. (2023).** *Maximal Number of Repetitions at Percentages of the One Repetition Maximum: A Meta-Regression and Moderator Analysis of Sex, Age, Training Status, and Exercise.* Sports Medicine.
2. **Brzycki, M. (1993).** *Strength Testing—Predicting a One-Rep Max from Reps-to-Fatigue.* JOPERD.
3. **Epley, B. (1985).** *Poundage Chart.* Boyd Epley Workout.
4. **Grgic, J. et al. (2019, 2020).** *International Society of Sports Nutrition Position Stand: Caffeine and Exercise Performance.* / Meta-analyses on muscular endurance & repetitions to failure.
5. **Hunter, S. K. (2016).** *Sex differences in fatigability of dynamic contractions.* Experimental Physiology / Acta Physiologica.
6. **Henselmans, M., Bjørnsen, T., Hedderman, R., & Vårvik, F. T. (2022).** *The Effect of Carbohydrate Intake on Strength and Resistance Training Performance: A Systematic Review.* Nutrients.

---

> **Transparency Note:** The base ML model is trained on a scientifically calibrated synthetic dataset anchored to the peer-reviewed meta-analyses above (not raw clinical/human-subject records). For best individual accuracy, log your real sets after training so the **Personal Calibration** factor adapts to your body.

---

## License

MIT © [Pawat49](https://github.com/Pawat49)
