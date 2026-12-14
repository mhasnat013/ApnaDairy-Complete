"""
train_shelf_life.py - Model 1: remaining shelf life (any storage temperature) + 12 h spoilage risk.

Design
  target      log1p(shelf_life_ref4c_h)  - shelf life if held at 4 C from now (temperature-normalised)
  at temp T   shelf_life_T = shelf_life_ref4c * growth_factor(T)      (growth law, exact in the simulator)
  constraint  monotone: lower pH / higher EC can never give a LONGER shelf life (features_m1.MONOTONE)
  intervals   LightGBM quantile (10 %, 90 %) + conformal widening on a farm-disjoint calibration slice
  risk        P(shelf life at the storage temperature < 12 h) from the predictive distribution,
              then isotonic-calibrated on the calibration slice. A real probability, checkable.

Leakage control (same as v2): 20 % of FARMS held out as test, all choices by grouped CV on the rest,
plus an INDEPENDENT holdout dataset (different seed, new farms) never used for anything else.
Rule declared before looking at the test set: choose the best CV model AMONG MONOTONE models;
unconstrained models are trained only to show what the constraint costs.

Run:  python train_shelf_life.py            (~10 min on 2 cores)
"""

import argparse
import json
import os
import time
import warnings

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from lightgbm import LGBMRegressor
from scipy.stats import loguniform, norm, randint, uniform
from sklearn.base import clone
from sklearn.ensemble import RandomForestRegressor
from sklearn.isotonic import IsotonicRegression
from sklearn.metrics import brier_score_loss, mean_absolute_error, roc_auc_score
from sklearn.model_selection import GroupKFold, RandomizedSearchCV
from xgboost import XGBRegressor

import sys
sys.path.insert(0, "archive/code")   # previous models' feature code, comparison only
import features as F2  # noqa: E402
import features_m1 as FM
import grading
import ml_common as mc
from m1_model import CAP, Model1V3, RFWithNaN

warnings.filterwarnings("ignore")
B = grading.load_baselines()
CFG = B["shelf_life_model"]
THRESH = B["decision_thresholds"]
OUT = "reports/shelf_life"
HOUR_COLS = ["hours_since_listing", "log_hours", "thermal_load", "log_thermal_load", "ph_speed", "ec_speed"]
SEED = 42


# ------------------------------------------------------------------ helpers
def mask_hours(X, frac, seed):
    X = X.copy()
    m = np.random.default_rng(seed).random(len(X)) < frac
    X.loc[m, HOUR_COLS] = np.nan
    return X


def candidates():
    mono = FM.MONOTONE
    return {
        "CatBoost-monotone": (CatBoostRegressor(monotone_constraints="(" + ",".join(str(v) for v in mono) + ")", verbose=0, thread_count=2,
                                                random_seed=SEED, allow_writing_files=False),
                              {"iterations": randint(400, 1000), "depth": randint(4, 8),
                               "learning_rate": loguniform(0.03, 0.12), "l2_leaf_reg": loguniform(1, 10)}, True),
        "LightGBM-monotone": (LGBMRegressor(monotone_constraints=mono, monotone_constraints_method="advanced",
                                            subsample_freq=1, verbose=-1, n_jobs=2, random_state=SEED),
                              {"n_estimators": randint(300, 900), "num_leaves": randint(15, 64),
                               "learning_rate": loguniform(0.02, 0.1), "min_child_samples": randint(10, 60),
                               "subsample": uniform(0.6, 0.4), "colsample_bytree": uniform(0.6, 0.4)}, True),
        "XGBoost-monotone": (XGBRegressor(monotone_constraints=tuple(mono), tree_method="hist", n_jobs=2,
                                          random_state=SEED),
                             {"n_estimators": randint(300, 900), "max_depth": randint(3, 8),
                              "learning_rate": loguniform(0.02, 0.1), "subsample": uniform(0.6, 0.4),
                              "colsample_bytree": uniform(0.6, 0.4), "min_child_weight": randint(1, 20)}, True),
        "LightGBM (unconstrained, reference)": (LGBMRegressor(subsample_freq=1, verbose=-1, n_jobs=2, random_state=SEED),
                                                {"n_estimators": randint(300, 900), "num_leaves": randint(15, 64),
                                                 "learning_rate": loguniform(0.02, 0.1),
                                                 "min_child_samples": randint(10, 60)}, False),
        "RandomForest (unconstrained, reference)": (RFWithNaN(n_jobs=2, random_state=SEED),
                                                    {"n_estimators": randint(150, 300), "min_samples_leaf": randint(2, 10),
                                                     "max_features": uniform(0.4, 0.5), "max_depth": [12, 16, None]}, False),
    }


