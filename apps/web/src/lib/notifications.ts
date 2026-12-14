import {create} from 'zustand';
import {onRealtime} from './realtime';
import {api, token, useAuth} from './api';
import type {NotificationInbox, UnreadCount} from '@security/shared';

const MAX_BADGE = 99;

export const useUnread = create<{count: number | undefined}>(() => ({count: undefined}));

export async function refetchUnread() {
  const t = token();
  if (!t) return useUnread.setState({count: undefined});
  const r = await api<UnreadCount>('/notifications/unread').catch(() => undefined);
  if (r && token() === t) useUnread.setState({count: r.count});
}

export const badgeText = (n: number) => (n > MAX_BADGE ? `${MAX_BADGE}+` : String(n));

export async function fetchInbox(): Promise<NotificationInbox> {
  const inbox = await api<NotificationInbox>('/notifications');
  useUnread.setState({count: inbox.unread});
  return inbox;
}

export const markRead = (id: string) => api(`/notifications/${id}/read`, {method: 'POST'});

export const markAllRead = () => api('/notifications/read', {method: 'POST'});

export function watchUnread() {
  void refetchUnread();
  useAuth.subscribe((s, prev) => s.token !== prev.token && void refetchUnread());
  onRealtime('notifications', () => token() && void refetchUnread());
}
