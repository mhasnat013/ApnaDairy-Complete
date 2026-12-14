"""
grading.py  (Model 1 rules)
--------------------------------
Single source of truth for: freshness score, quality grade, safety flags, reading-plausibility
checks and the Model 1 decision. Used by generate_dataset_m1_v3.py (labels) and predict.py (live),
so labels and live grading can never disagree.

What changed in v3 (all driven by the real AD-IOT-25 readings – see PROGRESS.md):
  * freshness_score: the WHOLE normal fresh range scores 100 (v1/v2 gave 100 only at the middle of
    the range, so normal fresh milk at pH 6.60 scored 67 "Acceptable").
  * reading_checks(): new plausibility checks that stop the system from confidently grading a
    reading that doesn't look like milk / is within probe error of a limit:
        PH_NEAR_SOUR_LIMIT  -> HOLD   (within probe tolerance of the sour limit: confirm by a test)
        PH_ABOVE_NORMAL     -> RETEST (pH above normal fresh milk but below the neutraliser limit)
        EC_TOO_LOW_FOR_MILK -> HOLD   (probe not immersed, or very heavy dilution; Model 2 decides water)
  * decide_v3(): decision uses shelf life AT THE STORAGE TEMPERATURE, has a minimum-hours rule
    for ACCEPT and for ACCEPT_PROCESS_SOON, and can never ACCEPT when any flag/check is raised.

freshness_score_v2() is the previous formula, kept unchanged ONLY because Model 2's (water) features
use it; Model 2 is not part of this round of changes.
"""

import json

MILK_TYPES = ["cow", "buffalo", "mixed"]


def load_baselines(path="milk_baselines.json"):
    with open(path) as f:
        return json.load(f)


# ---------------------------------------------------------------- freshness (v3)
def _ph_component(ph: float, b: dict) -> float:
    """100 anywhere at or above the fresh minimum, falling linearly to 0 at the sour limit.
    Too-HIGH pH is handled by the neutraliser flag / PH_ABOVE_NORMAL check, not here."""
    if ph >= b["ph_fresh_min"]:
        return 100.0
    return 100 * (ph - b["ph_sour_limit"]) / (b["ph_fresh_min"] - b["ph_sour_limit"])


def _ec_component(ec25: float, b: dict) -> float:
    """100 anywhere at or below the fresh maximum, falling to 0 at the mastitis limit. Low EC is a
    water question (Model 2) and is NOT penalised here, so water is never counted twice."""
    if ec25 <= b["ec25_fresh_max"]:
        return 100.0
    return 100 * (1 - (ec25 - b["ec25_fresh_max"]) / (b["ec25_mastitis_limit"] - b["ec25_fresh_max"]))


def freshness_score(ph: float, ec25: float, milk_type: str, baselines: dict) -> float:
    """1-100, 'weakest link' of pH and EC."""
    b = baselines[milk_type]
    return max(1.0, min(100.0, min(_ph_component(ph, b), _ec_component(ec25, b))))


def freshness_score_v2(ph: float, ec25: float, milk_type: str, baselines: dict) -> float:
    """OLD formula (100 only at the middle of the range). Kept for Model 2's features only."""
    b = baselines[milk_type]
    mid = (b["ph_fresh_min"] + b["ph_fresh_max"]) / 2
    p = 100 * (ph - b["ph_sour_limit"]) / (mid - b["ph_sour_limit"])
    emid = (b["ec25_fresh_min"] + b["ec25_fresh_max"]) / 2
    e = 100.0 if ec25 <= emid else 100 * (1 - (ec25 - emid) / (b["ec25_mastitis_limit"] - emid))
    return max(1.0, min(100.0, min(p, e)))


def quality_from_score(score: float, thresholds: dict) -> str:
    if score >= thresholds["accept_min_freshness"]:
        return "Good"
    if score >= thresholds["caution_min_freshness"]:
        return "Acceptable"
    return "Poor"


# ---------------------------------------------------------------- safety flags (=> REJECT)
def safety_flags(ph: float, ec25: float, temperature: float, hours_since_listing,
                 milk_type: str, baselines: dict) -> list:
    """(code, reason) tuples. ANY flag => REJECT. hours_since_listing may be None (unknown)."""
    b = baselines[milk_type]
    safety = baselines["safety_rules"]
    flags = []
    if ph < b["ph_sour_limit"]:
        flags.append(("SOUR", f"pH {ph:.2f} is below the safe limit ({b['ph_sour_limit']}) for {milk_type} milk - it is souring."))
    if ph > b["ph_neutralizer_limit"]:
        flags.append(("NEUTRALIZER_SUSPECTED", f"pH {ph:.2f} is far above normal for {milk_type} milk - possible neutralizer (e.g. baking soda) added to mask souring."))
    if ec25 > b["ec25_mastitis_limit"]:
        flags.append(("MASTITIS_SUSPECTED", f"EC25 {ec25:.2f} mS/cm is far above the normal range for {milk_type} milk - possible mastitis/infection."))
    if hours_since_listing is not None and temperature > safety["heat_stress_temp_c"] \
            and hours_since_listing > safety["heat_stress_hours"]:
        flags.append(("HEAT_STRESS", f"Stored above {safety['heat_stress_temp_c']}C for {hours_since_listing:.1f}h - heat-stressed."))
    return flags


