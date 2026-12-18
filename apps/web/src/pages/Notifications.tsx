import {ago} from '../lib/format';
import {useLocation} from 'wouter';
import {OptionsMenu} from '../components/OptionsMenu';
import type {UserNotification} from '@security/shared';
import {api, useRealtime, fetchInbox, markAllRead, markRead, refetchUnread} from '../lib/client';
import {Cell, Icon, IconButton, ListSection, MenuItem, PageHead, useAction, useResource} from '@ex-operato/design-kit';

export default function Notifications() {
  const [, nav] = useLocation();
  const {data: inbox, refetch} = useResource(fetchInbox);
  useRealtime('notifications', () => void refetch());
  const {busy, error, run} = useAction();
  const items = inbox?.items ?? [];
  const unread = inbox?.unread ?? 0;

  const read = (n: UserNotification) =>
    run(async () => {
      await markRead(n.id);
      await refetch();
    });
  const readAll = () =>
    run(async () => {
      await markAllRead();
      await refetch();
    });
  const clearAll = () =>
    run(async () => {
      await api('/notifications', {method: 'DELETE'});
      await Promise.all([refetch(), refetchUnread()]);
    });
  const open = async (n: UserNotification) => {
    if (!n.readAt) await read(n);
    if (n.url) nav(n.url);
  };

  return (
    <>
      <PageHead title="Notifications" sub={unread ? `${unread} unread` : ''}>
        {items.length > 0 && (
          <OptionsMenu label="Notification tools">
            <MenuItem disabled={busy || !unread} onSelect={() => void readAll()}>
              Mark as Read
            </MenuItem>
            <MenuItem danger disabled={busy} onSelect={() => void clearAll()}>
              Delete Notifications
            </MenuItem>
          </OptionsMenu>
        )}
      </PageHead>
      {error && <p className="dk-error">{error}</p>}
      <ListSection>
        {items.length ? (
          items.map(n => (
            <Cell
              key={n.id}
              className={`notification ${n.readAt ? 'read' : 'unread'}`}
              trailing={
                !n.readAt && (
                  <IconButton label="Mark as read" disabled={busy} onClick={() => void read(n)}>
                    {Icon.check()}
                  </IconButton>
                )
              }
            >
              <span className="notification-dot" aria-label={n.readAt ? undefined : 'Unread'} />
              <button type="button" className="notification-body" onClick={() => void open(n)}>
                <span className="dk-cell-title">{n.title}</span>
                <span className="dk-cell-detail">{n.body}</span>
                <span className="dk-cell-detail">{ago(n.createdAt)}</span>
              </button>
            </Cell>
          ))
        ) : (
          <Cell detail="No notifications yet." />
        )}
      </ListSection>
    </>
  );
}
