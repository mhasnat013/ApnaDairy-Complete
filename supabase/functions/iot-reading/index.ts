// iot-reading: one-minute milk tests on the caller's iot device, checked by the team's ai.
//   { action: 'start', purpose, key, milk_type }   opens a test, returns { session, seconds, every }
//                                                   purpose: 'collection' (a farmer's milk) or 'stock' (milk on sale); key: the farmer or listing
//   { action: 'sample', session }                   takes one reading and stores it
//   { action: 'finish', session, milk_type, hours } averages the readings, runs the ai on the average and stores the result
//   { action: 'predict', ph, tds, temperature, milk_type, hours }   asks the ai about any values (the try-it page)
//   { action: 'wake' }                              loads the ai ahead of a test, and says whether it works
// only the final, averaged reading is checked by the ai and used by the collection.
// readings: every device reads its firebase path (needs the FIREBASE_SECRET secret). a device an admin switched to
// sample readings (iot_devices.demo_readings) does not read firebase; see demo-readings below.
// the ai: ai/final (models 1 and 2, version 2026-12-06), exported by ai/final/export_for_supabase.py into
// public/models/apnadairy-ai-2026-12-06.bin, which the website serves. it is downloaded once per cold start and checked against
// its sha256 (optional secret MILK_AI_FILE_URL loads it from somewhere else).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by supabase. optional: TEST_SECONDS (default 60), SAMPLE_EVERY (default 3).
// deploy: supabase dashboard → edge functions → iot-reading → replace the code with this file → deploy.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// --- reading-logic-start ---
type Sample = { temperature_c: number | null; ph: number | null; tds_ppm: number | null; valid: boolean; problem: string | null; raw?: unknown }

const num = (v: unknown): number | null => {
  if (v && typeof v === 'object' && 'value' in (v as Record<string, unknown>)) v = (v as Record<string, unknown>).value
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').trim())
  return Number.isFinite(n) ? n : null
}

// one sample as the device sent it: text values, sometimes { value: "..." }
function parseSample(raw: Record<string, unknown>): Sample {
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const hit = Object.keys(raw).find((x) => x.toLowerCase() === k.toLowerCase())
      if (hit !== undefined) return num(raw[hit])
    }
    return null
  }
  const t = pick('TEMP', 'temperature', 'temp'), ph = pick('PH', 'ph'), tds = pick('TDS', 'tds')
  let problem: string | null = null
  if (t === null || t < -5 || t > 60) problem = 'The temperature sensor gave no usable value.'
  else if (ph === null || ph < 0 || ph > 14) problem = `pH ${ph ?? 'missing'} is not possible. Put the pH probe in the milk, or calibrate it.`
  else if (tds === null || tds <= 0) problem = 'TDS is 0. Put the TDS probe in the milk.'
  return { temperature_c: t, ph, tds_ppm: tds, valid: problem === null, problem }
}

// robust middle of a set of values: drop spikes far from the median, then average the rest
function robust(values: number[], minTol: number) {
  const s = [...values].sort((a, b) => a - b)
  const med = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
  const dev = s.map((x) => Math.abs(x - med)).sort((a, b) => a - b)
  const mad = dev.length % 2 ? dev[(dev.length - 1) / 2] : (dev[dev.length / 2 - 1] + dev[dev.length / 2]) / 2
  const tol = Math.max(3 * 1.4826 * mad, minTol)
  const keep = (x: number) => Math.abs(x - med) <= tol
  const kept = values.filter(keep)
  const mean = kept.reduce((a, b) => a + b, 0) / kept.length
  const sd = Math.sqrt(kept.reduce((a, b) => a + (b - mean) ** 2, 0) / kept.length)
  return { mean, sd, keep }
}

// the final reading of a test. ec is worked out from tds (team formula, mS/cm):
//   ec = tds / 640,  ec25 = ec / (1 + 0.02 (t - 25))
function averageSamples(samples: Sample[], seconds: number) {
  const problems: string[] = [], notes: string[] = []
  const valid = samples.filter((s) => s.valid)
  const r2 = (n: number | null, d = 2) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d)
  if (samples.length < Math.max(5, Math.floor(seconds / 6))) {
    problems.push(`Only ${samples.length} readings arrived during the test. Check the device is on and connected to WiFi, then try again.`)
  }
  if (samples.length > valid.length && valid.length < Math.max(5, Math.ceil(samples.length * 0.6))) {
    const why = samples.find((s) => !s.valid)?.problem
    problems.push(`${samples.length - valid.length} of ${samples.length} readings were impossible values.${why ? ' ' + why : ''}`)
  }
  if (!valid.length) {
    return { temperature_c: null, ph: null, tds_ppm: null, ec_ms: null, ec25_ms: null, status: 'check', problems, notes, samples_total: samples.length, samples_used: 0, spread: null }
  }
  const T = robust(valid.map((s) => s.temperature_c!), 0.5)
  const P = robust(valid.map((s) => s.ph!), 0.08)
  const D = robust(valid.map((s) => s.tds_ppm!), 60)
  const used = valid.filter((s) => T.keep(s.temperature_c!) && P.keep(s.ph!) && D.keep(s.tds_ppm!)).length
  const bad = samples.length - valid.length, odd = valid.length - used
  if (bad + odd > 0) {
    const parts = [bad ? `${bad} impossible` : '', odd ? `${odd} far from the rest` : ''].filter(Boolean).join(', ')
    notes.push(`${bad + odd} of ${samples.length} readings were left out of the average (${parts}).`)
  }
  if (P.sd > 0.15 || D.sd > 150 || T.sd > 1.5) notes.push('The readings moved a lot during the test. Keep the probes still in the milk next time.')
  if (valid.length >= 5 && new Set(valid.map((s) => `${s.temperature_c}|${s.ph}|${s.tds_ppm}`)).size === 1) {
    notes.push('The values did not change at all during the test. The device may not be sending new readings.')
  }
  const ph = P.mean
  if (ph < 3 || ph > 10) problems.push(`pH ${r2(ph)} is far outside milk. Check the pH probe is in the milk.`)
  const ec = D.mean / 640
  const ec25 = ec / (1 + 0.02 * (T.mean - 25))
  return {
    temperature_c: r2(T.mean), ph: r2(ph), tds_ppm: r2(D.mean, 1), ec_ms: r2(ec, 3), ec25_ms: r2(ec25, 3),
    status: problems.length ? 'check' : 'ok', problems, notes,
    samples_total: samples.length, samples_used: used,
    spread: { temperature_c: r2(T.sd), ph: r2(P.sd, 3), tds_ppm: r2(D.sd, 1) },
  }
}
// --- reading-logic-end ---

