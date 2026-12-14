"""
sim_core.py  (v2)
-----------------
Shared simulation engine for the v2 dataset generators (milk freshness and
water adulteration). Everything is still synthetic - this just makes the
synthetic world less tidy, so models trained on it have to learn real
patterns instead of memorising the generator's quirks.

What is new compared with generate_dataset.py (v1):
  * FARMS: batches belong to farms. A farm shares a pH-probe offset, an EC
    gain error, a temperature-probe bias and a small natural EC shift. So
    train/test must be split by farm (stricter than by batch).
  * 10 storage profiles instead of 6 (unstable fridge, village ice cooling,
    day/night ambient cycle, cold-chain transport excursion, ...). Profiles
    are deterministic given their parameters, so the temperature used to
    grow bacteria is the SAME temperature the sensor later reports.
  * Temperature probe noise + bias (v1 reported the true temperature).
  * EC is generated the way the real device works: conductance at the true
    temperature -> TDS, then EC25 is recomputed from TDS with the *measured*
    temperature (exactly what predict.compute_ec25 does).
  * Per-batch growth-rate multiplier (strain / hygiene variation).
  * 3-5 readings per batch at random times (v1 had 4 near-fixed checkpoints).
  * Natural EC variation is bell-shaped with tails, not flat-uniform.

Physics unchanged: exponential bacterial growth (doubling time
39.7*exp(-0.128*T) h), pH/EC follow a sigmoid of spoilage progress.
"""

import numpy as np

import grading

BASELINES = grading.load_baselines("milk_baselines.json")
SPOILAGE_CFU = 1.0e7
MILK_TYPES = ["cow", "buffalo", "mixed"]
MILK_TYPE_WEIGHTS = [0.45, 0.45, 0.10]

SCENARIOS = ["fridge", "fridge_unstable", "cool_room", "ice_cooled", "ambient_warm",
             "ambient_hot", "daily_cycle", "broken_chain", "chilled_after_warm",
             "cold_chain_transport"]
SCENARIO_WEIGHTS = [0.16, 0.08, 0.12, 0.08, 0.14, 0.10, 0.10, 0.08, 0.07, 0.07]
COLD_SCENARIOS = {"fridge", "fridge_unstable", "cool_room", "ice_cooled", "cold_chain_transport"}


# ----------------------------------------------------------------- growth
def growth_rate_per_hour(temp_c):
    doubling = np.maximum(39.7 * np.exp(-0.128 * np.asarray(temp_c, dtype=float)), 0.2)
    return np.log(2) / doubling


def sigmoid(x, k=8.0, c=0.8):
    return 1 / (1 + np.exp(-k * (x - c)))


# ----------------------------------------------------------------- farms
def make_farms(rng, n_farms):
    farms = []
    for fid in range(n_farms):
        farms.append({
            "farm_id": fid,
            "main_type": rng.choice(MILK_TYPES, p=MILK_TYPE_WEIGHTS),
            "ph_offset": rng.normal(0, 0.03),
            "ec_gain": rng.normal(1.0, 0.02),
            "temp_bias": rng.normal(0, 0.3),
            "ec_shift": rng.normal(0, 0.04),      # fraction of mid EC (feed/breed)
            "scenario_pref": rng.choice(SCENARIOS, p=SCENARIO_WEIGHTS),
        })
    return farms


# ----------------------------------------------------------------- storage
def make_temp_profile(scenario, rng):
    """Returns f(t_hours_since_collection) -> true storage temperature (C).
    All randomness is drawn here, once, so f is deterministic afterwards."""
    jit = rng.normal(0, 1.0)
    if scenario == "fridge":
        base = 4.0 + jit
        return lambda t: base + 0 * t
    if scenario == "fridge_unstable":
        base = 5.0 + jit
        ex = [(rng.uniform(0, 40), rng.uniform(0.5, 3), rng.uniform(3, 8))
              for _ in range(rng.integers(1, 4))]
        return lambda t: base + sum(a * ((t >= s) & (t < s + d)) for s, d, a in ex)
    if scenario == "cool_room":
        base = 15.0 + jit * 1.5
        return lambda t: base + 0 * t
    if scenario == "ice_cooled":
        base = 10.0 + jit * 1.2
        return lambda t: base + 0 * t
    if scenario == "ambient_warm":
        base = 22.0 + jit
        return lambda t: base + 0 * t
    if scenario == "ambient_hot":
        base = 33.0 + jit * 1.2
        return lambda t: base + 0 * t
    if scenario == "daily_cycle":
        m, amp, ph = rng.uniform(20, 32), rng.uniform(4, 8), rng.uniform(0, 24)
        return lambda t: m + amp * np.sin(2 * np.pi * (t + ph) / 24)
    if scenario == "broken_chain":
        brk, hot = rng.uniform(3, 8), 30.0 + jit * 1.5
        cold = 5.0 + jit * 0.5
        return lambda t: np.where(t < brk, cold, hot)
    if scenario == "chilled_after_warm":
        dly, warm = rng.uniform(1.5, 6), 27.0 + jit * 1.5
        cold = 5.0 + jit * 0.5
        return lambda t: np.where(t < dly, warm, cold)
    if scenario == "cold_chain_transport":
        s, dur, peak = rng.uniform(1, 6), rng.uniform(2, 4), rng.uniform(10, 18)
        cold = 4.0 + jit * 0.5
        return lambda t: np.where((t >= s) & (t < s + dur), peak, cold)
    raise ValueError(scenario)


