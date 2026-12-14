"""
run_tests.py
------------
Runs both models on a set of known scenarios and checks the final
decision is what it should be. Run after any change:

    python run_tests.py

Test readings are built from a target EC25 and temperature using
tds_for(), the exact reverse of the device formula. (Typing TDS by
hand is error-prone: cold milk reads a much lower TDS than warm milk
for the same real conductivity.)
"""

import sys
from datetime import datetime, timedelta

from analyze_milk import analyze_milk

LISTING = datetime(2026, 10, 7, 6, 0, 0)


def tds_for(ec25, temp_c, k=0.64):
    """Raw TDS the probe would show for a given EC25 at temp_c."""
    return round(ec25 * (1 + 0.02 * (temp_c - 25)) * k * 1000, 1)


def watered(ec25_milk, ph_milk, water_fraction, ec_water=0.5, ph_water=7.2):
    ec = (1 - water_fraction) * ec25_milk + water_fraction * ec_water
    ph = ph_milk + water_fraction * (ph_water - ph_milk) * 0.35
    return round(ec, 2), round(ph, 2)


# (name, milk_type, pH, EC25, temp C, hours since listing, allowed final decisions)
SCENARIOS = [
    ("Fresh cow, fridge",                 "cow",     6.72, 4.85, 4,  1,  {"ACCEPT"}),
    ("Fresh buffalo, fridge",             "buffalo", 6.80, 4.20, 4,  1,  {"ACCEPT"}),
    ("Fresh mixed, fridge",               "mixed",   6.75, 4.50, 4,  1,  {"ACCEPT"}),
    ("Fresh cow, warm room (will spoil)", "cow",     6.70, 4.90, 28, 2,  {"ACCEPT_PROCESS_SOON"}),
    ("Aging cow, acceptable",             "cow",     6.55, 5.80, 8,  8,  {"ACCEPT_PROCESS_SOON"}),
    ("Sour cow (your screenshot)",        "cow",     6.09, 5.55, 24.37, 6.35, {"REJECT"}),
    ("Mastitis cow",                      "cow",     6.72, 7.80, 10, 1,  {"REJECT"}),
    ("Neutralizer (baking soda)",         "cow",     7.30, 6.20, 20, 6,  {"REJECT"}),
    ("Heat stressed",                     "cow",     6.62, 5.00, 33, 5,  {"REJECT"}),
    ("Cow + 40% water",                   "cow",     *watered(4.85, 6.72, 0.40)[::-1], 4, 1, {"REJECT"}),
    ("Buffalo + 40% water",               "buffalo", *watered(4.20, 6.80, 0.40)[::-1], 4, 1, {"REJECT"}),
    ("Cow + 25% water",                   "cow",     *watered(4.85, 6.72, 0.25)[::-1], 4, 1, {"HOLD", "REJECT"}),
    ("Sour AND watered cow",              "cow",     *watered(5.80, 6.10, 0.30)[::-1], 25, 8, {"REJECT"}),
    ("Buffalo milk wrongly labelled cow", "cow",     6.80, 3.80, 4,  1,  {"HOLD", "REJECT"}),
]

SENSOR_FAULTS = [
    ("pH probe broken (14)",   {"PH": "14",  "TDS": "3000", "TEMP": "25"}, 1),
    ("Probe not in milk",      {"PH": "6.7", "TDS": "0",    "TEMP": "25"}, 1),
    ("Test before listing",    {"PH": "6.7", "TDS": "3000", "TEMP": "25"}, -1),
]


def main():
    passed = failed = 0
    print(f"{'Scenario':36s} {'Fresh':>6s} {'Water%':>7s}  {'Final':20s} Result")
    print("-" * 82)

    for name, mt, ph, ec25, temp, hours, allowed in SCENARIOS:
        reading = {"PH": str(ph), "TDS": str(tds_for(ec25, temp)), "TEMP": str(temp)}
        r = analyze_milk(reading, mt, LISTING, LISTING + timedelta(hours=hours))
        fresh = r["model1"].get("freshness_score")
        water = r["model2"]["water_confidence"] if r["model2"] else None
        ok = r["final_decision"] in allowed
        passed += ok; failed += not ok
        print(f"{name:36s} {fresh!s:>6s} {water!s:>7s}  {r['final_decision']:20s} "
              f"{'PASS' if ok else 'FAIL  expected ' + '/'.join(sorted(allowed))}")

    for name, reading, hours in SENSOR_FAULTS:
        r = analyze_milk(reading, "cow", LISTING, LISTING + timedelta(hours=hours))
        ok = r["final_decision"] == "RETEST"
        passed += ok; failed += not ok
        print(f"{name:36s} {'-':>6s} {'-':>7s}  {r['final_decision']:20s} "
              f"{'PASS' if ok else 'FAIL  expected RETEST'}")

    print("-" * 82)
    print(f"{passed} passed, {failed} failed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
