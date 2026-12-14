// LiveMap — real map on web (Leaflet + OpenStreetMap tiles), honest
// fallback card on native (coordinates + "Open in Maps" deep link; no
// fake map, no invented position). Rider v2, 2026-12-13.
//
// Web: Leaflet JS comes from the `leaflet` npm dependency, loaded with a
// dynamic import inside useEffect so native bundles never execute it.
// Leaflet's stylesheet is injected from the unpkg CDN at runtime (same
// pinned version) instead of a static CSS import, which Metro would try
// to bundle for native too. Tiles: tile.openstreetmap.org, attribution
// shown on the map as OSM requires.
//
// Markers (Google fills, white letters): shop = green "S", customer = red "C", rider = blue "R"
// (dark letter), rider = blue "R". A dashed polyline joins shop ->
// customer when both are known. The rider marker moves in place as
// polling updates arrive (setLatLng, no map rebuild); bounds are fitted
// when the shop/customer points or the set of visible points changes.
// Any point may be null/absent — only real coordinates are drawn; with
// no points at all the honest empty card shows instead of a map.
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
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
  /** Map height in px (web map and native card share it as a minimum). */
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

const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';

export function LiveMap({ shop, customer, rider, height = 260 }: LiveMapProps): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const hostRef = useRef<View | null>(null);
  // Leaflet objects are untyped here (no @types/leaflet; see
  // src/types/leaflet.d.ts) — `any` is confined to this component.
  const mapRef = useRef<any>(null);
  const markersRef = useRef<Partial<Record<PointKind, any>>>({});
  const lineRef = useRef<any>(null);
  const fitKeyRef = useRef<string>('');
  const [mapFailed, setMapFailed] = useState(false);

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

  useEffect(() => {
    if (Platform.OS !== 'web' || !hasPoints) return;
    let cancelled = false;

    const iconFor = (L: any, kind: PointKind, label: string) => {
      const bg = kind === 'shop' ? fillGreen : kind === 'customer' ? fillRed : fillBlue;
      const fg = white; // white on fillGreen/fillRed/fillBlue = 5.02/4.77/4.51:1
      const letter = kind === 'shop' ? 'S' : kind === 'customer' ? 'C' : 'R';
      return L.divIcon({
        className: 'apnadairy-map-marker',
        html:
          `<div title="${label}" style="width:30px;height:30px;border-radius:50%;` +
          `background:${bg};color:${fg};border:2px solid ${white};` +
          `box-shadow:0 1px 4px ${overlay};display:flex;align-items:center;` +
          `justify-content:center;font:700 14px sans-serif;">${letter}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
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
        // On web the RN View ref is the underlying DOM node.
        const host = hostRef.current as unknown as HTMLElement;

        const wanted: Array<{ kind: PointKind; lat: number; lng: number; label: string }> = [];
        if (shopLat != null && shopLng != null) wanted.push({ kind: 'shop', lat: shopLat, lng: shopLng, label: shopLabel });
        if (custLat != null && custLng != null) wanted.push({ kind: 'customer', lat: custLat, lng: custLng, label: customerLabel });
        if (riderLat != null && riderLng != null) wanted.push({ kind: 'rider', lat: riderLat, lng: riderLng, label: riderLabel });
        if (wanted.length === 0) return;

        if (!mapRef.current) {
          const map = L.map(host, { scrollWheelZoom: false });
          L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          }).addTo(map);
          mapRef.current = map;
          // The host may have been laid out after Leaflet measured it.
          setTimeout(() => { try { map.invalidateSize(); } catch { /* gone */ } }, 50);
        }
        const map = mapRef.current;

        // Markers: create once per kind, then move in place — this is
        // what makes the rider marker glide as polling updates arrive.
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

        // Dashed shop -> customer route line (straight line, not a road
        // route — labelled by the markers, never claimed as directions).
        if (shopLat != null && shopLng != null && custLat != null && custLng != null) {
          const latlngs = [[shopLat, shopLng], [custLat, custLng]];
          if (lineRef.current) lineRef.current.setLatLngs(latlngs);
          else {
            lineRef.current = L.polyline(latlngs, {
              color: c.greenText, weight: 3, dashArray: '6 6', opacity: 0.8,
            }).addTo(map);
          }
        } else if (lineRef.current) {
          lineRef.current.remove();
          lineRef.current = null;
        }

        // Fit bounds when shop/customer move or the visible set changes;
        // rider-only moves just move the marker (no jarring refit).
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
  ]);

  // Tear the Leaflet map down on unmount so its DOM/listeners do not leak.
  useEffect(() => {
    return () => {
      try { mapRef.current?.remove(); } catch { /* already gone */ }
      mapRef.current = null;
      markersRef.current = {};
      lineRef.current = null;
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

  if (Platform.OS === 'web' && !mapFailed) {
    return (
      <View
        style={{
          borderColor: c.border, borderWidth: 1, borderRadius: 20,
          overflow: 'hidden', backgroundColor: c.surface,
        }}
      >
        <View ref={hostRef} testID="live-map" style={{ height, width: '100%' }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
          {points.map((p) => (
            <Text key={p.kind} style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted }}>
              {p.label}: {p.point.latitude.toFixed(5)}, {p.point.longitude.toFixed(5)}
            </Text>
          ))}
        </View>
      </View>
    );
  }

  // Native (or web map failed to load): honest fallback — exact
  // coordinates plus an "Open in Maps" deep link per point.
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
          {mapFailed ? t(STR.mapFailed) : t(STR.noLocationBody)}
        </Text>
      </View>
      {points.map((p) => (
        <View key={p.kind} style={{ marginTop: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text }}>
            {p.label}: {p.point.latitude.toFixed(5)}, {p.point.longitude.toFixed(5)}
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
