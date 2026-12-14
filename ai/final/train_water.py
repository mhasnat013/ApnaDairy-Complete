"""
train_water.py - Model 2: water adulteration.

Outputs of the model
  * water_confidence : calibrated probability (%) that >= 10 % water was added  (drives the decision)
  * estimated_water_pct + 80 % range                                          (what the app shows)

Protocol
  1. 20 % of FARMS held out as test; an INDEPENDENT holdout dataset (new seed, new farms) too.
  2. Dev part split by farm into fit (80 %) / calibration (20 %).
  3. Algorithms compared by grouped 4-fold CV (Brier score) on the fit part. Rule fixed in advance:
     choose the best MONOTONE model (lower EC can never mean less water); unconstrained models are
     shown only as references.
  4. Probabilities isotonic-calibrated on the calibration farms; water-% range conformalised there.
  5. The model that is evaluated is EXACTLY the model that is shipped (no refit afterwards).

Run: python train_water.py   (~10 min on 2 cores)
"""
import argparse
import json
import os
import sys
import time
import warnings

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, CatBoostRegressor
from lightgbm import LGBMClassifier
from scipy.stats import loguniform, randint, uniform
from sklearn.calibration import calibration_curve
from sklearn.isotonic import IsotonicRegression
from sklearn.metrics import (ConfusionMatrixDisplay, accuracy_score, balanced_accuracy_score, brier_score_loss,
                             confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score)
from sklearn.model_selection import GroupKFold, RandomizedSearchCV
from xgboost import XGBClassifier

import features_m2 as FW
import grading
import ml_common as mc
from m2_model import MAX_PCT, RFClassifierWithNaN, WaterModel

sys.path.insert(0, "archive/code")      # previous models' feature code, comparison only
import features as F_prev  # noqa: E402

warnings.filterwarnings("ignore")
B = grading.load_baselines()
WCFG = B["water_model"]
HOLD, REJECT = WCFG["hold_min_confidence"], WCFG["reject_min_confidence"]
OUT = "reports/water"
SEED = 42
HOUR_COLS = ["hours_since_listing", "log_thermal_load"]
BUCKETS = [-0.01, 0, 5, 10, 15, 20, 30, 50, 90]
BLABELS = ["0%", "1-5%", "5-10%", "10-15%", "15-20%", "20-30%", "30-50%", "50-90%"]
MONO_STR = "(" + ",".join(str(v) for v in FW.MONOTONE) + ")"


def mask_hours(X, frac, seed):
    X = X.copy()
    m = np.random.default_rng(seed).random(len(X)) < frac
    X.loc[m, HOUR_COLS] = np.nan
    return X


def candidates():
    mono = FW.MONOTONE
    return {
        "CatBoost-monotone": (CatBoostClassifier(monotone_constraints=MONO_STR, verbose=0, thread_count=2,
                                                 random_seed=SEED, allow_writing_files=False),
                              {"iterations": randint(300, 900), "depth": randint(4, 8),
                               "learning_rate": loguniform(0.03, 0.12), "l2_leaf_reg": loguniform(1, 10)}, True),
        "LightGBM-monotone": (LGBMClassifier(monotone_constraints=mono, monotone_constraints_method="advanced",
                                             subsample_freq=1, verbose=-1, n_jobs=2, random_state=SEED),
                              {"n_estimators": randint(200, 800), "num_leaves": randint(15, 64),
                               "learning_rate": loguniform(0.02, 0.1), "min_child_samples": randint(10, 60),
                               "subsample": uniform(0.6, 0.4), "colsample_bytree": uniform(0.6, 0.4)}, True),
        "XGBoost-monotone": (XGBClassifier(monotone_constraints=tuple(mono), tree_method="hist", n_jobs=2,
                                           random_state=SEED, verbosity=0),
                             {"n_estimators": randint(200, 800), "max_depth": randint(3, 8),
                              "learning_rate": loguniform(0.02, 0.1), "subsample": uniform(0.6, 0.4),
                              "colsample_bytree": uniform(0.6, 0.4), "min_child_weight": randint(1, 20)}, True),
        "LightGBM (unconstrained, reference)": (LGBMClassifier(subsample_freq=1, verbose=-1, n_jobs=2, random_state=SEED),
                                                {"n_estimators": randint(200, 800), "num_leaves": randint(15, 64),
                                                 "learning_rate": loguniform(0.02, 0.1),
                                                 "min_child_samples": randint(10, 60)}, False),
        "RandomForest (unconstrained, reference)": (RFClassifierWithNaN(n_jobs=2, random_state=SEED),
                                                    {"n_estimators": randint(150, 300), "min_samples_leaf": randint(2, 10),
                                                     "max_features": uniform(0.4, 0.5), "max_depth": [10, 14, None]}, False),
    }


