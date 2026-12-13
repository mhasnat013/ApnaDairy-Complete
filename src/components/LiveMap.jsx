// Live delivery map: Leaflet (npm `leaflet`) + OpenStreetMap tiles.
// Pins are real coordinates only — shop (deep green), customer (amber),
// rider (gold, pulsing) — and a dashed line shop -> rider -> customer.
// The rider pin moves in place as new positions poll in; the view fits
// all pins once, then leaves the manager's pan/zoom alone. With no real
// coordinates it renders nothing: callers show their honest empty state.
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const pin = (label, bg, fg = '#fffcf4', pulse = false) => L.divIcon({
  className: '',
  html: `<span style="display:grid;place-items:center;width:30px;height:30px;border-radius:999px;background:${bg};color:${fg};border:2.5px solid #fffcf4;box-shadow:0 2px 8px rgb(23 58 40/.45);font:700 12px system-ui,sans-serif;${pulse ? 'outline:3px solid rgb(226 169 59/.45);outline-offset:1px;' : ''}">${label}</span>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15],
})

const PINS = {
  shop: () => pin('S', '#1f4d36'),
  customer: () => pin('C', '#9a6511'),
  rider: () => pin('R', '#e2a93b', '#173a28', true),
}

const ok = (p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))

// points: { shop, customer, rider } each { lat, lng, label } or null
export default function LiveMap({ shop, customer, rider, height = 280 }) {
  const el = useRef(null)
  const map = useRef(null)
  const markers = useRef({})
  const line = useRef(null)
  const fitted = useRef(false)
  const points = { shop, customer, rider }
  const hasPoints = ['shop', 'customer', 'rider'].some((k) => ok(points[k]))
  const key = ['shop', 'customer', 'rider'].map((k) => (ok(points[k]) ? `${points[k].lat},${points[k].lng}` : '-')).join('|')

  useEffect(() => {
    if (!hasPoints || !el.current || map.current) return undefined
    map.current = L.map(el.current, { scrollWheelZoom: false })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map.current)
    return () => { map.current?.remove(); map.current = null; markers.current = {}; line.current = null; fitted.current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPoints])

  useEffect(() => {
    const m = map.current
    if (!m) return
    const present = []
    for (const kind of ['shop', 'customer', 'rider']) {
      const p = points[kind]
      if (ok(p)) {
        const at = [Number(p.lat), Number(p.lng)]
        present.push(at)
        if (markers.current[kind]) markers.current[kind].setLatLng(at)
        else markers.current[kind] = L.marker(at, { icon: PINS[kind]() }).addTo(m).bindTooltip(p.label ?? kind, { direction: 'top', offset: [0, -14] })
        if (p.label) markers.current[kind].setTooltipContent(p.label)
      } else if (markers.current[kind]) {
        markers.current[kind].remove()
        delete markers.current[kind]
      }
    }
    const route = ['shop', 'rider', 'customer'].filter((k) => ok(points[k])).map((k) => [Number(points[k].lat), Number(points[k].lng)])
    if (route.length > 1) {
      if (line.current) line.current.setLatLngs(route)
      else line.current = L.polyline(route, { color: '#1f4d36', weight: 3, dashArray: '6 6', opacity: 0.85 }).addTo(m)
    } else if (line.current) {
      line.current.remove()
      line.current = null
    }
    if (present.length && !fitted.current) {
      fitted.current = true
      if (present.length === 1) m.setView(present[0], 15)
      else m.fitBounds(L.latLngBounds(present).pad(0.25))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  if (!hasPoints) return null
  return (
    <div className="relative isolate overflow-hidden rounded-[14px] border border-line">
      <div ref={el} style={{ height }} className="w-full [&_.leaflet-container]:z-0" role="img"
        aria-label="Live map: shop, rider and customer positions" />
      <p className="flex flex-wrap gap-x-4 gap-y-1 bg-cream px-3 py-2 text-[12px] font-semibold text-muted">
        {ok(shop) && <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-forest align-[-1px]" />Shop</span>}
        {ok(rider) && <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-haldi align-[-1px]" />Rider (live)</span>}
        {ok(customer) && <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-amber align-[-1px]" />Customer</span>}
      </p>
    </div>
  )
}