def quantile_model(alpha):
    """Monotone quantile model (CatBoost; LightGBM cannot combine quantile loss with monotone constraints)."""
    return CatBoostRegressor(loss_function=f"Quantile:alpha={alpha}", iterations=800, depth=6, learning_rate=0.06,
                             monotone_constraints="(" + ",".join(str(v) for v in FM.MONOTONE) + ")",
                             verbose=0, thread_count=2, random_seed=SEED, allow_writing_files=False)


def apply_rules(df, pred):
    """Same post-rules as predict.py: Poor (freshness on measured values) => 0 h and 100 % risk."""
    fresh = np.array([grading.freshness_score(p, e, m, B) for p, e, m in zip(df.ph, df.ec25, df.milk_type)])
    poor = fresh < THRESH["caution_min_freshness"]
    out = dict(pred)
    for k in ("shelf_storage", "shelf_storage_lo", "shelf_storage_hi", "shelf_ref4c"):
        if k in out:
            out[k] = np.where(poor, 0.0, out[k])
    if "risk_pct" in out:
        out["risk_pct"] = np.where(poor, 100.0, out["risk_pct"])
    return out


def reg_report(y, p):
    m = mc.regression_metrics(y, p)
    return {k: round(float(v), 4) for k, v in m.items()}


def ece(y, p, bins=10):
    e = np.linspace(0, 1, bins + 1)
    idx = np.clip(np.digitize(p, e) - 1, 0, bins - 1)
    return float(sum(abs(y[idx == b].mean() - p[idx == b].mean()) * (idx == b).mean() for b in range(bins) if (idx == b).any()))


# ------------------------------------------------------------------ previous versions, for comparison
def predict_v2(df):
    b = joblib.load("archive/previous_models/model1_previous.joblib")
    X = F2.build_features(df, B, columns=b["feature_cols"])
    return np.clip(b["models"]["remaining_shelf_life_hours"].predict(X), 0, 280)


def predict_v1(df):
    cols = joblib.load("archive/previous_models/feature_cols.joblib")
    m = joblib.load("archive/previous_models/remaining_shelf_life_hours_model.joblib")
    return np.clip(m.predict(F2.build_features(df, B, columns=cols)), 0, 280)


