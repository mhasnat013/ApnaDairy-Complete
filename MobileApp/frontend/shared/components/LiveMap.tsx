// LiveMap — real map on web AND native (OpenStreetMap tiles), honest
// empty card when no real point is known yet.
//
// Web: Leaflet + OSM tiles (dynamic import so native never executes it).
// Native: OSM tile images positioned by Web-Mercator projection — no
// extra native map dependency, works in the EAS build as-is. Tiles:
// tile.openstreetmap.org, attribution shown as OSM requires.
//
// Markers (Google fills, white letters): shop = green "S", customer =
// red "C", rider = blue "R". Route lines: rider -> customer solid blue
// (the live leg the customer watches), shop -> customer dashed green.
// Lines are straight-line guides between real pins, never claimed as
// road directions. A chip shows the live rider -> customer distance
// whenever both pins are known. The rider marker moves as 5s polling
// updates arrive. Any point may be null — only real coordinates drawn.
import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Platform, Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { AppButton } from '@shared/components/common/AppButton';
import { Logo } from '@shared/components/common/Logo';

export interface MapPoint {
  latitude: number;
  longitude: number;
}

export interface LiveMapProps {
  shop?: MapPoint | null;
  customer?: MapPoint | null;
  rider?: MapPoint | null;
  /** Map height in px. */
  height?: number;
}

const STR = {
  shop: { en: 'Shop', ur: 'دکان' },
  customer: { en: 'Customer', ur: 'گاہک' },
  rider: { en: 'Rider', ur: 'رائیڈر' },
  openMaps: { en: 'Open in Maps', ur: 'نقشے میں کھولیں' },
  noLocation: { en: 'Location not available yet', ur: 'لوکیشن ابھی دستیاب نہیں ہے' },
  noLocationBody: {
    en: 'The map will appear here once a real location is shared.',
    ur: 'اصل لوکیشن شیئر ہوتے ہی نقشہ یہاں نظر آئے گا۔',
  },
  mapFailed: {
    en: 'The map could not load. The locations below are still exact.',
    ur: 'نقشہ لوڈ نہیں ہو سکا۔ نیچے دی گئی لوکیشنز درست ہیں۔',
  },
  riderAway: { en: 'Rider is', ur: 'رائیڈر' },
  kmAway: { en: 'km away', ur: 'کلومیٹر دور ہے' },
  mAway: { en: 'm away', ur: 'میٹر دور ہے' },
  findingPlace: { en: 'Finding place…', ur: 'جگہ تلاش ہو رہی ہے…' },
};

type PointKind = 'shop' | 'customer' | 'rider';

function valid(p: MapPoint | null | undefined): p is MapPoint {
  return (
    !!p &&
    Number.isFinite(p.latitude) &&
    Number.isFinite(p.longitude) &&
    p.latitude >= -90 &&
    p.latitude <= 90 &&
    p.longitude >= -180 &&
    p.longitude <= 180
  );
}

/** Straight-line km between two real pins (haversine). */
function distanceKm(a: MapPoint, b: MapPoint): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const TILE = 256;

/** Web-Mercator world pixel coordinates at a zoom level. */
function project(p: MapPoint, zoom: number): { x: number; y: number } {
  const world = TILE * 2 ** zoom;
  const latRad = (Math.max(-85.05, Math.min(85.05, p.latitude)) * Math.PI) / 180;
  return {
    x: ((p.longitude + 180) / 360) * world,
    y: ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * world,
  };
}

// Reverse-geocoded place names (road, area, city) so the frontend shows
// WHERE a person is, not raw coordinates. Nominatim (OSM data), cached by
// ~100m grid so a moving rider refetches only after real movement.
const placeCache = new Map<string, string>();

