# APNADAIRY – AI models (final)

Two models, one entry point (`analyze_milk.py`):

| Model | What it tells you |
|---|---|
| **Model 1 – Freshness & shelf life** | freshness score, quality, hours of shelf life at the storage temperature (with a range), chance of spoiling within 12 h |
| **Model 2 – Water adulteration** | chance that 10 %+ water was added, estimated water % (with a range) |

Both feed one **final decision**: ACCEPT · ACCEPT_PROCESS_SOON · HOLD · RETEST · REJECT.

## Run it
```
python -m venv .venv
.\.venv\Scripts\Activate.ps1          # Windows PowerShell
pip install -r requirements.txt
python run_tests.py                   # 17 end-to-end scenarios     -> 17 passed, 0 failed
python test_shelf_life.py             # Model 1 edge cases          -> 47 passed, 0 failed
python test_water.py                  # Model 2 edge cases          -> 34 passed, 0 failed
python analyze_milk.py                # one example, full report + JSON
```
Try your own reading:
```python
from analyze_milk import analyze_milk, print_full_report
r = analyze_milk({"PH": "6.70", "TDS": "2900", "TEMP": "22"}, "cow",
                 listing_time="2026-12-06 08:00:00", storage_temp_c=4)
print_full_report(r)
```

## Accuracy (synthetic data, independent test set of 2 000 batches from new farms never used in training)

**Model 1 – shelf life**
| Measure | Result |
|---|---|
| Average error when < 12 h of shelf life left | **0.7 h** |
| Average error when 12–48 h left | **10.2 h** |
| Average error over all milk | 18.1 h (long fridge horizons are the hardest) |
| R² | 0.80 |
| 80 % range contains the true value | 81 % (unspoiled milk) |
| 12 h spoilage risk: AUC / calibration error | 0.986 / 0.012 |
| "Lower pH ⇒ longer shelf life" mistakes | 0 % |

**Model 2 – water**
| Measure | Result |
|---|---|
| **Accuracy** (watered ≥ 10 % vs not, 50 % cut-off) | **85.3 %** (85.6 % on the second test split) |
| Precision / recall | 86.6 % / 79.5 % |
| ROC-AUC | 0.917 |
| Honest milk wrongly flagged (≥ 50 %) / wrongly rejected (≥ 80 %) | 10.0 % / 3.4 % |
| Caught: 10–15 % water · 20–30 % · 30–50 % · 50–90 % | 41 % · 83 % · 94 % · 100 % |
| Water % estimate, average error | 5.7 percentage points (80 % range covers 81 %) |
| "Lower EC ⇒ less water" mistakes | 0 % |

What limits these numbers is the sensors, not the algorithms:
- **Shelf life:** one pH/EC/temperature reading cannot show how many bacteria the milk started with.
- **Water:** under about 15 % water, a watered sample looks the same as natural differences between animals.
- **Real data:** all of these numbers are from synthetic data. Real-device validation is the next step (see INTEGRATION_GUIDE.md §6).

## Files
| | |
|---|---|
| `analyze_milk.py` | **call this** – both models + final decision |
| `predict.py`, `water_model.py` | Model 1 / Model 2 prediction |
| `grading.py`, `milk_baselines.json` | rules, limits, thresholds, probe calibration (edit JSON, no retraining) |
| `models/shelf_life_model.joblib`, `models/water_model.joblib` | trained models |
| `features_m1.py`, `features_m2.py`, `m1_model.py`, `m2_model.py` | features + model classes (needed at runtime) |
| `calibrate_probe.py` | per-device probe calibration from known-fresh milk |
| `generate_dataset_*.py`, `train_*.py`, `sim_core.py`, `ml_common.py`, `data/` | rebuild everything (`rebuild_all.ps1`) |
| `reports/shelf_life/`, `reports/water/` | graphs + `metrics.json` |
| `INTEGRATION_GUIDE.md` | for the backend/frontend teammate |
| `MODEL_REPORT.md` | method, results, limitations (for the FYP report) |
| `PROGRESS.md` | step-by-step log of everything done |
| `archive/` | earlier models/data/docs, kept only for comparison |
