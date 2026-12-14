"""
predict.py  (Model 1: freshness & shelf life)
-------------------------
Raw IoT reading (Firebase/Supabase strings are fine) + milk type (+ optional context) ->
freshness, quality, remaining shelf life (with 80 % range), 12 h spoilage risk, flags and a decision.

    from predict import predict_from_reading
    r = predict_from_reading(
        reading={"PH": "6.62", "TDS": "2450", "TEMP": "22.3"},
        milk_type="cow",                       # cow / buffalo / mixed / unknown
        listing_time="2026-10-07 06:00:00",    # optional now (None = unknown)
        test_time=None,                        # None = now
        storage_temp_c=4.0,                    # NEW, optional: temperature the milk will be KEPT at
        device_serial="AD-IOT-25",             # NEW, optional: applies that probe's calibration
        previous_reading=None,                 # NEW, optional: last reading from the same device
        reading_time=None,                     # NEW, optional: when the device took this reading
    )

Every key returned by v1/v2 is still returned with the same meaning, except that
remaining_shelf_life_hours is now "at the storage temperature" (= sample temperature if
storage_temp_c is not given, which is exactly the old behaviour). New keys are listed in
INTEGRATION_GUIDE.md.
"""

import math
from datetime import datetime

import joblib
import numpy as np
import pandas as pd

import features_m1 as FM
import grading
from m1_model import CAP, Model1V3  # noqa: F401  (needed to unpickle the bundle)

MODELS_DIR = "models"
BASELINES_PATH = "milk_baselines.json"

BASELINES = grading.load_baselines(BASELINES_PATH)
SAFETY = BASELINES["safety_rules"]
SENSOR = BASELINES["sensor_limits"]
THRESH = BASELINES["decision_thresholds"]
CALIBRATION = BASELINES["calibration_offsets"]
DEVICE_CAL = {k: v for k, v in BASELINES.get("device_calibration", {}).items() if not k.startswith("_")}
CFG = BASELINES["shelf_life_model"]

_model = joblib.load(f"{MODELS_DIR}/shelf_life_model.joblib")
MODEL_VERSION = "2026-12-06"
SEVERITY = {"ACCEPT": 0, "ACCEPT_PROCESS_SOON": 1, "HOLD": 2, "RETEST": 3, "REJECT": 4}


# ------------------------------------------------------------------ helpers
def compute_ec25(tds_ppm: float, temp_c: float, k: float = 0.64, alpha: float = 0.02) -> float:
    """EC25 (mS/cm) from TDS (ppm) and temperature: EC = TDS/(k*1000); EC25 = EC/(1+alpha*(T-25))."""
    return tds_ppm / (k * 1000) / (1 + alpha * (temp_c - 25))


def _to_float(x):
    if x is None:
        raise ValueError("missing value")
    v = float(x) if isinstance(x, (int, float)) else float(str(x).strip())
    if math.isnan(v) or math.isinf(v):
        raise ValueError("not a number")
    return v


def _parse_time(t):
    if t is None or t == "":
        return None
    if isinstance(t, datetime):
        return t.replace(tzinfo=None)
    s = str(t).strip().replace("Z", "")
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M:%S.%f",
                "%Y-%m-%d %H:%M:%S.%f"):
        try:
            return datetime.strptime(s[:26] if "." in s else s, fmt)
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(s).replace(tzinfo=None)
    except ValueError:
        raise ValueError(f"Could not parse time: {t!r}")


def _invalid(reason, milk_type=None, hours=None, temperature=None, ph=None, ec25=None, code="SENSOR_FAULT"):
    return {"status": "INVALID_READING", "decision": "RETEST", "milk_type": milk_type, "hours_since_listing": hours,
            "temperature": temperature, "ph": ph, "ec25": ec25, "freshness_score": None, "quality": None,
            "remaining_shelf_life_hours": None, "remaining_shelf_life_hours_low": None,
            "remaining_shelf_life_hours_high": None, "shelf_life_if_chilled_hours": None,
            "shelf_life_at_sample_temp_hours": None, "storage_temp_c": None, "spoilage_risk_12h": None,
            "model_version": MODEL_VERSION, "flags": [code], "checks": [], "message": reason, "warnings": []}