# ------------------------------------------------------------------ main
def main(args):
    os.makedirs(OUT, exist_ok=True)
    df = pd.read_csv(args.data)
    hold = pd.read_csv(args.holdout)
    dev, test = mc.group_split(df, "farm_id", seed=SEED)
    fit_part, cal_part = mc.group_split(dev, "farm_id", test_size=0.2, seed=7)
    print(f"dev {len(dev)} (fit {len(fit_part)} / calibration {len(cal_part)}) | test {len(test)} | "
          f"independent holdout {len(hold)}  - all splits farm-disjoint")

    Xdev = mask_hours(FM.build(dev, B), 0.10, 1)
    ydev = np.log1p(dev.shelf_life_ref4c_h.values)
    Xtest, Xhold = FM.build(test, B), FM.build(hold, B)
    cv = list(GroupKFold(n_splits=args.cv).split(Xdev, groups=dev.farm_id))
    rep = {"data": args.data, "n": {"dev": len(dev), "test": len(test), "holdout": len(hold)},
           "features": FM.FEATURES, "models": {}}

    # ---- 1. search every candidate on grouped CV (dev only)
    res = {}
    for name, (est, space, is_mono) in candidates().items():
        t0 = time.time()
        s = RandomizedSearchCV(est, space, n_iter=args.n_iter, cv=cv, scoring="neg_mean_absolute_error",
                               random_state=SEED, n_jobs=1, refit=True).fit(Xdev, ydev)
        p = np.clip(np.expm1(s.best_estimator_.predict(Xtest)), 0, CAP)
        res[name] = {"est": s.best_estimator_, "mono": is_mono, "cv": -s.best_score_,
                     "cv_sd": float(s.cv_results_["std_test_score"][s.best_index_]),
                     "params": {k: (v.item() if hasattr(v, "item") else v) for k, v in s.best_params_.items()},
                     "test_ref4c": reg_report(test.shelf_life_ref4c_h.values, p)}
        print(f"  {name:40s} CV MAE log1p={res[name]['cv']:.4f}±{res[name]['cv_sd']:.4f}  "
              f"test MAE(4C h)={res[name]['test_ref4c']['MAE']:.2f}  ({time.time()-t0:.0f}s)")
    best = min((n for n in res if res[n]["mono"]), key=lambda n: res[n]["cv"])
    print(f"  -> chosen (best CV among monotone models): {best}")
    rep["models"] = {n: {k: v for k, v in r.items() if k != "est"} for n, r in res.items()}
    rep["chosen"] = best

    # ---- 2. intervals + risk calibration (fit on fit_part, calibrate on cal_part)
    Xf = mask_hours(FM.build(fit_part, B), 0.10, 2)
    yf = np.log1p(fit_part.shelf_life_ref4c_h.values)
    Xc = FM.build(cal_part, B)
    yc = np.log1p(cal_part.shelf_life_ref4c_h.values)
    point_f = clone(res[best]["est"]).fit(Xf, yf)
    q10, q90 = quantile_model(0.1).fit(Xf, yf), quantile_model(0.9).fit(Xf, yf)
    lo_c, hi_c = q10.predict(Xc), q90.predict(Xc)
    score = np.maximum(lo_c - yc, yc - hi_c)
    qhat = float(np.quantile(score, min(1.0, 0.8 * (1 + 1 / len(score)))))
    ranges = {c: [float(df[c].quantile(0.001)), float(df[c].quantile(0.999))] for c in ["temperature", "ph", "ec25"]}
    tmp = Model1V3(point_f, q10, q90, qhat, None, FM.COLS, ranges, {})
    raw = tmp.predict(Xc, cal_part.temperature.values)["risk_pct"] / 100
    iso = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(raw, cal_part.spoils_within_12h.values)
    eval_model = Model1V3(point_f, q10, q90, qhat, iso, FM.COLS, ranges, {})   # never saw test/holdout

    # ---- 3. evaluate on test + independent holdout (reading temperature, to compare with v1/v2)
    rep["evaluation"] = {}
    for tag, d, X in (("test", test, Xtest), ("independent_holdout", hold, Xhold)):
        pv3 = apply_rules(d, eval_model.predict(X, d.temperature.values))
        pv2 = apply_rules(d, {"shelf_storage": predict_v2(d)})["shelf_storage"]
        pv1 = apply_rules(d, {"shelf_storage": predict_v1(d)})["shelf_storage"]
        y = d.remaining_shelf_life_hours.values
        ev = {"at_reading_temperature": {"original": reg_report(y, pv1), "previous": reg_report(y, pv2),
                                         "current": reg_report(y, pv3["shelf_storage"])}}
        # "what if it is chilled to 4 C": current model uses the growth law; previous can only be asked by feeding T=4
        d4 = d.assign(temperature=4.0)
        pv2_4 = apply_rules(d, {"shelf_storage": predict_v2(d4)})["shelf_storage"]
        ev["if_chilled_to_4C"] = {"previous (temperature input set to 4)": reg_report(d.shelf_life_ref4c_h.values, pv2_4),
                                  "current": reg_report(d.shelf_life_ref4c_h.values, pv3["shelf_ref4c"])}
        cov = np.mean((y >= pv3["shelf_storage_lo"] - 1e-6) & (y <= pv3["shelf_storage_hi"] + 1e-6))
        ev["interval_80"] = {"coverage": float(cov),
                             "median_width_h": float(np.median(pv3["shelf_storage_hi"] - pv3["shelf_storage_lo"]))}
        yb = d.spoils_within_12h.values
        pr = pv3["risk_pct"] / 100
        ev["risk_12h_probability"] = {"brier": float(brier_score_loss(yb, pr)), "auc": float(roc_auc_score(yb, pr)),
                                      "ece": ece(yb, pr), "base_rate": float(yb.mean())}
        live = d.quality != "Poor"
        pr_live = pr[live.values]
        ev["risk_12h_probability_live_milk_only"] = {"brier": float(brier_score_loss(yb[live.values], pr_live)),
                                                     "auc": float(roc_auc_score(yb[live.values], pr_live)),
                                                     "ece": ece(yb[live.values], pr_live)}
        mae_s = d.assign(e3=np.abs(pv3["shelf_storage"] - y), e2=np.abs(pv2 - y), e1=np.abs(pv1 - y)) \
                 .groupby("storage_scenario")[["e1", "e2", "e3"]].mean().round(2)
        mae_s.columns = ["original", "previous", "current"]
        ev["mae_by_scenario"] = mae_s.to_dict()
        rep["evaluation"][tag] = ev
        r = ev["at_reading_temperature"]
        print(f"\n[{tag}] at reading temperature:  MAE  original {r['original']['MAE']:.2f} | previous {r['previous']['MAE']:.2f} | "
              f"v3 {r['current']['MAE']:.2f}   log-err original {r['original']['MAE_log1p']:.3f} | previous {r['previous']['MAE_log1p']:.3f} | "
              f"v3 {r['current']['MAE_log1p']:.3f}   <12h original {r['original']['MAE_y_0-12h']:.2f} | previous {r['previous']['MAE_y_0-12h']:.2f} | "
              f"v3 {r['current']['MAE_y_0-12h']:.2f}   12-48h original {r['original']['MAE_y_12-48h']:.2f} | "
              f"v2 {r['previous']['MAE_y_12-48h']:.2f} | current {r['current']['MAE_y_12-48h']:.2f}")
        c4 = ev["if_chilled_to_4C"]
        print(f"   if chilled to 4C: MAE previous {c4['previous (temperature input set to 4)']['MAE']:.1f} | current {c4['current']['MAE']:.1f}"
              f"   log-err previous {c4['previous (temperature input set to 4)']['MAE_log1p']:.3f} | current {c4['current']['MAE_log1p']:.3f}")
        print(f"   80% interval coverage {cov:.3f}; risk Brier {ev['risk_12h_probability']['brier']:.4f} "
              f"AUC {ev['risk_12h_probability']['auc']:.4f} ECE {ev['risk_12h_probability']['ece']:.4f}")
        if tag == "independent_holdout":
            plots(d, y, pv1, pv2, pv3, pv2_4, ev, res, best)

    # ---- 4. monotonicity audit on random real-looking inputs (v2 vs v3)
    rep["monotonicity_audit"] = monotonicity_audit(eval_model)
    print("\nMonotonicity audit (share of pH sweeps where shelf life ever INCREASES as pH falls):",
          rep["monotonicity_audit"])

    # ---- 5. ship: refit point + quantiles on ALL generated data, keep calibrator/qhat from the honest slice
    Xall = mask_hours(FM.build(df, B), 0.10, 3)
    yall = np.log1p(df.shelf_life_ref4c_h.values)
    final = Model1V3(clone(res[best]["est"]).fit(Xall, yall), quantile_model(0.1).fit(Xall, yall),
                     quantile_model(0.9).fit(Xall, yall), qhat, iso, FM.COLS, ranges,
                     {"algo": best, "params": res[best]["params"], "trained_on": args.data, "version": "2026-12-06",
                      "reference_temp_c": CFG["reference_storage_temp_c"], "cap_h": CAP})
    os.makedirs("models", exist_ok=True)
    joblib.dump(final, "models/shelf_life_model.joblib")
    json.dump(rep, open(f"{OUT}/metrics.json", "w"), indent=2, default=float)
    print(f"\nSaved models/shelf_life_model.joblib and {OUT}/")


