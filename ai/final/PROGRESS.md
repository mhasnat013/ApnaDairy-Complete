# PROGRESS – APNADAIRY AI models

Round 1 (below): Model 1 – freshness / shelf life / 12 h spoilage risk.
Round 2 (further down): Model 2 – water adulteration, and one clean final folder.
The current files and numbers are summarised in README.md; this file is the step-by-step history.

Started from: `apnadairy_improved` (v2). Original project untouched in `apnadairy_original_backup`.

---

## Step 0 – What went wrong on real readings (diagnosis from your Supabase export)

Your 10 rows from device AD-IOT-25 (Faisal milk shop):

| What we saw | Why it happened | Is it a model-accuracy problem? |
|---|---|---|
| Shelf life only 1–7 h | Model forecasts shelf life **at the temperature of the sample (22–31 °C)**, as if the milk will stay that warm. At 22 °C milk really does spoil in hours. The milk was probably going into a chiller. | No – a **question** problem. The model was answering a different question than the one the app was asking. |
| "Poor" for milk with pH 6.43–6.58 | Freshness formula gave 100 only at the *middle* of the fresh pH range, so even pH 6.60 (normal fresh cow milk) scored 67 = "Acceptable", and 6.52 scored 40. A probe reading 0.1–0.2 low (offsets were all 0) pushes normal milk to "Poor". | Partly a **rule** problem, partly **calibration**. |
| Labels like freshness 52.6 → "Poor" while 53.3 → "Acceptable"; "Poor" with shelf life > 0 | These don't match the rules in the package. The deployed backend runs a different/older copy of the code. | Integration problem. |
| 5 identical readings (30.94 °C, pH 7.05, TDS 2795.9) at different times | A real probe never repeats to the last digit → the backend re-analysed the same DB row, or the device was stuck. | Data pipeline problem. |
| pH 7.05 graded "Good, 80" | pH 7.05 is abnormal for milk (fresh max 6.8). The old rules only reacted above 7.1. | Missing edge case. |
| TDS 832 → EC25 1.38 mS/cm (milk is ~4–5.5) | Probe not fully immersed or very heavily watered. Model 1 had no check for "this doesn't look like milk". | Missing edge case. |

## Plan for v3 (Model 1)
1. Fix the rules: fresh pH/EC **range** = 100 freshness; probe tolerance band near the sour limit → HOLD instead of a hard
   verdict; abnormal-high pH → RETEST; EC too low for milk → HOLD; duplicate/stale reading → RETEST; never "Poor" with
   shelf life > 0; never ACCEPT with any flag.
2. Answer the right question: forecast shelf life **at the storage temperature** (passed by the backend, e.g. the chiller
   temperature) and always also report "if chilled to 4 °C now".
3. Per-device probe calibration (`calibrate_probe.py`) instead of zero offsets.
4. New dataset (v3) + new model: one temperature-normalised target, monotone constraints (lower pH can never give *longer*
   shelf life), quantile intervals, spoilage risk = real probability of spoiling within 12 h.
5. Edge-case test suite + run your real DB rows through it.

---

## Log

### 1. Rules fixed (`grading.py`, `milk_baselines.json`)
- Freshness: whole fresh pH range (≥ ph_fresh_min) and whole fresh EC range (≤ ec25_fresh_max) now score 100.
  Before, only the middle of the range scored 100 – normal fresh cow milk at pH 6.60 scored 67 ("Acceptable").
- New `reading_checks()`: `PH_NEAR_SOUR_LIMIT` (HOLD), `PH_ABOVE_NORMAL` (RETEST), `EC_TOO_LOW_FOR_MILK` (HOLD).
- New `decide_v3()`: safety → RETEST → HOLD → grade; ACCEPT needs Good + risk < 50 % + ≥ 12 h at the storage
  temperature; under 2 h → REJECT. "Poor" is always REJECT with 0 h shelf life. Never ACCEPT with any flag.
- New settings block `model1_v3` and per-device calibration block `device_calibration` in `milk_baselines.json`.
- The old freshness formula is kept as `freshness_score_v2()` ONLY for Model 2's features. **Verified: Model 2's
  predictions are bit-for-bit identical** (1 500 holdout rows, max difference 0.0).

### 2. Dataset v3 (`generate_dataset_m1_v3.py`)
- 24 019 readings / 6 000 batches / ~1 200 farms (`data/milk_m1_v3.csv`) + independent holdout
  7 984 readings / 2 000 batches / 400 new farms, different seed (`data/milk_m1_v3_holdout.csv`).