// --- milk-ai-start ---
// the team's final ai (ai/final, version 2026-12-06). the same steps as ai/final/analyze_milk.py:
//   model 1: freshness score, quality, shelf life at the storage temperature (with an 80% range),
//            chance of spoiling within 12 h, safety flags and reading checks
//   model 2: chance that 10% or more water was added, estimated water % (with an 80% range)
//   then one final decision: ACCEPT, ACCEPT_PROCESS_SOON, HOLD, RETEST or REJECT, with the reason.
// the trees and settings come from public/models/apnadairy-ai-2026-12-06.bin (ai/final/export_for_supabase.py).
// ai/final/test_parity.mjs checks this code gives the same answers as the python on thousands of readings.
type AiTrees = { scale: number; bias: number; nan: number[]; depth: number[]; feat: Int32Array; border: Float32Array; leaves: Float64Array }
type AiIso = { x: number[]; y: number[]; xmin: number; xmax: number } | null
// deno-lint-ignore no-explicit-any
type AiConf = Record<string, any>
type MilkAi = {
  version: string; B: AiConf
  m1: { cols: string[]; cap: number; ref_t: number; qhat: number; point: AiTrees; q10: AiTrees; q90: AiTrees; risk_cal: AiIso; input_ranges: Record<string, [number, number]> }
  m2: { cols: string[]; scale: number; max_pct: number; qhat: number; clf: AiTrees; cal: AiIso; q10: AiTrees; q50: AiTrees; q90: AiTrees; input_ranges: Record<string, [number, number]> }
}
export type MilkReading = { ph: unknown; tds: unknown; temp: unknown }
export type MilkOptions = { hoursSinceListing?: number | null; storageTempC?: number | null; deviceCal?: { serial: string; ph_offset: number; ec25_gain: number } | null; deviceSerial?: string | null; previous?: MilkReading | null }
const MILK_TYPES = ['cow', 'buffalo', 'mixed']
const SEVERITY: Record<string, number> = { ACCEPT: 0, ACCEPT_PROCESS_SOON: 1, HOLD: 2, RETEST: 3, REJECT: 4 }
const Q10_COEF = 0.128

export function parseMilkAi(text: string): MilkAi {
  const j = JSON.parse(text)
  if (j.format !== 'apnadairy-milk-ai') throw new Error('unknown model file')
  const trees = (t: AiConf): AiTrees => ({ scale: t.scale, bias: t.bias, nan: t.nan, depth: t.depth, feat: Int32Array.from(t.feat), border: Float32Array.from(t.border), leaves: Float64Array.from(t.leaves) })
  return {
    version: j.version, B: j.baselines,
    m1: { ...j.m1, point: trees(j.m1.point), q10: trees(j.m1.q10), q90: trees(j.m1.q90) },
    m2: { ...j.m2, clf: trees(j.m2.clf), q10: trees(j.m2.q10), q50: trees(j.m2.q50), q90: trees(j.m2.q90) },
  }
}

// ---------- python-compatible numbers ----------
// python's round(): the exact value rounded, exact ties to the even digit (javascript's toFixed sends ties up)
function pyRound(x: number, n = 0): number {
  if (!Number.isFinite(x)) return x
  const s = Math.abs(x).toFixed(n + 25), dot = s.indexOf('.'), tail = s.slice(dot + 1 + n)
  let r: number
  if (/^50*$/.test(tail)) {
    const cut = s.slice(0, n ? dot + 1 + n : dot), last = Number(cut[cut.length - 1])
    r = Number(cut) + (last % 2 ? 10 ** -n : 0)
    r = Number(r.toFixed(n))
  } else r = Number(Math.abs(x).toFixed(n))
  return x < 0 ? -r : r
}
// python f"{x:.nf}" (keeps the minus sign of a negative value that rounds to zero, like python)
const f = (x: number, n: number) => { const s = pyRound(x, n).toFixed(n); return (x < 0 || Object.is(x, -0)) && Number(s) === 0 ? '-' + s : s }
// the normal distribution's cumulative chance (scipy.stats.norm.cdf), to full double precision
function erfc(x: number): number {
  if (Number.isNaN(x)) return NaN
  if (x < 0) return 2 - erfc(-x)
  if (x < 3) {   // erf series with only positive terms (no cancellation)
    let term = x, sum = x
    for (let n = 1; n < 200; n++) { term *= (2 * x * x) / (2 * n + 1); sum += term; if (term < sum * 1e-17) break }
    return 1 - (2 / Math.sqrt(Math.PI)) * Math.exp(-x * x) * sum
  }
  // continued fraction (modified Lentz) for large x
  const tiny = 1e-300
  let fr = x, C = x, D = 0
  for (let n = 1; n < 500; n++) {
    const a = n / 2
    D = x + a * D; D = Math.abs(D) < tiny ? tiny : D; D = 1 / D
    C = x + a / C; C = Math.abs(C) < tiny ? tiny : C
    const delta = C * D
    fr *= delta
    if (Math.abs(delta - 1) < 1e-16) break
  }
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / fr
}
const normCdf = (z: number) => 0.5 * erfc(-z / Math.SQRT2)

// ---------- the trees (catboost: feature as float32, x > border sets the bit) ----------
function trees(t: AiTrees, x: number[]): number {
  const xf = x.map((v) => Math.fround(v))
  let sum = 0, s = 0, l = 0
  for (let i = 0; i < t.depth.length; i++) {
    const d = t.depth[i]
    let idx = 0
    for (let k = 0; k < d; k++) {
      const fi = t.feat[s + k], v = xf[fi]
      if (Number.isNaN(v) ? t.nan[fi] : v > t.border[s + k]) idx |= 1 << k
    }
    sum += t.leaves[l + idx]
    s += d; l += 1 << d
  }
  return t.scale * sum + t.bias
}
// sklearn's isotonic calibrator: clip, then scipy interp1d (linear) over its points
function iso(c: AiIso, v: number): number {
  if (!c) return v
  const x = c.x, y = c.y, n = x.length
  v = Math.min(Math.max(v, c.xmin), c.xmax)
  let lo = 0, hi = n
  while (lo < hi) { const m = (lo + hi) >> 1; if (x[m] < v) lo = m + 1; else hi = m }   // first x >= v
  const h = Math.min(Math.max(lo, 1), n - 1), l = h - 1
  return ((y[h] - y[l]) / (x[h] - x[l])) * (v - x[l]) + y[l]
}

