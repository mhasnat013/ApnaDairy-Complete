"""
m2_model.py - the water-model prediction object (own module so models/water_model.joblib can be
loaded by water_model.py / the backend).
"""
import numpy as np
from sklearn.ensemble import RandomForestClassifier

MAX_PCT = 90.0


class RFClassifierWithNaN(RandomForestClassifier):
    """Reference model only (cannot be monotone). Fills NaN with -1."""
    def fit(self, X, y, **kw):
        return super().fit(X.fillna(-1), y, **kw)

    def predict_proba(self, X):
        return super().predict_proba(X.fillna(-1))


class WaterModel:
    """P(water >= 10 %) (calibrated) + estimated water % with an 80 % range."""
    def __init__(self, clf, calibrator, q10, q50, q90, qhat, cols, ranges, info, scale=100.0):
        # quantile models are trained on the water FRACTION (0-0.9); scale converts to %.
        # (CatBoost's quantile loss takes bounded steps, so a 0-90 % target saturated at ~21 %.)
        self.scale = scale
        self.clf, self.calibrator = clf, calibrator
        self.q10, self.q50, self.q90, self.qhat = q10, q50, q90, qhat
        self.cols, self.input_ranges, self.info = cols, ranges, info

    def predict(self, X):
        X = X[self.cols]
        raw = self.clf.predict_proba(X)[:, 1]
        prob = self.calibrator.predict(raw) if self.calibrator is not None else raw
        k = self.scale
        est = np.clip(k * self.q50.predict(X), 0, MAX_PCT)
        lo = np.clip(k * (self.q10.predict(X) - self.qhat), 0, MAX_PCT)
        hi = np.clip(k * (self.q90.predict(X) + self.qhat), 0, MAX_PCT)
        lo, hi = np.minimum(lo, est), np.maximum(hi, est)
        return {"prob": 100 * prob, "water_pct": est, "water_pct_low": lo, "water_pct_high": hi}
