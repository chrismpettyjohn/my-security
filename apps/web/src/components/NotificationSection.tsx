import {api} from '../lib/api';
import {Glyph, TILE} from './icons';
import {startSignIn} from '../lib/signin';
import {createResource, Show} from 'solid-js';
import {refetchUnread} from '../lib/notifications';
import type {DiscordNotificationSettings} from '@security/shared';
import {Cell, createAction, IconTile, ListSection, Row} from '@ex-operato/design-kit';

const PATH = '/notifications/discord';

async function sendTest() {
  await api('/notifications/test', {method: 'POST'});
  await refetchUnread();
}

const foot = (s: DiscordNotificationSettings | undefined) => {
  if (!s) return undefined;
  if (!s.available) return 'Discord DMs aren’t set up on this server yet. Alerts still appear under Notifications.';
  if (s.enabled && s.blocked)
    return <span class="dk-error">Discord wouldn’t deliver the DM. Check that you allow DMs from apps in Discord’s privacy settings.</span>;
  if (s.enabled && !s.needsSignIn) return 'The MySecurity bot sends you alerts as Discord DMs.';
  return 'Get alerts as Discord DMs from the MySecurity app.';
};

export function NotificationSection() {
  const [settings, {mutate}] = createResource(() => api<DiscordNotificationSettings>(PATH));
  const {busy, error, run} = createAction();
  const update = (method: 'POST' | 'DELETE') => run(async () => mutate(await api<DiscordNotificationSettings>(PATH, {method})));
  const on = () => settings()?.enabled && !settings()?.needsSignIn;

  return (
    <ListSection
      title={
        <Row gap={8}>
          <IconTile color={TILE.notifications}>{Glyph.bell()}</IconTile>
          Notifications
        </Row>
      }
      foot={error() ? <span class="dk-error">{error()}</span> : foot(settings())}
    >
      <Cell action disabled={busy()} onClick={() => run(sendTest)}>
        Send Test Notification
      </Cell>
      <Show when={settings()?.available}>
        <Show
          when={on()}
          fallback={
            <Cell action disabled={busy()} onClick={() => (settings()?.needsSignIn ? run(startSignIn) : update('POST'))}>
              Turn On Discord DMs
            </Cell>
          }
        >
          <Cell danger disabled={busy()} onClick={() => update('DELETE')}>
            Turn Off Discord DMs
          </Cell>
        </Show>
      </Show>
    </ListSection>
  );
}
