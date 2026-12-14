"""
test_shelf_life.py - edge-case and consistency tests for Model 1.

    python test_shelf_life.py

Part A: named scenarios (including every failure seen on the real AD-IOT-25 readings).
Part B: invariants checked on 3 000 random readings (no contradictions are possible).
Part C: monotonicity (lower pH / warmer storage can never give a longer shelf life).
Part D: your real Supabase rows - must run without crashing; decisions are printed for review.
Exit code 1 if anything fails.
"""
import sys
from datetime import datetime, timedelta

import numpy as np

import predict
from analyze_milk import analyze_milk
from predict import predict_from_reading as P

L = datetime(2026, 10, 7, 6, 0, 0)
T = lambda h: L + timedelta(hours=h)


def tds_for(ec25, temp_c, k=0.64):
    return round(ec25 * (1 + 0.02 * (temp_c - 25)) * k * 1000, 1)


def R(ph, ec25, temp):
    return {"PH": str(ph), "TDS": str(tds_for(ec25, temp)), "TEMP": str(temp)}


passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    passed += bool(cond)
    failed += not cond
    print(f"  {'PASS' if cond else 'FAIL'}  {name}" + ("" if cond else f"   -> {detail}"))


def expect(name, r, allowed, extra=None, extra_desc=""):
    ok = r["decision"] in allowed and (extra is None or extra(r))
    check(name, ok, f"got {r['decision']} (allowed {sorted(allowed)}); shelf={r.get('remaining_shelf_life_hours')} "
                    f"fresh={r.get('freshness_score')} flags={r.get('flags')} checks={r.get('checks')} {extra_desc}")


print("A. Scenarios")
expect("Fresh cow, fridge", P(R(6.72, 4.85, 4), "cow", L, T(1)), {"ACCEPT"}, lambda r: r["remaining_shelf_life_hours"] > 48)
expect("Fresh buffalo, fridge", P(R(6.80, 4.20, 4), "buffalo", L, T(1)), {"ACCEPT"})
expect("Fresh mixed, fridge", P(R(6.75, 4.50, 4), "mixed", L, T(1)), {"ACCEPT"})
expect("Fresh cow at LOW end of normal pH (6.60) = Good, 100", P(R(6.60, 4.8, 4), "cow", L, T(1)), {"ACCEPT"},
       lambda r: r["freshness_score"] == 100 and r["quality"] == "Good")
r_shop = P(R(6.68, 4.8, 22.3), "cow", L, T(1), storage_temp_c=4)
expect("Fresh cow sampled warm (22 C) at the shop, stored at 4 C -> long shelf life", r_shop, {"ACCEPT"},
       lambda r: r["remaining_shelf_life_hours"] > 3 * r["shelf_life_at_sample_temp_hours"] > 0)
expect("Same milk left at 30 C -> process soon", P(R(6.70, 4.9, 30), "cow", L, T(1)), {"ACCEPT_PROCESS_SOON"},
       lambda r: r["remaining_shelf_life_hours"] < 24)
expect("pH within probe error of sour limit (6.43) -> HOLD", P(R(6.43, 5.0, 8), "cow", L, T(6)), {"HOLD"},
       lambda r: "PH_NEAR_SOUR_LIMIT" in r["checks"])
expect("Sour cow (6.30) -> REJECT, 0 h", P(R(6.30, 5.6, 24), "cow", L, T(6)), {"REJECT"},
       lambda r: r["remaining_shelf_life_hours"] == 0 and "SOUR" in r["flags"])
expect("Declining cow (6.50) -> process soon, never ACCEPT", P(R(6.50, 5.3, 6), "cow", L, T(10)), {"ACCEPT_PROCESS_SOON"},
       lambda r: r["quality"] == "Acceptable")
expect("Abnormally high pH 7.05 (real AD-IOT-25 rows) -> RETEST", P(R(7.05, 3.9, 30.94), "cow", L, T(1)), {"RETEST"},
       lambda r: "PH_ABOVE_NORMAL" in r["checks"])
