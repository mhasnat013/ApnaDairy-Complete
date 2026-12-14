// REDESIGN v4 (2026-12-04): contrast rebuild + cities load fix.
// - Contrast: gradient hero band, tinted empty/error panels, bordered
//   cards, city buttons show the real manager count per city.
// - CITIES FIX: the old load() awaited Promise.all([getManagerRequest(),
//   getCities()]) — if EITHER call failed, cities stayed [] and the screen
//   showed the misleading "No cities available" empty state for what was
//   really a load error. The two calls now load independently; a failed
//   cities fetch shows a retryable error panel, and "No cities available"
//   only appears when the fetch SUCCEEDED with an empty list. Backend
//   note: GET /api/v1/farmer/cities returns a STATIC 41-city list
//   (linking_service.list_cities) and can never legitimately return [].
// - Also removed a hook misuse: toCityNames() called useTheme() inside a
//   plain function for a variable it never used.
// Logic, routes, service calls unchanged (same endpoints, same payloads).
// Managers — the farmer links with exactly ONE area manager (v2 flow).
// Pick a city -> browse that city's area managers -> send a registration
// request to ONE manager -> the manager accepts -> the farmer then sells
// daily ONLY to that manager. The backend enforces one manager per farmer.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Screen } from '@shared/components/common/Screen';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import { getFarmerStats } from '@farmer/services/dashboardService';
import { getMe } from '@shared/services/authService';
import { Chip } from '@shared/components/common/Chip';
import { Ionicons } from '@expo/vector-icons';
import { ScrollView as HScroll } from 'react-native';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { StatusBadge } from '@shared/components/common/StatusBadge';
import { EmptyState } from '@shared/components/common/EmptyState';
import { useTheme } from '@shared/theme/ThemeContext';
import { useGradient } from '@shared/theme/gradient';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import {
  cancelManagerRequest,
  getCities,
  getManagerRequest,
  getManagersByCity,
  requestManager,
  type AreaManager,
  type CityInfo,
  type ManagerRequest,
} from '@farmer/services/linkingService';

// GOOGLE THEME: manager cards yellow tint, linked green tint, pending
// yellow tint, errors red tint; c.white only on the blue gradient hero.
// Ink label for yellow fills (contract: ink on fillYellow, never white,
// in BOTH modes — c.text flips light in dark mode, so it cannot be used).
const INK = '#14231a';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  noManagersCity: { en: 'No managers in {city}', ur: '{city} میں کوئی مینیجر نہیں' },
  tryAnotherCity: { en: 'Try another city.', ur: 'کوئی دوسرا شہر آزمائیں۔' },
  verified: { en: 'Verified', ur: 'تصدیق شدہ' },
  myManager: { en: 'My Manager', ur: 'میرا مینیجر' },
  subtitle: { en: 'Register with one area manager', ur: 'ایک ایریا مینیجر کے ساتھ رجسٹر ہوں' },
  yourManager: { en: 'Your manager', ur: 'آپ کا مینیجر' },
  requestPending: { en: 'Request pending', ur: 'درخواست زیر التوا' },
  chooseManager: { en: 'Choose your manager', ur: 'اپنا مینیجر منتخب کریں' },
  chooseSub: { en: 'Pick your city, then send a request to one area manager.', ur: 'اپنا شہر منتخب کریں، پھر ایک ایریا مینیجر کو درخواست بھیجیں۔' },
  step1: { en: '1. Choose your city', ur: '۱۔ اپنا شہر منتخب کریں' },
  step2: { en: '2. Send a request to one manager', ur: '۲۔ ایک مینیجر کو درخواست بھیجیں' },
  sendRequest: { en: 'Send request', ur: 'درخواست بھیجیں' },
  refreshStatus: { en: 'Refresh status', ur: 'اسٹیٹس تازہ کریں' },
  withdraw: { en: 'Withdraw this request', ur: 'یہ درخواست واپس لیں' },
  viewAll: { en: 'View all managers', ur: 'تمام مینیجر دیکھیں' },
  backToManager: { en: 'Back to your manager', ur: 'اپنے مینیجر پر واپس جائیں' },
  noCities: { en: 'No cities available', ur: 'کوئی شہر دستیاب نہیں' },
  checkLater: { en: 'Please check back later.', ur: 'براہ کرم بعد میں دوبارہ دیکھیں۔' },
  citiesFailed: { en: 'Cities could not be loaded', ur: 'شہر لوڈ نہیں ہو سکے' },
  citiesFailedMsg: { en: 'The cities list did not load — check your connection and try again.', ur: 'شہروں کی فہرست لوڈ نہیں ہوئی — اپنا کنکشن چیک کریں اور دوبارہ کوشش کریں۔' },
  retry: { en: 'Try again', ur: 'دوبارہ کوشش کریں' },
  registered: { en: 'Registered', ur: 'رجسٹرڈ' },
  pending: { en: 'Pending', ur: 'زیر التوا' },
  sellOnly: { en: 'You sell your milk only to this manager. To change managers, please contact the SuperAdmin.', ur: 'آپ اپنا دودھ صرف اسی مینیجر کو بیچتے ہیں۔ مینیجر بدلنے کے لیے سپر ایڈمن سے رابطہ کریں۔' },
  waiting: { en: 'Waiting for the manager\'s decision. The manager will answer on their own screen — you cannot accept or reject anything here.', ur: 'مینجر کے فیصلے کا انتظار ہے۔ مینیجر اپنی اسکرین پر جواب دے گا — آپ یہاں کچھ قبول یا مسترد نہیں کر سکتے۔' },
  declined: { en: 'Your last request was declined. You can send a request to another manager.', ur: 'آپ کی پچھلی درخواست مسترد کر دی گئی۔ آپ کسی اور مینیجر کو درخواست بھیج سکتے ہیں۔' },
  cancelling: { en: 'Cancelling…', ur: 'منسوخ ہو رہی ہے…' },
};

