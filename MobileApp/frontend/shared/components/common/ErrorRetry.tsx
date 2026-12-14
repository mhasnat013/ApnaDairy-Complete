// ErrorRetry — feed error state with a retry button.
// Thin wrapper around the shared ErrorPopup: callers keep the same props
// and get the popup (with a "Try again" action) instead of an inline
// error block. The message is sanitized inside ErrorPopup, so a raw
// client error ("GET /api/v1/... failed: 404 — ...") never reaches the
// screen. Dismiss is disabled: as before, the only way out is retry.
import React from 'react';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { useLanguage } from '@shared/i18n/LanguageContext';

const STR = {
  loadError: { en: 'Could not load. Check your connection.', ur: 'لوڈ نہیں ہو سکا۔ اپنا کنکشن چیک کریں۔' },
  tryAgain: { en: 'Try again', ur: 'دوبارہ کوشش کریں' },
};

interface Props {
  message?: string;
  onRetry: () => void;
}

/** Error state with a "Try again" action, shown as the shared popup. */
export function ErrorRetry({ message, onRetry }: Props) {
  const { t } = useLanguage();
  return (
    <ErrorPopup
      visible
      message={message ?? t(STR.loadError)}
      onClose={onRetry}
      onRetry={onRetry}
      actionLabel={t(STR.tryAgain)}
      dismissable={false}
    />
  );
}