- New main label `shelf_life_ref4c_h` = hours left if held at 4 °C from now. Shelf life at any temperature
  follows from the growth law, so the backend can ask for the CHILLER temperature instead of the sample's.
- Buffalo milk more buffered (pH falls ~10 % less), poor-hygiene batches (milk that arrives already old),
  binary labels `spoils_within_12h` for checking the risk probability. Contradiction check: 0 problem rows.

### 3. Model screening (`features_m1.py`, grouped CV on dev only)
- New monotone-safe feature set (13 features). Raw pH/EC and mixed-direction features removed so the
  constraint "lower pH / higher EC ⇒ never longer shelf life" really holds.
- Quick screen (CV error in log(1+h)): RandomForest 0.273 · LightGBM free 0.283 · CatBoost-monotone 0.288 ·
  LightGBM-monotone 0.297 · XGBoost-monotone 0.311. Monotone costs a little on average, but CatBoost-monotone
  was best for < 48 h (MAE 3.05 h vs 3.22 RF). Decision (made before touching the test set): choose among
  monotone models only; unconstrained models are reported as references.

### 4. Prediction code (`predict.py`, `analyze_milk.py`, `m1_model.py`, `calibrate_probe.py`)
- `predict_from_reading()` keeps its name, arguments and all old output keys. New OPTIONAL arguments:
  `storage_temp_c`, `device_serial`, `previous_reading`, `reading_time`; `listing_time` may now be None.
- New output keys: `shelf_life_if_chilled_hours`, `shelf_life_at_sample_temp_hours`, `storage_temp_c`,
  `remaining_shelf_life_hours_low/high`, `checks`, `calibration_applied`, `milk_type_input`, `model_version`="v3".
- `spoilage_risk_12h` is now a real probability (%) of spoiling within 12 h at the storage temperature.
- Bad input (text, empty, NaN, missing TDS) → RETEST instead of a crash. Unknown/unrecognised milk type → assessed
  as every type, most cautious result kept, with a warning.
- `analyze_milk()` passes the new options through; Model 1 RETEST → final RETEST; Model 1 HOLD → final HOLD
  (unless water says REJECT). Model 2 call unchanged (hours 0 if listing time unknown).
- `calibrate_probe.py`: computes per-device pH offset (and EC gain, preferably from a 1413 µS/cm standard) from
  known-fresh milk and writes it to `milk_baselines.json`.
- `run_tests_model1.py`: 40+ edge-case tests, 6 invariants on 3 000 random readings, monotonicity checks,
  and your real rows.

### 5. Training run 1 – crashed (logged for honesty)
- Grouped-CV results before the crash (log(1+h) error): CatBoost-monotone 0.284 · LightGBM-monotone 0.298 ·
  XGBoost-monotone 0.305 · LightGBM unconstrained 0.272 · RandomForest unconstrained 0.269.
  → CatBoost-monotone chosen by the pre-declared rule. The monotone guarantee costs ~5 % average log error.
- Crash: LightGBM cannot use monotone constraints with quantile loss. Interval models switched to monotone
  CatBoost quantile models; retraining.

### 6. Training run 2 – completed (`train_m1_v3.py`, `reports/model1_v3/`)
- Chosen: CatBoost-monotone (depth 4, 560 iterations, lr 0.062, l2 2.0). Shipped model refit on all v3 data.
- Independent holdout, at reading temperature: log error v1 0.259 / v2 0.249 / **v3 0.248**; MAE 12–48 h
  v1 12.30 / v2 11.86 / **v3 10.24 h**; MAE < 12 h v2 0.73 / v3 0.74 h; MAE all v2 18.02 / v3 18.12 h.
  → overall point accuracy about equal to v2; better at 12–48 h; slightly worse for plain fridge milk.
- "If chilled to 4 °C": MAE v2 31.6 h vs **v3 29.8 h**. Monotonicity violations: v2 26 % of pH sweeps, **v3 0 %**.
- 80 % interval coverage on live milk: **81.2 %**. 12 h risk probability: Brier 0.034, AUC 0.986, ECE 0.012.

### 7. Decision rule added after the old test suite caught it
- `run_tests.py` "Aging cow" (pH 6.55, EC 5.8) got ACCEPT under the new freshness scale. Agreed with the original
  expectation: milk already outside the fresh range should be "process soon". Added `within_fresh_range()`
  (probe tolerance 0.05 pH, EC +5 %) as a requirement for full ACCEPT. No retraining needed.

### 8. Final verification
- `run_tests.py` **17/17**, `run_tests_model1.py` **47/47**, `check_backend_compat.py`: no keys removed.
- Water model unchanged (verified bit-for-bit). Old v2 Model 1 kept in `models_v2_previous/` (comparison only).
- Docs: `MODEL1_V3_REPORT.md`, `INTEGRATION_GUIDE_MODEL1.md`. Rebuild: `rebuild_model1_v3.ps1`.

