import {api, token} from './api';
import {onRealtime} from './realtime';
import {createResource, createRoot} from 'solid-js';
import type {NotificationInbox, UnreadCount} from '@security/shared';

const MAX_BADGE = 99;

const [unread, {refetch: refetchUnread, mutate: setUnread}] = createRoot(() =>
  createResource(token, () => api<UnreadCount>('/notifications/unread').then(r => r.count)),
);
export {unread, refetchUnread};

export const badgeText = (n: number) => (n > MAX_BADGE ? `${MAX_BADGE}+` : String(n));

export async function fetchInbox(): Promise<NotificationInbox> {
  const inbox = await api<NotificationInbox>('/notifications');
  setUnread(inbox.unread);
  return inbox;
}

export const markRead = (id: string) => api(`/notifications/${id}/read`, {method: 'POST'});

export const markAllRead = () => api('/notifications/read', {method: 'POST'});

export function watchUnread() {
  onRealtime('notifications', () => token() && void refetchUnread());
}