def _reading_value(reading, *keys):
    for k in keys:
        if k in reading and reading[k] not in (None, ""):
            return reading[k]
    return None


# ------------------------------------------------------------------ core (one milk type)
def _assess(ph, ec25, temperature, hours, milk_type, storage_temp, warnings_list):
    freshness = round(grading.freshness_score(ph, ec25, milk_type, BASELINES), 1)
    quality = grading.quality_from_score(freshness, THRESH)

    X = FM.build(pd.DataFrame([{"temperature": temperature, "ph": ph, "ec25": ec25,
                                "hours_since_listing": np.nan if hours is None else hours,
                                "milk_type": milk_type}]), BASELINES)
    at_store = _model.predict(X, np.array([storage_temp]))
    at_sample = _model.predict(X, np.array([temperature]))
    shelf = float(at_store["shelf_storage"][0])
    lo, hi = float(at_store["shelf_storage_lo"][0]), float(at_store["shelf_storage_hi"][0])
    chilled = float(at_store["shelf_ref4c"][0])
    sample = float(at_sample["shelf_storage"][0])
    risk = float(at_store["risk_pct"][0])
    if quality == "Poor":                      # consistency rule: spoiled => no shelf life, certain risk
        shelf = lo = hi = chilled = sample = 0.0
        risk = 100.0

    flags = grading.safety_flags(ph, ec25, temperature, hours, milk_type, BASELINES)
    checks = grading.reading_checks(ph, ec25, milk_type, BASELINES) if not flags else []
    decision, message = grading.decide_v3(quality, freshness, shelf, risk, flags, checks, CFG, THRESH,
                                          grading.within_fresh_range(ph, ec25, milk_type, BASELINES))
    w = list(warnings_list)
    tw = grading.check_milk_type(ph, ec25, milk_type, BASELINES)
    if tw:
        w.append(tw)
    return {"decision": decision, "message": message, "freshness": freshness, "quality": quality,
            "shelf": shelf, "lo": lo, "hi": hi, "chilled": chilled, "sample": sample, "risk": risk,
            "flags": [c for c, _ in flags], "checks": [c for c, _, _ in checks], "warnings": w}


