// Order status chip — themed through ThemeContext, no emojis, no hardcoded hex.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { statusLabel, statusTone, type TimelineEvent } from '@customer/services/orderService';

type Palette = ReturnType<typeof useTheme>['colors'];

type Tone = { bg: string; fg: string };

// Tone colors are built from the theme palette at call time (dark = true
// black background, light = bright forest + amber), never hardcoded.
export function statusColors(status: string, c: Palette): Tone {
  const s = typeof status === 'string' ? status : '';
  switch (statusTone(s)) {
    case 'warning':
      return { bg: c.amberTint, fg: c.amberDark };
    case 'accepted':
      return { bg: c.chatTint, fg: c.primary };
    case 'preparing':
      return { bg: c.surfaceAlt, fg: c.text };
    case 'info':
      return { bg: c.surfaceAlt, fg: c.verifiedBlue };
    case 'success':
      return { bg: c.successTint, fg: c.success };
    case 'danger':
      return { bg: c.dangerTint, fg: c.danger };
    default:
      return { bg: c.surfaceAlt, fg: c.textMuted };
  }
}

// Card tint for an order status: the same tone colors as the chip — the
// light tone background for the whole card and the tone foreground as its
// border — so the box matches its status pill.
export function statusCardStyle(status: string, c: Palette): {
  backgroundColor: string;
  borderColor: string;
  borderWidth: number;
} {
  const tone = statusColors(status, c);
  return { backgroundColor: tone.bg, borderColor: tone.fg, borderWidth: 1 };
}

