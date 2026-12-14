# Integration guide (backend + frontend)

## 1. Install
1. Replace the old AI folder in the backend with **this whole folder**. Don't mix in old files: earlier failures came partly from the backend running an older copy.
2. Install and test:
```
pip install -r requirements.txt
python run_tests.py && python test_shelf_life.py && python test_water.py
```
3. Every result must contain `"model_version": "2026-12-06"`. If it doesn't, the backend is loading old files.

Files needed at runtime: `analyze_milk.py, predict.py, water_model.py, grading.py, features_m1.py, features_m2.py,
m1_model.py, m2_model.py, milk_baselines.json, models/shelf_life_model.joblib, models/water_model.joblib`.

## 2. Call (once per NEW database row)
```python
from analyze_milk import analyze_milk

result = analyze_milk(
    reading={"PH": row["ph"], "TDS": row["tds_ppm"], "TEMP": row["temperature_c"]},
    milk_type=batch["milk_type"],              # "cow" | "buffalo" | "mixed" | "unknown"
    listing_time=batch["listed_at"],           # may be None
    test_time=None,                            # None = now
    storage_temp_c=center["chiller_temp_c"],   # where the milk will be KEPT (e.g. 4). Strongly recommended.
    device_serial=row["device_serial"],        # applies that probe's calibration
    previous_reading=prev_row_same_device,     # {"PH","TDS","TEMP"} of the previous row -> catches stuck/duplicate
    reading_time=row["tested_at"],             # full timestamp; readings older than 30 min -> RETEST
)
```
**Backend rules:**
1. Analyse each new row **once**. In the export, the same row was analysed 5 times.
2. `tested_at` must be a full date and time. The export showed only `43:25.4`.
3. Always send the milk type the user selected. Buffalo milk has naturally lower EC than cow milk, so the wrong type looks like added water.
4. Send `storage_temp_c`. Without it, shelf life is calculated for the sample's own temperature (e.g. a 22 °C counter), which is what produced "4 hours".

## 3. Output
```jsonc
{
  "final_decision": "ACCEPT | ACCEPT_PROCESS_SOON | HOLD | RETEST | REJECT",   // SHOW THIS
  "final_reason": "human-readable reason",                                     // AND THIS
  "model_version": "2026-12-06",
  "model1": {
    "status": "OK | INVALID_READING", "decision": "...", "message": "...",
    "milk_type": "cow", "ph": 6.7, "ec25": 4.6, "temperature": 22.0, "hours_since_listing": 2.0,
    "freshness_score": 100.0, "quality": "Good | Acceptable | Poor",
    "remaining_shelf_life_hours": 125.4,           // at storage_temp_c
    "remaining_shelf_life_hours_low": 40.2, "remaining_shelf_life_hours_high": 193.7,   // 80 % range
    "shelf_life_if_chilled_hours": 125.4, "shelf_life_at_sample_temp_hours": 12.1, "storage_temp_c": 4.0,
    "spoilage_risk_12h": 0.0,                      // % chance of spoiling within 12 h
    "flags": [], "checks": [], "warnings": [], "calibration_applied": "..."
  },
  "model2": {                                      // null when final_decision is RETEST for a sensor fault
    "water_confidence": 9.7,                       // % chance that 10 %+ water was added
    "water_level": "Low | Medium | High",
    "estimated_water_pct": 1.2, "water_pct_low": 0.0, "water_pct_high": 9.5,
    "water_decision": "OK | HOLD | REJECT", "water_message": "...", "warnings": []
  }
}
```
**Final decision order:**
1. Sensor fault, duplicate or stale reading → **RETEST**
2. Model 1 RETEST → **RETEST**
3. Model 1 REJECT → **REJECT**
4. Water ≥ 80 % → **REJECT**
5. Water 50–79 % → **HOLD**
6. Model 1 HOLD → **HOLD**
7. Otherwise → Model 1's **ACCEPT** or **ACCEPT_PROCESS_SOON**

### Database columns
| existing column | ← key |
|---|---|
| `model1_quality` | `model1.quality` |
| `model1_freshness` | `model1.freshness_score` |
| `model1_shelf_life_h` | `model1.remaining_shelf_life_hours` |
| `model1_spoilage_pct` | `model1.spoilage_risk_12h` |
| `model2_water_found` | `model2.water_decision != "OK"` |
| `model2_water_chance_pct` | `model2.water_confidence` |
| `model2_confidence` | **drop it.** It was confusing: 97.9 % meant "97.9 % sure there is NO water". Use `water_confidence`. |

**Add these columns:**
- `final_decision`, `final_reason`
- `model1_decision`
- `shelf_life_low`, `shelf_life_high`, `shelf_life_if_chilled`, `storage_temp_c`
- `estimated_water_pct`, `water_pct_low`, `water_pct_high`
- `model_version`

### Frontend
- **Headline** = `final_decision` + `final_reason`. Never show `quality` ("Acceptable") as the recommendation. That's how "Acceptable" appeared next to 99 % water.
- **Labels:**

  | Decision | Show |
  |---|---|
  | ACCEPT | Accept |
  | ACCEPT_PROCESS_SOON | Accept – chill or process within X h |
  | HOLD | Hold – confirm with a quick test (lactometer / alcohol test) |
  | RETEST | Take a new reading |
  | REJECT | Reject |

- **Shelf life:** "125 h at 4 °C (range 40–194 h)".
- **Water:** "Estimated water: 25 % (range 15–35 %)" and "Chance of 10 %+ water: 96 %".
- **RETEST:** most numbers are `null`, and `model2` is `null`. The screen must handle these without crashing.
- **Warnings:** show `model1.warnings` and `model2.warnings` as small notes.

## 4. Calibrate every device (most important step for real readings)
1. Use 3 or more packs of fresh, same-day pasteurised milk of each type you test.
2. Dip the probe fully in each, let it settle, and write the rows to `fresh_milk.csv` with the columns `device_serial,milk_type,ph,tds_ppm,temperature_c`.
3. Run `python calibrate_probe.py fresh_milk.csv` to see the result, then `python calibrate_probe.py fresh_milk.csv --write` to save it.
4. Optional, and best for the water model: also measure a 1413 µS/cm conductivity standard and pass it with `--ec-standard std.csv`.

An EC probe that reads 10 % low makes honest milk look watered. A pH probe that reads 0.2 low makes fresh milk look sour.

## 5. Settings (`milk_baselines.json`, no retraining)
- `water_model`:
  - `hold_min_confidence` 50, `reject_min_confidence` 80.
  - Lower these to catch more water; raise them to wrongly flag fewer honest sellers.
- `shelf_life_model`: probe tolerance, plausibility limits, minimum hours for ACCEPT (12) and for process-soon (2), maximum reading age (30 min).
- Per-type pH/EC ranges and safety limits; `device_calibration` (written by `calibrate_probe.py`).

## 6. Real-world check (when possible)
Log real tests with these columns:
`device, milk type, pH, TDS, temperature, listing time, storage temp, final decision, shelf life given, water estimate, what actually happened (when it turned sour; lactometer result)`.

Even 10–20 rows are the first real evidence of accuracy, and that sheet is what the next retraining should use.
