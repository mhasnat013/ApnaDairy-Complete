// AppInput — shared labelled input: ivory fill, forest focus border,
// error text in Google-red shade, RTL-aware alignment for Urdu.
import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, TextInputProps } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

interface Props extends TextInputProps { label?: string; error?: string; }

export function AppInput({ label, error, style, ...rest }: Props) {
  const { colors: c } = useTheme();
  const { isRTL } = useLanguage();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      {label ? <Text style={[styles.label, { color: c.text, textAlign: isRTL ? 'right' : 'left' }]}>{label}</Text> : null}
      <TextInput
        {...rest}
        onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
        placeholderTextColor={c.textMuted}
        style={[styles.input, {
          backgroundColor: c.input, color: c.text, textAlign: isRTL ? 'right' : 'left',
          borderColor: error ? c.error : focused ? c.greenText : c.border,
          borderWidth: focused || error ? 2 : 1,
        }, style]}
      />
      {error ? <Text style={[styles.error, { color: c.errorText, textAlign: isRTL ? 'right' : 'left' }]}>{error}</Text> : null}
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { marginBottom: 14 },
  label: { fontSize: 14, fontFamily: 'BricolageGrotesque_600SemiBold', marginBottom: 6 },
  input: { minHeight: 54, borderRadius: 16, paddingHorizontal: 16, fontSize: 16, fontFamily: 'BricolageGrotesque_400Regular' },
  error: { fontSize: 13, marginTop: 6, fontFamily: 'BricolageGrotesque_400Regular' },
});