expect("Neutralizer pH 7.30 -> REJECT", P(R(7.30, 6.2, 20), "cow", L, T(6)), {"REJECT"},
       lambda r: "NEUTRALIZER_SUSPECTED" in r["flags"])
r_low = P({"PH": "6.58", "TDS": "832.7", "TEMP": "22.28"}, "cow", L, T(1))
expect("EC 1.38 (real row 1: not milk-like) -> Model 1 HOLD", r_low, {"HOLD"}, lambda r: "EC_TOO_LOW_FOR_MILK" in r["checks"])
a_low = analyze_milk({"PH": "6.58", "TDS": "832.7", "TEMP": "22.28"}, "cow", L, T(1))
check("EC 1.38 -> final decision is never ACCEPT", a_low["final_decision"] in {"HOLD", "REJECT", "RETEST"},
      a_low["final_decision"])
expect("Mastitis (EC 7.8) -> REJECT", P(R(6.72, 7.8, 10), "cow", L, T(1)), {"REJECT"})
expect("Heat stress (33 C for 5 h) -> REJECT", P(R(6.62, 5.0, 33), "cow", L, T(5)), {"REJECT"})
rd = R(6.70, 4.8, 22.3)
expect("Duplicate of previous reading -> RETEST", P(rd, "cow", L, T(1), previous_reading=dict(rd)), {"RETEST"},
       lambda r: "DUPLICATE_READING" in r["flags"])
expect("Reading taken 2 h before analysis -> RETEST", P(rd, "cow", L, T(3), reading_time=T(1)), {"RETEST"},
       lambda r: "STALE_READING" in r["flags"])
expect("Listing time unknown -> still works", P(R(6.72, 4.85, 4), "cow", None, T(1)), {"ACCEPT"},
       lambda r: r["hours_since_listing"] is None and any("Listing time unknown" in w for w in r["warnings"]))
r_unk = P(R(6.66, 4.4, 4), "unknown", L, T(1))
expect("Unknown milk type -> most cautious type, no crash", r_unk, {"ACCEPT", "ACCEPT_PROCESS_SOON", "HOLD"},
       lambda r: r["milk_type"] in ("cow", "buffalo", "mixed") and any("Milk type not given" in w for w in r["warnings"]))
expect("Unrecognised milk type text -> no crash", P(R(6.72, 4.6, 4), "Goat", L, T(1)), {"ACCEPT", "ACCEPT_PROCESS_SOON", "HOLD"})
for bad in ({"PH": "abc", "TDS": "2400", "TEMP": "4"}, {"PH": "", "TDS": "2400", "TEMP": "4"},
            {"PH": None, "TDS": "2400", "TEMP": "4"}, {"PH": "6.7", "TDS": "nan", "TEMP": "4"}, {"PH": "6.7", "TEMP": "4"}):
    expect(f"Bad input {bad} -> RETEST, no crash", P(bad, "cow", L, T(1)), {"RETEST"})
expect("pH 14 -> RETEST", P({"PH": "14", "TDS": "3000", "TEMP": "25"}, "cow", L, T(1)), {"RETEST"})
expect("TDS 0 (probe in air) -> RETEST", P({"PH": "6.7", "TDS": "0", "TEMP": "25"}, "cow", L, T(1)), {"RETEST"})
expect("Test before listing -> RETEST", P(R(6.7, 4.8, 4), "cow", L, T(-1)), {"RETEST"})
predict.DEVICE_CAL["TEST-DEV"] = {"ph_offset": 0.20, "ec25_gain": 1.0}
expect("Probe reads 0.2 low, NO calibration -> not graded as fresh", P(R(6.45, 4.8, 4), "cow", L, T(1)), {"HOLD", "REJECT"})
expect("Same reading WITH device calibration -> ACCEPT", P(R(6.45, 4.8, 4), "cow", L, T(1), device_serial="TEST-DEV"),
       {"ACCEPT"}, lambda r: r["ph"] == 6.65 and r["calibration_applied"] == "device TEST-DEV")
