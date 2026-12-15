// ErrorPopup — the ONE shared error display for the whole app.
// Every user-visible error goes through this popup (web and native: it is
// a plain react-native Modal, the same mechanism FilterDrawer already
// uses). The message is always plain English: friendlyErrorMessage strips
// the API client's "METHOD /api/v1/... failed: STATUS — detail" prefix,
// status codes, API paths, tracebacks and internal ids before anything
// reaches the screen. Console logging for debugging is untouched — call
// sites keep console.error where they have it.
//
// NOTE: friendlyErrorMessage's fallback sentences stay in English (it is
// a plain function, not a component, so it cannot use the language hook);
// the popup chrome (default title, Dismiss) is bilingual below.
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

const STR = {
  title: { en: 'Something went wrong', ur: 'کچھ غلط ہو گیا' },
  dismiss: { en: 'Dismiss', ur: 'بند کریں' },
};

/** Shown when an error carries no usable message of its own. */
export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

// Matches the client error shape: "GET /api/v1/cart/ failed: 404 — <detail>".
const CLIENT_PREFIX_RE = /^[A-Z]+ \/[^ ]* failed: \d{3}\s*[—–-]\s*/;
// UUIDs (product ids, order ids) must never reach the user.
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Turn any thrown value into a plain-English message for the user.
 * Never returns API paths, status codes, tracebacks or internal ids;
 * falls back to `fallback` when nothing usable remains.
 */
export function friendlyErrorMessage(err: unknown, fallback: string = GENERIC_ERROR_MESSAGE): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  let msg = (raw || '').trim();
  if (!msg) return fallback;
  // A traceback (or a Python file reference) is never user-facing.
  if (/Traceback|File ".*", line \d+|\.py\b/.test(msg)) return fallback;
  // Wiring errors name env vars and files; the user cannot act on them.
  if (/EXPO_PUBLIC_|\.env\b/.test(msg)) return fallback;
  // Strip the API client's "METHOD /path failed: STATUS — " prefix and
  // keep only the backend's own detail sentence. The no-detail form
  // ("GET /api/v1/cart/ failed: 401") is stripped whole.
  msg = msg.replace(CLIENT_PREFIX_RE, '');
  msg = msg.replace(/^[A-Z]+ \/[^ ]* failed: \d{3}\.?$/i, '');
  // Any leftover path or status fragment is dropped the same way.
  msg = msg.replace(/\/api\/\S*/g, '');
  msg = msg.replace(/\b(?:GET|POST|PUT|PATCH|DELETE) \S+ failed: \d{3}\b/gi, '');
  msg = msg.replace(/\bfailed: \d{3}\b/gi, '');
  msg = msg.replace(/\s*\(HTTP \d{3}\)/gi, '');
  msg = msg.replace(/\bRequest failed \(\d+\)/gi, 'The request could not be completed');
  // Internal ids (product/order UUIDs) are redacted, not shown.
  msg = msg.replace(UUID_RE, '');
  // Known technical failures get a plain-English wording.
  if (/invalid flow state|code verifier|pkce|flow state/i.test(msg)) {
    return 'Google sign-in could not finish. Please tap Continue with Google again.';
  }
  if (/request timeout/i.test(msg)) {
    return 'The request took too long. Please check your connection and try again.';
  }
  if (/network request failed|failed to fetch|network error/i.test(msg)) {
    return 'Could not reach the server. Please check your connection and try again.';
  }
  // The 422 "Expected UploadFile, received str" detail is a client/server
  // wiring message, not something the user can act on.
  if (/row-level security|violates.*policy|storage.*policy/i.test(msg)) {
    return 'The photo could not be uploaded. Please try again.';
  }
  if (/expected uploadfile/i.test(msg)) {
    return 'The photo could not be uploaded. Please choose the photo again.';
  }
  msg = msg.replace(/^Error:\s*/i, '');
  msg = msg.replace(/\s+/g, ' ').trim();
  if (!msg || msg === '—' || msg === '-') return fallback;
  // A bare HTTP method (or any lone fragment) is not a message.
  if (/^(GET|POST|PUT|PATCH|DELETE)$/i.test(msg)) return fallback;
  if (msg.length > 300) msg = `${msg.slice(0, 297).trim()}…`;
  return msg;
}

interface ErrorPopupProps {
  /** Show the popup. Callers pass their error state (visible={!!error}). */
  visible: boolean;
  /** Raw message (or error); sanitized here, so callers may pass e.message. */
  message: string | null | undefined;
  title?: string;
  /** Dismiss (OK / backdrop / Android back). */
  onClose: () => void;
  /** When set, the primary button retries instead of just dismissing. */
  onRetry?: () => void;
  /** Primary button label. Defaults to "Try again" with onRetry, else "OK". */
  actionLabel?: string;
  /** False hides the Dismiss action and the backdrop tap (retry only). */
  dismissable?: boolean;
}

/** Simple popup error: plain-English message, one primary action. */
export function ErrorPopup({
  visible,
  message,
  title,
  onClose,
  onRetry,
  actionLabel,
  dismissable = true,
}: ErrorPopupProps) {
  const { colors } = useTheme();
  const { t } = useLanguage();
  const text = friendlyErrorMessage(message);
  const titleText = title ?? t(STR.title);
  const primaryLabel = actionLabel ?? (onRetry ? 'Try again' : 'OK');
  const primaryAction = onRetry ?? onClose;
  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={dismissable ? onClose : primaryAction}
    >
      <Pressable
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        onPress={dismissable ? onClose : undefined}
      >
        {/* Inner Pressable swallows the tap so pressing the card itself
            never dismisses the popup through the backdrop. */}
        <Pressable style={[styles.card, { backgroundColor: colors.card, borderColor: colors.sectionBorder, shadowColor: colors.shadow }]} onPress={() => undefined}>
          <Text style={[styles.title, { color: colors.text }]}>{titleText}</Text>
          <Text style={[styles.message, { color: colors.textMuted }]}>{text}</Text>
          <View style={styles.actions}>
            <AppButton label={primaryLabel} onPress={primaryAction} />
            {onRetry && dismissable ? (
              // THEME 2026-12-09: Dismiss is a real outlined gold button,
              // never a plain text link.
              <View style={styles.dismissWrap}>
                <AppButton label={t(STR.dismiss)} variant="outline" onPress={onClose} />
              </View>
            ) : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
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
    shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8,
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
  dismissWrap: { marginTop: 8 },
});