def quantile_reg(alpha):
    return CatBoostRegressor(loss_function=f"Quantile:alpha={alpha}", iterations=800, depth=6, learning_rate=0.06,
                             monotone_constraints=MONO_STR,
                             verbose=0, thread_count=2, random_seed=SEED, allow_writing_files=False)


def ece(y, p, bins=10):
    e = np.linspace(0, 1, bins + 1)
    idx = np.clip(np.digitize(p, e) - 1, 0, bins - 1)
    return float(sum(abs(y[idx == b].mean() - p[idx == b].mean()) * (idx == b).mean() for b in range(bins) if (idx == b).any()))


def clf_metrics(y, p_pct):
    p = np.asarray(p_pct) / 100
    yhat = p >= HOLD / 100
    clean, wat = y == 0, y == 1
    return {"accuracy": accuracy_score(y, yhat), "balanced_accuracy": balanced_accuracy_score(y, yhat),
            "precision": precision_score(y, yhat, zero_division=0), "recall": recall_score(y, yhat),
            "f1": f1_score(y, yhat), "roc_auc": roc_auc_score(y, p), "brier": brier_score_loss(y, p), "ece": ece(y, p),
            "clean_flagged_pct(>=50)": float((p[clean] >= HOLD / 100).mean() * 100),
            "clean_rejected_pct(>=80)": float((p[clean] >= REJECT / 100).mean() * 100),
            "watered_flagged_pct(>=50)": float((p[wat] >= HOLD / 100).mean() * 100),
            "watered_rejected_pct(>=80)": float((p[wat] >= REJECT / 100).mean() * 100)}


def by_amount(d, p_pct, est=None):
    t = d.assign(conf=p_pct, b=pd.cut(d.water_pct, BUCKETS, labels=BLABELS))
    if est is not None:
        t = t.assign(err=np.abs(est - d.water_pct))
    g = t.groupby("b", observed=False)
    out = g.agg(rows=("conf", "size"), flagged_50=("conf", lambda c: (c >= HOLD).mean() * 100),
                rejected_80=("conf", lambda c: (c >= REJECT).mean() * 100), mean_conf=("conf", "mean"))
    if est is not None:
        out["water_pct_MAE"] = g.err.mean()
    return out.round(2)


def prev_probs(d):
    prev = joblib.load("archive/previous_models/model2_previous.joblib")
    p1 = prev["model"].predict_proba(F_prev.build_features(d, B, columns=prev["feature_cols"]))[:, 1]
    orig = joblib.load("archive/previous_models/water_model.joblib")
    cols = joblib.load("archive/previous_models/water_feature_cols.joblib")
    p0 = orig.predict_proba(F_prev.build_features(d, B, columns=cols))[:, 1]
    return 100 * p0, 100 * p1


