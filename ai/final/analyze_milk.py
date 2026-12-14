"""
analyze_milk.py
---------------
THE file the app should call. Runs both models on one IoT reading and returns ONE final decision.

  Model 1 (predict.py)     -> freshness, quality, shelf life (at the storage temperature), 12 h
                              spoilage risk, safety flags (sour, mastitis, neutraliser, heat stress),
                              reading checks (near sour limit, abnormal pH, EC too low, duplicate, stale)
  Model 2 (water_model.py) -> probability that 10 %+ water was added, estimated water %

Final decision (the frontend should show THIS as the headline):
  1. Sensor fault / bad, duplicate or stale reading            -> RETEST
  2. Model 1 says RETEST (e.g. abnormally high pH)              -> RETEST
  3. Model 1 says REJECT (sour, mastitis, neutraliser, ...)     -> REJECT
  4. Water confidence >= 80 %                                   -> REJECT
  5. Water confidence 50-79 % (or milk type needed for water)   -> HOLD   (verify with a lactometer)
  6. Model 1 says HOLD (near the sour limit, EC too low)        -> HOLD
  7. Otherwise                                                  -> Model 1's ACCEPT / ACCEPT_PROCESS_SOON
Thresholds live in milk_baselines.json.

Usage:
    from analyze_milk import analyze_milk
    result = analyze_milk(
        reading={"PH": "6.72", "TDS": "2900", "TEMP": "6"},
        milk_type="cow",                        # cow / buffalo / mixed / unknown
        listing_time="2026-10-07 06:00:00",     # optional
        test_time=None,                         # None = now
        storage_temp_c=4,                       # optional, recommended: where the milk will be kept
        device_serial="AD-IOT-25",              # optional, recommended: applies probe calibration
        previous_reading=None,                  # optional: last reading of the same device
        reading_time=None,                      # optional: when the device took the reading
    )
    print(result["final_decision"], result["final_reason"])
"""

import json

from grading import MILK_TYPES
from predict import BASELINES, MODEL_VERSION, predict_from_reading
from water_model import predict_water

WATER_CFG = BASELINES["water_model"]


def analyze_milk(reading: dict, milk_type: str, listing_time=None, test_time=None, **model1_options) -> dict:
    m1 = predict_from_reading(reading, milk_type, listing_time, test_time, **model1_options)
    if m1["status"] != "OK":
        return {"final_decision": "RETEST", "final_reason": m1["message"], "model1": m1, "model2": None,
                "model_version": MODEL_VERSION}

    # Model 2 sees exactly the same cleaned/calibrated values as Model 1
    m2 = predict_water(m1["ph"], m1["ec25"], m1["temperature"], m1["hours_since_listing"],
                       m1["milk_type"], milk_type_input=milk_type)
    conf = m2["water_confidence"]
    type_note = ""
    if m2["water_decision"] != "OK" and m1["milk_type"] in MILK_TYPES:
        others = [t for t in MILK_TYPES if t != m1["milk_type"]
                  and BASELINES[t]["ec25_fresh_min"] <= m1["ec25"] <= BASELINES[t]["ec25_fresh_max"]]
        if others:
            type_note = (f" Note: this EC ({m1['ec25']:.2f}) is normal for {' / '.join(others)} milk - if the milk "
                         f"type was selected wrongly, retest with the correct type.")

    if m1["decision"] == "RETEST":
        final, reason = "RETEST", m1["message"]
    elif m1["decision"] == "REJECT":
        final, reason = "REJECT", m1["message"]
        if m2["water_decision"] == "REJECT":
            reason += " Also: " + m2["water_message"]
    elif m2["water_decision"] == "REJECT":
        final, reason = "REJECT", m2["water_message"] + type_note
        if "EC_TOO_LOW_FOR_MILK" in m1["checks"]:
            reason += " (If the probe was not fully in the milk, retest first.)"
    elif m2["water_decision"] == "HOLD":
        final, reason = "HOLD", m2["water_message"] + type_note
        if m1["decision"] == "HOLD":
            reason += " " + m1["message"]
    else:
        final, reason = m1["decision"], m1["message"]

    return {"final_decision": final, "final_reason": reason, "model1": m1, "model2": m2,
            "model_version": MODEL_VERSION}


def print_full_report(r: dict):
    m1, m2 = r["model1"], r["model2"]
    print("APNADAIRY MILK ANALYSIS")
    print("=" * 52)
    if m2 is None:
        print(f"FINAL DECISION: {r['final_decision']}\nReason: {r['final_reason']}")
        return
    print(f"Milk type: {m1['milk_type'].capitalize()}   Hours since listing: {m1['hours_since_listing']}")
    print(f"pH {m1['ph']}   EC25 {m1['ec25']} mS/cm   Sample temp {m1['temperature']} C")
    print("-" * 52)
    print("Model 1 - Freshness & shelf life")
    print(f"  Freshness: {m1['freshness_score']} / 100  ({m1['quality']})")
    print(f"  Shelf life at {m1['storage_temp_c']} C: {m1['remaining_shelf_life_hours']} h "
          f"(80% range {m1['remaining_shelf_life_hours_low']}-{m1['remaining_shelf_life_hours_high']} h)")
    print(f"  If chilled to 4 C now: {m1['shelf_life_if_chilled_hours']} h")
    print(f"  Spoilage risk within 12 h: {m1['spoilage_risk_12h']}%")
    print(f"  Model 1 decision: {m1['decision']}")
    print("Model 2 - Water adulteration")
    print(f"  Chance of 10%+ added water: {m2['water_confidence']}%  ({m2['water_level']})")
    print(f"  Estimated water: {m2['estimated_water_pct']}%  (80% range {m2['water_pct_low']}-{m2['water_pct_high']}%)")
    print("-" * 52)
    print(f"FINAL DECISION: {r['final_decision']}\nReason: {r['final_reason']}")
    for w in m1["warnings"] + m2["warnings"]:
        print(f"Warning: {w}")


if __name__ == "__main__":
    result = analyze_milk(reading={"PH": "6.70", "TDS": "2900", "TEMP": "22.0"}, milk_type="cow",
                          listing_time="2026-10-07 06:00:00", test_time="2026-10-07 08:00:00", storage_temp_c=4)
    print_full_report(result)
    print("\nJSON for your backend:")
    print(json.dumps(result, indent=2))
