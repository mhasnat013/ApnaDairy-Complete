// Customer global search — products + managers, with recent searches.
// Route: /customer/search (pushed from home header search bar).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import {
  View, Text, FlatList, Pressable, StyleSheet, ActivityIndicator, Keyboard, } from 'react-native';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { Screen } from '@shared/components/common/Screen';
import { SearchBar } from '@shared/components/common/SearchBar';
import { EmptyState } from '@shared/components/common/EmptyState';
import { ErrorRetry } from '@shared/components/common/ErrorRetry';
import { listProducts } from '@customer/services/marketplaceService';
import { ShopBadge } from '@shared/components/common/ShopBadge';
import { productImageFor } from '@customer/components/productImages';
import { clearSession } from '@shared/api/client';
import { isExpiredProduct, type Product } from '@customer/types/customerModels';

const STR = {
  search: { en: 'Search', ur: 'تلاش' },
  subtitle: { en: 'Find milk, ghee and dairy products', ur: 'دودھ، گھی اور ڈیری مصنوعات تلاش کریں' },
  searchPlaceholder: { en: 'Search milk, ghee, shops…', ur: 'دودھ، گھی، دکانیں تلاش کریں…' },
  recentSearches: { en: 'Recent searches', ur: 'حالیہ تلاشیں' },
  clear: { en: 'Clear', ur: 'صاف کریں' },
  recentEmpty: { en: 'Your recent searches will appear here.', ur: 'آپ کی حالیہ تلاشیں یہاں نظر آئیں گی۔' },
  noMatches: { en: 'No matches', ur: 'کوئی نتیجہ نہیں ملا' },
  nothingFound: { en: 'Nothing found for', ur: 'کے لیے کچھ نہیں ملا' },
  tryAnother: { en: 'Try another word.', ur: 'کوئی اور لفظ آزمائیں۔' },
  product: { en: 'Product', ur: 'مصنوعات' },
};

const RECENT_KEY = 'ad_recent_searches';
const MAX_RECENT = 8;

/** Recent searches persisted in SecureStore (memory fallback). */
async function loadRecent(): Promise<string[]> {
  try {
    const raw = await SecureStore.getItemAsync(RECENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === 'string');
    }
  } catch {
    // fall through to memory
  }
  return memRecent;
}
let memRecent: string[] = [];
async function saveRecent(items: string[]): Promise<void> {
  memRecent = items;
  try {
    await SecureStore.setItemAsync(RECENT_KEY, JSON.stringify(items));
  } catch {
    // memory only
  }
}

function priceOf(p: Product): string {
  const v = p.final_price ?? p.price ?? 0;
  return `Rs ${Number(v).toFixed(0)}${p.unit ? '/' + p.unit : ''}`;
}


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
    list: { paddingHorizontal: 20, paddingBottom: 24 },
    row: {
      flexDirection: 'row', alignItems: 'center', backgroundColor: c.card,
      borderRadius: 20, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: c.sectionBorder,
      shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 }, elevation: 1,
    },
    thumb: {
      width: 56, height: 56, borderRadius: 16, backgroundColor: c.surfaceAlt,
      alignItems: 'center', justifyContent: 'center', marginRight: 12, overflow: 'hidden',
    },
    thumbImage: { width: '100%', height: '100%' },
    col: { flex: 1, marginRight: 8 },
    subRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    name: { fontSize: 15, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    sub: { flexShrink: 1, fontSize: 12, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
    price: { fontSize: 15, color: c.success, fontFamily: 'BricolageGrotesque_700Bold' },
    recentWrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, marginHorizontal: 20, marginTop: 8, backgroundColor: c.card, borderWidth: 1, borderColor: c.sectionBorder, borderRadius: 20 },
    recentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    recentTitle: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    clearAll: { fontSize: 14, color: c.danger, fontFamily: 'BricolageGrotesque_400Regular' },
    recentEmpty: { fontSize: 14, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
    recentRow: {
      backgroundColor: c.card, borderRadius: 16, paddingVertical: 12,
      paddingHorizontal: 16, marginBottom: 8, borderWidth: 1, borderColor: c.border,
    },
    recentText: { fontSize: 15, color: c.text, fontFamily: 'BricolageGrotesque_400Regular' },
  });