def main(a):
    os.makedirs(OUT, exist_ok=True)
    df, hold = pd.read_csv(a.data), pd.read_csv(a.holdout)
    dev, test = mc.group_split(df, "farm_id", seed=SEED)
    fit, cal = mc.group_split(dev, "farm_id", test_size=0.2, seed=7)
    print(f"fit {len(fit)} | calibration {len(cal)} | test {len(test)} | independent holdout {len(hold)}  (farm-disjoint)")
    Xf = mask_hours(FW.build(fit, B), 0.10, 1)
    yf, wf = fit.is_watered.values, fit.water_pct.values / 100.0   # fraction, see m2_model.py
    cv = list(GroupKFold(a.cv).split(Xf, groups=fit.farm_id))
    rep = {"features": FW.FEATURES, "n": {"fit": len(fit), "cal": len(cal), "test": len(test), "holdout": len(hold)}}

    # 1. algorithm comparison (CV on fit part only)
    res = {}
    for name, (est, space, mono) in candidates().items():
        t0 = time.time()
        s = RandomizedSearchCV(est, space, n_iter=a.n_iter, cv=cv, scoring="neg_brier_score", random_state=SEED,
                               n_jobs=1, refit=True).fit(Xf, yf)
        res[name] = {"est": s.best_estimator_, "mono": mono, "cv_brier": -s.best_score_,
                     "cv_sd": float(s.cv_results_["std_test_score"][s.best_index_]),
                     "params": {k: (v.item() if hasattr(v, "item") else v) for k, v in s.best_params_.items()}}
        print(f"  {name:40s} CV Brier={res[name]['cv_brier']:.4f}±{res[name]['cv_sd']:.4f} ({time.time()-t0:.0f}s)")
    best = min((n for n in res if res[n]["mono"]), key=lambda n: res[n]["cv_brier"])
    print(f"  -> chosen (best CV among monotone models): {best}")
    rep["algorithms"] = {n: {k: v for k, v in r.items() if k != "est"} for n, r in res.items()}
    rep["chosen"] = best

    # 2. calibration + water-% quantiles
    Xc = FW.build(cal, B)
    iso = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(res[best]["est"].predict_proba(Xc)[:, 1],
                                                                          cal.is_watered.values)
    q = {al: quantile_reg(al).fit(Xf, wf) for al in (0.1, 0.5, 0.9)}
    wc = cal.water_pct.values / 100.0
    score = np.maximum(q[0.1].predict(Xc) - wc, wc - q[0.9].predict(Xc))
    qhat = float(np.quantile(score, min(1.0, 0.8 * (1 + 1 / len(score)))))
    ranges = {c: [float(df[c].quantile(0.001)), float(df[c].quantile(0.999))] for c in ["temperature", "ph", "ec25"]}
    model = WaterModel(res[best]["est"], iso, q[0.1], q[0.5], q[0.9], qhat, FW.COLS, ranges,
                       {"algo": best, "params": res[best]["params"], "version": "2026-12-06", "trained_on": a.data,
                        "threshold_pct": 100 * WCFG["adulteration_min_fraction"]})

    # 3. evaluation (test + independent holdout), previous models on the same rows
    rep["evaluation"] = {}
    for tag, d in (("test", test), ("independent_holdout", hold)):
        pr = model.predict(FW.build(d, B))
        p0, p1 = prev_probs(d)
        y = d.is_watered.values
        ev = {"classification": {"original": clf_metrics(y, p0), "previous": clf_metrics(y, p1),
                                 "current": clf_metrics(y, pr["prob"])}}
        err = np.abs(pr["water_pct"] - d.water_pct.values)
        cov = (d.water_pct.values >= pr["water_pct_low"] - 1e-6) & (d.water_pct.values <= pr["water_pct_high"] + 1e-6)
        inconsistent = ((pr["prob"] >= HOLD) & (pr["water_pct"] < 10)) | ((pr["prob"] < HOLD) & (pr["water_pct"] >= 10))
        ev["water_pct_estimate"] = {"MAE_all": float(err.mean()), "MAE_watered_rows": float(err[y == 1].mean()),
                                    "MAE_clean_rows": float(err[y == 0].mean()),
                                    "interval80_coverage": float(cov.mean()),
                                    "interval80_median_width": float(np.median(pr["water_pct_high"] - pr["water_pct_low"])),
                                    "prob_vs_estimate_disagree_pct": float(inconsistent.mean() * 100)}
        ev["by_amount"] = {"current": by_amount(d, pr["prob"], pr["water_pct"]).reset_index().to_dict("records"),
                           "previous": by_amount(d, p1).reset_index().to_dict("records"),
                           "original": by_amount(d, p0).reset_index().to_dict("records")}
        sub = {}
        for nm, mask in (("cow", d.milk_type == "cow"), ("buffalo", d.milk_type == "buffalo"), ("mixed", d.milk_type == "mixed"),
                         ("spoiling (Poor)", d.quality_true == "Poor"), ("mastitis", d.mastitis == 1)):
            mk = mask.values
            if mk.sum() > 50 and len(set(y[mk])) == 2:
                sub[nm] = {"rows": int(mk.sum()), "accuracy": float(accuracy_score(y[mk], pr["prob"][mk] >= HOLD)),
                           "auc": float(roc_auc_score(y[mk], pr["prob"][mk]))}
        ev["by_group"] = sub
        rep["evaluation"][tag] = ev
        c = ev["classification"]
        print(f"\n[{tag}] accuracy  original {c['original']['accuracy']:.3f} | previous {c['previous']['accuracy']:.3f} | "
              f"current {c['current']['accuracy']:.3f}")
        for k in ("balanced_accuracy", "precision", "recall", "roc_auc", "brier", "ece", "clean_flagged_pct(>=50)",
                  "clean_rejected_pct(>=80)", "watered_flagged_pct(>=50)"):
            print(f"   {k:28s} {c['original'][k]:8.3f} {c['previous'][k]:8.3f} {c['current'][k]:8.3f}")
        print("   water % estimate:", {k: round(v, 3) for k, v in ev["water_pct_estimate"].items()})
        print("   by group:", {k: (round(v["accuracy"], 3), round(v["auc"], 3)) for k, v in sub.items()})
        print(by_amount(d, pr["prob"], pr["water_pct"]).to_string())
        if tag == "independent_holdout":
            plots(d, y, pr, p0, p1, ev, res, best)

    rep["monotonicity_audit"] = audit(model)
    print("\nMonotonicity audit (share of EC sweeps where water confidence ever DROPS as EC falls):", rep["monotonicity_audit"])
    os.makedirs("models", exist_ok=True)
    joblib.dump(model, "models/water_model.joblib")
    json.dump(rep, open(f"{OUT}/metrics.json", "w"), indent=2, default=float)
    print(f"\nSaved models/water_model.joblib and {OUT}/")


