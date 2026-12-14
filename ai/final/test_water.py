"""
test_water.py - edge-case and consistency tests for Model 2 (water) and the final decision.

    python test_water.py

A: named scenarios (clean milk of each type, increasing water, extreme dilution, unknown or wrong
   milk type, spoiled + watered, the real AD-IOT-25 rows). B: monotonicity (less EC can never mean
   less water). C: invariants on 3 000 random readings. D: real rows printed for review.
Exit code 1 if anything fails.
"""
import sys
from datetime import datetime, timedelta

import numpy as np

from analyze_milk import analyze_milk
from water_model import predict_water

L = datetime(2026, 10, 7, 6, 0, 0)
T = lambda h: L + timedelta(hours=h)
passed = failed = 0


def tds_for(ec25, temp_c):
    return round(ec25 * (1 + 0.02 * (temp_c - 25)) * 640, 1)


def A(ph, ec25, temp, mt, hours=1.0, **kw):
    return analyze_milk({"PH": str(ph), "TDS": str(tds_for(ec25, temp)), "TEMP": str(temp)}, mt, L, T(hours),
                        storage_temp_c=4, **kw)


def mix(ec_milk, w, ec_water=0.5):
    return round((1 - w) * ec_milk + w * ec_water, 3)


def check(name, cond, detail=""):
    global passed, failed
    passed += bool(cond)
    failed += not cond
    print(f"  {'PASS' if cond else 'FAIL'}  {name}" + ("" if cond else f"   -> {detail}"))


def expect(name, r, final=None, water=None, extra=None):
    m2 = r["model2"] or {}
    ok = (final is None or r["final_decision"] in final) and (water is None or m2.get("water_decision") in water) \
        and (extra is None or extra(r))
    check(name, ok, f"final={r['final_decision']} water={m2.get('water_decision')} conf={m2.get('water_confidence')} "
                    f"est={m2.get('estimated_water_pct')} reason={r['final_reason'][:120]}")


print("A. Scenarios")
expect("Fresh cow, no water", A(6.72, 4.85, 4, "cow"), {"ACCEPT"}, {"OK"})
expect("Fresh buffalo, no water", A(6.80, 4.20, 4, "buffalo"), {"ACCEPT"}, {"OK"})
expect("Fresh mixed, no water", A(6.75, 4.50, 4, "mixed"), {"ACCEPT"}, {"OK"})
expect("Cow at the LOW end of natural EC (4.25) is not rejected", A(6.72, 4.25, 4, "cow"),
       {"ACCEPT", "HOLD"}, {"OK", "HOLD"})
expect("Cow + 5% water (below detection limit) is not rejected", A(6.72, mix(4.85, 0.05), 4, "cow"),
       {"ACCEPT", "HOLD"}, {"OK", "HOLD"})
expect("Cow + 20% water -> flagged", A(6.74, mix(4.85, 0.20), 4, "cow"), {"HOLD", "REJECT"}, {"HOLD", "REJECT"})
expect("Cow + 30% water -> REJECT, estimate 15-45%", A(6.75, mix(4.85, 0.30), 4, "cow"), {"REJECT"}, {"REJECT"},
       lambda r: 15 <= r["model2"]["estimated_water_pct"] <= 45)
expect("Cow + 40% water -> REJECT", A(6.76, mix(4.85, 0.40), 4, "cow"), {"REJECT"}, {"REJECT"})
expect("Buffalo + 30% water -> REJECT", A(6.84, mix(4.20, 0.30), 4, "buffalo"), {"REJECT"}, {"REJECT"})
expect("Buffalo + 40% water -> REJECT", A(6.85, mix(4.20, 0.40), 4, "buffalo"), {"REJECT"}, {"REJECT"})
expect("Mixed + 35% water -> REJECT", A(6.80, mix(4.50, 0.35), 4, "mixed"), {"REJECT"}, {"REJECT"})
expect("Extreme 70% water -> REJECT, estimate > 40%", A(6.85, mix(4.85, 0.70, 0.3), 10, "cow"), {"REJECT"}, {"REJECT"},
       lambda r: r["model2"]["estimated_water_pct"] > 40)
r_real = analyze_milk({"PH": "6.58", "TDS": "832.7", "TEMP": "22.28"}, "cow", L, T(1), storage_temp_c=4)
expect("Real row EC 1.38 -> REJECT (and says retest if probe was not immersed)", r_real, {"REJECT"}, {"REJECT"},
       lambda r: "probe" in r["final_reason"])
expect("Sour AND watered -> REJECT, water still reported", A(6.25, mix(5.6, 0.3), 24, "cow", 8), {"REJECT"},
       None, lambda r: r["model2"]["water_confidence"] >= 50)
expect("Unknown milk type, EC 3.9 (normal buffalo, watered cow) -> HOLD", A(6.78, 3.9, 4, "unknown"), {"HOLD"}, {"HOLD"},
       lambda r: "milk type" in r["final_reason"].lower())