del predict.DEVICE_CAL["TEST-DEV"]

print("\nB. Invariants on 3 000 random readings")
rng = np.random.default_rng(11)
viol = {k: 0 for k in ["poor=>0h & no accept", "accept=>clean", "low<=shelf<=high", "chilled>=storage when warmer",
                       "risk in 0..100", "never crashes"]}
for _ in range(3000):
    mt = rng.choice(["cow", "buffalo", "mixed", "unknown"])
    temp = float(rng.uniform(-1, 45))
    rd = {"PH": f"{rng.uniform(5.8, 7.4):.2f}", "TDS": f"{rng.uniform(400, 6000):.1f}", "TEMP": f"{temp:.2f}"}
    try:
        r = P(rd, mt, L if rng.random() > 0.1 else None, T(float(rng.uniform(0, 72))),
              storage_temp_c=None if rng.random() < 0.5 else float(rng.uniform(2, 35)))
    except Exception:
        viol["never crashes"] += 1
        continue
    if r["status"] != "OK":
        continue
    if r["quality"] == "Poor" and (r["remaining_shelf_life_hours"] != 0 or r["decision"].startswith("ACCEPT")):
        viol["poor=>0h & no accept"] += 1
    if r["decision"] == "ACCEPT" and (r["flags"] or r["checks"] or r["remaining_shelf_life_hours"] < 12
                                      or r["spoilage_risk_12h"] >= 50 or r["quality"] != "Good"):
        viol["accept=>clean"] += 1
    if not (r["remaining_shelf_life_hours_low"] <= r["remaining_shelf_life_hours"] <= r["remaining_shelf_life_hours_high"]):
        viol["low<=shelf<=high"] += 1
    if r["storage_temp_c"] >= 4 and r["shelf_life_if_chilled_hours"] + 0.05 < r["remaining_shelf_life_hours"]:
        viol["chilled>=storage when warmer"] += 1
    if not (0 <= r["spoilage_risk_12h"] <= 100):
        viol["risk in 0..100"] += 1
for k, v in viol.items():
    check(f"{k}: {v} violations", v == 0, f"{v}")

print("\nC. Monotonicity")
for mt in ("cow", "buffalo", "mixed"):
    for temp in (4, 15, 25):
        s = [P(R(round(p, 3), 4.6, temp), mt, L, T(3))["shelf_life_if_chilled_hours"] for p in np.linspace(6.8, 6.41, 14)]
        check(f"{mt} @ {temp} C: shelf life never rises as pH falls", all(np.diff(s) <= 0.05), str(np.round(s, 1)))
r0 = [P(R(6.70, 4.8, 10), "cow", L, T(2), storage_temp_c=st)["remaining_shelf_life_hours"] for st in (2, 4, 8, 15, 25, 35)]
check("Warmer storage never gives longer shelf life", all(np.diff(r0) <= 0.05), str(r0))

print("\nD. Your real AD-IOT-25 rows (cow assumed; storage 4 C = chiller)")
rows = [(22.28, 6.58, 832.7), (22.45, 6.43, 2665), (22.32, 6.56, 2227.5), (22.16, 6.52, 2468.6), (22.06, 6.36, 2902.3),
        (30.94, 7.05, 2795.9)]
prev = None
for t, ph, tds in rows + [(30.94, 7.05, 2795.9)]:
    rd = {"PH": str(ph), "TDS": str(tds), "TEMP": str(t)}
    a = analyze_milk(rd, "cow", None, T(1), storage_temp_c=4.0, device_serial="AD-IOT-25", previous_reading=prev)
    m = a["model1"]
    print(f"  pH {ph:<5} TDS {tds:<7} {t:>5}C | fresh {m['freshness_score']!s:>5} {m['quality']!s:10} "
          f"shelf@4C {m['remaining_shelf_life_hours']!s:>6}h  M1 {m['decision']:20s} final {a['final_decision']:9s} "
          f"{(m['flags'] + m['checks'])}")
    prev = rd
check("Real rows ran without crashing", True)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
