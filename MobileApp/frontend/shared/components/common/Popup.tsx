// Popup — imperative in-app popup replacing Alert.alert app-wide.
// React Native's Alert.alert is a NO-OP on web (react-native-web 0.21
// implements it as `static alert() {}`), so every confirm/error built
// on it silently did nothing on the web build (cancel order, delete
// address, pay, validation messages...). showPopup() has the same
// call shape as Alert.alert(title, message, buttons) and renders a
// plain Modal via <PopupHost /> (mounted once in the root layout),
// so it works on web and native alike, in the active theme/language.
// Buttons keep Alert semantics: 'cancel' = outlined dismiss,
// 'destructive' = danger, anything else = primary. No buttons = one
// OK button. Backdrop tap / Android back run the cancel button (or
// just dismiss when there is none).
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppButton } from '@shared/components/common/AppButton';
import { friendlyErrorMessage } from '@shared/components/common/ErrorPopup';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

export interface PopupButton {
  text: string;
  style?: 'cancel' | 'destructive' | 'default';
  onPress?: () => void | Promise<void>;
}

interface PopupState {
  title: string;
  message: string;
  buttons: PopupButton[];
}

let listener: ((p: PopupState | null) => void) | null = null;
let queued: PopupState | null = null;

/** Show a popup. Drop-in replacement for Alert.alert. */
export function showPopup(title: string, message?: string, buttons?: PopupButton[]): void {
  const state: PopupState = {
    title,
    // Same sanitizing as ErrorPopup: never show API paths/codes/ids.
    message: message ? friendlyErrorMessage(message, message) : '',
    buttons: buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }],
  };
  if (listener) listener(state);
  else queued = state; // host not mounted yet (early boot) — show on mount
}

/** Mount ONCE in the root layout, inside Theme + Language providers. */
export function PopupHost() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [popup, setPopup] = useState<PopupState | null>(null);

  useEffect(() => {
    listener = setPopup;
    if (queued) {
      setPopup(queued);
      queued = null;
    }
    return () => {
      if (listener === setPopup) listener = null;
    };
  }, []);

  if (!popup) return null;

  const dismiss = () => setPopup(null);
  const cancelButton = popup.buttons.find((b) => b.style === 'cancel');
  const onBackdrop = () => {
    dismiss();
    void cancelButton?.onPress?.();
  };
  const press = (b: PopupButton) => {
    dismiss();
    void b.onPress?.();
  };

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onBackdrop}>
      <Pressable style={[styles.backdrop, { backgroundColor: c.overlay }]} onPress={onBackdrop}>
        {/* Inner Pressable swallows the tap so pressing the card itself
            never dismisses through the backdrop. */}
        <Pressable
          style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}
          onPress={() => undefined}
        >
          <Text style={[styles.title, { color: c.text }]}>{popup.title}</Text>
          {popup.message ? (
            <Text style={[styles.message, { color: c.textMuted }]}>{popup.message}</Text>
          ) : null}
          <View style={styles.actions}>
            {popup.buttons.map((b, i) => (
              <View key={`${b.text}-${i}`} style={i > 0 ? styles.gap : undefined}>
                <AppButton
                  label={b.text === 'OK' ? t({ en: 'OK', ur: 'ٹھیک ہے' }) : b.text}
                  variant={b.style === 'destructive' ? 'danger' : b.style === 'cancel' ? 'outline' : 'primary'}
                  onPress={() => press(b)}
                />
              </View>
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  card: { width: '100%', maxWidth: 420, borderRadius: 20, borderWidth: 1, padding: 20 },
  title: { fontSize: 18, fontFamily: 'BricolageGrotesque_700Bold' },
  message: { fontSize: 15, lineHeight: 22, marginTop: 8, fontFamily: 'BricolageGrotesque_400Regular' },
  actions: { marginTop: 20 },
  gap: { marginTop: 8 },
});
