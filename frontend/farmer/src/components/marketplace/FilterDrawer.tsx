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
import { colors } from '../../theme/colors';
import { CategoryIcon } from './CategoryIcon';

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
const CATEGORIES: Array<{ value: string; label: string }> = [
  { value: '', label: 'All' },
  { value: 'milk', label: 'Milk' },
  { value: 'ghee', label: 'Ghee' },
  { value: 'yogurt', label: 'Yogurt' },
  { value: 'butter', label: 'Butter' },
  { value: 'cheese', label: 'Cheese' },
  { value: 'cream', label: 'Cream' },
  { value: 'lassi', label: 'Lassi' },
];
const SORTS: Array<{ key: MarketplaceFilters['sort']; label: string }> = [
  { key: 'newest', label: 'Newest' },
  { key: 'price_asc', label: 'Price: low to high' },
  { key: 'price_desc', label: 'Price: high to low' },
];

const inputStyle = {
  backgroundColor: colors.ivory,
  borderRadius: 12,
  paddingHorizontal: 14,
  minHeight: 48,
  fontFamily: 'BricolageGrotesque_400Regular',
  fontSize: 14,
  color: colors.ink,
};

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
          accessibilityLabel="Close filters"
          onPress={onClose}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }}
        />
        <View style={{ width: '85%', maxWidth: 360, backgroundColor: colors.cream, height: '100%' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, paddingBottom: 8 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: colors.ink }}>
              Filters
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityLabel="Close filters"
              style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.ivory, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="close" size={22} color={colors.ink} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 24 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.ink, marginBottom: 10 }}>
              Category
            </Text>
            {CATEGORIES.map((cat) => {
              const active = category === cat.value;
              return (
                <TouchableOpacity
                  key={cat.value || 'all'}
                  onPress={() => setCategory(cat.value)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 10,
                    backgroundColor: active ? colors.ivory : 'transparent',
                    borderRadius: 12, paddingVertical: 10, paddingHorizontal: 10, marginBottom: 4,
                  }}
                >
                  <CategoryIcon category={cat.value || 'all'} name={null} size={22} color={active ? colors.forest : colors.sage} />
                  <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 15, color: active ? colors.forest : colors.ink }}>
                    {cat.label}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={20} color={colors.forest} /> : null}
                </TouchableOpacity>
              );
            })}

            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.ink, marginTop: 18, marginBottom: 10 }}>
              Price range (Rs)
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={minPrice}
                onChangeText={setMinPrice}
                placeholder="Min price"
                placeholderTextColor={colors.sage}
                keyboardType="numeric"
                style={{ flex: 1, ...inputStyle }}
              />
              <TextInput
                value={maxPrice}
                onChangeText={setMaxPrice}
                placeholder="Max price"
                placeholderTextColor={colors.sage}
                keyboardType="numeric"
                style={{ flex: 1, ...inputStyle }}
              />
            </View>

            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.ink, marginTop: 18, marginBottom: 10 }}>
              Shop city
            </Text>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="Shop city"
              placeholderTextColor={colors.sage}
              style={inputStyle}
            />

            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.ink, marginTop: 18, marginBottom: 10 }}>
              Sort by
            </Text>
            {SORTS.map((s) => {
              const active = sort === s.key;
              return (
                <TouchableOpacity
                  key={s.key}
                  onPress={() => setSort(s.key)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                    backgroundColor: active ? colors.ivory : 'transparent',
                    borderRadius: 12, paddingVertical: 12, paddingHorizontal: 10, marginBottom: 4,
                  }}
                >
                  <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 15, color: active ? colors.forest : colors.ink }}>
                    {s.label}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={20} color={colors.forest} /> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: 8, padding: 16, paddingTop: 8 }}>
            <TouchableOpacity
              onPress={onClear}
              style={{ flex: 1, backgroundColor: colors.ivory, borderRadius: 999, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.ink }}>
                Clear
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onApply({ category, minPrice, maxPrice, city, sort })}
              style={{ flex: 1, backgroundColor: colors.forest, borderRadius: 999, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.cream }}>
                Apply filters
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