export default function CustomerSearch() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const styles = makeStyles(c);
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [results, setResults] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Sequence guard: only the latest request may update state.
  const requestSeq = useRef(0);

  useEffect(() => {
    loadRecent().then(setRecent);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const runSearch = useCallback(async (q: string) => {
    const term = q.trim();
    if (!term) {
      setResults([]);
      setSubmitted('');
      return;
    }
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const list = await listProducts({ q: term, page_size: 30 });
      // Ignore stale responses (a newer search was started meanwhile).
      if (seq !== requestSeq.current) return;
      setResults((list.items ?? []).filter((item) => !isExpiredProduct(item)));
      setSubmitted(term);
      setRecent((prev) => {
        const next = [term, ...prev.filter((r) => r !== term)].slice(0, MAX_RECENT);
        saveRecent(next);
        return next;
      });
    } catch (e) {
      if (seq === requestSeq.current) {
        if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
        setError(e instanceof Error ? e.message : 'Search failed.');
      }
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, []);

  // Debounced live search as the user types.
  const onChange = useCallback(
    (text: string) => {
      setQuery(text);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => runSearch(text), 450);
    },
    [runSearch],
  );

  const onSubmit = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    Keyboard.dismiss();
    runSearch(query);
  }, [query, runSearch]);

  const clearRecent = useCallback(() => {
    setRecent([]);
    saveRecent([]);
  }, []);

  const openProduct = useCallback((p: Product) => {
    if (p.id) router.push(`/(customer)/marketplace/${p.id}` as never);
  }, []);

  return (
    <Screen title={t(STR.search)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      <SearchBar value={query} onChange={onChange} onSubmit={onSubmit} autoFocus placeholder={t(STR.searchPlaceholder)} />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.success} />
        </View>
      ) : error ? (
        <ErrorRetry message={error} onRetry={() => runSearch(submitted || query)} />
      ) : submitted ? (
        results.length === 0 ? (
          <EmptyState title={t(STR.noMatches)} message={`${t(STR.nothingFound)} "${submitted}". ${t(STR.tryAnother)}`} />
        ) : (
          <FlatList
            data={results}
            keyExtractor={(p, i) => String(p.id ?? i)}
            contentContainerStyle={styles.list}
            renderItem={({ item, index }) => (
              <Pressable onPress={() => openProduct(item)} style={styles.row}>
                <View style={styles.thumb}>
                  <AppImage source={productImageFor(item, index)} style={styles.thumbImage} resizeMode="cover" />
                </View>
                <View style={styles.col}>
                  <Text style={styles.name} numberOfLines={1}>{item.name ?? t(STR.product)}</Text>
                  <View style={styles.subRow}>
                    <Text style={styles.sub} numberOfLines={1}>
                      {[item.manager?.center_name, item.category].filter(Boolean).join(' · ')}
                    </Text>
                    <ShopBadge isVerified={item.manager?.is_verified} hasIot={item.manager?.has_iot_device} />
                  </View>
                </View>
                <Text style={styles.price}>{priceOf(item)}</Text>
              </Pressable>
            )}
          />
        )
      ) : (
        <View style={styles.recentWrap}>
          <View style={styles.recentHeader}>
            <Text style={styles.recentTitle}>{t(STR.recentSearches)}</Text>
            {recent.length > 0 ? (
              <Pressable onPress={clearRecent}>
                <Text style={styles.clearAll}>{t(STR.clear)}</Text>
              </Pressable>
            ) : null}
          </View>
          {recent.length === 0 ? (
            <Text style={styles.recentEmpty}>{t(STR.recentEmpty)}</Text>
          ) : (
            recent.map((r) => (
              <Pressable key={r} onPress={() => { setQuery(r); runSearch(r); }} style={styles.recentRow}>
                <Text style={styles.recentText}>{r}</Text>
              </Pressable>
            ))
          )}
        </View>
      )}
    </Screen>
  );
}
