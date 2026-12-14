"""
export_for_supabase.py - writes the two trained models (and the settings in milk_baselines.json) to one
file the Supabase edge function can read: public/models/apnadairy-ai-2026-12-06.bin (gzip of JSON).

    python export_for_supabase.py            (run inside ai/final, with requirements.txt installed)

What goes in the file:
  * every CatBoost model as plain oblivious trees: for each tree the split features, the split borders
    (float32, as CatBoost compares them) and the leaf values, plus CatBoost's scale and bias
  * the isotonic calibrators (12 h spoilage risk, chance of water) as their x/y points
  * qhat (conformal correction), training ranges and milk_baselines.json
The script then evaluates the exported trees itself and checks they give the same numbers as CatBoost.
supabase/functions/iot-reading/index.ts runs the same trees (checked by test_parity.mjs).
"""
import gzip
import hashlib
import json
import math
import os
import sys

import joblib
import numpy as np
import pandas as pd

import features_m1 as FM
import features_m2 as FW
from m1_model import CAP, REF_T, Model1V3  # noqa: F401  (needed to unpickle)
from m2_model import MAX_PCT, RFClassifierWithNaN, WaterModel  # noqa: F401

VERSION = "2026-12-06"
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "models", f"apnadairy-ai-{VERSION}.bin")
NAN_CODE = {"AsIs": 0, "AsFalse": 0, "AsTrue": 1}


def catboost_trees(model, cols, tmp="/tmp/_cb_export.json"):
    model.save_model(tmp, format="json")
    j = json.load(open(tmp))
    os.remove(tmp)
    feats = j["features_info"]["float_features"]
    names = [f["feature_id"] for f in feats]
    if names != list(cols):
        raise SystemExit(f"feature order differs: {names} vs {cols}")
    if j["features_info"].get("categorical_features"):
        raise SystemExit("categorical features are not supported")
    depth, feat, border, leaves = [], [], [], []
    for t in j["oblivious_trees"]:
        sp = t["splits"]
        if any(s["split_type"] != "FloatFeature" for s in sp):
            raise SystemExit("only float splits are supported")
        if len(t["leaf_values"]) != 2 ** len(sp):
            raise SystemExit("multi-dimensional leaves are not supported")
        depth.append(len(sp))
        feat += [s["float_feature_index"] for s in sp]
        border += [s["border"] for s in sp]
        leaves += t["leaf_values"]
    scale, bias = j["scale_and_bias"]
    return {"scale": scale, "bias": bias[0] if isinstance(bias, list) else bias,
            "nan": [NAN_CODE[f.get("nan_value_treatment", "AsIs")] for f in feats],
            "depth": depth, "feat": feat, "border": border, "leaves": leaves}


def eval_trees(m, X):
    """The same arithmetic the edge function does (feature cast to float32, x > border sets the bit)."""
    X = np.asarray(X, dtype=np.float64)
    out = np.zeros(len(X))
    at = leaf = 0
    xf = X.astype(np.float32)
    for d in m["depth"]:
        idx = np.zeros(len(X), dtype=np.int64)
        for k in range(d):
            f, b = m["feat"][at + k], np.float32(m["border"][at + k])
            v = xf[:, f]
            bit = np.where(np.isnan(v), m["nan"][f], v > b)
            idx |= bit.astype(np.int64) << k
        out += np.asarray(m["leaves"][leaf:leaf + 2 ** d])[idx]
        at += d
        leaf += 2 ** d
    return m["scale"] * out + m["bias"]


def iso(c):
    p = c.get_params()
    if p["out_of_bounds"] != "clip" or not p["increasing"]:
        raise SystemExit("only increasing, clipped isotonic calibrators are supported")
    # predict = clip to [X_min_, X_max_], then scipy interp1d (linear) over the thresholds
    return {"x": [float(v) for v in c.X_thresholds_], "y": [float(v) for v in c.y_thresholds_],
            "xmin": float(c.X_min_), "xmax": float(c.X_max_)}


def check(name, a, b, tol=1e-9):
    d = float(np.max(np.abs(np.asarray(a) - np.asarray(b))))
    print(f"  {name:28} max difference {d:.2e}")
    if not d <= tol:
        raise SystemExit(f"{name}: exported trees differ from CatBoost")


def main():
    baselines = json.load(open("milk_baselines.json"))
    m1 = joblib.load("models/shelf_life_model.joblib")
    m2 = joblib.load("models/water_model.joblib")

    out = {
        "format": "apnadairy-milk-ai", "version": VERSION, "baselines": baselines,
        "m1": {"cols": m1.cols, "cap": CAP, "ref_t": REF_T, "qhat": float(m1.qhat),
               "point": catboost_trees(m1.point, m1.cols), "q10": catboost_trees(m1.q10, m1.cols),
               "q90": catboost_trees(m1.q90, m1.cols), "risk_cal": iso(m1.risk_cal) if m1.risk_cal is not None else None,
               "input_ranges": {k: [float(v[0]), float(v[1])] for k, v in m1.input_ranges.items()}},
        "m2": {"cols": m2.cols, "scale": float(m2.scale), "max_pct": MAX_PCT, "qhat": float(m2.qhat),
               "clf": catboost_trees(m2.clf, m2.cols), "cal": iso(m2.calibrator) if m2.calibrator is not None else None,
               "q10": catboost_trees(m2.q10, m2.cols), "q50": catboost_trees(m2.q50, m2.cols),
               "q90": catboost_trees(m2.q90, m2.cols),
               "input_ranges": {k: [float(v[0]), float(v[1])] for k, v in m2.input_ranges.items()}},
    }

    # check the exported trees against CatBoost on the holdout rows (and with listing time hidden)
    print("checking the exported trees against CatBoost:")
    for path, fm, bundle, parts in (("data/shelf_life_holdout.csv", FM, m1, ("point", "q10", "q90")),
                                    ("data/water_holdout.csv", FW, m2, ("q10", "q50", "q90"))):
        d = pd.read_csv(path)
        need = {"temperature", "ph", "ec25", "hours_since_listing", "milk_type"}
        if not need <= set(d.columns):
            raise SystemExit(f"{path} is missing {need - set(d.columns)}")
        d = d.sample(min(len(d), 3000), random_state=7).reset_index(drop=True)
        d.loc[d.index % 5 == 0, "hours_since_listing"] = np.nan
        X = fm.build(d, baselines)[bundle.cols]
        key = "m1" if fm is FM else "m2"
        for p in parts:
            check(f"{key}.{p}", eval_trees(out[key][p], X), getattr(bundle, p).predict(X))
        if fm is FW:
            raw = eval_trees(out["m2"]["clf"], X)
            check("m2.clf (probability)", 1 / (1 + np.exp(-raw)), m2.clf.predict_proba(X)[:, 1])

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    data = gzip.compress(json.dumps(out, separators=(",", ":")).encode(), compresslevel=9, mtime=0)
    open(OUT, "wb").write(data)
    print(f"wrote {os.path.relpath(OUT, ROOT)}  {len(data) / 1e6:.2f} MB")
    print(f"sha256 {hashlib.sha256(data).hexdigest()}")


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    main()