// ---------- rules (ai/final/grading.py) ----------
function freshnessScore(B: AiConf, ph: number, ec25: number, mt: string) {
  const b = B[mt]
  const p = ph >= b.ph_fresh_min ? 100 : (100 * (ph - b.ph_sour_limit)) / (b.ph_fresh_min - b.ph_sour_limit)
  const e = ec25 <= b.ec25_fresh_max ? 100 : 100 * (1 - (ec25 - b.ec25_fresh_max) / (b.ec25_mastitis_limit - b.ec25_fresh_max))
  return Math.max(1, Math.min(100, Math.min(p, e)))
}
function qualityFromScore(B: AiConf, s: number) {
  const t = B.decision_thresholds
  return s >= t.accept_min_freshness ? 'Good' : s >= t.caution_min_freshness ? 'Acceptable' : 'Poor'
}
function safetyFlags(B: AiConf, ph: number, ec25: number, temp: number, hours: number | null, mt: string): [string, string][] {
  const b = B[mt], s = B.safety_rules, out: [string, string][] = []
  if (ph < b.ph_sour_limit) out.push(['SOUR', `pH ${f(ph, 2)} is below the safe limit (${b.ph_sour_limit}) for ${mt} milk - it is souring.`])
  if (ph > b.ph_neutralizer_limit) out.push(['NEUTRALIZER_SUSPECTED', `pH ${f(ph, 2)} is far above normal for ${mt} milk - possible neutralizer (e.g. baking soda) added to mask souring.`])
  if (ec25 > b.ec25_mastitis_limit) out.push(['MASTITIS_SUSPECTED', `EC25 ${f(ec25, 2)} mS/cm is far above the normal range for ${mt} milk - possible mastitis/infection.`])
  if (hours !== null && temp > s.heat_stress_temp_c && hours > s.heat_stress_hours) {
    const lim = Number.isInteger(s.heat_stress_temp_c) ? s.heat_stress_temp_c.toFixed(1) : String(s.heat_stress_temp_c)
    out.push(['HEAT_STRESS', `Stored above ${lim}C for ${f(hours, 1)}h - heat-stressed.`])
  }
  return out
}
function readingChecks(B: AiConf, ph: number, ec25: number, mt: string): [string, string, string][] {
  const b = B[mt], c = B.shelf_life_model, tol = c.ph_probe_tolerance, out: [string, string, string][] = []
  if (b.ph_sour_limit <= ph && ph < b.ph_sour_limit + tol) {
    out.push(['PH_NEAR_SOUR_LIMIT', 'HOLD', `pH ${f(ph, 2)} is within probe error (±${tol}) of the sour limit ${b.ph_sour_limit} - confirm with an alcohol / clot-on-boiling test before accepting.`])
  }
  if (b.ph_fresh_max + c.ph_abnormal_high_margin < ph && ph <= b.ph_neutralizer_limit) {
    out.push(['PH_ABOVE_NORMAL', 'RETEST', `pH ${f(ph, 2)} is higher than normal ${mt} milk (max ${b.ph_fresh_max}). Rinse and re-calibrate the pH probe and retest; if it stays high, test for neutralizer.`])
  }
  if (ec25 < c.ec25_min_plausible_milk) {
    out.push(['EC_TOO_LOW_FOR_MILK', 'HOLD', `EC25 ${f(ec25, 2)} mS/cm is far below any normal milk (> ${c.ec25_min_plausible_milk}). Check the probe is fully immersed; if it is, the milk may be heavily watered.`])
  }
  return out
}
const ecOutside = (ec25: number, b: AiConf) => Math.max(0, b.ec25_fresh_min - ec25, ec25 - b.ec25_fresh_max)
function checkMilkType(B: AiConf, ph: number, ec25: number, claimed: string): string | null {
  const bc = B[claimed]
  if (!(bc.ph_fresh_min - 0.05 <= ph && ph <= bc.ph_fresh_max + 0.15)) return null
  if (ecOutside(ec25, bc) < 0.3) return null
  const cands = MILK_TYPES.filter((t) => t !== claimed && ecOutside(ec25, B[t]) === 0)
  if (!cands.length) return null
  const mid = (t: string) => Math.abs(ec25 - (B[t].ec25_fresh_min + B[t].ec25_fresh_max) / 2)
  const best = cands.reduce((a, t) => (mid(t) < mid(a) ? t : a))
  return `EC25 ${f(ec25, 2)} is outside the normal range for '${claimed}' milk but normal for '${best}' milk - check the milk type selected on the frontend.`
}
function withinFreshRange(B: AiConf, ph: number, ec25: number, mt: string) {
  const b = B[mt], c = B.shelf_life_model
  return ph >= b.ph_fresh_min - c.ph_probe_tolerance && ec25 <= b.ec25_fresh_max * (1 + c.ec25_fresh_tolerance_pct / 100)
}
function decide(B: AiConf, quality: string, fresh: number, shelf: number, risk: number, flags: [string, string][], checks: [string, string, string][], inRange: boolean): [string, string] {
  const c = B.shelf_life_model, t = B.decision_thresholds
  if (flags.length) return ['REJECT', flags.map((x) => x[1]).join('; ')]
  const retest = checks.filter((x) => x[1] === 'RETEST').map((x) => x[2])
  if (retest.length) return ['RETEST', retest.join(' ')]
  const hold = checks.filter((x) => x[1] === 'HOLD').map((x) => x[2])
  if (hold.length) return ['HOLD', hold.join(' ')]
  if (quality === 'Poor') return ['REJECT', `Freshness score ${f(fresh, 0)}/100 is too low (pH/EC show spoilage has started).`]
  if (shelf < c.min_process_hours) return ['REJECT', `Expected to spoil within ${c.min_process_hours} h at the storage temperature (forecast ${f(shelf, 1)} h).`]
  if (quality === 'Good' && inRange && risk < t.accept_max_risk && shelf >= c.min_accept_hours) return ['ACCEPT', `Fresh, about ${f(shelf, 0)} h of shelf life at the storage temperature.`]
  if (quality === 'Good' && !inRange) return ['ACCEPT_PROCESS_SOON', `Usable but already slightly outside the normal fresh range (freshness ${f(fresh, 0)}/100); process within ${f(shelf, 0)} h at the storage temperature.`]
  if (quality === 'Good') return ['ACCEPT_PROCESS_SOON', `Fresh now but only about ${f(shelf, 0)} h at the storage temperature (${f(risk, 0)}% chance of spoiling within 12 h) - chill or process soon.`]
  return ['ACCEPT_PROCESS_SOON', `Freshness is declining (${f(fresh, 0)}/100); process or chill within ${f(shelf, 1)} h.`]
}