# ------------------------------------------------------------------ public API
def predict_from_reading(reading: dict, milk_type: str, listing_time=None, test_time=None,
                         recompute_ec25: bool = True, storage_temp_c=None, device_serial=None,
                         previous_reading=None, reading_time=None) -> dict:
    mt_in = (milk_type or "unknown").lower().strip()
    warnings_list = []
    if mt_in not in grading.MILK_TYPES:
        if mt_in not in ("unknown", "", "none", "not sure"):
            warnings_list.append(f"Milk type {milk_type!r} not recognised - assessed against all types (most cautious result).")
        mt_in = "unknown"

    # ---- parse numbers (never crash on bad strings)
    try:
        temperature = _to_float(_reading_value(reading, "TEMP", "temperature", "temperature_c"))
        ph_raw = _to_float(_reading_value(reading, "PH", "ph"))
    except (ValueError, TypeError):
        return _invalid("Reading is missing pH or temperature, or they are not numbers - retest.", mt_in)
    tds_value = _reading_value(reading, "TDS", "tds", "tds_ppm")
    try:
        tds_value = None if tds_value is None else _to_float(tds_value)
        ec_given = _reading_value(reading, "EC25", "ec25")
        if recompute_ec25 and tds_value is not None:
            ec25_raw = compute_ec25(tds_value, temperature)
        elif ec_given is not None:
            ec25_raw = _to_float(ec_given)
        elif tds_value is not None:
            ec25_raw = compute_ec25(tds_value, temperature)
        else:
            return _invalid("Reading has neither TDS nor EC25 - retest.", mt_in, None, temperature, ph_raw)
    except (ValueError, TypeError):
        return _invalid("TDS/EC value is not a number - retest.", mt_in, None, temperature, ph_raw)

    # ---- time
    try:
        t_test = _parse_time(test_time) or datetime.now()
        t_list = _parse_time(listing_time)
        t_read = _parse_time(reading_time)
    except ValueError as e:
        return _invalid(str(e), mt_in, None, temperature, ph_raw, round(ec25_raw, 3), code="BAD_TIMESTAMP")
    hours = None if t_list is None else (t_test - t_list).total_seconds() / 3600.0

    # ---- sensor sanity (a faulty reading is never graded)
    args = (mt_in, None if hours is None else round(hours, 2), temperature, ph_raw, round(ec25_raw, 3))
    if not (SENSOR["ph_min"] <= ph_raw <= SENSOR["ph_max"]):
        return _invalid(f"pH {ph_raw:.2f} is impossible for milk - check/calibrate the pH probe.", *args)
    if not (SENSOR["temp_min"] <= temperature <= SENSOR["temp_max"]):
        return _invalid(f"Temperature {temperature:.1f}C is out of sensor range - check the temperature probe.", *args)
    if (tds_value is not None and tds_value < SENSOR["tds_min"]) or ec25_raw < SENSOR["ec25_min"]:
        return _invalid("Conductivity is near zero - the probe is probably not in the milk.", *args)
    if hours is not None and hours < -0.1:
        return _invalid("Test time is before the listing time - check the device clock / listing timestamp.", *args,
                        code="BAD_TIMESTAMP")
    if t_read is not None and (t_test - t_read).total_seconds() / 60 > CFG["max_reading_age_minutes"]:
        return _invalid(f"This reading was taken {(t_test - t_read).total_seconds()/60:.0f} min ago - take a fresh "
                        f"reading (max {CFG['max_reading_age_minutes']} min).", *args, code="STALE_READING")
    if previous_reading:
        try:
            same = all(abs(_to_float(_reading_value(previous_reading, *ks)) - v) < 1e-9 for ks, v in
                       ((("PH", "ph"), ph_raw), (("TEMP", "temperature", "temperature_c"), temperature),
                        (("TDS", "tds", "tds_ppm"), tds_value if tds_value is not None else ec25_raw)))
        except (ValueError, TypeError):
            same = False
        if same:
            return _invalid("Reading is identical to the previous one to the last digit - the device may be stuck or "
                            "the same database row was analysed twice. Take a new reading.", *args,
                            code="DUPLICATE_READING")
    if hours is not None:
        hours = max(hours, 0.0)
    else:
        warnings_list.append("Listing time unknown - shelf life estimated without it (slightly less precise).")

    # ---- calibration (device first, else per milk type)
    if device_serial and device_serial in DEVICE_CAL:
        cal = DEVICE_CAL[device_serial]
        ph = ph_raw + cal.get("ph_offset", 0.0)
        ec25 = ec25_raw * cal.get("ec25_gain", 1.0)
        cal_used = f"device {device_serial}"
    else:
        cal = CALIBRATION.get(mt_in, {"ph_offset": 0.0, "ec25_offset": 0.0})
        ph, ec25 = ph_raw + cal["ph_offset"], ec25_raw + cal["ec25_offset"]
        cal_used = "milk-type offsets" if mt_in != "unknown" else "none"
        if device_serial:
            warnings_list.append(f"Device {device_serial} has no probe calibration yet - run calibrate_probe.py "
                                 f"with known-fresh milk.")

    storage = temperature if storage_temp_c is None else _to_float(storage_temp_c)
    if hours is not None and hours > SENSOR["trained_max_hours"]:
        warnings_list.append(f"Milk is {hours:.0f}h past listing; trained up to {SENSOR['trained_max_hours']}h - approximate.")
    for name, val in (("ph", ph), ("ec25", ec25), ("temperature", temperature)):
        lo_hi = _model.input_ranges.get(name)
        if lo_hi and not (lo_hi[0] <= val <= lo_hi[1]):
            warnings_list.append(f"{name}={val:.2f} is outside the training range ({lo_hi[0]:.2f}..{lo_hi[1]:.2f}).")

    # ---- assess (unknown type: every type, keep the most cautious)
    if mt_in == "unknown":
        res = {t: _assess(ph, ec25, temperature, hours, t, storage, warnings_list) for t in grading.MILK_TYPES}
        mt = max(res, key=lambda t: (SEVERITY[res[t]["decision"]], -res[t]["shelf"]))
        r = res[mt]
        r["warnings"] = r["warnings"] + [f"Milk type not given - assessed as '{mt}' (most cautious of cow/buffalo/mixed)."]
    else:
        mt, r = mt_in, _assess(ph, ec25, temperature, hours, mt_in, storage, warnings_list)

    return {
        "status": "OK",
        "decision": r["decision"],
        "milk_type": mt,
        "milk_type_input": milk_type,
        "hours_since_listing": None if hours is None else round(hours, 2),
        "temperature": temperature,
        "ph": round(ph, 2),
        "ec25": round(ec25, 3),
        "freshness_score": r["freshness"],
        "quality": r["quality"],
        "remaining_shelf_life_hours": round(r["shelf"], 1),          # at storage_temp_c
        "remaining_shelf_life_hours_low": round(r["lo"], 1),         # 80 % range
        "remaining_shelf_life_hours_high": round(r["hi"], 1),
        "shelf_life_if_chilled_hours": round(r["chilled"], 1),       # if held at 4 C from now
        "shelf_life_at_sample_temp_hours": round(r["sample"], 1),    # if it stays as warm as the sample
        "storage_temp_c": round(storage, 2),
        "spoilage_risk_12h": round(r["risk"], 1),                    # probability (%) of spoiling within 12 h
        "model_version": MODEL_VERSION,
        "calibration_applied": cal_used,
        "flags": r["flags"],
        "checks": r["checks"],
        "message": r["message"],
        "warnings": r["warnings"],
    }


