"""
make_parity_reference.py - runs analyze_milk() on thousands of readings (normal, edge-case and broken ones) and
writes the inputs and full answers to parity_reference.json. test_parity.mjs runs the same readings through
the edge function's copy (supabase/functions/iot-reading/index.ts) and checks every answer is the same.

    python make_parity_reference.py [count]
"""
import json
import os
import random
import sys
from datetime import datetime, timedelta

os.chdir(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.getcwd())
from analyze_milk import analyze_milk  # noqa: E402

N = int(sys.argv[1]) if len(sys.argv) > 1 else 6000
rng = random.Random(20261210)
TEST = datetime(2026, 12, 10, 12, 0, 0)


def reading():
    kind = rng.random()
    if kind < 0.7:     # milk-like
        ph = round(rng.gauss(6.62, 0.18), 2)
        t = round(rng.uniform(2, 38), 2)
        ec25 = max(0.3, rng.gauss(4.6, 0.9))
        tds = round(ec25 * (1 + 0.02 * (t - 25)) * 640, 1)
    elif kind < 0.93:  # anything a sensor could send
        ph = round(rng.uniform(3, 8.6), 2)
        t = round(rng.uniform(-6, 56), 2)
        tds = round(rng.uniform(0, 7000), 1)
    else:              # broken values
        ph = rng.choice(["6.7", " 6.65 ", "abc", "", None, "nan", 6.7, "14"])
        t = rng.choice(["22", "x", None, 22.5, ""])
        tds = rng.choice(["2900", "", None, "nan", 2950.5, "abc"])
    return {"PH": ph, "TDS": tds, "TEMP": t}


cases = []
fixed = [  # the real AD-IOT-25 rows and the scenarios from the test files
    ({"PH": "6.58", "TDS": "832.7", "TEMP": "22.28"}, "cow"), ({"PH": "6.43", "TDS": "2665", "TEMP": "22.45"}, "cow"),
    ({"PH": "6.56", "TDS": "2227.5", "TEMP": "22.32"}, "cow"), ({"PH": "6.52", "TDS": "2468.6", "TEMP": "22.16"}, "cow"),
    ({"PH": "6.36", "TDS": "2902.3", "TEMP": "22.06"}, "cow"), ({"PH": "7.05", "TDS": "2795.9", "TEMP": "30.94"}, "cow"),
    ({"PH": "6.70", "TDS": "2900", "TEMP": "22"}, "cow"), ({"PH": "6.80", "TDS": "2688", "TEMP": "25"}, "cow"),
]
for r, mt in fixed:
    for storage in (None, 4):
        cases.append({"reading": r, "milk_type": mt, "seconds": 7200, "storage": storage, "device": None, "previous": None})
for i in range(N):
    r = reading()
    mt = rng.choice(["cow"] * 4 + ["buffalo"] * 3 + ["mixed"] * 2 + ["unknown", "Cow ", "goat", None])
    secs = None if rng.random() < 0.25 else rng.choice([rng.randint(0, 6 * 3600), rng.randint(0, 80 * 3600), -rng.randint(1, 3600)])
    storage = rng.choice([None, 4, 4, 4, rng.choice([2, 6.5, 10, 22, 30])])
    device = rng.choice([None, None, "AD-IOT-25", "X-1"])
    prev = None
    if rng.random() < 0.06:
        prev = dict(r) if rng.random() < 0.6 else reading()
    cases.append({"reading": r, "milk_type": mt, "seconds": secs, "storage": storage, "device": device, "previous": prev})

out = []
for c in cases:
    listing = None if c["seconds"] is None else (TEST - timedelta(seconds=c["seconds"])).strftime("%Y-%m-%d %H:%M:%S")
    res = analyze_milk(c["reading"], c["milk_type"], listing_time=listing, test_time=TEST.strftime("%Y-%m-%d %H:%M:%S"),
                       storage_temp_c=c["storage"], device_serial=c["device"], previous_reading=c["previous"])
    out.append({**c, "result": res})
json.dump(out, open("parity_reference.json", "w"))
from collections import Counter  # noqa: E402
print(f"wrote parity_reference.json: {len(out)} readings", dict(Counter(o["result"]["final_decision"] for o in out)))