## Next
1. Teammate integrates (guide §1–3) and calibrates each device (guide §4).
2. Collect ≥ 20 real tests in the sheet (guide §6) → evaluate v3 on real data → retrain with real rows weighted in.
3. Then Model 2 (water): the real rows show it is the source of the remaining REJECTs on plausible milk.

---

# Round 2 – Model 2 (water adulteration) + one clean final folder

### 9. One clean folder (`apnadairy_final`)
- Both models, one set of names: `models/shelf_life_model.joblib`, `models/water_model.joblib`,
  `generate_dataset_shelf_life.py` / `generate_dataset_water.py`, `train_shelf_life.py` / `train_water.py`,
  `test_shelf_life.py` / `test_water.py`, `run_tests.py` (the original 17 end-to-end scenarios).
- Old models, data, scripts, docs and graphs moved to `archive/` (only used to compare against).
- Shelf-life model NOT retrained: same file, renamed; settings key renamed `shelf_life_model`.

### 10. Water dataset (`generate_dataset_water.py`)
- 24 071 readings / 6 000 batches / ~1 200 farms + independent holdout 7 933 / 2 000 / 400 new farms.
- Water: none 45 %, 1–10 % 12 %, 10–50 % 35 %, **50–90 % 8 %** (the real EC 1.38 reading is in this range;
  the old data stopped at 50 %). RO / tap / groundwater water. Spoiling milk 32 %, mastitis 5 %, residual
  probe error after calibration. Labels: `water_pct` and `is_watered` (≥ 10 %).

### 11. Water model (`features_m2.py`, `m2_model.py`, `train_water.py`)
- Two outputs: calibrated probability of ≥ 10 % water (decision) and estimated water % with 80 % range (new –
  the project scope asks for the AMOUNT of water).
- Monotone: lower EC can never mean less water. Previous water model broke this in 100 % of EC sweeps
  (at very low EC, outside its training data); new model 0 %.
- Grouped CV Brier: CatBoost-monotone 0.112 (chosen) · XGBoost-monotone 0.113 · LightGBM-monotone 0.117 ·
  LightGBM free 0.110 · RandomForest free 0.109 (references).
- Shipped model = exactly the evaluated model (no refit).
- Training run 1 bug (caught): water % estimate saturated at ~21 % (CatBoost quantile steps are bounded;
  target was 0–90). Fixed by training on the fraction 0–0.9. Retraining.
- Training run 2 (fraction target): water % MAE 5.7 points (8.3 on watered rows, 8.7 at 50–90 %), 80 % range
  coverage 80.7 %. Classifier: accuracy 85.3 % (holdout) / 85.6 % (test), AUC 0.917, ECE 0.017.
  Versus the earlier water models: accuracy about the same (85.0 / 85.1 %), AUC slightly LOWER than the previous one
  (0.924) – reported as is. Gains are the water % estimate, extreme-dilution behaviour, monotonicity, milk-type handling.
- Detection by amount: 10–15 % → 41 %, 20–30 % → 83 %, 30–50 % → 94 %, 50–90 % → 100 %. Mastitis milk: 65 % accuracy (limit).

### 12. Water model integrated (`water_model.py`, `analyze_milk.py`)
- `predict_water()` same name; new keys `estimated_water_pct`, `water_pct_low/high`, `water_decision`, `water_message`,
  `warnings`. Unknown milk type: evaluated as every type; if the answer depends on the type → HOLD "select milk type".
- `analyze_milk()`: one final decision with fixed precedence (see INTEGRATION_GUIDE.md); the reason names the other
  milk type when EC is normal for it, and asks to check probe immersion when EC is implausibly low.
- `test_water.py` first run: 33/34 – "buffalo milk selected as cow" was flagged but the reason didn't mention the milk
  type (old check needed ≥ 0.3 mS/cm margin; reading was exactly on it). Moved the check into the final decision → 34/34.

### 13. Final verification
- `run_tests.py` 17/17 · `test_shelf_life.py` 47/47 · `test_water.py` 34/34.
- Docs: `README.md` (run + accuracy), `INTEGRATION_GUIDE.md` (backend/frontend/DB/calibration), `MODEL_REPORT.md` (FYP).
- Rebuild everything: `rebuild_all.ps1`.

## Next
1. Teammate integrates (INTEGRATION_GUIDE.md §1–3) and calibrates each device (§4).
2. When possible, log real tests (§6) → evaluate on real data → retrain with real rows.
