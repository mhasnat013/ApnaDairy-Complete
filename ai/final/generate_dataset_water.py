"""
generate_dataset_water.py - Model 2 (water adulteration) synthetic data -> data/water_dataset.csv

Physics (same as before, documented in sim_core.py):
    EC_mix = (1 - w) * EC_milk + w * EC_water           (conductivity mixes linearly)
    pH_mix = pH_milk + w * (pH_water - pH_milk) * 0.35   (milk is buffered; pH moves only ~35 %)
Labels:
    water_pct   = 100 * w                      (what the app should estimate)
    is_watered  = w >= adulteration_min_fraction (10 %) (what the decision is based on)

What this dataset covers (each item is a real situation the app will meet):
  * cow / buffalo / mixed milk, natural EC differences between animals and farms
  * no water (45 %), small amounts 1-10 % (12 %), 10-50 % (35 %), extreme 50-90 % (8 % - e.g. the
    real reading with EC 1.38 mS/cm)
  * water sources: RO/distilled (0.02-0.15 mS/cm), tap (0.2-0.8), groundwater/boring (0.8-2.0)
  * milk that is also spoiling (spoilage RAISES EC and can hide water), 10 storage profiles
  * mastitis milk (5 %, also raises EC and can hide water)
  * remaining probe error AFTER calibration (farm-level pH offset, EC gain, temperature bias + noise)
Deliberately not simulated: water + salt/sugar to restore EC. With pH/EC/temperature sensors that is
indistinguishable from clean milk; simulating it would only add label noise. It is a stated limitation.
"""

import argparse

import numpy as np
import pandas as pd

import grading
import sim_core as sc

B = sc.BASELINES
MIN_FRACTION = B["water_model"]["adulteration_min_fraction"]
THRESH = B["decision_thresholds"]


def draw_water_fraction(rng):
    r = rng.random()
    if r < 0.45:
        return 0.0
    if r < 0.57:
        return rng.uniform(0.01, MIN_FRACTION)
    if r < 0.92:
        return MIN_FRACTION + 0.40 * rng.beta(1.2, 2.0)
    return rng.uniform(0.50, 0.90)


def draw_water_source(rng):
    r = rng.random()
    if r < 0.25:
        return rng.uniform(0.02, 0.15), "ro_or_distilled"
    if r < 0.70:
        return rng.uniform(0.2, 0.8), "tap"
    return rng.uniform(0.8, 2.0), "groundwater"


def simulate_batch(rng, batch_id, farm):
    m = sc.draw_milk_batch(rng, farm)
    milk_type, b = m["milk_type"], B[m["milk_type"]]
    if milk_type == "buffalo":
        m["delta_ph_max"] *= 0.9
    elif milk_type == "mixed":
        m["delta_ph_max"] *= 0.95
    mastitis = rng.random() < 0.05
    if mastitis:
        m["ec0"] = b["ec25_mastitis_limit"] + rng.uniform(0.2, 1.5)
    w = draw_water_fraction(rng)
    ec_water, source = draw_water_source(rng)
    ph_water = rng.uniform(6.5, 8.0)

    scenario = farm["scenario_pref"] if rng.random() < 0.5 else rng.choice(sc.SCENARIOS, p=sc.SCENARIO_WEIGHTS)
    profile = sc.make_temp_profile(scenario, rng)
    listing_gap = rng.uniform(0, 4)
    noise = sc.draw_batch_noise(rng)
    times = sc.draw_reading_times(rng, scenario)

    rows = []
    for t_list in times:
        age = listing_gap + float(t_list)
        ph_milk, ec_milk, _ = sc.spoilage_state(m, profile, age)
        ec_true = (1 - w) * ec_milk + w * ec_water
        ph_true = ph_milk + w * (ph_water - ph_milk) * 0.35
        T_true = float(profile(np.array([age]))[0])
        meas = sc.measure(rng, farm, noise, ph_true, ec_true, T_true)
        fresh = grading.freshness_score(ph_true, ec_true, milk_type, B)
        rows.append({
            "batch_id": batch_id, "farm_id": farm["farm_id"], "milk_type": milk_type, "mastitis": int(mastitis),
            "storage_scenario": scenario, "water_source": source,
            "hours_since_listing": round(float(t_list), 2),
            "temperature": meas["temperature"], "ph": meas["ph"], "ec25": meas["ec25"], "tds_raw": meas["tds_raw"],
            "ph_true": round(float(ph_true), 3), "ec25_true": round(float(ec_true), 3),
            "ec25_milk_only_true": round(float(ec_milk), 3),
            "quality_true": grading.quality_from_score(fresh, THRESH),
            "water_pct": round(100 * float(w), 2),
            "is_watered": int(round(float(w), 4) >= MIN_FRACTION),
        })
    return rows


def main(n_batches, n_farms, seed, out):
    rng = np.random.default_rng(seed)
    farms = sc.make_farms(rng, n_farms)
    rows = []
    for bid in range(n_batches):
        rows.extend(simulate_batch(rng, bid, farms[int(rng.integers(0, n_farms))]))
    df = pd.DataFrame(rows)
    assert ((df.water_pct >= 100 * MIN_FRACTION) == (df.is_watered == 1)).all()
    df.to_csv(out, index=False)
    print(f"Generated {len(df)} rows / {n_batches} batches / {df.farm_id.nunique()} farms -> {out}")
    print("watered (>=10%):", f"{df.is_watered.mean():.1%}", "| milk:", df.milk_type.value_counts().to_dict())
    print("water %:", pd.cut(df.water_pct, [-1, 0, 10, 20, 30, 50, 90]).value_counts().sort_index().to_dict())
    print("source:", df.water_source.value_counts().to_dict(), "| spoiled (Poor) share:", f"{(df.quality_true == 'Poor').mean():.1%}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--batches", type=int, default=6000)
    ap.add_argument("--farms", type=int, default=1200)
    ap.add_argument("--seed", type=int, default=4041)
    ap.add_argument("--out", default="data/water_dataset.csv")
    a = ap.parse_args()
    main(a.batches, a.farms, a.seed, a.out)
