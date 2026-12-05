// ConfirmDialog — the ONE shared confirm popup for the whole app.
// React Native's Alert.alert is a NO-OP on web (react-native-web 0.21
// implements it as `static alert() {}`), so any confirm built on Alert
// silently does nothing on the web build — the Profile logout buttons
// did exactly that (2026-12-05 live check: 3 taps, no response). This
// dialog is a plain react-native Modal, the same mechanism ErrorPopup
// already uses, so it works on web and native alike. Callers pass
// bilingual labels; the dialog itself holds no strings. Backdrop tap
// and Android back both cancel.
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppButton } from './AppButton';
import { useTheme } from '../../theme/ThemeContext';

interface ConfirmDialogProps {
  /** Show the dialog. Callers pass their confirm state (visible={confirming}). */
  visible: boolean;
  /** Dialog title (already translated by the caller). */
  title: string;
  /** Dialog message (already translated by the caller). */
  message: string;
  /** Confirm button label (already translated by the caller). */
  confirmLabel: string;
  /** Cancel button label (already translated by the caller). */
  cancelLabel: string;
  /** Runs on the confirm button. The caller hides the dialog itself. */
  onConfirm: () => void;
  /** Runs on cancel, backdrop tap and Android back. */
  onCancel: () => void;
  /** Confirm button uses the danger style (e.g. log out). Default false. */
  destructive?: boolean;
}

/** Two-button confirm: plain-English message, one primary action + cancel. */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  destructive = false,
}: ConfirmDialogProps) {
  const { colors } = useTheme();
  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onCancel}
    >
      <Pressable
        style={styles.backdrop}
        onPress={onCancel}
      >
        {/* Inner Pressable swallows the tap so pressing the card itself
            never cancels the dialog through the backdrop. */}
        <Pressable
          style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => undefined}
        >
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          <Text style={[styles.message, { color: colors.textMuted }]}>{message}</Text>
          <View style={styles.actions}>
            <AppButton
              label={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
            />
            <Pressable onPress={onCancel} hitSlop={8} style={styles.dismissWrap}>
              <Text style={[styles.dismiss, { color: colors.success }]}>{cancelLabel}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  title: {
    fontSize: 18,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
  actions: { marginTop: 20 },
  dismissWrap: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  dismiss: {
    fontSize: 15,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
});