def print_report(result: dict):
    print("APNADAIRY MODEL 1 - FRESHNESS & SHELF LIFE")
    print("-" * 44)
    if result["status"] != "OK":
        print(f"Decision: {result['decision']}   ({result['flags'][0]})\nReason: {result['message']}")
        return
    print(f"Milk Type: {result['milk_type'].capitalize()}   Hours Since Listing: {result['hours_since_listing']}")
    print(f"pH {result['ph']}   EC25 {result['ec25']} mS/cm   Sample temp {result['temperature']} C")
    print(f"Freshness Score: {result['freshness_score']} / 100   Quality: {result['quality']}")
    print(f"Shelf life at storage temp ({result['storage_temp_c']} C): {result['remaining_shelf_life_hours']} h "
          f"(80% range {result['remaining_shelf_life_hours_low']}-{result['remaining_shelf_life_hours_high']} h)")
    print(f"  if chilled to 4 C now: {result['shelf_life_if_chilled_hours']} h   |   if left at sample temp: "
          f"{result['shelf_life_at_sample_temp_hours']} h")
    print(f"Spoilage risk within 12 h: {result['spoilage_risk_12h']}%")
    print(f"Decision: {result['decision']}\nReason: {result['message']}")
    for c in result["checks"]:
        print(f"Check: {c}")
    for w in result["warnings"]:
        print(f"Warning: {w}")


if __name__ == "__main__":
    print_report(predict_from_reading({"PH": "6.62", "TDS": "2450", "TEMP": "22.3"}, "cow",
                                      "2026-10-07 06:00:00", "2026-10-07 08:00:00", storage_temp_c=4.0))