def monotonicity_audit(m3, n=300):
    rng = np.random.default_rng(5)
    b2 = joblib.load("archive/previous_models/model1_previous.joblib")
    out = {}
    viol = {"previous": 0, "current": 0}
    for _ in range(n):
        mt = rng.choice(["cow", "buffalo", "mixed"])
        base = {"temperature": rng.uniform(2, 35), "ec25": rng.uniform(3.8, 6.0),
                "hours_since_listing": rng.uniform(0, 30), "milk_type": mt}
        phs = np.linspace(6.9, 6.3, 25)
        d = pd.DataFrame([{**base, "ph": p} for p in phs])
        s3 = m3.predict(FM.build(d, B), d.temperature.values)["shelf_storage"]
        s2 = np.clip(b2["models"]["remaining_shelf_life_hours"].predict(
            F2.build_features(d, B, columns=b2["feature_cols"])), 0, 280)
        viol["current"] += bool(np.any(np.diff(s3) > 0.5))
        viol["previous"] += bool(np.any(np.diff(s2) > 0.5))
    for k, v in viol.items():
        out[k] = round(v / n, 3)
    return out


def plots(d, y, pv1, pv2, pv3, pv2_4, ev, res, best):
    col = ["#9AA5B1", "#4C72B0", "#C8553D"]
    r = ev["at_reading_temperature"]
    keys = [("MAE_log1p", "Error in log(1+h)\n(relative error)"), ("MAE_y_0-12h", "MAE when < 12 h left (h)"),
            ("MAE_y_12-48h", "MAE when 12-48 h left (h)"), ("MAE", "MAE, all rows (h)")]
    fig, ax = plt.subplots(1, 4, figsize=(15, 3.8))
    for a, (k, t) in zip(ax, keys):
        v = [r["original"][k], r["previous"][k], r["current"][k]]
        bars = a.bar(["v1 original", "previous", "current"], v, color=col)
        for b_, x in zip(bars, v):
            a.text(b_.get_x() + b_.get_width() / 2, x, f"{x:.3f}" if x < 1 else f"{x:.2f}", ha="center", va="bottom", fontsize=8)
        a.set_title(t, fontsize=9)
    fig.suptitle("Shelf life at the reading temperature - independent holdout (new farms, never used in training)", fontsize=10)
    fig.tight_layout(); fig.savefig(f"{OUT}/01_comparison.png", dpi=150); plt.close(fig)

    fig, ax = plt.subplots(1, 2, figsize=(10, 4.6))
    ax[0].scatter(np.log1p(y), np.log1p(pv3["shelf_storage"]), s=4, alpha=0.25, color="#C8553D")
    ax[0].plot([0, 6], [0, 6], "k--", lw=1); ax[0].set_xlabel("log(1+actual h)"); ax[0].set_ylabel("log(1+predicted h)")
    ax[0].set_title("v3, at reading temperature")
    t = np.log1p(d.shelf_life_ref4c_h.values)
    ax[1].scatter(t, np.log1p(pv2_4), s=4, alpha=0.2, color="#4C72B0", label="previous model (temperature input = 4)")
    ax[1].scatter(t, np.log1p(pv3["shelf_ref4c"]), s=4, alpha=0.2, color="#C8553D", label="current model (growth law)")
    ax[1].plot([0, 6], [0, 6], "k--", lw=1); ax[1].legend(fontsize=8, markerscale=3)
    ax[1].set_xlabel("log(1+actual h at 4 C)"); ax[1].set_title("'If chilled to 4 C now' forecast")
    fig.tight_layout(); fig.savefig(f"{OUT}/02_actual_vs_predicted.png", dpi=150); plt.close(fig)

    from sklearn.calibration import calibration_curve
    pr = pv3["risk_pct"] / 100
    fp, mp = calibration_curve(d.spoils_within_12h.values, pr, n_bins=10, strategy="quantile")
    plt.figure(figsize=(5, 5)); plt.plot(mp * 100, fp * 100, "o-", color="#C8553D", label=f"v3 (ECE {ev['risk_12h_probability']['ece']:.3f})")
    plt.plot([0, 100], [0, 100], "k--", lw=0.8, label="perfectly honest")
    plt.xlabel("Predicted spoilage risk within 12 h (%)"); plt.ylabel("Actually spoiled within 12 h (%)")
    plt.title("Is the 12 h risk an honest probability?"); plt.legend(); plt.tight_layout()
    plt.savefig(f"{OUT}/03_risk_calibration.png", dpi=150); plt.close()

    sc = pd.DataFrame(ev["mae_by_scenario"])
    a = sc.plot(kind="bar", figsize=(9, 4), color=col); a.set_ylabel("MAE (h)")
    a.set_title("Shelf-life error by storage scenario (independent holdout)"); plt.xticks(rotation=35, ha="right")
    plt.tight_layout(); plt.savefig(f"{OUT}/04_error_by_scenario.png", dpi=150); plt.close()

    names = list(res)
    fig, ax = plt.subplots(figsize=(8, 3.8))
    v = [res[n]["cv"] for n in names]
    ax.barh(names, v, xerr=[res[n]["cv_sd"] for n in names], color=["#C8553D" if n == best else ("#4C72B0" if res[n]["mono"] else "#9AA5B1") for n in names])
    ax.set_xlabel("Grouped 4-fold CV error, log(1+h) (lower better)"); ax.set_title("Algorithm comparison (red = chosen; grey = unconstrained reference)")
    ax.set_xlim(min(v) * 0.9, max(v) * 1.05); fig.tight_layout(); fig.savefig(f"{OUT}/05_algorithm_comparison.png", dpi=150); plt.close(fig)

    o = np.argsort(pv3["shelf_storage"])[:: max(1, len(y) // 300)]
    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.fill_between(range(len(o)), pv3["shelf_storage_lo"][o], pv3["shelf_storage_hi"][o], alpha=0.3, label="80% interval")
    ax.plot(range(len(o)), pv3["shelf_storage"][o], lw=1, label="prediction")
    ax.scatter(range(len(o)), y[o], s=5, color="k", label="actual")
    ax.set_yscale("symlog", linthresh=10); ax.set_xlabel("readings sorted by prediction"); ax.set_ylabel("hours")
    ax.set_title(f"80% interval (coverage {ev['interval_80']['coverage']:.0%})"); ax.legend(fontsize=8)
    fig.tight_layout(); fig.savefig(f"{OUT}/06_interval.png", dpi=150); plt.close(fig)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/shelf_life_dataset.csv")
    ap.add_argument("--holdout", default="data/shelf_life_holdout.csv")
    ap.add_argument("--n-iter", type=int, default=6)
    ap.add_argument("--cv", type=int, default=4)
    main(ap.parse_args())
