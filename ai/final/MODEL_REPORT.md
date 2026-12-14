# APNADAIRY – model report (for the FYP write-up)

All numbers are copied from `reports/shelf_life/metrics.json` and `reports/water/metrics.json` and from the test scripts. Data are **synthetic**: no real dataset with pH, EC/TDS, temperature, milk type and timestamps was available.

## 1. Why the first deployment failed on real readings (device AD-IOT-25)
| Symptom | Cause | Fix |
|---|---|---|
| Shelf life 1–7 h | forecast at the 22–31 °C sample temperature, not the storage temperature | shelf life at `storage_temp_c`, plus "if chilled" and "at sample temperature" |
| "Poor" for pH 6.43–6.58 | freshness = 100 only at the middle of the fresh range; probe not calibrated | whole fresh range = 100; per-device calibration; HOLD within probe error of the sour limit |
| 99 % water shown with "Acceptable" | frontend showed Model 1's quality, not a combined decision; table had no final-decision column | one `final_decision` with fixed precedence; guide tells the frontend to show it |
| "Confidence 97.9 %" for clean milk | a column stored certainty of NO water | dropped; `water_confidence` = chance of water |
| 5 identical readings | same DB row re-analysed / stuck device | duplicate and staleness checks |
| pH 7.05 graded "Good" | no check between fresh max and neutraliser limit | `PH_ABOVE_NORMAL` → RETEST |
| EC 1.38 (far below milk) | old water data stopped at 50 % water; old model not monotone at extreme EC | data up to 90 % water; monotone model; "check probe immersion" in the reason |
| Buffalo milk looked watered | buffalo EC is naturally lower than cow EC | milk type used everywhere; reason warns when EC is normal for another type; unknown type → HOLD if it matters |

## 2. Data (synthetic)
`sim_core.py` holds the shared physics:
- **Bacterial growth:** doubling time 39.7·e^(−0.128·T) h, integrated along one of 10 storage-temperature profiles.
- **pH and EC:** both follow a sigmoid of spoilage progress. Buffalo and mixed milk are more strongly buffered.
- **Water dilution:** EC mixes linearly; pH moves about 35 % toward the water's pH.
- **Probe realism:** farm-level pH offset, EC gain and temperature bias, plus noise. TDS is converted to EC25 using the measured temperature, exactly as the backend does it.

| Dataset | Train/dev | Independent holdout |
|---|---|---|
| Shelf life | 24 019 readings, 6 000 batches, ≈1 200 farms | 7 984 readings, 2 000 batches, 400 new farms, different seed |
| Water | 24 071 readings, 6 000 batches | 7 933 readings, 2 000 batches, 400 new farms |

**Leakage control:**
- Test sets are farm-disjoint, which is stricter than batch-disjoint.
- Algorithms and hyperparameters are chosen by grouped cross-validation only.
- The rule "choose the best monotone model" was fixed in advance.
- The independent holdout was used for nothing except the final report.

## 3. Model 1 – freshness & shelf life
- **Target:** shelf life if held at 4 °C. Shelf life at temperature T = that value × growth-law factor (k(4 °C)/k(T)).
- **Features:** 13 (`features_m1.py`), with monotone constraints. A lower pH or a higher EC can never lengthen shelf life.
- **Model:** CatBoost-monotone (depth 4, 560 trees).
- **Range:** CatBoost quantile models (10 % / 90 %) with a conformal correction.
- **12 h risk:** probability from the predictive distribution, then isotonic-calibrated.
- **Algorithm comparison** (grouped CV, error in log(1+h)):

  | Model | CV error |
  |---|---|
  | **CatBoost-monotone (chosen)** | **0.284** |
  | LightGBM-monotone | 0.298 |
  | XGBoost-monotone | 0.305 |
  | LightGBM, unconstrained (reference) | 0.272 |
  | RandomForest, unconstrained (reference) | 0.269 |

  The safety constraint costs about 5 % average error.

**Results (independent holdout)**, at the reading temperature, compared with the earlier models:

| | original | previous | **final** |
|---|---|---|---|
| Error in log(1+h) | 0.259 | 0.249 | **0.248** |
| MAE, true < 12 h | 1.00 h | 0.73 h | 0.74 h |
| MAE, true 12–48 h | 12.30 h | 11.86 h | **10.24 h** |
| MAE, all | 18.55 h | 18.02 h | 18.12 h |
| R² | 0.802 | 0.812 | 0.796 |
| "If chilled to 4 °C" MAE | – | 31.6 h | **29.8 h** |
| pH sweeps where shelf life rises as pH falls | – | 26 % | **0 %** |