// ---------- model 1 (ai/final/features_m1.py, m1_model.py) ----------
const growth = (t: number, ref = 4) => Math.max(39.7 * Math.exp(-0.128 * t), 0.2) / Math.max(39.7 * Math.exp(-0.128 * ref), 0.2)
function m1Features(A: MilkAi, ph: number, ec: number, T: number, hours: number | null, mt: string): number[] {
  const b = A.B[mt], h = hours === null ? NaN : Math.max(hours, 0)
  const ecMid = (b.ec25_fresh_min + b.ec25_fresh_max) / 2
  const phDrop = (b.ph_fresh_min - ph) / (b.ph_fresh_min - b.ph_sour_limit)
  const ecRise = (ec - ecMid) / (b.ec25_mastitis_limit - ecMid)
  const load = h * Math.exp(Q10_COEF * (T - 4.0))
  return [phDrop, ecRise, freshnessScore(A.B, ph, ec, mt), Math.max(phDrop, 0) / (h + 1.0), Math.max(ecRise, 0) / (h + 1.0),
    T, h, Math.log1p(h), load, Math.log1p(load), mt === 'cow' ? 1 : 0, mt === 'buffalo' ? 1 : 0, mt === 'mixed' ? 1 : 0]
}
function m1Predict(A: MilkAi, x: number[], storage: number) {
  const m = A.m1, cap = (v: number) => Math.min(Math.max(Math.expm1(v), 0), m.cap)
  const mu = trees(m.point, x)
  const lo = Math.min(trees(m.q10, x) - m.qhat, mu), hi = Math.max(trees(m.q90, x) + m.qhat, mu)
  const ref = cap(mu), rlo = cap(lo), rhi = cap(hi), g = growth(storage, m.ref_t)
  const sigma = Math.max((hi - lo) / (2 * 1.2816), 0.05)
  const pRaw = normCdf((Math.log1p(12.0 / g) - mu) / sigma)
  const p = iso(m.risk_cal, pRaw)
  const clip = (v: number) => Math.min(Math.max(v, 0), m.cap)
  return { shelf: clip(ref * g), lo: clip(rlo * g), hi: clip(rhi * g), ref4c: ref, risk: 100 * p }
}
function assess(A: MilkAi, ph: number, ec25: number, T: number, hours: number | null, mt: string, storage: number, warnings: string[]) {
  const B = A.B
  const fresh = pyRound(freshnessScore(B, ph, ec25, mt), 1)
  const quality = qualityFromScore(B, fresh)
  const x = m1Features(A, ph, ec25, T, hours, mt)
  const st = m1Predict(A, x, storage), sm = m1Predict(A, x, T)
  let shelf = st.shelf, lo = st.lo, hi = st.hi, chilled = st.ref4c, sample = sm.shelf, risk = st.risk
  if (quality === 'Poor') { shelf = lo = hi = chilled = sample = 0; risk = 100 }
  const flags = safetyFlags(B, ph, ec25, T, hours, mt)
  const checks = flags.length ? [] : readingChecks(B, ph, ec25, mt)
  const [decision, message] = decide(B, quality, fresh, shelf, risk, flags, checks, withinFreshRange(B, ph, ec25, mt))
  const w = [...warnings]
  const tw = checkMilkType(B, ph, ec25, mt)
  if (tw) w.push(tw)
  return { decision, message, fresh, quality, shelf, lo, hi, chilled, sample, risk, flags: flags.map((x) => x[0]), checks: checks.map((x) => x[0]), warnings: w }
}
const aiNum = (v: unknown): number => {
  if (v === null || v === undefined || v === '') throw new Error('missing value')
  const n = typeof v === 'number' ? v : Number(String(v).trim())
  if (typeof v !== 'number' && String(v).trim().toLowerCase() === 'nan') throw new Error('not a number')
  if (!Number.isFinite(n)) throw new Error('not a number')
  return n
}
function invalid(A: MilkAi, reason: string, mt: string | null, hours: number | null = null, temperature: number | null = null, ph: number | null = null, ec25: number | null = null, code = 'SENSOR_FAULT') {
  return { status: 'INVALID_READING', decision: 'RETEST', milk_type: mt, hours_since_listing: hours, temperature, ph, ec25, freshness_score: null, quality: null,
    remaining_shelf_life_hours: null, remaining_shelf_life_hours_low: null, remaining_shelf_life_hours_high: null, shelf_life_if_chilled_hours: null,
    shelf_life_at_sample_temp_hours: null, storage_temp_c: null, spoilage_risk_12h: null, model_version: A.version, flags: [code], checks: [] as string[], message: reason, warnings: [] as string[] }
}
export function predictFromReading(A: MilkAi, reading: MilkReading, milkType: string, o: MilkOptions = {}) {
  const B = A.B, S = B.sensor_limits, CFG = B.shelf_life_model
  let mtIn = String(milkType ?? 'unknown').toLowerCase().trim()
  const warnings: string[] = []
  if (!MILK_TYPES.includes(mtIn)) {
    if (!['unknown', '', 'none', 'not sure'].includes(mtIn)) warnings.push(`Milk type '${milkType}' not recognised - assessed against all types (most cautious result).`)
    mtIn = 'unknown'
  }
  let temperature: number, phRaw: number, tds: number, ec25Raw: number
  try { temperature = aiNum(reading.temp); phRaw = aiNum(reading.ph) } catch { return invalid(A, 'Reading is missing pH or temperature, or they are not numbers - retest.', mtIn) }
  if (reading.tds === null || reading.tds === undefined || reading.tds === '') return invalid(A, 'Reading has neither TDS nor EC25 - retest.', mtIn, null, temperature, phRaw)
  try { tds = aiNum(reading.tds) } catch { return invalid(A, 'TDS/EC value is not a number - retest.', mtIn, null, temperature, phRaw) }
  ec25Raw = tds / (0.64 * 1000) / (1 + 0.02 * (temperature - 25))
  let hours = o.hoursSinceListing ?? null
  const args = [mtIn, hours === null ? null : pyRound(hours, 2), temperature, phRaw, pyRound(ec25Raw, 3)] as const
  if (!(S.ph_min <= phRaw && phRaw <= S.ph_max)) return invalid(A, `pH ${f(phRaw, 2)} is impossible for milk - check/calibrate the pH probe.`, ...args)
  if (!(S.temp_min <= temperature && temperature <= S.temp_max)) return invalid(A, `Temperature ${f(temperature, 1)}C is out of sensor range - check the temperature probe.`, ...args)
  if (tds < S.tds_min || ec25Raw < S.ec25_min) return invalid(A, 'Conductivity is near zero - the probe is probably not in the milk.', ...args)
  if (hours !== null && hours < -0.1) return invalid(A, 'Test time is before the listing time - check the device clock / listing timestamp.', ...args, 'BAD_TIMESTAMP')
  if (o.previous) {
    let same = false
    try { same = Math.abs(aiNum(o.previous.ph) - phRaw) < 1e-9 && Math.abs(aiNum(o.previous.temp) - temperature) < 1e-9 && Math.abs(aiNum(o.previous.tds) - tds) < 1e-9 } catch { same = false }
    if (same) return invalid(A, 'Reading is identical to the previous one to the last digit - the device may be stuck or the same database row was analysed twice. Take a new reading.', ...args, 'DUPLICATE_READING')
  }
  if (hours !== null) hours = Math.max(hours, 0)
  else warnings.push('Listing time unknown - shelf life estimated without it (slightly less precise).')
  // calibration: the device's own first, else the per milk type offsets
  let ph: number, ec25: number, calUsed: string
  if (o.deviceCal) {
    ph = phRaw + (o.deviceCal.ph_offset ?? 0); ec25 = ec25Raw * (o.deviceCal.ec25_gain ?? 1); calUsed = `device ${o.deviceCal.serial}`
  } else {
    const cal = B.calibration_offsets[mtIn] ?? { ph_offset: 0, ec25_offset: 0 }
    ph = phRaw + cal.ph_offset; ec25 = ec25Raw + cal.ec25_offset
    calUsed = mtIn !== 'unknown' ? 'milk-type offsets' : 'none'
    if (o.deviceSerial) warnings.push(`Device ${o.deviceSerial} has no probe calibration yet - run calibrate_probe.py with known-fresh milk.`)
  }
  const storage = o.storageTempC === null || o.storageTempC === undefined ? temperature : aiNum(o.storageTempC)
  if (hours !== null && hours > S.trained_max_hours) warnings.push(`Milk is ${f(hours, 0)}h past listing; trained up to ${S.trained_max_hours}h - approximate.`)
  for (const [name, val] of [['ph', ph], ['ec25', ec25], ['temperature', temperature]] as [string, number][]) {
    const r = A.m1.input_ranges[name]
    if (r && !(r[0] <= val && val <= r[1])) warnings.push(`${name}=${f(val, 2)} is outside the training range (${f(r[0], 2)}..${f(r[1], 2)}).`)
  }
  let mt: string, r: ReturnType<typeof assess>
  if (mtIn === 'unknown') {
    const res: Record<string, ReturnType<typeof assess>> = {}
    for (const t of MILK_TYPES) res[t] = assess(A, ph, ec25, temperature, hours, t, storage, warnings)
    mt = MILK_TYPES.reduce((a, t) => {
      const ka = [SEVERITY[res[a].decision], -res[a].shelf], kt = [SEVERITY[res[t].decision], -res[t].shelf]
      return kt[0] > ka[0] || (kt[0] === ka[0] && kt[1] > ka[1]) ? t : a
    })
    r = res[mt]
    r.warnings = [...r.warnings, `Milk type not given - assessed as '${mt}' (most cautious of cow/buffalo/mixed).`]
  } else {
    mt = mtIn
    r = assess(A, ph, ec25, temperature, hours, mtIn, storage, warnings)
  }
  return {
    status: 'OK', decision: r.decision, milk_type: mt, milk_type_input: milkType,
    hours_since_listing: hours === null ? null : pyRound(hours, 2), temperature, ph: pyRound(ph, 2), ec25: pyRound(ec25, 3),
    freshness_score: r.fresh, quality: r.quality,
    remaining_shelf_life_hours: pyRound(r.shelf, 1), remaining_shelf_life_hours_low: pyRound(r.lo, 1), remaining_shelf_life_hours_high: pyRound(r.hi, 1),
    shelf_life_if_chilled_hours: pyRound(r.chilled, 1), shelf_life_at_sample_temp_hours: pyRound(r.sample, 1), storage_temp_c: pyRound(storage, 2),
    spoilage_risk_12h: pyRound(r.risk, 1), model_version: A.version, calibration_applied: calUsed,
    flags: r.flags, checks: r.checks, message: r.message, warnings: r.warnings,
  }
}

