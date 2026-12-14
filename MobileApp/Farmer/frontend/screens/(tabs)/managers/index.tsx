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
// CITY SEARCH: the horizontal city-chips row is replaced by a search bar —
// type to filter the city list, tap a result to load that city's managers
// below (same pickCity/request logic). The auto-selected city (profile
// city, else first city with managers) still loads by default and shows
// as the selected-city row under the search bar.
// Managers — the farmer links with exactly ONE area manager (v2 flow).
// Pick a city -> browse that city's area managers -> send a registration
// request to ONE manager -> the manager accepts -> the farmer then sells
// daily ONLY to that manager. The backend enforces one manager per farmer.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Screen } from '@shared/components/common/Screen';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import { getFarmerStats } from '@farmer/services/dashboardService';
import { getMe } from '@shared/services/authService';
import { Ionicons } from '@expo/vector-icons';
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
  step1: { en: '1. Search your city', ur: '۱۔ اپنا شہر تلاش کریں' },
  searchCityPlaceholder: { en: 'Search your city…', ur: 'اپنا شہر تلاش کریں…' },
  searchHint: { en: 'Type your city name to see its managers.', ur: 'اپنے شہر کا نام لکھیں تاکہ اس کے مینیجر دیکھ سکیں۔' },
  selectedCity: { en: 'Selected city', ur: 'منتخب شہر' },
  changeCity: { en: 'Change', ur: 'بدلیں' },
  clearSearch: { en: 'Clear search', ur: 'تلاش صاف کریں' },
  closeCityList: { en: 'Close city list', ur: 'شہروں کی فہرست بند کریں' },
  noCityMatch: { en: 'No city found for "{query}"', ur: '"{query}" کے لیے کوئی شہر نہیں ملا' },
  checkSpelling: { en: 'Check the spelling, or clear the search to see all cities.', ur: 'ہجے چیک کریں، یا تمام شہر دیکھنے کے لیے تلاش صاف کریں۔' },
  managerCountOne: { en: '1 manager', ur: '1 مینیجر' },
  managersCount: { en: '{count} managers', ur: '{count} مینیجر' },
  noManagersYet: { en: 'No managers yet', ur: 'ابھی کوئی مینیجر نہیں' },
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
  // City search: the typed query, whether the filtered results list is
  // open, and focus (amber border). Results open on focus/typing and
  // close when a city is tapped — never on blur, so a tap on a result
  // row is never lost to the list unmounting first.
  const [cityQuery, setCityQuery] = useState('');
  const [showCityResults, setShowCityResults] = useState(false);
  const [citySearchFocused, setCitySearchFocused] = useState(false);
  const cityInputRef = useRef<TextInput>(null);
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
      // actually has managers. Farmer can change it via the search bar.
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
    setCityQuery('');
    setShowCityResults(false);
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
    setCityQuery('');
    setShowCityResults(false);
    setError(null);
    await loadCities();
  }, [loadCities]);

  // Load the area managers for the chosen city.
  const pickCity = useCallback(async (c: string) => {
    setCity(c);
    setCityQuery('');
    setShowCityResults(false);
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
      setCityQuery('');
      setShowCityResults(false);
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
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[c.primary]} />}
    >
      <Card style={[S.linkedCard, { backgroundColor: c.greenTint, borderColor: c.gGreen }]}>
        <View style={S.rowBetween}>
          <Text style={[S.cardTitle, { color: c.greenText }]}>{t(STR.yourManager)}</Text>
          <StatusBadge status="ACCEPTED" label={t(STR.registered)} />
        </View>
        <PictureImage uri={pickPhoto((req.manager as any)?.shop_photo_url, (req.manager as any)?.photo_url, (req.manager as any)?.image_url)} kind="manager" seed={(req.manager as any)?.id ?? req.manager?.center_name} label={req.manager?.center_name ?? 'Area manager'} style={{ width: '100%', height: 140, borderRadius: 16, marginBottom: 12 }} />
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
        <PictureImage uri={pickPhoto((req.manager as any)?.shop_photo_url, (req.manager as any)?.photo_url, (req.manager as any)?.image_url)} kind="manager" seed={(req.manager as any)?.id ?? req.manager?.center_name} label={req.manager?.center_name ?? 'Area manager'} style={{ width: '100%', height: 140, borderRadius: 16, marginBottom: 12 }} />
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
    // Filtered city results: substring match on the typed query (empty
    // query = every city, so tapping the bar browses the full list);
    // cities starting with the query rank first, backend order otherwise.
    const query = cityQuery.trim().toLowerCase();
    const filteredCities = (query
      ? cities.filter((ci) => ci.city.toLowerCase().includes(query))
      : [...cities]
    ).sort((a, b) => {
      if (!query) return 0;
      const rank = (ci: CityInfo) => (ci.city.toLowerCase().startsWith(query) ? 0 : 1);
      return rank(a) - rank(b);
    });
    const selectedCityInfo = cities.find((ci) => ci.city === city) ?? null;
    // Real manager count rides with the city name, so the farmer picks a
    // city that actually has managers.
    const countText = (n: number) => (n === 0
      ? t(STR.noManagersYet)
      : n === 1
        ? t(STR.managerCountOne)
        : t(STR.managersCount).replace('{count}', String(n)));
    const clearCitySearch = () => {
      setCityQuery('');
      setShowCityResults(true);
      cityInputRef.current?.focus();
    };
    const chooseCity = (name: string) => {
      Keyboard.dismiss();
      void pickCity(name);
    };
    // Enter/search key: an exact city match wins, else a single result.
    const submitCitySearch = () => {
      const exact = filteredCities.find((ci) => ci.city.toLowerCase() === query);
      const target = exact ?? (filteredCities.length === 1 ? filteredCities[0] : null);
      if (target) chooseCity(target.city);
    };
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
          <Pressable onPress={() => { setBrowsing(false); setCity(null); setManagers([]); setCityQuery(''); setShowCityResults(false); }} hitSlop={8}>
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
          <>
            <View style={[S.searchBar, { borderColor: citySearchFocused ? c.accent : c.primary }]}>
              <Ionicons name="search-outline" size={20} color={c.primary} />
              <TextInput
                ref={cityInputRef}
                value={cityQuery}
                onChangeText={(text) => { setCityQuery(text); setShowCityResults(true); }}
                onFocus={() => { setCitySearchFocused(true); setShowCityResults(true); }}
                onBlur={() => setCitySearchFocused(false)}
                onSubmitEditing={submitCitySearch}
                placeholder={t(STR.searchCityPlaceholder)}
                placeholderTextColor={c.textMuted}
                returnKeyType="search"
                autoCorrect={false}
                autoCapitalize="words"
                accessibilityLabel={t(STR.searchCityPlaceholder)}
                style={S.searchInput}
              />
              {cityQuery ? (
                <Pressable onPress={clearCitySearch} hitSlop={8} accessibilityRole="button" accessibilityLabel={t(STR.clearSearch)}>
                  <Ionicons name="close-circle" size={22} color={c.textMuted} />
                </Pressable>
              ) : showCityResults ? (
                <Pressable onPress={() => setShowCityResults(false)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t(STR.closeCityList)}>
                  <Ionicons name="chevron-up" size={22} color={c.textMuted} />
                </Pressable>
              ) : null}
            </View>
            {showCityResults ? (
              filteredCities.length === 0 ? (
                <View style={[S.emptyPanel, S.cityResultsEmpty, { backgroundColor: c.yellowTint }]}>
                  <EmptyState
                    title={t(STR.noCityMatch).replace('{query}', cityQuery.trim())}
                    message={t(STR.checkSpelling)}
                    actionLabel={t(STR.clearSearch)}
                    onAction={clearCitySearch}
                  />
                </View>
              ) : (
                <View style={S.cityResults}>
                  <ScrollView
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    style={S.cityResultsScroll}
                  >
                    {filteredCities.map((ci, i) => {
                      const selected = city === ci.city;
                      return (
                        <Pressable
                          key={ci.city}
                          onPress={() => chooseCity(ci.city)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          accessibilityLabel={`${ci.city}, ${countText(ci.manager_count)}`}
                          style={({ pressed }) => [
                            S.cityRow,
                            i > 0 && S.cityRowDivider,
                            selected && { backgroundColor: c.greenTint },
                            pressed && { opacity: 0.8 },
                          ]}
                        >
                          <Ionicons name="location-outline" size={20} color={selected ? c.greenText : c.primary} />
                          <View style={S.cityRowInfo}>
                            <Text style={S.cityRowName}>{ci.city}</Text>
                            <Text style={S.cityRowCount}>{countText(ci.manager_count)}</Text>
                          </View>
                          {selected ? <Ionicons name="checkmark-circle" size={22} color={c.greenText} /> : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )
            ) : city ? (
              <Pressable
                onPress={() => { setShowCityResults(true); cityInputRef.current?.focus(); }}
                accessibilityRole="button"
                accessibilityLabel={`${t(STR.selectedCity)}: ${city}${selectedCityInfo ? `, ${countText(selectedCityInfo.manager_count)}` : ''}. ${t(STR.changeCity)}`}
                style={({ pressed }) => [S.selectedCityRow, pressed && { opacity: 0.8 }]}
              >
                <Ionicons name="checkmark-circle" size={22} color={c.greenText} />
                <View style={S.cityRowInfo}>
                  <Text style={S.selectedCityLabel}>{t(STR.selectedCity)}</Text>
                  <Text style={S.cityRowName}>
                    {city}{selectedCityInfo ? <Text style={S.cityRowCount}>{`  ·  ${countText(selectedCityInfo.manager_count)}`}</Text> : null}
                  </Text>
                </View>
                <Text style={S.changeText}>{t(STR.changeCity)}</Text>
              </Pressable>
            ) : (
              <Text style={S.searchHint}>{t(STR.searchHint)}</Text>
            )}
          </>
        )}

        {city ? (
          <>
            <Text style={S.sectionTitle}>{`${t(STR.step2)} · ${city}`}</Text>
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
              managers.map((m, mi) => (
                <Card key={m.id} style={[S.managerCard, { backgroundColor: c.card }]}>
                  <Pressable onPress={() => sendRequest(m)} disabled={sendingId !== null} accessibilityRole="button">
                  <PictureImage
                    uri={pickPhoto(m.shop_photo_url, m.photo_url, m.image_url)}
                    kind="manager" seed={m.id ?? m.center_name} index={mi} label={m.center_name}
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
        keyboardShouldPersistTaps="handled"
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
  // City search bar: same forest-outline pill as Customer Home search;
  // border turns amber while focused (inline override). c.input/c.text
  // flip with dark mode.
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.input, borderRadius: 999, borderWidth: 1.5,
    borderColor: c.primary, minHeight: 52, paddingHorizontal: 16,
  },
  searchInput: {
    flex: 1, fontSize: 16, color: c.text, paddingVertical: 10,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
  searchHint: {
    fontSize: 14, color: c.textMuted, marginTop: 10,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
  cityResults: {
    marginTop: 10, borderWidth: 1, borderColor: c.border, borderRadius: 20,
    backgroundColor: c.card, overflow: 'hidden',
  },
  cityResultsScroll: { maxHeight: 320 },
  cityResultsEmpty: { marginTop: 10 },
  cityRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
  },
  cityRowDivider: { borderTopWidth: 1, borderTopColor: c.border },
  cityRowInfo: { flex: 1 },
  cityRowName: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  cityRowCount: { fontSize: 13, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 2 },
  selectedCityRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10,
    backgroundColor: c.greenTint, borderWidth: 1, borderColor: c.gGreen,
    borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12,
  },
  selectedCityLabel: { fontSize: 12, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
  changeText: { fontSize: 15, color: c.blueText, fontFamily: 'BricolageGrotesque_700Bold', textDecorationLine: 'underline' },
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