async function placeNameFor(point: MapPoint): Promise<string | null> {
  const key = `${point.latitude.toFixed(3)},${point.longitude.toFixed(3)}`;
  const cached = placeCache.get(key);
  if (cached) return cached;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${point.latitude}&lon=${point.longitude}&zoom=18&addressdetails=1`,
      { headers: { 'User-Agent': 'ApnaDairy/1.4.18 (FYP delivery tracking)', 'Accept-Language': 'en' } },
    );
    if (!res.ok) return null;
    const data: any = await res.json();
    const a = data?.address ?? {};
    const parts = [
      a.road || a.pedestrian || a.footway || data?.name,
      a.neighbourhood || a.suburb || a.quarter || a.commercial,
      a.city || a.town || a.village,
    ].filter((x: unknown): x is string => typeof x === 'string' && x.length > 0);
    const name = [...new Set(parts)].join(', ');
    if (!name) return null;
    placeCache.set(key, name);
    return name;
  } catch {
    return null;
  }
}

export function LiveMap({ shop, customer, rider, height = 260 }: LiveMapProps): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const hostRef = useRef<View | null>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<Partial<Record<PointKind, any>>>({});
  const routeRef = useRef<any>(null);
  const shopLineRef = useRef<any>(null);
  const fitKeyRef = useRef<string>('');
  const [mapFailed, setMapFailed] = useState(false);
  const [nativeWidth, setNativeWidth] = useState(0);
  const [placeNames, setPlaceNames] = useState<Partial<Record<PointKind, string>>>({});

  const points: Array<{ kind: PointKind; point: MapPoint; label: string }> = [];
  if (valid(shop)) points.push({ kind: 'shop', point: shop, label: t(STR.shop) });
  if (valid(customer)) points.push({ kind: 'customer', point: customer, label: t(STR.customer) });
  if (valid(rider)) points.push({ kind: 'rider', point: rider, label: t(STR.rider) });

  const shopLat = valid(shop) ? shop.latitude : null;
  const shopLng = valid(shop) ? shop.longitude : null;
  const custLat = valid(customer) ? customer.latitude : null;
  const custLng = valid(customer) ? customer.longitude : null;
  const riderLat = valid(rider) ? rider.latitude : null;
  const riderLng = valid(rider) ? rider.longitude : null;
  const hasPoints = points.length > 0;
  const shopLabel = t(STR.shop);
  const customerLabel = t(STR.customer);
  const riderLabel = t(STR.rider);
  const fillBlue = c.fillBlue;
  const fillGreen = c.fillGreen;
  const fillRed = c.fillRed;
  const white = c.white;
  const overlay = c.overlay;
  const greenText = c.greenText;
  const riderKm =
    valid(rider) && valid(customer) ? distanceKm(rider, customer) : null;

  // Place names for every pin, refreshed when a pin moves ~100m.
  const shopKey = shopLat != null && shopLng != null ? `${shopLat.toFixed(3)},${shopLng.toFixed(3)}` : '';
  const custKey = custLat != null && custLng != null ? `${custLat.toFixed(3)},${custLng.toFixed(3)}` : '';
  const riderKey = riderLat != null && riderLng != null ? `${riderLat.toFixed(3)},${riderLng.toFixed(3)}` : '';
  useEffect(() => {
    let cancelled = false;
    const jobs: Array<[PointKind, MapPoint]> = [];
    if (shopLat != null && shopLng != null) jobs.push(['shop', { latitude: shopLat, longitude: shopLng }]);
    if (custLat != null && custLng != null) jobs.push(['customer', { latitude: custLat, longitude: custLng }]);
    if (riderLat != null && riderLng != null) jobs.push(['rider', { latitude: riderLat, longitude: riderLng }]);
    for (const [kind, point] of jobs) {
      void placeNameFor(point).then((name) => {
        if (!cancelled && name) {
          setPlaceNames((prev) => (prev[kind] === name ? prev : { ...prev, [kind]: name }));
        }
      });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopKey, custKey, riderKey]);

  // ---- Web: Leaflet map, markers move in place, route lines update ----
  useEffect(() => {
    if (Platform.OS !== 'web' || !hasPoints) return;
    let cancelled = false;

    const iconFor = (L: any, kind: PointKind, label: string) => {
      const bg = kind === 'shop' ? fillGreen : kind === 'customer' ? fillRed : fillBlue;
      const letter = kind === 'shop' ? 'S' : kind === 'customer' ? 'C' : 'R';
      return L.divIcon({
        className: 'apnadairy-map-marker',
        html:
          `<div title="${label}" style="width:30px;height:30px;border-radius:50%;` +
          `background:${bg};color:${white};border:2px solid ${white};` +
          `box-shadow:0 1px 4px ${overlay};display:flex;align-items:center;` +
          `justify-content:center;font:700 14px sans-serif;">${letter}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
    };

    const syncLine = (
      L: any,
      map: any,
      ref: React.MutableRefObject<any>,
      from: [number, number] | null,
      to: [number, number] | null,
      options: Record<string, unknown>,
    ) => {
      if (from && to) {
        if (ref.current) {
          ref.current.setLatLngs([from, to]);
          ref.current.setStyle(options);
        } else {
          ref.current = L.polyline([from, to], options).addTo(map);
        }
      } else if (ref.current) {
        ref.current.remove();
        ref.current = null;
      }
    };

    const sync = async () => {
      try {
        if (typeof document !== 'undefined' && !document.querySelector('link[data-apnadairy-leaflet]')) {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = LEAFLET_CSS;
          link.setAttribute('data-apnadairy-leaflet', '1');
          document.head.appendChild(link);
        }
        const mod: any = await import('leaflet');
        const L = mod?.default ?? mod;
        if (cancelled || !hostRef.current) return;
        const host = hostRef.current as unknown as HTMLElement;

        const wanted: Array<{ kind: PointKind; lat: number; lng: number; label: string }> = [];
        if (shopLat != null && shopLng != null) wanted.push({ kind: 'shop', lat: shopLat, lng: shopLng, label: shopLabel });
        if (custLat != null && custLng != null) wanted.push({ kind: 'customer', lat: custLat, lng: custLng, label: customerLabel });
        if (riderLat != null && riderLng != null) wanted.push({ kind: 'rider', lat: riderLat, lng: riderLng, label: riderLabel });
        if (wanted.length === 0) return;

        if (!mapRef.current) {
          const map = L.map(host, { scrollWheelZoom: false });
          L.tileLayer('https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          }).addTo(map);
          mapRef.current = map;
          setTimeout(() => { try { map.invalidateSize(); } catch { /* gone */ } }, 50);
        }
        const map = mapRef.current;

        for (const w of wanted) {
          const existing = markersRef.current[w.kind];
          if (existing) {
            existing.setLatLng([w.lat, w.lng]);
            existing.setIcon(iconFor(L, w.kind, w.label));
          } else {
            markersRef.current[w.kind] = L.marker([w.lat, w.lng], { icon: iconFor(L, w.kind, w.label) })
              .addTo(map)
              .bindPopup(w.label);
          }
        }
        for (const kind of Object.keys(markersRef.current) as PointKind[]) {
          if (!wanted.some((w) => w.kind === kind)) {
            markersRef.current[kind]?.remove();
            delete markersRef.current[kind];
          }
        }

        const shopPt: [number, number] | null =
          shopLat != null && shopLng != null ? [shopLat, shopLng] : null;
        const custPt: [number, number] | null =
          custLat != null && custLng != null ? [custLat, custLng] : null;
        const riderPt: [number, number] | null =
          riderLat != null && riderLng != null ? [riderLat, riderLng] : null;
        // Live leg first (solid blue), shop -> customer dashed behind it.
        syncLine(L, map, shopLineRef, shopPt, custPt, {
          color: greenText, weight: 3, dashArray: '6 6', opacity: 0.7,
        });
        syncLine(L, map, routeRef, riderPt, custPt, {
          color: fillBlue, weight: 5, opacity: 0.95,
        });

        const fitKey = wanted.map((w) => w.kind).join(',') +
          `|${shopLat},${shopLng}|${custLat},${custLng}`;
        if (fitKey !== fitKeyRef.current) {
          fitKeyRef.current = fitKey;
          const bounds = L.latLngBounds(wanted.map((w) => [w.lat, w.lng]));
          map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
        }
        setMapFailed(false);
      } catch {
        if (!cancelled) setMapFailed(true);
      }
    };

    void sync();
    return () => { cancelled = true; };
  }, [
    hasPoints, shopLat, shopLng, custLat, custLng, riderLat, riderLng,
    shopLabel, customerLabel, riderLabel, fillBlue, fillGreen, fillRed, white,
    overlay, greenText,
  ]);

  useEffect(() => {
    return () => {
      try { mapRef.current?.remove(); } catch { /* already gone */ }
      mapRef.current = null;
      markersRef.current = {};
      routeRef.current = null;
      shopLineRef.current = null;
      fitKeyRef.current = '';
    };
  }, []);

  if (!hasPoints) {
    return (
      <View
        testID="live-map-empty"
        style={{
          backgroundColor: c.surface, borderColor: c.border, borderWidth: 1,
          borderRadius: 20, padding: 16, alignItems: 'center',
        }}
      >
        <Logo size={44} />
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginTop: 8, textAlign: 'center' }}>
          {t(STR.noLocation)}
        </Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 4, textAlign: 'center' }}>
          {t(STR.noLocationBody)}
        </Text>
      </View>
    );
  }

  const distanceChip = riderKm != null ? (
    <View
      style={{
        position: 'absolute', top: 10, left: 10, zIndex: 5,
        backgroundColor: c.fillBlue, borderRadius: 999,
        paddingHorizontal: 12, paddingVertical: 6,
      }}
    >
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 13, color: c.white }}>
        {t(STR.riderAway)}{' '}
        {riderKm < 1
          ? `${Math.round(riderKm * 1000)} ${t(STR.mAway)}`
          : `${riderKm.toFixed(1)} ${t(STR.kmAway)}`}
      </Text>
    </View>
  ) : null;

  const legend = (
    <View style={{ paddingHorizontal: 12, paddingVertical: 8, gap: 4 }}>
      {points.map((p) => (
        <Text key={p.kind} style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.text }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold' }}>{p.label}: </Text>
          {placeNames[p.kind] ?? t(STR.findingPlace)}
        </Text>
      ))}
    </View>
  );

  if (Platform.OS === 'web' && !mapFailed) {
    return (
      <View
        style={{
          borderColor: c.border, borderWidth: 1, borderRadius: 20,
          overflow: 'hidden', backgroundColor: c.surface,
        }}
      >
        <View>
          <View ref={hostRef} testID="live-map" style={{ height, width: '100%' }} />
          {distanceChip}
        </View>
        {legend}
      </View>
    );
  }

  if (Platform.OS !== 'web') {
    // ---- Native: OSM tiles + projected markers/route, no native dep ----
    const width = nativeWidth || 320;
    // Highest zoom (10..17) where every point fits with padding.
    let zoom = 15;
    if (points.length > 1) {
      zoom = 10;
      for (let z = 17; z >= 10; z -= 1) {
        const projected = points.map((p) => project(p.point, z));
        const xs = projected.map((p) => p.x);
        const ys = projected.map((p) => p.y);
        if (
          Math.max(...xs) - Math.min(...xs) <= width - 72 &&
          Math.max(...ys) - Math.min(...ys) <= height - 72
        ) {
          zoom = z;
          break;
        }
      }
    }
    const projected = points.map((p) => ({ ...p, ...project(p.point, zoom) }));
    const centerX = (Math.min(...projected.map((p) => p.x)) + Math.max(...projected.map((p) => p.x))) / 2;
    const centerY = (Math.min(...projected.map((p) => p.y)) + Math.max(...projected.map((p) => p.y))) / 2;
    const originX = centerX - width / 2;
    const originY = centerY - height / 2;
    const tileCount = 2 ** zoom;
    const tiles: Array<{ key: string; uri: string; left: number; top: number }> = [];
    for (
      let tx = Math.floor(originX / TILE);
      tx <= Math.floor((originX + width) / TILE);
      tx += 1
    ) {
      for (
        let ty = Math.floor(originY / TILE);
        ty <= Math.floor((originY + height) / TILE);
        ty += 1
      ) {
        if (ty < 0 || ty >= tileCount) continue;
        const wrappedX = ((tx % tileCount) + tileCount) % tileCount;
        tiles.push({
          key: `${zoom}/${tx}/${ty}`,
          uri: `https://basemaps.cartocdn.com/rastertiles/voyager/${zoom}/${wrappedX}/${ty}.png`,
          left: tx * TILE - originX,
          top: ty * TILE - originY,
        });
      }
    }
    const screen = (kind: PointKind) => {
      const p = projected.find((entry) => entry.kind === kind);
      return p ? { x: p.x - originX, y: p.y - originY } : null;
    };
    const segment = (
      from: { x: number; y: number } | null,
      to: { x: number; y: number } | null,
      color: string,
      thickness: number,
      key: string,
    ) => {
      if (!from || !to) return null;
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (length < 1) return null;
      const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
      return (
        <View
          key={key}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: (from.x + to.x) / 2 - length / 2,
            top: (from.y + to.y) / 2 - thickness / 2,
            width: length,
            height: thickness,
            borderRadius: thickness / 2,
            backgroundColor: color,
            opacity: 0.9,
            transform: [{ rotate: `${angle}deg` }],
          }}
        />
      );
    };
    const markerColor = (kind: PointKind) =>
      kind === 'shop' ? c.fillGreen : kind === 'customer' ? c.fillRed : c.fillBlue;

    return (
      <View
        style={{
          borderColor: c.border, borderWidth: 1, borderRadius: 20,
          overflow: 'hidden', backgroundColor: c.surface,
        }}
      >
        <View
          testID="live-map-native"
          onLayout={(e) => setNativeWidth(e.nativeEvent.layout.width)}
          style={{ height, width: '100%', overflow: 'hidden', backgroundColor: c.surfaceAlt }}
        >
          {tiles.map((tile) => (
            <Image
              key={tile.key}
              source={{ uri: tile.uri, headers: { 'User-Agent': 'ApnaDairy/1.4.18 (Android; FYP delivery tracking)' } }}
              style={{
                position: 'absolute', left: tile.left, top: tile.top,
                width: TILE, height: TILE,
              }}
            />
          ))}
          {segment(screen('shop'), screen('customer'), c.greenText, 3, 'shop-customer')}
          {segment(screen('rider'), screen('customer'), c.fillBlue, 5, 'rider-customer')}
          {projected.map((p) => (
            <View
              key={p.kind}
              style={{
                position: 'absolute',
                left: p.x - originX - 15,
                top: p.y - originY - 15,
                width: 30, height: 30, borderRadius: 15,
                backgroundColor: markerColor(p.kind),
                borderWidth: 2, borderColor: c.white,
                alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.white }}>
                {p.kind === 'shop' ? 'S' : p.kind === 'customer' ? 'C' : 'R'}
              </Text>
            </View>
          ))}
          {distanceChip}
          <Text
            style={{
              position: 'absolute', right: 6, bottom: 4, fontSize: 9,
              color: c.textMuted, backgroundColor: c.surface, paddingHorizontal: 4,
            }}
          >
            © OpenStreetMap contributors © CARTO
          </Text>
        </View>
        {legend}
        {valid(rider) ? (
          <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
            <AppButton
              label={`${t(STR.openMaps)} — ${t(STR.rider)}`}
              variant="outline"
              size="sm"
              onPress={() => {
                void Linking.openURL(
                  `https://maps.google.com/?q=${rider.latitude},${rider.longitude}`,
                );
              }}
            />
          </View>
        ) : null}
      </View>
    );
  }

  // Web map failed to load: honest fallback — exact coordinates + links.
  return (
    <View
      testID="live-map-fallback"
      style={{
        backgroundColor: c.surface, borderColor: c.border, borderWidth: 1,
        borderRadius: 20, padding: 16,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Logo size={36} />
        <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted }}>
          {t(STR.mapFailed)}
        </Text>
      </View>
      {points.map((p) => (
        <View key={p.kind} style={{ marginTop: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text }}>
            {p.label}: {placeNames[p.kind] ?? t(STR.findingPlace)}
          </Text>
          <View style={{ marginTop: 6 }}>
            <AppButton
              label={`${t(STR.openMaps)} — ${p.label}`}
              variant="outline"
              size="sm"
              onPress={() => {
                void Linking.openURL(
                  `https://maps.google.com/?q=${p.point.latitude},${p.point.longitude}`,
                );
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}
