// test_parity.mjs: the edge function's copy of the ai (supabase/functions/iot-reading/index.ts, between the
// milk-ai markers) must give exactly the same answers as ai/final/analyze_milk.py.
//   python make_parity_reference.py      (writes parity_reference.json)
//   node --experimental-strip-types test_parity.mjs [path/to/index.ts]
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(process.argv[2] ?? join(here, '../../supabase/functions/iot-reading/index.ts'), 'utf8')
const block = src.slice(src.indexOf('// --- milk-ai-start ---'), src.indexOf('// --- milk-ai-end ---'))
if (!block) throw new Error('milk-ai markers not found')
const dir = mkdtempSync(join(tmpdir(), 'milkai-'))
writeFileSync(join(dir, 'milk_ai.ts'), block)
const ai = await import(pathToFileURL(join(dir, 'milk_ai.ts')).href)
const model = ai.parseMilkAi(gunzipSync(readFileSync(join(here, '../../public/models/apnadairy-ai-2026-12-06.bin'))).toString('utf8'))
const ref = JSON.parse(readFileSync(join(here, 'parity_reference.json'), 'utf8'))

const diffs = []
const same = (a, b, path) => {
  if (typeof a === 'number' && typeof b === 'number') { if (a !== b && !(Number.isNaN(a) && Number.isNaN(b))) diffs.push([path, a, b]); return }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) { diffs.push([path, a, b]); return }
    a.forEach((x, i) => same(x, b[i], `${path}[${i}]`)); return
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of Object.keys(a)) if (k !== 'milk_type_input') same(a[k], b[k], `${path}.${k}`)
    return
  }
  if (a !== b) diffs.push([path, a, b])
}
let bad = 0
const t0 = Date.now()
ref.forEach((c, i) => {
  const deviceCal = c.device === 'AD-IOT-25' ? { serial: 'AD-IOT-25', ph_offset: 0, ec25_gain: 1 } : null
  const r = ai.analyzeMilk(model, { ph: c.reading.PH, tds: c.reading.TDS, temp: c.reading.TEMP }, c.milk_type, {
    hoursSinceListing: c.seconds == null ? null : c.seconds / 3600, storageTempC: c.storage, deviceCal, deviceSerial: c.device,
    previous: c.previous ? { ph: c.previous.PH, tds: c.previous.TDS, temp: c.previous.TEMP } : null,
  })
  const before = diffs.length
  same(c.result, r, `#${i}`)
  if (diffs.length > before) bad++
})
const ms = (Date.now() - t0) / ref.length
const decisions = {}
for (const c of ref) decisions[c.result.final_decision] = (decisions[c.result.final_decision] ?? 0) + 1
console.log(`${ref.length} readings, ${JSON.stringify(decisions)}, ${ms.toFixed(2)} ms each`)
console.log(`${bad} readings with any difference (${diffs.length} fields)`)
for (const d of diffs.slice(0, 25)) console.log('  ', d[0], '| python:', JSON.stringify(d[1]), '| edge function:', JSON.stringify(d[2]))
process.exit(bad ? 1 : 0)
