// Notification service — order/payment/complaint event notifications.
// Polling-based (Phase 1); push comes in Phase 2.
import { b2cGet, b2cPost, b2cDelete, qs } from '../../api/b2cClient';
import type { CustomerNotification, NotificationList } from '../../types/customerModels';

// FIX: a null payload normalizes to an empty list with a 0 unread count so
// the notifications screen never sets null items into state.
export async function listNotifications(
  unreadOnly = false,
  page = 1,
  pageSize = 20,
): Promise<NotificationList> {
  const res = await b2cGet<NotificationList>(
    '/api/v1/notifications/' + qs({ unread_only: unreadOnly, page, page_size: pageSize }),
  );
  if (!res || typeof res !== 'object') {
    return { items: [], unread_count: 0, page, page_size: pageSize };
  }
  return {
    ...res,
    items: Array.isArray(res.items) ? res.items : [],
    unread_count:
      typeof res.unread_count === 'number' && Number.isFinite(res.unread_count)
        ? res.unread_count
        : 0,
  };
}

/** Mark one notification read. */
export async function markNotificationRead(notificationId: string): Promise<CustomerNotification> {
  return b2cPost<CustomerNotification>(
    `/api/v1/notifications/${encodeURIComponent(notificationId)}/read`,
    {},
  );
}

// FIX: a null/malformed response normalizes to 0 instead of throwing on
// res.marked, so the caller never crashes after a successful mark-all.
export async function markAllNotificationsRead(): Promise<number> {
  const res = await b2cPost<{ marked: number }>('/api/v1/notifications/read-all', {});
  return typeof res?.marked === 'number' && Number.isFinite(res.marked) ? res.marked : 0;
}

/** Delete a notification. */
export async function deleteNotification(notificationId: string): Promise<void> {
  await b2cDelete<void>(`/api/v1/notifications/${encodeURIComponent(notificationId)}`);
}