// ---------- model 2: water (ai/final/features_m2.py, m2_model.py, water_model.py) ----------
function m2One(A: MilkAi, ph: number, ec: number, T: number, hours: number | null, mt: string) {
  const B = A.B, b = B[mt], m = A.m2, h = hours === null || Number.isNaN(hours) ? NaN : hours
  const ecMid = (b.ec25_fresh_min + b.ec25_fresh_max) / 2
  const lowest = Math.min(...MILK_TYPES.map((t) => B[t].ec25_fresh_min))
  const x = [ec / ecMid, Math.max(b.ec25_fresh_min - ec, 0) / ecMid, (ec - lowest) / ecMid, (b.ph_fresh_min - ph) / (b.ph_fresh_min - b.ph_sour_limit),
    Math.max(ph - b.ph_fresh_max, 0), T, Number.isNaN(h) ? NaN : Math.max(h, 0), Math.log1p((Number.isNaN(h) ? NaN : Math.max(h, 0)) * Math.exp(Q10_COEF * (T - 4.0))),
    mt === 'cow' ? 1 : 0, mt === 'buffalo' ? 1 : 0, mt === 'mixed' ? 1 : 0]
  const raw = 1 / (1 + Math.exp(-trees(m.clf, x)))
  const prob = iso(m.cal, raw), k = m.scale, cl = (v: number) => Math.min(Math.max(v, 0), m.max_pct)
  const est = cl(k * trees(m.q50, x))
  let lo = cl(k * (trees(m.q10, x) - m.qhat)), hi = cl(k * (trees(m.q90, x) + m.qhat))
  lo = Math.min(lo, est); hi = Math.max(hi, est)
  return { prob: 100 * prob, water_pct: est, water_pct_low: lo, water_pct_high: hi }
}
export function predictWater(A: MilkAi, ph: number, ec25: number, T: number, hours: number | null, mt: string, mtInput?: string | null) {
  const W = A.B.water_model, warnings: string[] = []
  const decision = (c: number) => (c >= W.reject_min_confidence ? 'REJECT' : c >= W.hold_min_confidence ? 'HOLD' : 'OK')
  const level = (c: number) => (c >= W.reject_min_confidence ? 'High' : c >= W.hold_min_confidence ? 'Medium' : 'Low')
  const unknown = !MILK_TYPES.includes(String(mtInput || mt || '').toLowerCase().trim())
  let r: ReturnType<typeof m2One>
  if (unknown) {
    const per: Record<string, ReturnType<typeof m2One>> = {}
    for (const t of MILK_TYPES) per[t] = m2One(A, ph, ec25, T, hours, t)
    if (new Set(MILK_TYPES.map((t) => decision(per[t].prob))).size > 1) {
      const top = MILK_TYPES.reduce((a, t) => (per[t].prob > per[a].prob ? t : a))
      const x = per[top], conf = pyRound(Math.min(x.prob, W.reject_min_confidence - 0.1), 1)
      const msg = 'Milk type not given and the water result depends on it: ' + MILK_TYPES.map((t) => `${t} ${f(per[t].prob, 0)}%`).join(', ') + '. Select the milk type and retest, or verify with a lactometer.'
      return { water_confidence: Math.max(conf, W.hold_min_confidence), water_level: 'Medium', estimated_water_pct: pyRound(x.water_pct, 1), water_pct_low: pyRound(x.water_pct_low, 1),
        water_pct_high: pyRound(x.water_pct_high, 1), water_decision: 'HOLD', water_message: msg, warnings: [msg], model_version: A.version }
    }
    r = per[mt] ?? per[MILK_TYPES[0]]
    warnings.push('Milk type not given; the water result is the same for cow, buffalo and mixed milk.')
  } else r = m2One(A, ph, ec25, T, hours, mt)
  const conf = pyRound(Math.min(Math.max(r.prob, 0), 100), 1)
  const est = pyRound(r.water_pct, 1), lo = pyRound(r.water_pct_low, 1), hi = pyRound(r.water_pct_high, 1), dec = decision(conf)
  const msg = dec === 'REJECT' ? `High chance of added water (${f(conf, 0)}% confidence); estimated about ${f(est, 0)}% water (range ${f(lo, 0)}-${f(hi, 0)}%).`
    : dec === 'HOLD' ? `Possible added water (${f(conf, 0)}% confidence); estimated about ${f(est, 0)}% water (range ${f(lo, 0)}-${f(hi, 0)}%). Verify with a lactometer test before accepting.`
    : `No sign of added water (${f(conf, 0)}% confidence of 10%+ water).`
  for (const [name, val] of [['ec25', ec25], ['ph', ph], ['temperature', T]] as [string, number][]) {
    const rg = A.m2.input_ranges[name]
    if (rg && !(rg[0] <= val && val <= rg[1])) warnings.push(`${name}=${f(val, 2)} is outside the water model's training range - treat as approximate.`)
  }
  return { water_confidence: conf, water_level: level(conf), estimated_water_pct: est, water_pct_low: lo, water_pct_high: hi, water_decision: dec, water_message: msg, warnings, model_version: A.version }
}

