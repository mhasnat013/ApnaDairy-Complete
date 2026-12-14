"""
calibrate_probe.py - per-device probe calibration for Model 1.

Why: your AD-IOT-25 readings sat at pH 6.36-6.58 for milk that was probably fine. A pH probe that
reads 0.1-0.2 low turns normal milk into "Poor". Calibration fixes this without retraining.

How (5 minutes, do it for EACH device):
  1. Buy 3+ packs of fresh, same-day pasteurised milk of the type you test (cow and/or buffalo),
     keep them refrigerated, test before the expiry date.
  2. Dip the device in each (probe fully immersed, wait for the value to settle) and save rows to a CSV:
        device_serial,milk_type,ph,tds_ppm,temperature_c
        AD-IOT-25,cow,6.48,2510,6.1
  3. Optional, better for EC: also measure a 1413 uS/cm conductivity standard solution and put its
     readings in a CSV with columns device_serial,tds_ppm,temperature_c  (--ec-standard file.csv).
  4. python calibrate_probe.py fresh_milk.csv [--ec-standard std.csv] [--write]
     Without --write it only prints what it would change.

pH offset = median(middle of the normal fresh pH range for that milk type - measured pH).
EC gain from the 1413 uS/cm standard if given; from fresh milk only if it is >15 % off (natural EC
varies ~13 % between animals, so milk alone is a weak EC reference).
"""
import argparse
import json
import shutil

import numpy as np
import pandas as pd

from predict import compute_ec25

B = json.load(open("milk_baselines.json"))


def main(a):
    d = pd.read_csv(a.fresh_csv)
    d["milk_type"] = d.milk_type.str.lower().str.strip()
    d["ec25"] = [compute_ec25(t, T) for t, T in zip(d.tds_ppm, d.temperature_c)]
    std = pd.read_csv(a.ec_standard) if a.ec_standard else None
    new = {}
    for dev, g in d.groupby("device_serial"):
        ph_mid = g.milk_type.map(lambda t: (B[t]["ph_fresh_min"] + B[t]["ph_fresh_max"]) / 2)
        ec_mid = g.milk_type.map(lambda t: (B[t]["ec25_fresh_min"] + B[t]["ec25_fresh_max"]) / 2)
        offs = ph_mid - g.ph
        ph_offset = float(np.median(offs))
        print(f"\nDevice {dev}: {len(g)} fresh-milk readings")
        print(f"  measured pH {g.ph.min():.2f}..{g.ph.max():.2f}  -> pH offset {ph_offset:+.3f}")
        if len(g) < 3:
            print("  ! fewer than 3 samples - offset is unreliable, measure more")
        if offs.max() - offs.min() > 0.15:
            print("  ! readings disagree by more than 0.15 pH - re-calibrate the probe with pH 4/7 buffers first")
        if abs(ph_offset) > 0.4:
            print("  ! offset larger than 0.4 pH - the probe itself needs buffer calibration/replacement")
        gain, how = 1.0, "none"
        if std is not None and dev in set(std.device_serial):
            s = std[std.device_serial == dev]
            ec_meas = np.median([compute_ec25(t, T) for t, T in zip(s.tds_ppm, s.temperature_c)])
            gain, how = 1.413 / ec_meas, "1413 uS/cm standard"
        else:
            g_milk = float(np.median(ec_mid / g.ec25))
            if abs(g_milk - 1) > 0.15:
                gain, how = g_milk, "fresh milk (weak reference)"
        print(f"  EC25 {g.ec25.min():.2f}..{g.ec25.max():.2f} mS/cm -> EC gain {gain:.3f} ({how})")
        new[dev] = {"ph_offset": round(ph_offset, 3), "ec25_gain": round(float(gain), 3),
                    "n_samples": int(len(g)), "method": how}
    if a.write:
        shutil.copy("milk_baselines.json", "milk_baselines.backup.json")
        B.setdefault("device_calibration", {}).update(new)
        json.dump(B, open("milk_baselines.json", "w"), indent=2)
        print("\nWritten to milk_baselines.json (backup: milk_baselines.backup.json). Restart the backend to load it.")
    else:
        print("\nDry run. Add --write to save.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("fresh_csv")
    ap.add_argument("--ec-standard")
    ap.add_argument("--write", action="store_true")
    main(ap.parse_args())