def log_bacteria_at(profile, n0, growth_mult, age_h, step=0.25):
    """ln(bacteria) at age_h, integrating growth along the temperature profile."""
    steps = max(int(np.ceil(age_h / step)), 1)
    edges = np.linspace(0, age_h, steps + 1)
    mids = (edges[1:] + edges[:-1]) / 2
    k = growth_rate_per_hour(profile(mids)) * growth_mult
    return np.log(n0) + float(np.sum(k * np.diff(edges)))


def draw_reading_times(rng, scenario):
    n = int(rng.integers(3, 6))
    t_max = 48.0 if scenario in COLD_SCENARIOS else 30.0
    first = rng.uniform(0.05, 1.5)
    rest = np.sort(rng.uniform(0, 1, n - 1) ** 1.5 * t_max + 0.5)
    return np.concatenate([[first], rest])


# ----------------------------------------------------------------- milk state
def draw_milk_batch(rng, farm, rel_to_baseline=True):
    """Initial milk properties + hidden spoilage parameters for one batch."""
    milk_type = farm["main_type"] if rng.random() < 0.85 else rng.choice(MILK_TYPES, p=MILK_TYPE_WEIGHTS)
    b = BASELINES[milk_type]
    ec_mid = (b["ec25_fresh_min"] + b["ec25_fresh_max"]) / 2
    ph_mid = (b["ph_fresh_min"] + b["ph_fresh_max"]) / 2
    ec0 = ec_mid * (1 + farm["ec_shift"] + rng.normal(0, 0.07))
    ec0 = float(np.clip(ec0, b["ec25_fresh_min"] * 0.92, b["ec25_fresh_max"] * 1.08))
    ph0 = float(np.clip(ph_mid + rng.normal(0, 0.06), b["ph_fresh_min"] - 0.05, b["ph_fresh_max"] + 0.05))
    return {
        "milk_type": milk_type, "ph0": ph0, "ec0": ec0,
        "n0": 10 ** rng.uniform(3.8, 5.6),
        "delta_ph_max": rng.uniform(1.3, 1.7),
        "delta_ec_max": rng.uniform(1.5, 2.6),
        "growth_mult": float(np.exp(rng.normal(0, 0.15))),
    }


def spoilage_state(m, profile, age_h):
    """Returns (ph_milk, ec_milk, ln_bacteria) at age_h for milk dict m."""
    lnb = log_bacteria_at(profile, m["n0"], m["growth_mult"], age_h)
    progress = (lnb - np.log(m["n0"])) / (np.log(SPOILAGE_CFU) - np.log(m["n0"]))
    sig = float(sigmoid(np.clip(progress, 0, 1.4)))
    ph = max(m["ph0"] - m["delta_ph_max"] * sig, 4.4)
    ec = max(m["ec0"] + m["delta_ec_max"] * sig, 0.2)
    return ph, ec, lnb


# ----------------------------------------------------------------- sensors
def measure(rng, farm, batch_noise, ph_true, ec25_true, temp_true):
    """Simulates what the IoT probe reports. Returns dict with the numbers the
    backend would see (temperature, ph, tds) and the EC25 it would compute."""
    temp_meas = temp_true + farm["temp_bias"] + rng.normal(0, 0.25)
    ph_meas = ph_true + farm["ph_offset"] + rng.normal(0, batch_noise["ph_sd"])
    ec25_dev = ec25_true * farm["ec_gain"] * (1 + rng.normal(0, batch_noise["ec_rel_sd"]))
    tds = round(float(ec25_dev * (1 + 0.02 * (temp_true - 25)) * 640), 1)
    ec25_backend = tds / 640 / (1 + 0.02 * (temp_meas - 25))   # predict.compute_ec25
    return {"temperature": round(float(temp_meas), 2), "ph": round(float(ph_meas), 2),
            "tds_raw": tds, "ec25": round(float(ec25_backend), 3)}


def draw_batch_noise(rng):
    return {"ph_sd": rng.uniform(0.03, 0.08), "ec_rel_sd": rng.uniform(0.02, 0.045)}
