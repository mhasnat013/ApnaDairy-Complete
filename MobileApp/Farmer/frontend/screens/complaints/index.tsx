// REDESIGN v4 (2026-12-04): contrast rebuild — bordered rows, tinted
// "Mark all" pill, designed empty-state panel.
// Logic, routes, service calls unchanged.
// Farmer complaints list: category, snippet, date, status -> detail screen.
import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { shouldRefetch } from '@shared/utils/focusCache';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner, FarmerIconDisc } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { StatusBadge } from '@shared/components/common/StatusBadge';
import { EmptyState } from '@shared/components/common/EmptyState';
import { ErrorRetry } from '@shared/components/common/ErrorRetry';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import type { Complaint } from '@farmer/types/farmerModels';
import { getComplaints } from '@farmer/services/engagementService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  complaints: { en: 'Complaints', ur: 'شکایات' },
  subtitle: { en: 'Report any issue here', ur: 'اپنی شکایت یہاں درج کریں' },
  newComplaint: { en: 'New complaint', ur: 'نئی شکایت' },
  submitted: { en: 'Your complaint has been submitted', ur: 'آپ کی شکایت جمع کر دی گئی ہے' },
  noComplaints: { en: 'No complaints yet', ur: 'ابھی تک کوئی شکایت نہیں' },
  noComplaintsMsg: { en: 'When you report an issue, it will appear here.', ur: 'جب آپ کوئی مسئلہ بتائیں گے تو وہ یہاں نظر آئے گا۔' },
  open: { en: 'Open', ur: 'کھلی ہوئی' },
  inReview: { en: 'Under review', ur: 'زیر جائزہ' },
  resolved: { en: 'Resolved', ur: 'حل ہو گئی' },
};


/** Label per complaint status. */
function statusLabel(status: Complaint['status'], t: (e: { en: string; ur: string }) => string): string {
  if (status === 'OPEN') return t(STR.open);
  if (status === 'IN_REVIEW') return t(STR.inReview);
  return t(STR.resolved);
}

/** Single complaint card row. */
function ComplaintRow({ item, onPress }: { item: Complaint; onPress: () => void }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  return (
    <Pressable onPress={onPress} style={S.rowPress}>
      <Card style={S.rowCard}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
        <FarmerIconDisc name="chatbubble-ellipses-outline" size={48} />
        <View style={{ flex: 1 }}>
        <View style={S.rowTop}>
          <Text style={S.category}>{item.category}</Text>
          <StatusBadge status={item.status} label={statusLabel(item.status, t)} />
        </View>
        <Text style={S.snippet} numberOfLines={2}>{item.message}</Text>
        <Text style={S.date}>{item.date}</Text>
        </View></View>
      </Card>
    </Pressable>
  );
}

/** Complaints list screen. */
export default function ComplaintsScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const params = useLocalSearchParams<{ created?: string }>();
  const [items, setItems] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Success banner after returning from the new-complaint screen.
  const [showCreated, setShowCreated] = useState(false);

  /** Reload complaints from the service. */
  const load = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);
      setItems(await getComplaints());
    } catch {
      setError('Could not load complaints. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Refresh on focus (skipped if fetched <30s ago); show the success banner when arriving with ?created=1.
  useFocusEffect(
    useCallback(() => {
      // A fresh complaint (created=1) must reload even inside the 30s
      // cache window, otherwise the list shows stale data under the banner.
      if (shouldRefetch('complaints') || params.created === '1') load();
      else setLoading(false);
      if (params.created === '1') {
        setShowCreated(true);
        router.setParams({ created: undefined });
      }
    }, [load, params.created, router]),
  );

  if (loading) {
    return (
      <Screen title={t(STR.complaints)}>
        <View style={S.center}><ActivityIndicator size="large" color={c.success} /></View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen title={t(STR.complaints)}>
        <ErrorRetry message={error} onRetry={load} />
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.complaints)} subtitle={t(STR.subtitle)}>
      <View style={S.topButton}>
        <AppButton label={t(STR.newComplaint)} onPress={() => router.push('/complaints/new')} />
      </View>
      {showCreated && (
        <Pressable onPress={() => setShowCreated(false)} style={S.success}>
          <Text style={S.successText}>{t(STR.submitted)}</Text>
        </Pressable>
      )}
      <FlatList
        ListHeaderComponent={<FarmerBanner kind="shop" title={t(STR.complaints)} subtitle={t(STR.subtitle)} height={110} />}
        data={items}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => (
          <ComplaintRow
            item={item}
            onPress={() => router.push({ pathname: '/complaints/detail', params: { id: item.id } })}
          />
        )}
        ListEmptyComponent={
          <View style={S.emptyPanel}>
            <EmptyState
              title={t(STR.noComplaints)}
              message={t(STR.noComplaintsMsg)}
            />
          </View>
        }
        contentContainerStyle={items.length === 0 ? S.emptyWrap : S.list}
      />
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  topButton: { marginBottom: 16 },
  success: {
    backgroundColor: c.successTint,
    borderRadius: 20,
    borderLeftWidth: 4,
    borderLeftColor: c.success,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 12,
  },
  successText: { color: c.success, fontSize: 14, fontFamily: 'BricolageGrotesque_700Bold', textAlign: 'center' },
  list: { paddingBottom: 24 },
  emptyWrap: { flexGrow: 1, justifyContent: 'center' },
  emptyPanel: {
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingVertical: 8,
  },
  rowPress: { marginBottom: 12 },
  rowCard: { padding: 14, borderWidth: 1, borderColor: c.border },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  category: { fontSize: 13, color: c.textMuted, fontFamily: 'BricolageGrotesque_700Bold' },
  snippet: { fontSize: 15, color: c.text, fontFamily: 'BricolageGrotesque_400Regular', lineHeight: 21 },
  date: { fontSize: 12, color: c.textMuted, marginTop: 8, fontFamily: 'BricolageGrotesque_400Regular' },
});