// ---------- both models and the final decision (ai/final/analyze_milk.py) ----------
export function analyzeMilk(A: MilkAi, reading: MilkReading, milkType: string, o: MilkOptions = {}) {
  const m1 = predictFromReading(A, reading, milkType, o)
  if (m1.status !== 'OK') return { final_decision: 'RETEST', final_reason: m1.message, model1: m1, model2: null, model_version: A.version }
  const ok = m1 as ReturnType<typeof predictFromReading> & { milk_type: string; ph: number; ec25: number; temperature: number }
  const m2 = predictWater(A, ok.ph, ok.ec25, ok.temperature, ok.hours_since_listing, ok.milk_type, milkType)
  let typeNote = ''
  if (m2.water_decision !== 'OK' && MILK_TYPES.includes(ok.milk_type)) {
    const others = MILK_TYPES.filter((t) => t !== ok.milk_type && A.B[t].ec25_fresh_min <= ok.ec25 && ok.ec25 <= A.B[t].ec25_fresh_max)
    if (others.length) typeNote = ` Note: this EC (${f(ok.ec25, 2)}) is normal for ${others.join(' / ')} milk - if the milk type was selected wrongly, retest with the correct type.`
  }
  let final: string, reason: string
  if (ok.decision === 'RETEST') { final = 'RETEST'; reason = ok.message }
  else if (ok.decision === 'REJECT') { final = 'REJECT'; reason = ok.message; if (m2.water_decision === 'REJECT') reason += ' Also: ' + m2.water_message }
  else if (m2.water_decision === 'REJECT') { final = 'REJECT'; reason = m2.water_message + typeNote; if (ok.checks.includes('EC_TOO_LOW_FOR_MILK')) reason += ' (If the probe was not fully in the milk, retest first.)' }
  else if (m2.water_decision === 'HOLD') { final = 'HOLD'; reason = m2.water_message + typeNote; if (ok.decision === 'HOLD') reason += ' ' + ok.message }
  else { final = ok.decision; reason = ok.message }
  return { final_decision: final, final_reason: reason, model1: m1, model2: m2, model_version: A.version }
}
// --- milk-ai-end ---

// --- demo-readings-start ---
// sample readings: only while an admin has switched a device to sample readings (iot_devices.demo_readings), a test does not read firebase.
// each new milk gets a random sample (mostly fresh, sometimes a problem); testing the same milk again within
// 30 minutes keeps that milk and only the small sensor noise changes. the values follow the milk type's normal
// ranges in the ai's settings (milk_baselines.json), so the ai answers the way it would for that milk.
export type DemoMilk = { kind: string; ph: number; ec25: number; temp: number }
const DEMO_MIX: Record<string, [string, number][]> = {
  collection: [['fresh', 60], ['getting_old', 14], ['watered', 11], ['little_water', 5], ['near_sour', 4], ['sour', 4], ['mastitis', 2]],
  stock: [['fresh', 70], ['getting_old', 25], ['sour', 5]],
}
const uni = (a: number, b: number) => a + Math.random() * (b - a)
function gauss() {
  let u = 0
  while (u === 0) u = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random())
}
const r2 = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d
export function demoMilk(B: AiConf, purpose: string, milkType: string): DemoMilk {
  const b = B[MILK_TYPES.includes(milkType) ? milkType : 'cow']
  const mix = DEMO_MIX[purpose] ?? DEMO_MIX.collection
  let pick = Math.random() * mix.reduce((a, [, w]) => a + w, 0), kind = mix[0][0]
  for (const [k, w] of mix) { if (pick < w) { kind = k; break } pick -= w }
  const temp = purpose === 'stock' ? uni(3, 6) : uni(21, 30)
  let ph = uni(b.ph_fresh_min + 0.03, b.ph_fresh_max - 0.03)
  let ec25 = uni(b.ec25_fresh_min + 0.25, b.ec25_fresh_max - 0.25)
  const water = (w: number) => { ph = ph + 0.35 * w * (7.2 - ph); ec25 = ec25 * (1 - w) }
  if (kind === 'getting_old') { ph = uni(b.ph_sour_limit + 0.09, b.ph_fresh_min - 0.07); ec25 = uni(b.ec25_fresh_max - 0.2, b.ec25_fresh_max + 0.15) }
  else if (kind === 'watered') water(uni(0.18, 0.35))
  else if (kind === 'little_water') water(uni(0.08, 0.14))
  else if (kind === 'near_sour') ph = uni(b.ph_sour_limit + 0.01, b.ph_sour_limit + 0.04)
  else if (kind === 'sour') { ph = uni(b.ph_sour_limit - 0.25, b.ph_sour_limit - 0.05); ec25 = uni(b.ec25_fresh_max - 0.2, b.ec25_fresh_max + 0.2) }
  else if (kind === 'mastitis') { ph = uni(b.ph_fresh_min - 0.02, b.ph_fresh_min + 0.06); ec25 = uni(b.ec25_mastitis_limit + 0.3, b.ec25_mastitis_limit + 1.0) }
  return { kind, ph: r2(ph, 3), ec25: r2(ec25, 3), temp: r2(temp, 2) }
}
// one sample from the "device": the milk plus a little sensor noise, sent the way the device sends it (raw tds)
export function demoSample(m: DemoMilk) {
  const t = m.temp + 0.15 * gauss()
  return { TEMP: r2(t, 2), PH: r2(m.ph + 0.012 * gauss(), 2), TDS: r2(m.ec25 * (1 + 0.02 * (t - 25)) * 640 * (1 + 0.006 * gauss()), 1) }
}
// --- demo-readings-end ---

