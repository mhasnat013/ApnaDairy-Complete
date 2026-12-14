"""
water_model.py - Model 2: water adulteration.

Use it through analyze_milk.py (which runs both models on one reading). It receives the values that
predict.py has ALREADY cleaned (sensor checks passed, EC25 computed, probe calibration applied), so
both models always see exactly the same numbers.

    predict_water(ph, ec25, temperature, hours_since_listing, milk_type, milk_type_input=None) -> dict
        water_confidence      probability (%) that 10 % or more water was added (calibrated)
        water_level           Low (<50) / Medium (50-80) / High (>=80)
        estimated_water_pct   best estimate of the water added (%)
        water_pct_low/high    80 % range of that estimate
        water_decision        OK / HOLD / REJECT   (from the confidence bands in milk_baselines.json)
        water_message, warnings, model_version
"""
import math

import joblib
import numpy as np
import pandas as pd

import features_m2 as FW
import grading
from m2_model import RFClassifierWithNaN, WaterModel  # noqa: F401  (needed to unpickle)

MODELS_DIR = "models"
BASELINES = grading.load_baselines()
WATER_CFG = BASELINES["water_model"]
MODEL_VERSION = "2026-12-06"
_model = joblib.load(f"{MODELS_DIR}/water_model.joblib")


def water_level(confidence: float) -> str:
    if confidence >= WATER_CFG["reject_min_confidence"]:
        return "High"
    if confidence >= WATER_CFG["hold_min_confidence"]:
        return "Medium"
    return "Low"


def _decision(conf):
    if conf >= WATER_CFG["reject_min_confidence"]:
        return "REJECT"
    if conf >= WATER_CFG["hold_min_confidence"]:
        return "HOLD"
    return "OK"


def _one(ph, ec25, temperature, hours, milk_type):
    h = np.nan if hours is None or (isinstance(hours, float) and math.isnan(hours)) else float(hours)
    X = FW.build(pd.DataFrame([{"temperature": temperature, "ph": ph, "ec25": ec25,
                                "hours_since_listing": h, "milk_type": milk_type}]), BASELINES)
    p = _model.predict(X)
    return {k: float(v[0]) for k, v in p.items()}


def predict_water(ph: float, ec25: float, temperature: float, hours_since_listing, milk_type: str,
                  milk_type_input=None) -> dict:
    warnings = []
    unknown = (milk_type_input or milk_type or "").lower().strip() not in grading.MILK_TYPES
    if unknown:
        per_type = {t: _one(ph, ec25, temperature, hours_since_listing, t) for t in grading.MILK_TYPES}
        decisions = {t: _decision(r["prob"]) for t, r in per_type.items()}
        if len(set(decisions.values())) > 1:
            # The answer depends on the milk type (buffalo milk naturally has lower EC than cow milk).
            r = per_type[max(per_type, key=lambda t: per_type[t]["prob"])]
            conf = round(min(r["prob"], WATER_CFG["reject_min_confidence"] - 0.1), 1)
            msg = ("Milk type not given and the water result depends on it: "
                   + ", ".join(f"{t} {per_type[t]['prob']:.0f}%" for t in grading.MILK_TYPES)
                   + ". Select the milk type and retest, or verify with a lactometer.")
            return {"water_confidence": max(conf, WATER_CFG["hold_min_confidence"]), "water_level": "Medium",
                    "estimated_water_pct": round(r["water_pct"], 1), "water_pct_low": round(r["water_pct_low"], 1),
                    "water_pct_high": round(r["water_pct_high"], 1), "water_decision": "HOLD",
                    "water_message": msg, "warnings": [msg], "model_version": MODEL_VERSION}
        r = per_type[milk_type] if milk_type in per_type else next(iter(per_type.values()))
        warnings.append("Milk type not given; the water result is the same for cow, buffalo and mixed milk.")
    else:
        r = _one(ph, ec25, temperature, hours_since_listing, milk_type)

    conf = round(min(max(r["prob"], 0.0), 100.0), 1)
    est, lo, hi = round(r["water_pct"], 1), round(r["water_pct_low"], 1), round(r["water_pct_high"], 1)
    dec = _decision(conf)
    if dec == "REJECT":
        msg = f"High chance of added water ({conf:.0f}% confidence); estimated about {est:.0f}% water (range {lo:.0f}-{hi:.0f}%)."
    elif dec == "HOLD":
        msg = (f"Possible added water ({conf:.0f}% confidence); estimated about {est:.0f}% water (range {lo:.0f}-{hi:.0f}%). "
               f"Verify with a lactometer test before accepting.")
    else:
        msg = f"No sign of added water ({conf:.0f}% confidence of 10%+ water)."
    for name, val in (("ec25", ec25), ("ph", ph), ("temperature", temperature)):
        lo_hi = _model.input_ranges.get(name)
        if lo_hi and not (lo_hi[0] <= val <= lo_hi[1]):
            warnings.append(f"{name}={val:.2f} is outside the water model's training range - treat as approximate.")
    return {"water_confidence": conf, "water_level": water_level(conf), "estimated_water_pct": est,
            "water_pct_low": lo, "water_pct_high": hi, "water_decision": dec, "water_message": msg,
            "warnings": warnings, "model_version": MODEL_VERSION}
