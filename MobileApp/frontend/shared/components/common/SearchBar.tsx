// SearchBar — rounded search input used on home + search screens.
import React from 'react';
import { View, TextInput, StyleSheet, Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

const STR = {
  placeholder: { en: 'Search milk, ghee, shops…', ur: 'دودھ، گھی، دکانیں تلاش کریں…' },
};

interface Props {
  value: string;
  onChange: (text: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
}

// FIX: a null/non-string value crashed on value.length below. Coerce to
// a string so the field renders empty instead of closing the app.
/** Themed search field with clear button. */
export function SearchBar({ value, onChange, onSubmit, placeholder, autoFocus }: Props) {
  const { colors } = useTheme();
  const { t, isRTL } = useLanguage();
  const text = typeof value === 'string' ? value : '';
  return (
    <View style={[styles.wrap, { backgroundColor: colors.input, borderColor: colors.greenText, shadowColor: colors.shadow, flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
      <Ionicons name="search-outline" size={20} color={colors.greenText} />
      <TextInput
        style={[styles.input, { color: colors.text, textAlign: isRTL ? 'right' : 'left' }]}
        value={text}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        returnKeyType="search"
        placeholder={placeholder ?? t(STR.placeholder)}
        placeholderTextColor={colors.textMuted}
        autoFocus={autoFocus}
        clearButtonMode="while-editing"
      />
      {text.length > 0 ? (
        <Pressable onPress={() => onChange('')} style={styles.clear}>
          <Text style={[styles.clearText, { color: colors.textMuted }]}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: 999, borderWidth: 1.5, gap: 10, shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2,
    paddingHorizontal: 18, height: 52, marginHorizontal: 20, marginVertical: 8,
  },
  input: { flex: 1, fontSize: 16, fontFamily: 'BricolageGrotesque_400Regular' },
  clear: { padding: 6 },
  clearText: { fontSize: 14 },
});
