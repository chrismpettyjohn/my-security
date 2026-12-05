import {ago} from '../lib/format';
import {onRealtime} from '../lib/realtime';
import {useNavigate} from '@solidjs/router';
import {createResource, For, Show} from 'solid-js';
import type {UserNotification} from '@security/shared';
import {fetchInbox, markAllRead, markRead} from '../lib/notifications';
import {Button, Cell, createAction, Icon, IconButton, ListSection, PageHead} from '@ex-operato/design-kit';

export default function Notifications() {
  const nav = useNavigate();
  const [inbox, {refetch}] = createResource(fetchInbox);
  onRealtime('notifications', () => void refetch());
  const {busy, error, run} = createAction();
  const items = () => inbox()?.items ?? [];
  const unread = () => inbox()?.unread ?? 0;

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
  const open = async (n: UserNotification) => {
    if (!n.readAt) await read(n);
    if (n.url) nav(n.url);
  };

  return (
    <>
      <PageHead title="Notifications" sub={unread() ? `${unread()} unread` : 'All caught up'}>
        <Show when={unread() > 0}>
          <Button variant="gray" disabled={busy()} onClick={readAll}>
            Mark All as Read
          </Button>
        </Show>
      </PageHead>
      <Show when={error()}>
        <p class="dk-error">{error()}</p>
      </Show>
      <ListSection foot="Marking a notification as read removes its Discord DM. It stays here in your history.">
        <For each={items()} fallback={<Cell detail="No notifications yet." />}>
          {n => (
            <Cell
              class={`notification ${n.readAt ? 'read' : 'unread'}`}
              trailing={
                <Show when={!n.readAt}>
                  <IconButton label="Mark as read" disabled={busy()} onClick={() => void read(n)}>
                    {Icon.check()}
                  </IconButton>
                </Show>
              }
            >
              <span class="notification-dot" aria-label={n.readAt ? undefined : 'Unread'} />
              <button type="button" class="notification-body" onClick={() => void open(n)}>
                <span class="dk-cell-title">{n.title}</span>
                <span class="dk-cell-detail">{n.body}</span>
                <span class="dk-cell-detail">{ago(n.createdAt)}</span>
              </button>
            </Cell>
          )}
        </For>
      </ListSection>
    </>
  );
}
