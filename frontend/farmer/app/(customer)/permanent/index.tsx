// Permanent (monthly) customer — subscription request + monthly ledger.
// Only verified customers may request; backend returns 403 otherwise.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { clearSession } from '../../../src/api/client';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { AppButton } from '../../../src/components/common/AppButton';
import { StatusBadge } from '../../../src/components/common/StatusBadge';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage, type LangEntry } from '../../../src/i18n/LanguageContext';
import { STR_COMMON } from '../../../src/i18n/common';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import {
  getLedger,
  getPermanentStatus,
  requestPermanent,
  type Cycle,
  type Ledger,
  type PermanentRequest,
} from '../../../src/services/customer/permanentService';

// Ink label on yellow fills (Google yellow #e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


const todayISO = () => new Date().toISOString().slice(0, 10);

const fmtDate = (d?: string | null) => (d ? d.slice(0, 10) : '—');

const STR: Record<string, LangEntry> = {
  title: { en: 'Permanent customer', ur: 'مستقل گاہک' },
  subtitle: { en: 'ApnaDairy', ur: 'اپنا ڈیری' },
  becomeTitle: { en: 'Become a permanent customer', ur: 'مستقل گاہک بنیں' },
  becomeBody: {
    en: 'Get daily milk delivery on a 15-day or 30-day cycle with a monthly ledger. Your request needs SuperAdmin approval.',
    ur: '15 دن یا 30 دن کے چکر پر روزانہ دودھ کی ڈیلیوری حاصل کریں، ماہانہ کھاتے کے ساتھ۔ آپ کی درخواست کو سپر ایڈمن کی منظوری درکار ہے۔',
  },
  billingCycle: { en: 'Billing cycle', ur: 'بلنگ کا چکر' },
  days: { en: 'days', ur: 'دن' },
  dailyQty: { en: 'Daily quantity (litres)', ur: 'روزانہ مقدار (لیٹر)' },
  startDate: { en: 'Start date (YYYY-MM-DD)', ur: 'آغاز کی تاریخ (YYYY-MM-DD)' },
  request: { en: 'Request subscription', ur: 'رکنیت کی درخواست کریں' },
  pendingTitle: { en: 'Request under review', ur: 'درخواست جائزے میں ہے' },
  pendingBody: { en: 'SuperAdmin will approve your permanent subscription soon.', ur: 'سپر ایڈمن جلد آپ کی مستقل رکنیت منظور کرے گا۔' },
  rejectedTitle: { en: 'Request rejected', ur: 'درخواست مسترد کر دی گئی' },
  reason: { en: 'Reason', ur: 'وجہ' },
  approvedTitle: { en: 'Permanent subscription', ur: 'مستقل رکنیت' },
  cancelledTitle: { en: 'Subscription cancelled', ur: 'رکنیت منسوخ کر دی گئی' },
  pausedTitle: { en: 'Subscription paused', ur: 'رکنیت عارضی طور پر رکی ہوئی ہے' },
  ledgerBalance: { en: 'Ledger balance', ur: 'کھاتے کا بیلنس' },
  monthlyLedger: { en: 'Monthly ledger', ur: 'ماہانہ کھاتا' },
  noEntries: { en: 'No ledger entries yet.', ur: 'ابھی کھاتے میں کوئی اندراج نہیں ہے۔' },
  qtyInvalid: { en: 'Please enter a valid daily quantity in litres.', ur: 'براہ کرم لیٹر میں درست روزانہ مقدار لکھیں۔' },
  dateInvalid: { en: 'Start date must be today or later (YYYY-MM-DD).', ur: 'آغاز کی تاریخ آج یا بعد کی ہونی چاہیے (YYYY-MM-DD)۔' },
  loadFailed: { en: 'Failed to load.', ur: 'لوڈ نہیں ہو سکا۔' },
  somethingWrong: { en: 'Something went wrong.', ur: 'کچھ غلط ہو گیا۔' },
};

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function PermanentScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [req, setReq] = useState<PermanentRequest | { status: 'none' } | null>(null);
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cycle, setCycle] = useState<Cycle>('30');
  const [qty, setQty] = useState('2');
  const [startDate, setStartDate] = useState(todayISO());
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const styles = makeStyles(c);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [r, l] = await Promise.all([getPermanentStatus(), getLedger().catch(() => null)]);
      setReq(r);
      setLedger(l);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.loadFailed));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRequest = async () => {
    setFormError(null);
    const q = parseFloat(qty);
    if (!q || q <= 0) {
      setFormError(t(STR.qtyInvalid));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || startDate < todayISO()) {
      setFormError(t(STR.dateInvalid));
      return;
    }
    setSubmitting(true);
    try {
      await requestPermanent(cycle, q, startDate);
      await load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderBody = () => {
    if (loading) {
      return (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      );
    }
    if (error || !req) {
      return (
        <View style={styles.center}>
          <ErrorPopup
            visible={!!error}
            message={error ?? t(STR.somethingWrong)}
            onClose={() => setError(null)}
            onRetry={() => void load()}
          />
        </View>
      );
    }

    const status = req.status;

    if (status === 'none') {
      return (
        <>
          <Card style={{ backgroundColor: c.blueTint }}>
            <Text style={styles.title}>{t(STR.becomeTitle)}</Text>
            <Text style={styles.body}>{t(STR.becomeBody)}</Text>
          </Card>
          <Card style={{ backgroundColor: c.greenTint }}>
            <Text style={styles.label}>{t(STR.billingCycle)}</Text>
            <View style={styles.cycleRow}>
              {(['15', '30'] as Cycle[]).map((cy) => (
                <Pressable
                  key={cy}
                  style={[styles.cycleBtn, cycle === cy && styles.cycleActive]}
                  onPress={() => setCycle(cy)}
                >
                  <Text style={[styles.cycleText, cycle === cy && styles.cycleTextActive]}>
                    {cy} {t(STR.days)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>{t(STR.dailyQty)}</Text>
            <TextInput style={styles.input} value={qty} onChangeText={setQty}
              placeholder="2" placeholderTextColor={c.textMuted} keyboardType="decimal-pad" />
            <Text style={styles.label}>{t(STR.startDate)}</Text>
            <TextInput style={styles.input} value={startDate} onChangeText={setStartDate}
              placeholder={todayISO()} placeholderTextColor={c.textMuted} />
          </Card>
          <ErrorPopup visible={!!formError} message={formError} onClose={() => setFormError(null)} />
          <AppButton label={t(STR.request)} onPress={() => void onRequest()} loading={submitting} />
        </>
      );
    }

    if (status === 'pending') {
      const r = req as PermanentRequest;
      return (
        <Card style={{ backgroundColor: c.yellowTint }}>
          <StatusBadge status="PENDING" label="Pending approval" />
          <Text style={styles.title}>{t(STR.pendingTitle)}</Text>
          <Text style={styles.body}>
            {r.cycle}-day cycle, {r.daily_quantity_l ?? '—'} L/day, starting {fmtDate(r.start_date)}.
            {' '}{t(STR.pendingBody)}
          </Text>
          <AppButton label={t(STR_COMMON.back)} onPress={() => router.back()} variant="outline" />
        </Card>
      );
    }

    if (status === 'rejected') {
      const r = req as PermanentRequest;
      return (
        <Card style={{ backgroundColor: c.redTint }}>
          <StatusBadge status="REJECTED" label="Rejected" />
          <Text style={styles.title}>{t(STR.rejectedTitle)}</Text>
          {r.rejection_reason ? <Text style={styles.body}>{t(STR.reason)}: {r.rejection_reason}</Text> : null}
          <AppButton label={t(STR_COMMON.back)} onPress={() => router.back()} variant="outline" />
        </Card>
      );
    }

    // Approved, paused, or cancelled — show subscription + ledger. The
    // old code fell cancelled through to the approved branch, showing a
    // cancelled subscription as an active one.
    const r = req as PermanentRequest;
    const badgeStatus = status === 'approved' ? 'APPROVED' : status === 'cancelled' ? 'REJECTED' : 'PENDING';
    const badgeLabel = status === 'approved' ? 'Approved' : status === 'cancelled' ? 'Cancelled' : 'Paused';
    const subscriptionTitle = status === 'approved' ? t(STR.approvedTitle) : status === 'cancelled' ? t(STR.cancelledTitle) : t(STR.pausedTitle);
    return (
      <>
        <Card style={{ backgroundColor: c.blueTint }}>
          <StatusBadge status={badgeStatus} label={badgeLabel} />
          <Text style={styles.title}>{subscriptionTitle}</Text>
          <Text style={styles.body}>
            {r.cycle}-day cycle · {r.daily_quantity_l ?? '—'} L/day{'\n'}
            {fmtDate(r.start_date)} → {fmtDate(r.end_date)}
          </Text>
          {ledger ? (
            <View style={styles.balanceRow}>
              <Text style={styles.balanceLabel}>{t(STR.ledgerBalance)}</Text>
              {/* Ledger sign convention: charges are negative (amount owed,
                  red) and payments are positive (credit, green). The old
                  code coloured a positive balance red, which is backwards. */}
              <Text style={[styles.balanceValue, (ledger.balance ?? 0) < 0 && styles.balanceDue]}>
                Rs {(ledger.balance ?? 0).toFixed(2)}
              </Text>
            </View>
          ) : null}
        </Card>

        <Card style={{ backgroundColor: c.greenTint }}>
          <Text style={styles.title}>{t(STR.monthlyLedger)}</Text>
          {ledger && (ledger.entries ?? []).length ? (
            (ledger.entries ?? []).map((e) => (
              <View key={e.id} style={styles.entryRow}>
                <View style={styles.entryInfo}>
                  <Text style={styles.entryType}>{e.entry_type}</Text>
                  <Text style={styles.entryDate}>{fmtDate(e.created_at)}</Text>
                </View>
                <Text style={[styles.entryAmount, (e.amount ?? 0) < 0 ? styles.balanceDue : (e.amount ?? 0) > 0 ? styles.entryPaid : undefined]}>
                  Rs {Math.abs(e.amount ?? 0).toFixed(2)}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.body}>{t(STR.noEntries)}</Text>
          )}
        </Card>
      </>
    );
  };

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        {renderBody()}
      </ScrollView>
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    list: { gap: 12, paddingBottom: 24 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 60 },
    title: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginVertical: 8 },
    body: { fontSize: 15, color: c.textMuted, lineHeight: 22, marginBottom: 8 },
    label: { fontSize: 14, fontWeight: '600', color: c.text, marginTop: 10, marginBottom: 6 },
    input: {
      backgroundColor: c.input, borderRadius: 16, paddingHorizontal: 14, height: 48,
      fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.border,
    },
    cycleRow: { flexDirection: 'row', gap: 10 },
    cycleBtn: {
      flex: 1, borderRadius: 8, borderWidth: 2, borderColor: c.border,
      paddingVertical: 12, alignItems: 'center', backgroundColor: c.yellowTint,
    },
    cycleActive: { borderColor: c.gYellow, backgroundColor: c.fillYellow },
    cycleText: { fontSize: 16, fontWeight: '600', color: c.textMuted },
    cycleTextActive: { color: INK },
    balanceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.border },
    balanceLabel: { fontSize: 15, color: c.textMuted },
    balanceValue: { fontSize: 22, color: c.greenText, fontFamily: 'BricolageGrotesque_700Bold' },
    balanceDue: { color: c.redText },
    entryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border },
    entryInfo: { flex: 1 },
    entryType: { fontSize: 15, fontWeight: '600', color: c.text },
    entryDate: { fontSize: 13, color: c.textMuted, marginTop: 2 },
    entryAmount: { fontSize: 16, fontWeight: '700', color: c.text },
    entryPaid: { color: c.greenText },
  });
}
