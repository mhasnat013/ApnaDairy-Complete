"""
generate_dataset_shelf_life.py  -  Model 1 synthetic data, current version  ->  data/shelf_life_dataset.csv

Builds on sim_core.py (v2 world: farms with probe offsets, 10 storage profiles, temperature-probe
noise, device-style EC/TDS, strain variation, 3-5 readings per batch at random times). Added here:

  * The main label is TEMPERATURE-NORMALISED:
        shelf_life_ref4c_h = hours until 1e7 CFU/ml if the milk is held at 4 C from now
                           = ln(1e7 / bacteria_now) / (k(4 C) * strain_multiplier)
    Shelf life at any other temperature T follows exactly from the growth law:
        shelf_life_at_T = shelf_life_ref4c_h * k(4 C) / k(T)
    So the model learns ONE thing (how much life is left in this milk) and the app can ask
    "how long at the chiller temperature?" instead of "how long if it stays as warm as the sample?".
    remaining_shelf_life_hours (at the reading's own temperature) is still written for comparison
    with v1/v2.
  * Labels use the current freshness rules (grading.py): "Poor" => 0 h, always.
  * Buffalo milk is more strongly buffered (pH falls ~10% less for the same spoilage).
  * Extra scenario: poor-hygiene batches (high starting bacteria) - milk that arrives already old.
  * 6000 batches / 1200 farms by default (~24k readings): more varied, still cheap.
  * spoils_within_12h (0/1) at the reading temperature and at 4 C, for checking the risk model.
"""

import argparse

import numpy as np
import pandas as pd

import grading
import sim_core as sc

B = sc.BASELINES
THRESH = B["decision_thresholds"]
REF_T = B["shelf_life_model"]["reference_storage_temp_c"]
CAP = 336.0                               # 14 days
K_REF = float(sc.growth_rate_per_hour(REF_T))


def simulate_batch(rng, batch_id, farm, anomaly):
    m = sc.draw_milk_batch(rng, farm)
    milk_type, b = m["milk_type"], B[m["milk_type"]]
    if milk_type == "buffalo":
        m["delta_ph_max"] *= 0.9
    elif milk_type == "mixed":
        m["delta_ph_max"] *= 0.95
    if anomaly == "poor_hygiene":
        m["n0"] = 10 ** rng.uniform(5.6, 6.5)
    elif anomaly == "mastitis":
        m["ec0"] = b["ec25_mastitis_limit"] + rng.uniform(0.3, 2.0)
    elif anomaly == "watered":
        w = rng.uniform(0.10, 0.40)
        ec_w = rng.choice([rng.uniform(0.02, 0.15), rng.uniform(0.2, 0.8), rng.uniform(0.8, 2.0)], p=[0.25, 0.45, 0.30])
        m["ec0"] = (1 - w) * m["ec0"] + w * ec_w
        m["ph0"] = m["ph0"] + w * (rng.uniform(6.5, 8.0) - m["ph0"]) * 0.35

    scenario = farm["scenario_pref"] if rng.random() < 0.5 else rng.choice(sc.SCENARIOS, p=sc.SCENARIO_WEIGHTS)
    profile = sc.make_temp_profile(scenario, rng)
    listing_gap = rng.uniform(0, 4)
    noise = sc.draw_batch_noise(rng)
    times = sc.draw_reading_times(rng, scenario)
    neutr_from = int(rng.integers(1, 3)) if anomaly == "neutralizer" else None
    neutr_shift = rng.uniform(0.5, 1.0)

    rows = []
    for i, t_list in enumerate(times):
        age = listing_gap + float(t_list)
        ph_t, ec_t, lnb = sc.spoilage_state(m, profile, age)
        if neutr_from is not None and i >= neutr_from:
            ph_t += neutr_shift
        ph_t, ec_t = round(float(ph_t), 3), round(float(ec_t), 3)
        T_true = float(profile(np.array([age]))[0])
        meas = sc.measure(rng, farm, noise, ph_t, ec_t, T_true)

        fresh = round(grading.freshness_score(ph_t, ec_t, milk_type, B), 1)
        quality = grading.quality_from_score(fresh, THRESH)
        budget = max(0.0, np.log(sc.SPOILAGE_CFU) - lnb) / m["growth_mult"]      # ln-growth left
        if quality == "Poor" or budget <= 0:
            ref, cur = 0.0, 0.0
        else:
            ref = budget / K_REF
            cur = budget / float(sc.growth_rate_per_hour(T_true))
        ref, cur = round(min(ref, CAP), 2), round(min(cur, CAP), 2)

        rows.append({
            "batch_id": batch_id, "farm_id": farm["farm_id"], "milk_type": milk_type,
            "anomaly": anomaly or "none", "storage_scenario": scenario,
            "hours_since_listing": round(float(t_list), 2), "true_age_hours": round(age, 2),
            "temperature": meas["temperature"], "ph": meas["ph"], "ec25": meas["ec25"], "tds_raw": meas["tds_raw"],
            "ph_true": ph_t, "ec25_true": ec_t, "temp_true": round(T_true, 2),
            "log10_bacteria": round(float(lnb / np.log(10)), 3),
            "freshness_score": fresh, "quality": quality,
            "shelf_life_ref4c_h": ref,
            "remaining_shelf_life_hours": cur,
            "spoils_within_12h": int(cur < 12),
            "spoils_within_12h_at4c": int(ref < 12),
        })
    return rows


def check(df):
    bad = 0
    for r in df.itertuples():
        f = round(grading.freshness_score(r.ph_true, r.ec25_true, r.milk_type, B), 1)
        bad += grading.quality_from_score(f, THRESH) != r.quality
        bad += (r.quality == "Poor") and (r.shelf_life_ref4c_h != 0 or r.remaining_shelf_life_hours != 0)
        bad += r.remaining_shelf_life_hours > r.shelf_life_ref4c_h + 1e-6 and r.temp_true > REF_T + 0.01   # warmer => shorter
    print(f"Contradiction check: {bad} problem rows out of {len(df)}")
    assert bad == 0


def main(n_batches, n_farms, seed, out):
    rng = np.random.default_rng(seed)
    farms = sc.make_farms(rng, n_farms)
    kinds = ["mastitis", "watered", "neutralizer", "poor_hygiene"]
    anomalies = [None] * int(n_batches * 0.84) + [kinds[i % 4] for i in range(n_batches - int(n_batches * 0.84))]
    rng.shuffle(anomalies)
    rows = []
    for bid, an in enumerate(anomalies):
        rows.extend(simulate_batch(rng, bid, farms[int(rng.integers(0, n_farms))], an))
    df = pd.DataFrame(rows)
    check(df)
    df.to_csv(out, index=False)
    print(f"Generated {len(df)} rows / {n_batches} batches / {df.farm_id.nunique()} farms -> {out}")
    print("quality:", df.quality.value_counts().to_dict())
    print("anomaly:", df.anomaly.value_counts().to_dict())
    print("milk:", df.milk_type.value_counts().to_dict())
    print(f"ref4c==0: {(df.shelf_life_ref4c_h == 0).mean():.1%}   spoils<12h at reading temp: {df.spoils_within_12h.mean():.1%}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--batches", type=int, default=6000)
    ap.add_argument("--farms", type=int, default=1200)
    ap.add_argument("--seed", type=int, default=3031)
    ap.add_argument("--out", default="data/shelf_life_dataset.csv")
    a = ap.parse_args()
    main(a.batches, a.farms, a.seed, a.out)
