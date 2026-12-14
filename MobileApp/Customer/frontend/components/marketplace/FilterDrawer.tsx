// Marketplace filter drawer: slides in from the right when the Filter button
// is tapped. Nothing applies while the drawer is open — Apply commits the
// drafts to the list, Clear resets every filter.
import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { CategoryIcon } from '@customer/components/marketplace/CategoryIcon';

const STR = {
  filters: { en: 'Filters', ur: 'فلٹرز' },
  clear: { en: 'Clear', ur: 'صاف کریں' },
  category: { en: 'Category', ur: 'زمرہ' },
  all: { en: 'All', ur: 'سب' },
  milk: { en: 'Milk', ur: 'دودھ' },
  ghee: { en: 'Ghee', ur: 'گھی' },
  yogurt: { en: 'Yogurt', ur: 'دہی' },
  butter: { en: 'Butter', ur: 'مکھن' },
  cheese: { en: 'Cheese', ur: 'پنیر' },
  cream: { en: 'Cream', ur: 'کریم' },
  lassi: { en: 'Lassi', ur: 'لسی' },
  priceRange: { en: 'Price range (Rs)', ur: 'قیمت کی حد (روپے)' },
  minPrice: { en: 'Min price', ur: 'کم از کم قیمت' },
  maxPrice: { en: 'Max price', ur: 'زیادہ سے زیادہ قیمت' },
  shopCity: { en: 'Shop city', ur: 'دکان کا شہر' },
  sortBy: { en: 'Sort by', ur: 'ترتیب' },
  newest: { en: 'Newest', ur: 'جدید ترین' },
  priceLowHigh: { en: 'Price: low to high', ur: 'قیمت: کم سے زیادہ' },
  priceHighLow: { en: 'Price: high to low', ur: 'قیمت: زیادہ سے کم' },
  applyFilters: { en: 'Apply filters', ur: 'فلٹر لگائیں' },
};

export interface MarketplaceFilters {
  category: string;
  minPrice: string;
  maxPrice: string;
  city: string;
  sort: 'newest' | 'price_asc' | 'price_desc';
}

// Category filter options. Values are DB enum values from the web
// `products` table's category column — these are what the API receives.
// Labels are user-friendly display text only. Paneer is deliberately NOT
// a filter option: the enum has no paneer value, so a paneer filter
// returns an empty list.
const CATEGORIES: Array<{ value: string; labelKey: keyof typeof STR }> = [
  { value: '', labelKey: 'all' },
  { value: 'milk', labelKey: 'milk' },
  { value: 'ghee', labelKey: 'ghee' },
  { value: 'yogurt', labelKey: 'yogurt' },
  { value: 'butter', labelKey: 'butter' },
  { value: 'cheese', labelKey: 'cheese' },
  { value: 'cream', labelKey: 'cream' },
  { value: 'lassi', labelKey: 'lassi' },
];
const SORTS: Array<{ key: MarketplaceFilters['sort']; labelKey: 'newest' | 'priceLowHigh' | 'priceHighLow' }> = [
  { key: 'newest', labelKey: 'newest' },
  { key: 'price_asc', labelKey: 'priceLowHigh' },
  { key: 'price_desc', labelKey: 'priceHighLow' },
];