type Phase = 'loading' | 'linked' | 'pending' | 'pick';

/** First and last name initials, e.g. "Ali Raza" -> "AR". */
function initials(name: string | null | undefined): string {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.charAt(0) ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return (first + last).toUpperCase();
}

/** City button label: the real manager count rides with the name, so the
 *  farmer picks a city that actually has managers. */
function cityLabel(ci: CityInfo): string {
  return ci.manager_count > 0 ? `${ci.city} (${ci.manager_count})` : ci.city;
}

/** Managers tab screen. */
export default function ManagersScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const gradient = useGradient();
  const [phase, setPhase] = useState<Phase>('loading');
  const [request, setRequest] = useState<ManagerRequest | null>(null);
  const [cities, setCities] = useState<CityInfo[]>([]);
  const [city, setCity] = useState<string | null>(null);
  const [managers, setManagers] = useState<AreaManager[]>([]);
  const [loadingCities, setLoadingCities] = useState(false);
  const [citiesError, setCitiesError] = useState(false);
  const [loadingManagers, setLoadingManagers] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // When the farmer is already linked (accepted) but opens the full manager
  // list on purpose ("View all managers"), show the pick journey as an
  // overlay on top of the linked view. Does not change the actual phase.
  const [browsing, setBrowsing] = useState(false);
  const pickCityRef = useRef<(c: string) => Promise<void>>(async () => {});

  // Load the city list on its own: a failure sets citiesError (the pick
  // view shows a retry panel) instead of silently leaving cities empty.
  const loadCities = useCallback(async () => {
    setLoadingCities(true);
    setCitiesError(false);
    try {
      const list = await getCities();
      setCities(list);
      // Auto-select: farmer's profile city first, else first city that
      // actually has managers. Farmer can change it with the chips.
      let preferred: string | null = null;
      try { preferred = (await getMe()).farmer_profile?.city ?? null; } catch { /* profile optional */ }
      const auto = list.find((x) => preferred && x.city.toLowerCase() === preferred.toLowerCase())
        ?? list.find((x) => x.manager_count > 0) ?? list[0];
      if (auto) void pickCityRef.current(auto.city);
    } catch {
      setCitiesError(true);
      setCities([]);
    } finally {
      setLoadingCities(false);
    }
  }, []);

  // Load the farmer's registration request and decide which phase to show.
  // The request and the cities load INDEPENDENTLY: a failure in one must
  // never discard the other (see the header note — that was the
  // "No cities available" bug). getFarmerStats() stays a conditional
  // fallback (only fetched when no request row exists).
  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);
    setNotice(null);
    setBrowsing(false);
    const citiesPromise = loadCities();
    let req: ManagerRequest | null = null;
    let reqFailed = false;
    try {
      req = await getManagerRequest();
    } catch {
      reqFailed = true;
    }
    await citiesPromise;
    try {
      setRequest(req);
      if (req && req.status === 'accepted') {
        setPhase('linked');
        return;
      }
      if (req && req.status === 'pending') {
        setPhase('pending');
        return;
      }
      if (reqFailed) {
        setError('Could not load your manager details. Pull down to try again.');
        setPhase('pick');
        return;
      }
      if (!req || req.status !== 'declined') {
        // No request row at all: the farmer may still be registered with a
        // manager through the profile (area_manager_id fallback used by the
        // home dashboard). Show the "Your manager" card in that case.
        const stats = await getFarmerStats();
        const reg = stats.registered_manager;
        if (reg) {
          setRequest({
            id: 'profile-linked',
            status: 'accepted',
            note: null,
            reason: null,
            created_at: null,
            answered_at: null,
            manager: { id: reg.id, center_name: reg.center_name, city: null },
          });
          setPhase('linked');
          return;
        }
        setPhase('pick');
        return;
      }
      // The last request was declined: pick a city.
      setNotice('Your last request was declined. You can send a request to another manager.');
      setPhase('pick');
    } catch {
      setError('Could not load your manager details. Pull down to try again.');
    } finally {
      setRefreshing(false);
      setPhase((p) => (p === 'loading' ? 'pick' : p));
    }
  }, [loadCities]);

  useEffect(() => {
    load();
  }, [load]);

  // Open the city -> manager journey from the linked view. Cities are only
  // fetched in the 'pick' phase, so load them here too.
  const startBrowsing = useCallback(async () => {
    setBrowsing(true);
    setCity(null);
    setManagers([]);
    setError(null);
    await loadCities();
  }, [loadCities]);

  // Load the area managers for the chosen city.
  const pickCity = useCallback(async (c: string) => {
    setCity(c);
    setError(null);
    setLoadingManagers(true);
    try {
      setManagers(await getManagersByCity(c));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The managers could not be loaded.');
      setManagers([]);
    } finally {
      setLoadingManagers(false);
    }
  }, []);

  pickCityRef.current = pickCity;

  // Send a registration request to ONE manager.
  const sendRequest = async (m: AreaManager) => {
    setSendingId(m.id);
    setError(null);
    try {
      const req = await requestManager(m.id);
      setRequest(req);
      setBrowsing(false);
      setPhase('pending');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The request could not be sent. Please try again.');
    } finally {
      setSendingId(null);
    }
  };

  // Cancel the pending request so the farmer can pick another manager.
  const cancelRequest = async () => {
    setBusy(true);
    setError(null);
    try {
      await cancelManagerRequest();
      setRequest(null);
      setCity(null);
      setManagers([]);
      setPhase('pick');
      await loadCities();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The request could not be cancelled. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // --- Linked view: the farmer is registered under one manager. ---
  const renderLinked = (req: ManagerRequest) => (
    <ScrollView
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[c.primary]} />}
    >
      <Card style={[S.linkedCard, { backgroundColor: c.greenTint, borderColor: c.gGreen }]}>
        <View style={S.rowBetween}>
          <Text style={[S.cardTitle, { color: c.greenText }]}>{t(STR.yourManager)}</Text>
          <StatusBadge status="ACCEPTED" label={t(STR.registered)} />
        </View>
        <PictureImage uri={pickPhoto((req.manager as any)?.shop_photo_url, (req.manager as any)?.photo_url, (req.manager as any)?.image_url)} kind="manager" label={req.manager?.center_name ?? 'Area manager'} style={{ width: '100%', height: 140, borderRadius: 16, marginBottom: 12 }} />
        <Text style={S.bigName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{req.manager?.center_name ?? 'Area manager'}</Text>
        {req.manager?.city ? <Text style={S.sub}>{req.manager.city}</Text> : null}
        <View style={S.gap} />
        <Pressable onPress={startBrowsing} hitSlop={8}>
          <Text style={S.linkText}>{t(STR.viewAll)}</Text>
        </Pressable>
      </Card>
      <Card style={[S.noteCard, { backgroundColor: c.yellowTint, borderColor: c.gYellow }]}>
        <Text style={S.noteText}>
          You sell your milk only to this manager. To change managers, please contact the SuperAdmin.
        </Text>
      </Card>
      {browsing ? renderPick(true) : null}
      <View style={S.spacer} />
    </ScrollView>
  );

  // --- Pending view: waiting for the manager to accept. ---
  // The farmer NEVER accepts or rejects here — the decision is the
  // manager's own, made on the manager's web dashboard. This screen only
  // waits, refreshes, or lets the farmer withdraw (cancel) his own request.
  const renderPending = (req: ManagerRequest) => (
    <ScrollView
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[c.primary]} />}
    >
      <Card style={[S.linkedCard, { backgroundColor: c.yellowTint, borderColor: c.gYellow }]}>
        <View style={S.rowBetween}>
          <Text style={[S.cardTitle, { color: c.yellowText }]}>{t(STR.requestPending)}</Text>
          <StatusBadge status="PENDING" label={t(STR.pending)} />
        </View>
        <PictureImage uri={pickPhoto((req.manager as any)?.shop_photo_url, (req.manager as any)?.photo_url, (req.manager as any)?.image_url)} kind="manager" label={req.manager?.center_name ?? 'Area manager'} style={{ width: '100%', height: 140, borderRadius: 16, marginBottom: 12 }} />
        <Text style={S.bigName}>{req.manager?.center_name ?? 'Area manager'}</Text>
        {req.manager?.city ? <Text style={S.sub}>{req.manager.city}</Text> : null}
        <View style={S.gap} />
        <Text style={S.noteText}>
          Waiting for the manager's decision. The manager will answer on their own screen — you cannot accept or reject anything here.
        </Text>
        <View style={S.gap} />
        <AppButton label={t(STR.refreshStatus)} variant="outline" onPress={() => load(true)} loading={refreshing} />
        <View style={S.gap} />
        <Pressable onPress={cancelRequest} hitSlop={8} disabled={busy}>
          <Text style={[S.linkText, { color: c.redText }]}>{busy ? 'Cancelling…' : 'Withdraw this request'}</Text>
        </Pressable>
      </Card>
      <View style={S.spacer} />
    </ScrollView>
  );

  // --- Pick view: choose a city, then send ONE request. ---
  // When `nested` is true (linked farmer tapped "View all managers"), the
  // journey renders inline inside the linked ScrollView with a back link.
  const renderPick = (nested = false) => {
    const content = (
      <View style={S.pickInner}>
        {notice ? (
          <Card style={[S.noteCard, { backgroundColor: c.redTint, borderColor: c.gRed }]}>
            <Text style={S.noteText}>{notice}</Text>
          </Card>
        ) : null}
        {!nested ? (
          <View style={[S.heroBand, gradient]}>
            <Text style={S.heroTitle}>{t(STR.chooseManager)}</Text>
            <Text style={S.heroSub}>{t(STR.chooseSub)}</Text>
          </View>
        ) : (
          <Pressable onPress={() => { setBrowsing(false); setCity(null); setManagers([]); }} hitSlop={8}>
            <Text style={S.linkText}>{t(STR.backToManager)}</Text>
          </Pressable>
        )}
        <Text style={S.sectionTitle}>{t(STR.step1)}</Text>
        {loadingCities ? (
          <ActivityIndicator size="large" color={c.success} />
        ) : citiesError ? (
          <Card style={S.errorCard}>
            <Text style={S.errorTitle}>{t(STR.citiesFailed)}</Text>
            <Text style={S.errorMsg}>{t(STR.citiesFailedMsg)}</Text>
            <View style={S.gap} />
            <AppButton label={t(STR.retry)} variant="outline" onPress={() => void loadCities()} />
          </Card>
        ) : cities.length === 0 ? (
          <View style={[S.emptyPanel, { backgroundColor: c.yellowTint }]}>
            <EmptyState title={t(STR.noCities)} message={t(STR.checkLater)} />
          </View>
        ) : (
          <HScroll horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={S.cityChips}>
            {cities.map((ci) => (
              <Chip key={ci.city} label={cityLabel(ci)} selected={city === ci.city} onPress={() => pickCity(ci.city)} />
            ))}
          </HScroll>
        )}

        {city ? (
          <>
            <Text style={S.sectionTitle}>{t(STR.step2)}</Text>
            {loadingManagers ? (
              <ActivityIndicator size="large" color={c.success} />
            ) : managers.length === 0 ? (
              <View style={[S.emptyPanel, { backgroundColor: c.yellowTint }]}>
                <EmptyState
                  title={t(STR.noManagersCity).replace('{city}', city)}
                  message={t(STR.tryAnotherCity)}
                />
              </View>
            ) : (
              managers.map((m) => (
                <Card key={m.id} style={[S.managerCard, { backgroundColor: c.card }]}>
                  <Pressable onPress={() => sendRequest(m)} disabled={sendingId !== null} accessibilityRole="button">
                  <PictureImage
                    uri={pickPhoto(m.shop_photo_url, m.photo_url, m.image_url)}
                    kind="manager" label={m.center_name}
                    style={{ width: '100%', height: 150, borderRadius: 16, marginBottom: 12 }}
                  />
                  <View style={S.managerTop}>
                    <View style={S.managerInfo}>
                      <Text style={S.managerName}>{m.center_name}</Text>
                      <Text style={S.sub}>{m.manager_name}{(m.shop_type || m.type) ? ` · ${m.shop_type || m.type}` : ''}{m.is_verified ? ` · ✓ ${t(STR.verified)}` : ''}</Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
                    <Ionicons name="location-outline" size={16} color={c.error} />
                    <Text style={[S.sub, { marginTop: 0, flex: 1 }]}>{[m.address, m.city].filter(Boolean).join(', ') || m.city}{m.distance_km != null ? ` · ${m.distance_km.toFixed(1)} km` : ''}</Text>
                  </View>
                  {m.phone ? <Text style={S.sub}>{m.phone}</Text> : null}
                  </Pressable>
                  <View style={S.gap} />
                  <AppButton
                    label={t(STR.sendRequest)}
                    onPress={() => sendRequest(m)}
                    loading={sendingId === m.id}
                    disabled={sendingId !== null}
                  />
                </Card>
              ))
            )}
          </>
        ) : null}
      </View>
    );
    if (nested) return content;
    return (
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[c.primary]} />}
        contentContainerStyle={S.list}
      >
        {content}
        <View style={S.spacer} />
      </ScrollView>
    );
  };

  return (
    <Screen hideBack title={t(STR.myManager)} subtitle={t(STR.subtitle)}>
      {phase === 'loading' ? (
        <View style={S.center}>
          <ActivityIndicator size="large" color={c.success} />
        </View>
      ) : (
        <>
          <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} onRetry={() => void load()} />
          {phase === 'linked' && request ? renderLinked(request) : null}
          {phase === 'pending' && request ? renderPending(request) : null}
          {phase === 'pick' ? renderPick() : null}
        </>
      )}
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingBottom: 32 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardTitle: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  bigName: { fontSize: 24, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 4 },
  sub: { fontSize: 14, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 4 },
  sectionTitle: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 16, marginBottom: 12 },
  cityList: { gap: 12 },
  cityChips: { gap: 8, paddingVertical: 4 },
  heroBand: {
    borderRadius: 24, paddingHorizontal: 20, paddingVertical: 18, marginTop: 8,
    elevation: 3, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  heroTitle: { fontSize: 28, color: c.white, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  heroSub: { fontSize: 16, color: c.white, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 6 },
  linkText: { fontSize: 16, color: c.blueText, fontFamily: 'BricolageGrotesque_700Bold', textDecorationLine: 'underline' },
  pickInner: { gap: 0 },
  linkedCard: { borderWidth: 1, borderColor: c.border },
  managerCard: {
    marginBottom: 12, borderWidth: 1, borderColor: c.gYellow,
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  managerTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: c.fillYellow, alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: INK, fontSize: 22, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  managerInfo: { flex: 1 },
  managerName: { fontSize: 19, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  gap: { height: 12 },
  errorText: { fontSize: 14, color: c.redText, textAlign: 'center', marginBottom: 8, fontFamily: 'BricolageGrotesque_400Regular' },
  errorCard: { backgroundColor: c.redTint, borderWidth: 1, borderColor: c.gRed },
  errorTitle: { fontSize: 16, color: c.redText, fontFamily: 'BricolageGrotesque_700Bold' },
  errorMsg: { fontSize: 14, color: c.text, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 6, lineHeight: 20 },
  emptyPanel: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingVertical: 8,
  },
  noteCard: { borderWidth: 1, marginTop: 12 },
  noteText: { fontSize: 14, color: c.text, lineHeight: 22, fontFamily: 'BricolageGrotesque_400Regular' },
  spacer: { height: 24 },
});