expect("Unknown milk type, EC 2.4 (watered for every type) -> REJECT", A(6.85, 2.4, 4, "unknown"), {"REJECT"}, {"REJECT"})
expect("Unknown milk type, EC 4.6 (clean for every type) -> not flagged", A(6.78, 4.6, 4, "unknown"), None, {"OK"})
expect("Buffalo milk selected as cow -> flagged, reason mentions milk type", A(6.80, 3.9, 4, "cow"), {"HOLD", "REJECT"},
       {"HOLD", "REJECT"}, lambda r: "milk type" in r["final_reason"].lower())
expect("Listing time unknown -> water model still works",
       analyze_milk({"PH": "6.75", "TDS": str(tds_for(mix(4.85, 0.35), 4)), "TEMP": "4"}, "cow", None, T(1)),
       {"REJECT"}, {"REJECT"})
r_m = A(6.70, mix(7.6, 0.30), 6, "cow")
check("Mastitis milk + 30% water: runs (EC looks normal - known limit, see report)", r_m["model2"] is not None)
expect("Sensor fault -> RETEST, water not run", analyze_milk({"PH": "14", "TDS": "3000", "TEMP": "25"}, "cow", L, T(1)),
       {"RETEST"}, None, lambda r: r["model2"] is None)

print("\nB. Monotonicity (lower EC never means LESS water)")
for mt in ("cow", "buffalo", "mixed"):
    for temp, ph in ((4, 6.75), (25, 6.6)):
        c, e = [], []
        for ec in np.linspace(6.0, 1.2, 25):
            r = predict_water(ph, float(ec), temp, 2.0, mt)
            c.append(r["water_confidence"]); e.append(r["estimated_water_pct"])
        check(f"{mt} @ {temp} C: confidence and estimate never drop as EC falls",
              all(np.diff(c) >= -0.05) and all(np.diff(e) >= -0.05), f"{np.round(c, 1)} {np.round(e, 1)}")

print("\nC. Invariants on 3 000 random readings")
rng = np.random.default_rng(21)
viol = {k: 0 for k in ["never crashes", "confidence 0..100", "low<=estimate<=high", "decision matches confidence",
                       "water REJECT => final REJECT/RETEST", "no ACCEPT when water is flagged"]}
for _ in range(3000):
    mt = rng.choice(["cow", "buffalo", "mixed", "unknown"])
    temp = float(rng.uniform(0, 40))
    rd = {"PH": f"{rng.uniform(6.0, 7.2):.2f}", "TDS": f"{rng.uniform(500, 4500):.1f}", "TEMP": f"{temp:.2f}"}
    try:
        r = analyze_milk(rd, mt, L if rng.random() > 0.1 else None, T(float(rng.uniform(0, 48))),
                         storage_temp_c=float(rng.uniform(2, 30)))
    except Exception as ex:  # noqa: BLE001
        viol["never crashes"] += 1
        print("    crash:", rd, mt, repr(ex))
        continue
    m2 = r["model2"]
    if m2 is None:
        continue
    viol["confidence 0..100"] += not (0 <= m2["water_confidence"] <= 100)
    viol["low<=estimate<=high"] += not (m2["water_pct_low"] <= m2["estimated_water_pct"] <= m2["water_pct_high"])
    exp = "REJECT" if m2["water_confidence"] >= 80 else ("HOLD" if m2["water_confidence"] >= 50 else "OK")
    viol["decision matches confidence"] += exp != m2["water_decision"]
    viol["water REJECT => final REJECT/RETEST"] += m2["water_decision"] == "REJECT" and r["final_decision"] not in ("REJECT", "RETEST")
    viol["no ACCEPT when water is flagged"] += m2["water_decision"] != "OK" and r["final_decision"].startswith("ACCEPT")
for k, v in viol.items():
    check(f"{k}: {v} violations", v == 0, str(v))

print("\nD. Your real AD-IOT-25 rows (cow selected, chiller 4 C, probe not yet calibrated)")
for t, ph, tds in [(22.28, 6.58, 832.7), (22.45, 6.43, 2665), (22.32, 6.56, 2227.5), (22.16, 6.52, 2468.6),
                   (22.06, 6.36, 2902.3), (30.94, 7.05, 2795.9)]:
    for mt in ("cow", "buffalo"):
        r = analyze_milk({"PH": str(ph), "TDS": str(tds), "TEMP": str(t)}, mt, None, T(1), storage_temp_c=4)
        m2 = r["model2"] or {}
        print(f"  pH {ph:<5} EC25 {r['model1']['ec25']!s:<6} as {mt:8s} | water {m2.get('water_confidence')!s:>5}% "
              f"est {m2.get('estimated_water_pct')!s:>5}% | final {r['final_decision']}")
check("Real rows ran without crashing", True)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