// the ai file: downloaded once per cold start, checked, then kept in memory
const MILK_AI_FILE = 'models/apnadairy-ai-2026-12-06.bin'
const MILK_AI_SHA256 = 'd8ce9b1c006ef3e2cf22c431333fa67224a8c82e90d2be1c5768256cceca8d12'
async function fetchModelFile(path: string, override: string, sha: string) {
  const site = (Deno.env.get('SITE_URL') ?? 'https://apnadairy-psi.vercel.app').trim().replace(/\/$/, '')
  const url = (Deno.env.get(override) ?? `${site}/${path}`).trim()
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), 20000)
  try {
    const res = await fetch(url, { signal: stop.signal })
    if (!res.ok) throw new Error(`model file answered ${res.status}`)
    const gz = new Uint8Array(await res.arrayBuffer())
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', gz))).map((b) => b.toString(16).padStart(2, '0')).join('')
    if (hash !== sha) throw new Error('the model file does not match this version')
    return await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
  } finally {
    clearTimeout(timer)
  }
}
let milkAi: Promise<MilkAi> | null = null
function loadAi(): Promise<MilkAi> {
  if (!milkAi) {
    milkAi = fetchModelFile(MILK_AI_FILE, 'MILK_AI_FILE_URL', MILK_AI_SHA256).then(parseMilkAi)
    milkAi.catch(() => { milkAi = null })   // try again on the next test
  }
  return milkAi
}
// loads the ai ahead of the test (the test page calls this when it opens), and says whether it works
async function wakeAi() {
  try {
    const A = await loadAi()
    const r = analyzeMilk(A, { ph: 6.7, tds: 2900, temp: 22 }, 'cow', { storageTempC: 4 })
    return { ok: r.final_decision === 'ACCEPT', version: A.version }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}
const milkTypeOf = (v: unknown) => (typeof v === 'string' && MILK_TYPES.includes(v) ? v : 'unknown')
const hoursOf = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.max(Number(v), 0))
// the columns a device reading keeps (device_readings, supabase/49_final_ai.sql)
// deno-lint-ignore no-explicit-any
function aiColumns(r: any) {
  const m1 = r.model1, m2 = r.model2, ok = m1?.status === 'OK'
  return {
    final_decision: r.final_decision, final_reason: r.final_reason, model_version: r.model_version, ai: r, ai_error: null,
    m1_decision: m1?.decision ?? null, m1_quality: ok ? m1.quality : null, m1_freshness: ok ? m1.freshness_score : null,
    m1_shelf_life_h: ok ? m1.remaining_shelf_life_hours : null, shelf_life_low: ok ? m1.remaining_shelf_life_hours_low : null,
    shelf_life_high: ok ? m1.remaining_shelf_life_hours_high : null, shelf_life_if_chilled: ok ? m1.shelf_life_if_chilled_hours : null,
    storage_temp_c: ok ? m1.storage_temp_c : null, m1_spoilage_pct: ok ? m1.spoilage_risk_12h : null, m1_warnings: m1?.warnings ?? [], m1_error: null,
    m2_water: m2 ? m2.water_decision !== 'OK' : null, m2_water_pct: m2?.water_confidence ?? null, m2_confidence: null,
    estimated_water_pct: m2?.estimated_water_pct ?? null, water_pct_low: m2?.water_pct_low ?? null, water_pct_high: m2?.water_pct_high ?? null,
    water_decision: m2?.water_decision ?? null, m2_warnings: m2?.warnings ?? [], m2_error: null,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const SECONDS = Number(Deno.env.get('TEST_SECONDS') ?? 60), EVERY = Number(Deno.env.get('SAMPLE_EVERY') ?? 3)
    const body = await req.json().catch(() => ({}))
    // who is asking
    const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: { user } } = await admin.auth.getUser(jwt)
    if (!user) return reply({ error: 'Sign in again.' }, 401)
    const settings = async () => (await admin.from('platform_settings').select('storage_temp_c').maybeSingle()).data
    // waking the ai and the try-it page need no device: an approved center or an admin
    if (body.action === 'wake' || body.action === 'predict') {
      const { data: me } = await admin.from('profiles').select('role, status').eq('id', user.id).maybeSingle()
      if (!me || me.status !== 'active' || !['area_manager', 'super_admin'].includes(me.role)) return reply({ error: 'Not allowed.' }, 403)
      if (body.action === 'wake') return reply(await wakeAi())
      const s = await settings()
      try {
        const A = await loadAi()
        return reply({ analysis: analyzeMilk(A, { ph: body.ph, tds: body.tds, temp: body.temperature }, milkTypeOf(body.milk_type),
          { hoursSinceListing: hoursOf(body.hours), storageTempC: Number(s?.storage_temp_c ?? 4) }) })
      } catch (e) {
        return reply({ error: `The AI could not answer: ${(e as Error).message}` })
      }
    }

    // tests: a signed-in, approved milk center with a device
    const { data: center } = await admin.from('area_managers').select('id, verification_status')
      .eq('user_id', user.id).eq('type', 'milk_center').maybeSingle()
    if (!center || center.verification_status !== 'active') return reply({ error: 'Only an approved milk center can take readings.' }, 403)
    const { data: device } = await admin.from('iot_devices').select('*').eq('area_manager_id', center.id).maybeSingle()
    if (!device) return reply({ error: 'No IoT device is linked to your center yet. Ask ApnaDairy to assign one.' })
    if (!device.is_active) return reply({ error: `Device ${device.serial} is switched off by ApnaDairy.` })

    if (body.action === 'start') {
      const purpose = body.purpose === 'stock' ? 'stock' : 'collection'
      const key = typeof body.key === 'string' && body.key ? body.key.slice(0, 80) : null
      let demo: DemoMilk | null = null
      if (device.demo_readings === true) {
        // the same milk tested again within 30 minutes is the same sample
        if (key) {
          const { data: last } = await admin.from('reading_sessions').select('demo').eq('area_manager_id', center.id)
            .eq('purpose', purpose).eq('demo_key', key).not('demo', 'is', null)
            .gte('started_at', new Date(Date.now() - 30 * 60e3).toISOString()).order('started_at', { ascending: false }).limit(1).maybeSingle()
          demo = (last?.demo as DemoMilk) ?? null
        }
        if (!demo) demo = demoMilk((await loadAi()).B, purpose, milkTypeOf(body.milk_type))
      }
      const { data: s, error } = await admin.from('reading_sessions')
        .insert({ area_manager_id: center.id, device_serial: device.serial, seconds: SECONDS, purpose, demo_key: key, demo }).select().single()
      if (error) return reply({ error: error.message }, 500)
      return reply({ session: s.id, seconds: SECONDS, every: EVERY, serial: device.serial })
    }
    // sample and finish work on an open session of this center
    const { data: s } = await admin.from('reading_sessions').select('*').eq('id', body.session ?? '').maybeSingle()
    if (!s || s.area_manager_id !== center.id) return reply({ error: 'This test was not found. Start the reading again.' })
    if (s.finished_at) return reply({ error: 'This test is already finished. Start a new reading.' })
    const age = (Date.now() - new Date(s.started_at).getTime()) / 1000
    if (body.action === 'sample') {
      if (age > s.seconds + 60) return reply({ error: 'This test took too long. Start the reading again.' })
      const { count } = await admin.from('device_samples').select('id', { count: 'exact', head: true }).eq('session_id', s.id)
      if ((count ?? 0) >= Math.ceil(s.seconds / 2) + 10) return reply({ error: 'This test has enough readings. Finish it.' })
      let raw: Record<string, unknown>
      if (s.demo) {
        raw = demoSample(s.demo as DemoMilk)
      } else {
        const secret = Deno.env.get('FIREBASE_SECRET')?.trim()
        const base = `${device.db_url.replace(/\/$/, '')}/${device.path}.json`
        let res = await fetch(secret ? `${base}?auth=${encodeURIComponent(secret)}` : base)
        // firebase refused the key: the readings may still be open to read without it
        if (res.status === 401 && secret) { const open = await fetch(base); if (open.ok) res = open }
        if (res.status === 401) {
          return reply({ error: 'Firebase refused the device key (401). Copy the database secret from the Firebase console (Project settings, Service accounts, Database secrets) into Supabase, Edge Functions, Secrets, FIREBASE_SECRET, then take the reading again.' })
        }
        if (!res.ok) return reply({ error: `Could not reach the device database (${res.status}).` })
        raw = await res.json()
        if (!raw || typeof raw !== 'object') return reply({ error: 'The device has not sent any reading yet.' })
      }
      const smp = parseSample(raw)
      const { data: row, error } = await admin.from('device_samples').insert({ session_id: s.id, raw, ...smp }).select().single()
      if (error) return reply({ error: error.message }, 500)
      return reply({ sample: row })
    }
    if (body.action === 'finish') {
      // a test must run its full time, so it cannot be cut short to dodge the average
      if (age < s.seconds * 0.9) return reply({ error: `The test needs the full ${s.seconds} seconds.` })
      const { data: samples } = await admin.from('device_samples').select('*').eq('session_id', s.id).order('taken_at')
      const list = (samples ?? []).map((x) => ({ ...x, temperature_c: num(x.temperature_c), ph: num(x.ph), tds_ppm: num(x.tds_ppm) }))
      const r = averageSamples(list, s.seconds)
      // a real tds sensor that already corrects to 25 °C: work back to ec at the milk's own temperature
      let tdsForAi = r.tds_ppm
      if (!s.demo && device.tds_at_25c && r.tds_ppm !== null && r.temperature_c !== null) {
        const ec25 = r.tds_ppm / 640
        r.ec25_ms = Math.round(ec25 * 1000) / 1000
        r.ec_ms = Math.round(ec25 * (1 + 0.02 * (r.temperature_c - 25)) * 1000) / 1000
        tdsForAi = r.tds_ppm * (1 + 0.02 * (r.temperature_c - 25))
      }
      const milkType = milkTypeOf(body.milk_type)
      // the ai on the averaged reading
      let ai: Record<string, unknown> = {}
      if (r.status === 'ok' && r.temperature_c !== null && r.ph !== null && tdsForAi !== null) {
        try {
          const A = await loadAi(), st = await settings()
          const { data: prev } = await admin.from('device_readings').select('temperature_c, ph, tds_ppm')
            .eq('device_serial', device.serial).eq('status', 'ok').order('received_at', { ascending: false }).limit(1).maybeSingle()
          const res = analyzeMilk(A, { ph: r.ph, tds: tdsForAi, temp: r.temperature_c }, milkType, {
            hoursSinceListing: hoursOf(body.hours), storageTempC: Number(st?.storage_temp_c ?? 4),
            deviceCal: { serial: device.serial, ph_offset: Number(device.ph_offset ?? 0), ec25_gain: Number(device.ec25_gain ?? 1) },
            previous: prev && !s.demo ? { ph: prev.ph, tds: prev.tds_ppm, temp: prev.temperature_c } : null,
          })
          ai = aiColumns(res)
        } catch (e) {
          ai = { ai_error: (e as Error).message.slice(0, 300) }
        }
      }
      const { data: row, error } = await admin.from('device_readings').insert({
        device_serial: device.serial, area_manager_id: center.id, session_id: s.id, milk_type: milkType === 'unknown' ? null : milkType,
        raw: { samples: list.length, last: samples?.at(-1)?.raw ?? null }, reading_at: new Date().toISOString(), ...r, ...ai,
      }).select().single()
      if (error) return reply({ error: error.message }, 500)
      await admin.from('reading_sessions').update({ finished_at: new Date().toISOString(), reading_id: row.id }).eq('id', s.id)
      return reply({ reading: row })
    }
    return reply({ error: 'Unknown action.' }, 400)
  } catch (e) {
    return reply({ error: `Reading failed: ${(e as Error).message}` }, 500)
  }
})