def audit(model, n=300):
    rng = np.random.default_rng(5)
    prev = joblib.load("archive/previous_models/model2_previous.joblib")
    v = {"previous": 0, "current_confidence": 0, "current_water_pct": 0}
    for _ in range(n):
        base = {"temperature": rng.uniform(2, 35), "ph": rng.uniform(6.4, 6.9),
                "hours_since_listing": rng.uniform(0, 30), "milk_type": rng.choice(["cow", "buffalo", "mixed"])}
        d = pd.DataFrame([{**base, "ec25": e} for e in np.linspace(6.0, 1.0, 30)])
        p = model.predict(FW.build(d, B))
        pp = prev["model"].predict_proba(F_prev.build_features(d, B, columns=prev["feature_cols"]))[:, 1] * 100
        v["current_confidence"] += bool(np.any(np.diff(p["prob"]) < -0.5))
        v["current_water_pct"] += bool(np.any(np.diff(p["water_pct"]) < -0.5))
        v["previous"] += bool(np.any(np.diff(pp) < -0.5))
    return {k: round(x / n, 3) for k, x in v.items()}


def plots(d, y, pr, p0, p1, ev, res, best):
    col = ["#9AA5B1", "#4C72B0", "#C8553D"]
    c = ev["classification"]
    keys = [("accuracy", "Accuracy (50% cut-off)"), ("roc_auc", "ROC-AUC"), ("clean_flagged_pct(>=50)", "Honest milk flagged (%)"),
            ("watered_flagged_pct(>=50)", "Watered milk caught (%)")]
    fig, ax = plt.subplots(1, 4, figsize=(15, 3.8))
    for a_, (k, t) in zip(ax, keys):
        v = [c["original"][k], c["previous"][k], c["current"][k]]
        bars = a_.bar(["original", "previous", "current"], v, color=col)
        for b_, x in zip(bars, v):
            a_.text(b_.get_x() + b_.get_width() / 2, x, f"{x:.3f}" if x <= 1 else f"{x:.1f}", ha="center", va="bottom", fontsize=8)
        a_.set_title(t, fontsize=9)
    fig.suptitle("Water model on an independent holdout (new farms, never used in training)", fontsize=10)
    fig.tight_layout(); fig.savefig(f"{OUT}/01_comparison.png", dpi=150); plt.close(fig)

    x = np.arange(len(BLABELS))
    fig, ax = plt.subplots(figsize=(9, 4))
    order = ["original", "previous", "current"]
    for i, nm in enumerate(order):
        ax.bar(x + (i - 1) * 0.27, [r["flagged_50"] for r in ev["by_amount"][nm]], 0.27, color=col[i], label=nm)
    ax.axvline(2.5, color="k", ls="--", lw=0.8); ax.text(2.55, 102, "10% = 'watered' line", fontsize=8)
    ax.set_xticks(x); ax.set_xticklabels(BLABELS); ax.set_ylim(0, 110); ax.set_xlabel("Actual water added")
    ax.set_ylabel("% flagged (confidence >= 50%)"); ax.set_title("How much water is detected"); ax.legend(fontsize=8)
    fig.tight_layout(); fig.savefig(f"{OUT}/02_detection_by_amount.png", dpi=150); plt.close(fig)

    plt.figure(figsize=(5, 5))
    for nm, p, cc in (("original", p0, col[0]), ("previous", p1, col[1]), ("current", pr["prob"], col[2])):
        fp, mp = calibration_curve(y, p / 100, n_bins=10, strategy="quantile")
        plt.plot(mp * 100, fp * 100, "o-", color=cc, label=nm)
    plt.plot([0, 100], [0, 100], "k--", lw=0.8, label="perfectly honest")
    plt.xlabel("Predicted water confidence (%)"); plt.ylabel("Actually watered (%)"); plt.title("Does 80% mean 80%?")
    plt.legend(fontsize=8); plt.tight_layout(); plt.savefig(f"{OUT}/03_calibration.png", dpi=150); plt.close()

    fig, ax = plt.subplots(figsize=(5.5, 5))
    ax.scatter(d.water_pct, pr["water_pct"], s=4, alpha=0.2, color="#C8553D")
    ax.plot([0, 90], [0, 90], "k--", lw=1); ax.set_xlabel("Actual water added (%)"); ax.set_ylabel("Estimated water (%)")
    ax.set_title(f"Water % estimate (MAE {ev['water_pct_estimate']['MAE_all']:.1f} points)")
    fig.tight_layout(); fig.savefig(f"{OUT}/04_water_pct_estimate.png", dpi=150); plt.close(fig)

    cm = confusion_matrix(y, (pr["prob"] >= HOLD).astype(int), labels=[0, 1])
    fig, ax = plt.subplots(figsize=(5, 5))
    ConfusionMatrixDisplay(cm, display_labels=["Not watered (<10%)", "Watered (10%+)"]).plot(ax=ax, cmap="Blues", colorbar=False)
    ax.set_title("Confusion matrix (50% cut-off)"); fig.tight_layout(); fig.savefig(f"{OUT}/05_confusion_matrix.png", dpi=150); plt.close(fig)

    names = list(res)
    fig, ax = plt.subplots(figsize=(8, 3.8))
    v = [res[n]["cv_brier"] for n in names]
    ax.barh(names, v, xerr=[res[n]["cv_sd"] for n in names],
            color=["#C8553D" if n == best else ("#4C72B0" if res[n]["mono"] else "#9AA5B1") for n in names])
    ax.set_xlim(min(v) * 0.9, max(v) * 1.05); ax.set_xlabel("Grouped CV Brier score (lower better)")
    ax.set_title("Algorithm comparison (red = chosen; grey = unconstrained reference)")
    fig.tight_layout(); fig.savefig(f"{OUT}/06_algorithm_comparison.png", dpi=150); plt.close(fig)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/water_dataset.csv")
    ap.add_argument("--holdout", default="data/water_holdout.csv")
    ap.add_argument("--n-iter", type=int, default=6)
    ap.add_argument("--cv", type=int, default=4)
    main(ap.parse_args())