# ---------------------------------------------------------------- plausibility checks (v3)
def reading_checks(ph: float, ec25: float, milk_type: str, baselines: dict) -> list:
    """(code, action, reason) for readings that should not be graded with confidence.
    action is 'HOLD' or 'RETEST'. Only called when no safety flag already rejects the milk."""
    b = baselines[milk_type]
    cfg = baselines["shelf_life_model"]
    out = []
    tol = cfg["ph_probe_tolerance"]
    if b["ph_sour_limit"] <= ph < b["ph_sour_limit"] + tol:
        out.append(("PH_NEAR_SOUR_LIMIT", "HOLD",
                    f"pH {ph:.2f} is within probe error (±{tol}) of the sour limit {b['ph_sour_limit']} - confirm with an "
                    f"alcohol / clot-on-boiling test before accepting."))
    if b["ph_fresh_max"] + cfg["ph_abnormal_high_margin"] < ph <= b["ph_neutralizer_limit"]:
        out.append(("PH_ABOVE_NORMAL", "RETEST",
                    f"pH {ph:.2f} is higher than normal {milk_type} milk (max {b['ph_fresh_max']}). Rinse and re-calibrate the "
                    f"pH probe and retest; if it stays high, test for neutralizer."))
    if ec25 < cfg["ec25_min_plausible_milk"]:
        out.append(("EC_TOO_LOW_FOR_MILK", "HOLD",
                    f"EC25 {ec25:.2f} mS/cm is far below any normal milk (> {cfg['ec25_min_plausible_milk']}). Check the probe is "
                    f"fully immersed; if it is, the milk may be heavily watered."))
    return out


def _ec_outside(ec25: float, b: dict) -> float:
    return max(0.0, b["ec25_fresh_min"] - ec25, ec25 - b["ec25_fresh_max"])


def check_milk_type(ph: float, ec25: float, claimed_type: str, baselines: dict):
    """Warns if EC fits another milk type's normal range but clearly not the selected one."""
    b_claimed = baselines[claimed_type]
    if not (b_claimed["ph_fresh_min"] - 0.05 <= ph <= b_claimed["ph_fresh_max"] + 0.15):
        return None
    if _ec_outside(ec25, b_claimed) < 0.3:
        return None
    candidates = [t for t in MILK_TYPES if t != claimed_type and _ec_outside(ec25, baselines[t]) == 0]
    if not candidates:
        return None
    best = min(candidates, key=lambda t: abs(ec25 - (baselines[t]["ec25_fresh_min"] + baselines[t]["ec25_fresh_max"]) / 2))
    return (f"EC25 {ec25:.2f} is outside the normal range for '{claimed_type}' milk but normal for '{best}' milk - "
            f"check the milk type selected on the frontend.")


def within_fresh_range(ph: float, ec25: float, milk_type: str, baselines: dict) -> bool:
    """Inside the normal fresh pH and EC range, allowing for probe error. Full ACCEPT requires this:
    milk that has already drifted out of the fresh range is at most 'process soon'."""
    b, cfg = baselines[milk_type], baselines["shelf_life_model"]
    return (ph >= b["ph_fresh_min"] - cfg["ph_probe_tolerance"]
            and ec25 <= b["ec25_fresh_max"] * (1 + cfg["ec25_fresh_tolerance_pct"] / 100))


# ---------------------------------------------------------------- decisions
def decide_v3(quality: str, freshness: float, shelf_life_storage_h: float, spoilage_risk: float,
              flags: list, checks: list, cfg: dict, thresholds: dict, in_fresh_range: bool = True) -> tuple:
    """(decision, message). Order matters: safety > retest > hold > grade/forecast."""
    if flags:
        return "REJECT", "; ".join(r for _, r in flags)
    retest = [r for _, a, r in checks if a == "RETEST"]
    if retest:
        return "RETEST", " ".join(retest)
    hold = [r for _, a, r in checks if a == "HOLD"]
    if hold:
        return "HOLD", " ".join(hold)
    if quality == "Poor":
        return "REJECT", f"Freshness score {freshness:.0f}/100 is too low (pH/EC show spoilage has started)."
    if shelf_life_storage_h < cfg["min_process_hours"]:
        return "REJECT", (f"Expected to spoil within {cfg['min_process_hours']} h at the storage temperature "
                          f"(forecast {shelf_life_storage_h:.1f} h).")
    if quality == "Good" and in_fresh_range and spoilage_risk < thresholds["accept_max_risk"] \
            and shelf_life_storage_h >= cfg["min_accept_hours"]:
        return "ACCEPT", f"Fresh, about {shelf_life_storage_h:.0f} h of shelf life at the storage temperature."
    if quality == "Good" and not in_fresh_range:
        return "ACCEPT_PROCESS_SOON", (f"Usable but already slightly outside the normal fresh range (freshness "
                                       f"{freshness:.0f}/100); process within {shelf_life_storage_h:.0f} h at the storage temperature.")
    if quality == "Good":
        return "ACCEPT_PROCESS_SOON", (f"Fresh now but only about {shelf_life_storage_h:.0f} h at the storage temperature "
                                       f"({spoilage_risk:.0f}% chance of spoiling within 12 h) - chill or process soon.")
    return "ACCEPT_PROCESS_SOON", (f"Freshness is declining ({freshness:.0f}/100); process or chill within "
                                   f"{shelf_life_storage_h:.1f} h.")


def decide(quality, freshness, shelf_life_hours, spoilage_risk, flags, thresholds):
    """v1/v2 decision, kept for anything that still imports it."""
    if flags:
        return "REJECT", "; ".join(r for _, r in flags)
    if quality == "Good" and spoilage_risk < thresholds["accept_max_risk"]:
        return "ACCEPT", "Within normal fresh range and low spoilage risk."
    if quality in ("Good", "Acceptable") and shelf_life_hours > 0:
        return "ACCEPT_PROCESS_SOON", f"Process or chill within {shelf_life_hours:.1f}h."
    return "REJECT", "Freshness score too low."
