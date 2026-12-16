// ErrorRetry — feed error state with a retry button.
// Shared ErrorPopup ONCE (dismissable): the old non-dismissable version
// trapped the user in a Try-again loop whenever the load kept failing
// (2026-12-16). Dismissing leaves a quiet inline message + Retry button
// on the screen instead of re-showing the modal on every auto-load.
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ErrorPopup, friendlyErrorMessage } from '@shared/components/common/ErrorPopup';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

const STR = {
  loadError: { en: 'Could not load. Check your connection.', ur: 'لوڈ نہیں ہو سکا۔ اپنا کنکشن چیک کریں۔' },
  tryAgain: { en: 'Try again', ur: 'دوبارہ کوشش کریں' },
};

interface Props {
  message?: string;
  onRetry: () => void;
}

/** Error state: one dismissable popup, then inline retry. */
export function ErrorRetry({ message, onRetry }: Props) {
  const { t } = useLanguage();
  const { colors: c } = useTheme();
  const [dismissed, setDismissed] = useState(false);
  const text = message ?? t(STR.loadError);
  if (dismissed) {
    return (
      <View style={S.wrap}>
        <Text style={[S.message, { color: c.textMuted }]}>{friendlyErrorMessage(text)}</Text>
        <AppButton label={t(STR.tryAgain)} onPress={onRetry} />
      </View>
    );
  }
  return (
    <ErrorPopup
      visible
      message={text}
      onClose={() => setDismissed(true)}
      onRetry={onRetry}
      actionLabel={t(STR.tryAgain)}
    />
  );
}

const S = StyleSheet.create({
  wrap: { paddingHorizontal: 24, paddingVertical: 32, gap: 16, alignItems: 'stretch' },
  message: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
});