// FIX: an undefined initial (or a non-string draft value) crashed on
// initial.category / made a TextInput uncontrolled. Fall back to empty
// filters and coerce drafts to strings; sort falls back to 'newest'.
export function FilterDrawer({ visible, onClose, initial, onApply, onClear }: {
  visible: boolean;
  onClose: () => void;
  initial: MarketplaceFilters;
  onApply: (f: MarketplaceFilters) => void;
  onClear: () => void;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const init: MarketplaceFilters = {
    category: typeof initial?.category === 'string' ? initial.category : '',
    minPrice: typeof initial?.minPrice === 'string' ? initial.minPrice : '',
    maxPrice: typeof initial?.maxPrice === 'string' ? initial.maxPrice : '',
    city: typeof initial?.city === 'string' ? initial.city : '',
    sort: initial?.sort === 'price_asc' || initial?.sort === 'price_desc' ? initial.sort : 'newest',
  };
  const [category, setCategory] = useState(init.category);
  const [minPrice, setMinPrice] = useState(init.minPrice);
  const [maxPrice, setMaxPrice] = useState(init.maxPrice);
  const [city, setCity] = useState(init.city);
  const [sort, setSort] = useState<MarketplaceFilters['sort']>(init.sort);

  const inputStyle = {
    backgroundColor: c.input,
    borderRadius: 16,
    paddingHorizontal: 14,
    minHeight: 48,
    fontFamily: 'BricolageGrotesque_400Regular',
    fontSize: 14,
    color: c.text,
    borderWidth: 1,
    borderColor: c.border,
  };

  // Sync drafts from the applied filters only when the drawer OPENS, so
  // typing inside the drawer is never wiped by a parent re-render.
  const wasVisible = useRef(false);
  useEffect(() => {
    if (visible && !wasVisible.current) {
      setCategory(init.category);
      setMinPrice(init.minPrice);
      setMaxPrice(init.maxPrice);
      setCity(init.city);
      setSort(init.sort);
    }
    wasVisible.current = visible;
  }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <Pressable
          accessibilityLabel={t({ en: 'Close filters', ur: 'فلٹر بند کریں' })}
          onPress={onClose}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }}
        />
        <View style={{ width: '85%', maxWidth: 360, backgroundColor: c.background, height: '100%' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 48, paddingBottom: 18, backgroundColor: c.primaryDeep, borderBottomWidth: 4, borderBottomColor: c.secondary, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' }}>
            <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '38%', backgroundColor: c.gloss }} />
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 22, color: c.white }}>
              {t(STR.filters)}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityLabel={t({ en: 'Close filters', ur: 'فلٹر بند کریں' })}
              style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 2, borderColor: c.secondary, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="close" size={22} color={c.white} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 24 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginBottom: 10 }}>
              {t(STR.category)}
            </Text>
            {CATEGORIES.map((cat) => {
              const active = category === cat.value;
              return (
                <TouchableOpacity
                  key={cat.value || 'all'}
                  onPress={() => setCategory(cat.value)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 10,
                    backgroundColor: active ? c.accentTint : c.surfaceAlt, borderWidth: 1, borderColor: c.border,
                    borderRadius: 16, paddingVertical: 10, paddingHorizontal: 10, marginBottom: 4,
                  }}
                >
                  <CategoryIcon category={cat.value || 'all'} name={null} size={22} color={active ? c.primary : c.textMuted} />
                  <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 15, color: active ? c.primary : c.text }}>
                    {t(STR[cat.labelKey])}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={20} color={c.success} /> : null}
                </TouchableOpacity>
              );
            })}

            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginTop: 18, marginBottom: 10 }}>
              {t(STR.priceRange)}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={minPrice}
                onChangeText={setMinPrice}
                placeholder={t(STR.minPrice)}
                placeholderTextColor={c.textMuted}
                keyboardType="numeric"
                style={{ flex: 1, ...inputStyle }}
              />
              <TextInput
                value={maxPrice}
                onChangeText={setMaxPrice}
                placeholder={t(STR.maxPrice)}
                placeholderTextColor={c.textMuted}
                keyboardType="numeric"
                style={{ flex: 1, ...inputStyle }}
              />
            </View>

            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginTop: 18, marginBottom: 10 }}>
              {t(STR.shopCity)}
            </Text>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder={t(STR.shopCity)}
              placeholderTextColor={c.textMuted}
              style={inputStyle}
            />

            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginTop: 18, marginBottom: 10 }}>
              {t(STR.sortBy)}
            </Text>
            {SORTS.map((s) => {
              const active = sort === s.key;
              return (
                <TouchableOpacity
                  key={s.key}
                  onPress={() => setSort(s.key)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                    backgroundColor: active ? c.accentTint : c.surfaceAlt, borderWidth: 1, borderColor: c.border,
                    borderRadius: 16, paddingVertical: 12, paddingHorizontal: 10, marginBottom: 4,
                  }}
                >
                  <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 15, color: active ? c.primary : c.text }}>
                    {t(STR[s.labelKey])}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={20} color={c.success} /> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: 8, padding: 16, paddingTop: 8 }}>
            <TouchableOpacity
              onPress={onClear}
              style={{ flex: 1, backgroundColor: c.card, borderRadius: 14, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border }}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text }}>
                {t(STR.clear)}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onApply({ category, minPrice, maxPrice, city, sort })}
              style={{ flex: 1, backgroundColor: c.accent, borderRadius: 14, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.primaryDeep }}>
                {t(STR.applyFilters)}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
