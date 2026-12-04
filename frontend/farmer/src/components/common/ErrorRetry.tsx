// ErrorRetry — feed error state with a retry button.
// Thin wrapper around the shared ErrorPopup: callers keep the same props
// and get the popup (with a "Try again" action) instead of an inline
// error block. The message is sanitized inside ErrorPopup, so a raw
// client error ("GET /api/v1/... failed: 404 — ...") never reaches the
// screen. Dismiss is disabled: as before, the only way out is retry.
import React from 'react';
import { ErrorPopup } from './ErrorPopup';

interface Props {
  message?: string;
  onRetry: () => void;
}

/** Error state with a "Try again" action, shown as the shared popup. */
export function ErrorRetry({ message = 'Could not load. Check your connection.', onRetry }: Props) {
  return (
    <ErrorPopup
      visible
      message={message}
      onClose={onRetry}
      onRetry={onRetry}
      actionLabel="Try again"
      dismissable={false}
    />
  );
}
