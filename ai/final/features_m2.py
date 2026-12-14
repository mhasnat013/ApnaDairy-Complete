"""
features_m2.py - Model 2 (water) features, shared by training and prediction.

Monotone-safe like features_m1.py: every feature built from EC moves so that LOWER EC can only mean
MORE water (never less), holding everything else fixed. That is physics (water conducts less than
milk), and it stops the model from inventing odd rules on real readings it never saw.

pH, temperature and time are "free" inputs: they tell the model whether the milk is spoiling or has
mastitis (both RAISE EC and can hide water), so it can read EC in context.
hours_since_listing may be NaN.
"""
import numpy as np
import pandas as pd

import grading

MILK_TYPES = ["cow", "buffalo", "mixed"]
Q10_COEF = 0.128

# direction w.r.t. "more water"
FEATURES = {
    "ec_ratio": -1,          # EC25 / middle of the type's fresh EC range
    "ec_below_min": +1,      # how far EC is below the type's fresh minimum (0 if not below)
    "ec_vs_lowest_type": -1, # EC margin over the lowest fresh EC of ANY milk type
    "ph_drop_norm": 0,       # spoilage indicator (spoilage raises EC)
    "ph_above_max": 0,       # pH above the fresh maximum (water pushes pH up a little)
    "temperature": 0,
    "hours_since_listing": 0,
    "log_thermal_load": 0,
    "milk_type_cow": 0, "milk_type_buffalo": 0, "milk_type_mixed": 0,
}
COLS = list(FEATURES)
MONOTONE = [FEATURES[c] for c in COLS]


def build(df: pd.DataFrame, baselines: dict) -> pd.DataFrame:
    T = df["temperature"].astype(float)
    ph = df["ph"].astype(float)
    ec = df["ec25"].astype(float)
    h = pd.to_numeric(df["hours_since_listing"], errors="coerce").astype(float).clip(lower=0)
    mt = df["milk_type"]

    def per_type(key):
        return mt.map({t: baselines[t][key] for t in MILK_TYPES}).astype(float)

    ec_min, ec_max = per_type("ec25_fresh_min"), per_type("ec25_fresh_max")
    ec_mid = (ec_min + ec_max) / 2
    ph_min, ph_max, sour = per_type("ph_fresh_min"), per_type("ph_fresh_max"), per_type("ph_sour_limit")
    lowest = min(baselines[t]["ec25_fresh_min"] for t in MILK_TYPES)

    out = pd.DataFrame(index=df.index)
    out["ec_ratio"] = ec / ec_mid
    out["ec_below_min"] = (ec_min - ec).clip(lower=0) / ec_mid
    out["ec_vs_lowest_type"] = (ec - lowest) / ec_mid
    out["ph_drop_norm"] = (ph_min - ph) / (ph_min - sour)
    out["ph_above_max"] = (ph - ph_max).clip(lower=0)
    out["temperature"] = T
    out["hours_since_listing"] = h
    out["log_thermal_load"] = np.log1p(h * np.exp(Q10_COEF * (T - 4.0)))
    for t in MILK_TYPES:
        out[f"milk_type_{t}"] = (mt == t).astype(int)
    return out[COLS]
