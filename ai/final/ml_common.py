"""
ml_common.py - shared helpers for the v2 training scripts:
candidate algorithms + hyperparameter search spaces, grouped splitting, metrics.
"""

import numpy as np
from catboost import CatBoostClassifier, CatBoostRegressor
from lightgbm import LGBMClassifier, LGBMRegressor
from scipy.stats import loguniform, randint, uniform
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.model_selection import GroupShuffleSplit
from xgboost import XGBClassifier, XGBRegressor

SEED = 42
N_JOBS = 2


def group_split(df, group_col, test_size=0.2, seed=SEED):
    """Hold out whole groups (batches or farms). No group is ever in both sides."""
    tr, te = next(GroupShuffleSplit(1, test_size=test_size, random_state=seed).split(df, groups=df[group_col]))
    a, b = df.iloc[tr].reset_index(drop=True), df.iloc[te].reset_index(drop=True)
    assert set(a[group_col]).isdisjoint(set(b[group_col]))
    return a, b


def candidates(task):
    """{name: (estimator, param_distributions)} for task in {'reg','clf'}."""
    reg = task == "reg"
    rf = (RandomForestRegressor if reg else RandomForestClassifier)(random_state=SEED, n_jobs=N_JOBS)
    xgb = (XGBRegressor if reg else XGBClassifier)(random_state=SEED, n_jobs=N_JOBS, verbosity=0, tree_method="hist")
    lgb = (LGBMRegressor if reg else LGBMClassifier)(random_state=SEED, n_jobs=N_JOBS, verbose=-1,
                                                      subsample_freq=1)
    cat = (CatBoostRegressor if reg else CatBoostClassifier)(random_seed=SEED, thread_count=N_JOBS, verbose=0,
                                                              allow_writing_files=False)
    return {
        "RandomForest": (rf, {
            "n_estimators": randint(120, 300), "max_depth": [8, 12, 16],
            "min_samples_leaf": randint(2, 12), "max_features": uniform(0.4, 0.5)}),
        "XGBoost": (xgb, {
            "n_estimators": randint(200, 800), "max_depth": randint(3, 9),
            "learning_rate": loguniform(0.02, 0.15), "subsample": uniform(0.6, 0.4),
            "colsample_bytree": uniform(0.5, 0.5), "min_child_weight": randint(1, 20),
            "reg_lambda": loguniform(0.5, 10)}),
        "LightGBM": (lgb, {
            "n_estimators": randint(200, 800), "num_leaves": randint(15, 96),
            "learning_rate": loguniform(0.02, 0.15), "min_child_samples": randint(10, 60),
            "subsample": uniform(0.6, 0.4), "colsample_bytree": uniform(0.5, 0.5),
            "reg_lambda": loguniform(0.5, 10)}),
        "CatBoost": (cat, {
            "iterations": randint(300, 800), "depth": randint(4, 9),
            "learning_rate": loguniform(0.03, 0.2), "l2_leaf_reg": loguniform(1, 10)}),
    }


def regression_metrics(y, p):
    from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
    y, p = np.asarray(y, float), np.asarray(p, float)
    live = y > 0
    mid = (y > 0) & (y < 280)
    out = {
        "MAE": mean_absolute_error(y, p),
        "RMSE": float(np.sqrt(mean_squared_error(y, p))),
        "R2": r2_score(y, p),
        "MAE_log1p": mean_absolute_error(np.log1p(y), np.log1p(p)),
        "MAE_live_rows": mean_absolute_error(y[live], p[live]) if live.any() else np.nan,
        "R2_live_rows": r2_score(y[live], p[live]) if live.sum() > 2 else np.nan,
        "MedianRelErr_0<y<280": float(np.median(np.abs(y[mid] - p[mid]) / y[mid])) if mid.any() else np.nan,
    }
    for lo, hi in [(0, 12), (12, 48), (48, 1e9)]:
        s = (y >= lo) & (y < hi) if lo else (y >= lo) & (y < hi)
        out[f"MAE_y_{lo}-{int(hi) if hi < 1e8 else 'inf'}h"] = mean_absolute_error(y[s], p[s]) if s.any() else np.nan
    return out