// FIX: a non-string status falls through statusLabel to the raw value,
// which crashes <Text> when it is an object. Coerce first.
export function OrderStatusChip({ status }: { status: string }) {
  const { colors: c } = useTheme();
  const s = typeof status === 'string' ? status : '';
  const tone = statusColors(s, c);
  return (
    <View style={[styles.pill, { backgroundColor: tone.bg }]}>
      <Text style={[styles.text, { color: tone.fg }]}>{statusLabel(s)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start' },
  text: { fontSize: 12, fontFamily: 'BricolageGrotesque_700Bold' },
});

// ---------------------------------------------------------------------------
// v4 — shared order helpers (payment label + screenshot, Foodpanda timeline).
// Used by the customer order list, detail, and track screens so the three
// screens never drift apart. No new fetches: everything reads fields the
// API already returns. Easypaisa is never a label here (locked rule).
// ---------------------------------------------------------------------------

/** Human label for the order's own payment_method value — never hardcoded
 *  to one method. Unknown values fall back to a prettified raw value. */
export function paymentMethodLabel(method: string | null | undefined): string {
  const m = (method ?? '').trim().toLowerCase();
  if (m === 'cod' || m === 'cash_on_delivery' || m === 'cash') return 'Cash on Delivery';
  if (m === 'jazzcash') return 'JazzCash';
  if (m === 'bank_transfer') return 'Bank Transfer';
  if (m === 'card' || m === 'online_card' || m === 'online') return 'Online Card';
  if (!m) return '—';
  return m.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** Bank-transfer receipt image attached to the order, if the checkout
 *  attach flow stored one. The field name is still being confirmed by the
 *  payment worker, so check both candidates — screenshot first. Returns
 *  null for COD orders (no screenshot) and for orders without one. The
 *  parameter is deliberately wide: the Order type does not declare these
 *  fields yet, so the read is defensive and runtime-checked. */
export function paymentScreenshotUrl(order: object): string | null {
  const o = order as { payment_screenshot_url?: unknown; payment_proof_url?: unknown };
  const first = o.payment_screenshot_url;
  if (typeof first === 'string' && first.trim()) return first.trim();
  const second = o.payment_proof_url;
  if (typeof second === 'string' && second.trim()) return second.trim();
  return null;
}

// Foodpanda-style delivery steps, in the order the customer sees them.
// Derived ONLY from the order status + the timeline events the API already
// returns — a step with no data yet shows as "Not yet", never a fake time.
const STEP_KEYS = ['preparing', 'pickedUp', 'onTheWay', 'delivered', 'received'] as const;

// Status rank: pending 0, accepted 1, preparing 2, dispatched 3, delivered 4.
// Cancelled / rejected / unknown = -1 (journey ended).
function statusRank(status: string): number {
  return ['pending', 'accepted', 'preparing', 'dispatched', 'delivered'].indexOf(status);
}

// Step i is done once the order has passed its threshold rank:
//   being prepared  >= preparing (2)   ·   picked up  >= dispatched (3)
//   bringing it     >= delivered (4)   ·   delivered  >= delivered (4)
//   received        >= delivered (4) — delivered IS the receipt in this
//   system: the backend marks an order delivered when the customer has it.
const STEP_DONE_RANK = [2, 3, 4, 4, 4];

type RawTimelineEvent = TimelineEvent & { status?: string; note?: string; at?: string };

// The time for a step comes ONLY from a real timeline event whose
// type/status names that step's anchor status. No matching event = no
// time shown (never invented). "Bringing it" has no anchor event of its
// own — its time is the rider's latest live-location stamp when the
// caller has one, otherwise no time.
function stepTime(
  step: (typeof STEP_KEYS)[number],
  events: TimelineEvent[],
  liveUpdatedAt?: string | null,
): string | null {
  const anchors: Record<(typeof STEP_KEYS)[number], string[]> = {
    preparing: ['accepted', 'preparing'],
    pickedUp: ['dispatched'],
    onTheWay: [],
    delivered: ['delivered'],
    received: ['delivered'],
  };
  if (step === 'onTheWay') return liveUpdatedAt ?? null;
  const wanted = anchors[step];
  for (const ev of events) {
    const raw = ev as unknown as RawTimelineEvent;
    const key = (raw.status ?? raw.type ?? '').trim().toLowerCase();
    if (wanted.includes(key)) return raw.created_at ?? raw.at ?? null;
  }
  return null;
}

function stepTimeLabel(t: string | null): string | null {
  if (!t) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString();
}

const TIMELINE_STR = {
  preparing: { en: 'Order being prepared', ur: 'آرڈر تیار ہو رہا ہے' },
  pickedUp: { en: 'Order picked up', ur: 'آرڈر لے لیا گیا' },
  onTheWay: { en: 'Rider is bringing it', ur: 'رائیڈر آپ کا آرڈر لا رہا ہے' },
  delivered: { en: 'Rider delivered it', ur: 'رائیڈر نے آرڈر پہنچا دیا' },
  received: { en: 'You received it', ur: 'آپ کو آرڈر مل گیا' },
  inProgress: { en: 'In progress', ur: 'جاری ہے' },
  notYet: { en: 'Not yet', ur: 'ابھی نہیں' },
  ended: { en: 'Order journey ended.', ur: 'آرڈر کا سفر ختم ہو گیا۔' },
};

/** Foodpanda-style 5-step delivery timeline for one order.
 *  `events` = the order/delivery timeline events the API returned;
 *  `liveUpdatedAt` = the rider's latest live-location stamp, when the
 *  caller has one. Cancelled/rejected orders show every step pending
 *  with a journey-ended note.
 *  THEME 2026-12-09 — deep green + amber, zero pink: completed steps
 *  are a GREEN dot with an AMBER ring, the current step is AMBER,
 *  upcoming steps are muted. The check is c.white (white in both
 *  modes); c.card is deep green in dark mode and unreadable on green. */
export function DeliveryTimeline({ status, events, liveUpdatedAt }: {
  status: string;
  events?: TimelineEvent[];
  liveUpdatedAt?: string | null;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const rank = statusRank(status);
  const ended = rank < 0;
  const list = events ?? [];
  return (
    <View>
      {STEP_KEYS.map((key, i) => {
        const done = !ended && rank >= STEP_DONE_RANK[i];
        const current = !ended && !done && (i === 0 ? rank >= 0 : rank >= STEP_DONE_RANK[i - 1]);
        const time = done ? stepTimeLabel(stepTime(key, list, liveUpdatedAt)) : null;
        return (
          <View key={key} style={timelineStyles.row}>
            <View style={timelineStyles.rail}>
              <View
                style={[
                  timelineStyles.dot,
                  { backgroundColor: c.surfaceAlt, borderColor: c.line },
                  done && { backgroundColor: c.primary, borderColor: c.accent },
                  current && { backgroundColor: c.accent, borderColor: c.accent },
                ]}
              >
                {done ? <Text style={[timelineStyles.check, { color: c.white }]}>✓</Text> : null}
              </View>
              {i < STEP_KEYS.length - 1 ? (
                <View style={[timelineStyles.line, { backgroundColor: c.line }, done && { backgroundColor: c.primary }]} />
              ) : null}
            </View>
            <View style={timelineStyles.flex}>
              <Text style={[timelineStyles.label, { color: c.textMuted }, (done || current) && { color: c.text }]}>
                {t(TIMELINE_STR[key])}
              </Text>
              {time ? (
                <Text style={[timelineStyles.sub, { color: c.textMuted }]}>{time}</Text>
              ) : current ? (
                <Text style={[timelineStyles.sub, { color: c.accentText, fontWeight: '700' }]}>{t(TIMELINE_STR.inProgress)}</Text>
              ) : (
                <Text style={[timelineStyles.sub, { color: c.textMuted }]}>{t(TIMELINE_STR.notYet)}</Text>
              )}
            </View>
          </View>
        );
      })}
      {ended ? (
        <Text style={[timelineStyles.ended, { color: c.textMuted }]}>
          {statusLabel(status)} — {t(TIMELINE_STR.ended)}
        </Text>
      ) : null}
    </View>
  );
}

const timelineStyles = StyleSheet.create({
  row: { flexDirection: 'row', marginBottom: 4 },
  rail: { alignItems: 'center', marginRight: 14, width: 20 },
  dot: {
    width: 20, height: 20, borderRadius: 10, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  check: { fontSize: 12, fontWeight: '700', lineHeight: 14 },
  line: { width: 2, flex: 1, minHeight: 22, marginVertical: 2 },
  flex: { flex: 1 },
  label: { fontSize: 15, fontFamily: 'BricolageGrotesque_600SemiBold' },
  sub: { fontSize: 12, marginTop: 2 },
  ended: { fontSize: 14, marginTop: 8, lineHeight: 20 },
});
