"""
features_m1.py - Model 1 features, shared by training and prediction.

Built so that MONOTONE CONSTRAINTS are meaningful: every feature that depends on pH moves in the
same direction as pH, every feature that depends on EC moves the same direction as EC. The model
is then *guaranteed* never to say "lower pH => longer shelf life" or "higher EC => longer shelf
life", even for odd real-world readings it never saw in training. (Raw pH/EC and the v2 features
that mixed them in both directions are deliberately left out.)

hours_since_listing may be missing (NaN) - the boosted models handle it natively; training
randomly hides it for 10% of rows so the model has learned what to do without it.
"""

import numpy as np
import pandas as pd

import grading

MILK_TYPES = ["cow", "buffalo", "mixed"]
Q10_COEF = 0.128

# name -> monotone direction w.r.t. shelf life (+1 increasing, -1 decreasing, 0 free)
FEATURES = {
    "ph_drop_norm": -1,      # 0 at fresh minimum pH, 1 at the sour limit
    "ec_rise_norm": -1,      # 0 at middle of fresh EC, 1 at mastitis limit (negative = below middle)
    "freshness_v3": +1,      # grading.freshness_score (v3 rules)
    "ph_speed": -1,          # ph_drop_norm per hour since listing
    "ec_speed": -1,          # positive EC rise per hour since listing
    "temperature": 0,
    "hours_since_listing": 0,
    "log_hours": 0,
    "thermal_load": 0,       # hours * relative growth speed at this temperature
    "log_thermal_load": 0,
    "milk_type_cow": 0, "milk_type_buffalo": 0, "milk_type_mixed": 0,
}
COLS = list(FEATURES)
MONOTONE = [FEATURES[c] for c in COLS]


def build(df: pd.DataFrame, baselines: dict) -> pd.DataFrame:
    """df needs temperature, ph, ec25, hours_since_listing (may be NaN), milk_type."""
    T = df["temperature"].astype(float)
    ph = df["ph"].astype(float)
    ec = df["ec25"].astype(float)
    h = pd.to_numeric(df["hours_since_listing"], errors="coerce").astype(float).clip(lower=0)
    mt = df["milk_type"]

    def per_type(key):
        return mt.map({t: baselines[t][key] for t in MILK_TYPES}).astype(float)

    ph_min, sour = per_type("ph_fresh_min"), per_type("ph_sour_limit")
    ec_mid = (per_type("ec25_fresh_min") + per_type("ec25_fresh_max")) / 2
    mast = per_type("ec25_mastitis_limit")

    out = pd.DataFrame(index=df.index)
    out["ph_drop_norm"] = (ph_min - ph) / (ph_min - sour)
    out["ec_rise_norm"] = (ec - ec_mid) / (mast - ec_mid)
    out["freshness_v3"] = [grading.freshness_score(p, e, m, baselines) for p, e, m in zip(ph, ec, mt)]
    out["ph_speed"] = out["ph_drop_norm"].clip(lower=0) / (h + 1.0)
    out["ec_speed"] = out["ec_rise_norm"].clip(lower=0) / (h + 1.0)
    out["temperature"] = T
    out["hours_since_listing"] = h
    out["log_hours"] = np.log1p(h)
    out["thermal_load"] = h * np.exp(Q10_COEF * (T - 4.0))
    out["log_thermal_load"] = np.log1p(out["thermal_load"])
    for t in MILK_TYPES:
        out[f"milk_type_{t}"] = (mt == t).astype(int)
    return out[COLS]


def growth_factor(temp_c, ref_c=4.0):
    """k(ref)/k(T): multiply a 4 C shelf life by this to get the shelf life at temp_c.
    Same growth law as the simulator (doubling time 39.7*exp(-0.128 T) h, floor 0.2 h)."""
    t = np.asarray(temp_c, dtype=float)
    dbl_t = np.maximum(39.7 * np.exp(-0.128 * t), 0.2)
    dbl_r = max(39.7 * np.exp(-0.128 * ref_c), 0.2)
    return dbl_t / dbl_r