- **80 % range coverage:** 81.2 % on unspoiled milk.
- **12 h risk:** Brier 0.034, AUC 0.986, calibration error 0.012.

**What this means:** point accuracy is similar to the previous model, better at 12–48 h, and slightly worse on plain fridge milk. The gains are in answering the right question (storage temperature), consistency, and honest ranges and probabilities. A diagnostic run showed that the remaining error is mostly the starting bacteria count. When the true count was given to a diagnostic model, the error halved; it can't be measured by these sensors.

## 4. Model 2 – water adulteration
- **Outputs:**
  - calibrated P(water ≥ 10 %), which drives HOLD at 50 % and REJECT at 80 %;
  - estimated water % with an 80 % range (the project scope asks for the *amount* of water).
- **Features:** 11 (`features_m2.py`). EC features are monotone, so lower EC can never mean less water. pH, temperature and time let the model recognise spoiling milk, whose EC is raised.
- **Model:** CatBoost-monotone classifier (depth 4, 320 trees) with isotonic calibration on separate calibration farms. The water % comes from monotone CatBoost quantile models (10/50/90 %) with a conformal correction.
- **The shipped model is exactly the evaluated model.**
- **Algorithm comparison** (grouped CV Brier score):

  | Model | CV Brier |
  |---|---|
  | **CatBoost-monotone (chosen)** | **0.112** |
  | XGBoost-monotone | 0.113 |
  | LightGBM-monotone | 0.117 |
  | LightGBM, unconstrained (reference) | 0.110 |
  | RandomForest, unconstrained (reference) | 0.109 |

**Results (independent holdout; "watered" = 10 % or more; 50 % cut-off):**

| | original | previous | **final** |
|---|---|---|---|
| Accuracy | 85.0 % | 85.1 % | **85.3 %** |
| Balanced accuracy | 84.7 % | 84.5 % | 84.7 % |
| Precision / recall | 84.3 / 81.7 % | 87.3 / 78.3 % | 86.6 / 79.5 % |
| ROC-AUC | 0.918 | **0.924** | 0.917 |
| Calibration error (ECE) | 0.035 | 0.019 | **0.017** |
| Honest milk flagged / rejected | 12.4 / 4.4 % | 9.3 / 2.9 % | 10.0 / 3.4 % |
| EC sweeps where water chance drops as EC falls | – | **100 %** | **0 %** |
| Water % estimate | – | – | MAE 5.7 points (watered rows 8.3); 80 % range covers 80.7 % |

**Detection by amount** (flagged at 50 % or more):

| Water added | 0 % | 1–5 % | 5–10 % | 10–15 % | 15–20 % | 20–30 % | 30–50 % | 50–90 % |
|---|---|---|---|---|---|---|---|---|
| Flagged | 7.6 % | 12.8 % | 23.3 % | 41.3 % | 56.4 % | 83.3 % | 93.6 % | 99.7 % |

By milk type, accuracy is cow 85.6 %, buffalo 84.8 % and mixed 85.7 %. Spoiling milk scores 86.3 %, but **milk with mastitis only 65 %**: mastitis raises EC and hides water.

**What this means:**
- Detection accuracy is about the same as the earlier models; the earlier one even had slightly higher AUC.
- The real gains:
  - a water % estimate with a range (new);
  - correct behaviour at extreme dilution (the earlier model broke monotonicity at low EC in every sweep);
  - milk-type handling;
  - one consistent final decision.
- **The detection limit is physical:** 10–15 % water is caught only about 41 % of the time, because natural EC variation between animals is about the same size.

## 5. Tests
| Suite | Result | Covers |
|---|---|---|
| `run_tests.py` | 17/17 | end-to-end scenarios |
| `test_shelf_life.py` | 47/47 | scenarios, 6 invariants on 3 000 random readings, monotonicity, real rows |
| `test_water.py` | 34/34 | scenarios, monotonicity, 6 invariants on 3 000 random readings, real rows |

## 6. Limitations / future work
1. **Synthetic data only.** The growth law, noise levels and ranges are assumptions. Real logged readings are needed (INTEGRATION_GUIDE.md §6) to validate and retrain.
2. **Calibration matters.** Per-device probe calibration strongly affects both models.
3. **Undetectable cases:** water plus salt or sugar to restore EC; small amounts of water (< 10–15 %); water in mastitis milk.
4. **Storage temperature is an input.** Shelf life needs the backend to say where the milk will be kept.
