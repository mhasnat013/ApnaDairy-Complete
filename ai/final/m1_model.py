"""
m1_model.py - the Model 1 prediction object (kept in its own module so the saved
models/shelf_life_model.joblib can be loaded by predict.py / the backend).
"""
import numpy as np
from scipy.stats import norm
from sklearn.ensemble import RandomForestRegressor

import features_m1 as FM

CAP = 336.0               # 14 days
REF_T = 4.0               # reference storage temperature of the target


def fill_for_rf(X):
    return X.fillna(-1)


class RFWithNaN(RandomForestRegressor):
    """RandomForest that accepts NaN (fills with -1). Reference model only (cannot be monotone)."""
    def fit(self, X, y, **kw):
        return super().fit(fill_for_rf(X), y, **kw)

    def predict(self, X):
        return super().predict(fill_for_rf(X))



class Model1V3:
    """Everything needed at prediction time, in one picklable object."""
    def __init__(self, point, q10, q90, qhat, risk_cal, cols, ranges, info):
        self.point, self.q10, self.q90, self.qhat = point, q10, q90, qhat
        self.risk_cal, self.cols, self.input_ranges, self.info = risk_cal, cols, ranges, info

    def predict_ref(self, X):
        """(median, low, high) shelf life at 4 C in hours."""
        mu = self.point.predict(X[self.cols])
        lo = self.q10.predict(X[self.cols]) - self.qhat
        hi = self.q90.predict(X[self.cols]) + self.qhat
        lo, hi = np.minimum(lo, mu), np.maximum(hi, mu)
        f = lambda v: np.clip(np.expm1(v), 0, CAP)
        return f(mu), f(lo), f(hi), mu, lo, hi

    def predict(self, X, storage_temp):
        """dict of arrays: shelf life at storage temperature (+ interval), at 4 C, and 12 h risk %."""
        ref, rlo, rhi, mu, lo, hi = self.predict_ref(X)
        g = FM.growth_factor(storage_temp, REF_T)
        sigma = np.maximum((hi - lo) / (2 * 1.2816), 0.05)
        thr = np.log1p(12.0 / g)
        p_raw = norm.cdf((thr - mu) / sigma)
        p = self.risk_cal.predict(p_raw) if self.risk_cal is not None else p_raw
        return {"shelf_storage": np.clip(ref * g, 0, CAP), "shelf_storage_lo": np.clip(rlo * g, 0, CAP),
                "shelf_storage_hi": np.clip(rhi * g, 0, CAP), "shelf_ref4c": ref, "risk_pct": 100 * p}


