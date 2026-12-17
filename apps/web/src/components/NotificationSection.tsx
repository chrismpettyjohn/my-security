import {Glyph, TILE} from './icons';
import type {ReactNode} from 'react';
import {Cell, IconTile, ListSection, Row, useAction} from '@ex-operato/design-kit';
import {api, disablePush, enablePush, isIos, refetchUnread, usePush} from '../lib/client';

async function sendTest() {
  await api('/notifications/test', {method: 'POST'});
  await refetchUnread();
}

function foot(s: ReturnType<typeof usePush.getState>): ReactNode {
  if (s.available === false) return 'Notifications aren’t set up on this server yet. Alerts still appear under Notifications.';
  switch (s.support) {
    case 'needs-install':
      return 'Add MySecurity to your Home Screen to get notifications on this device.';
    case 'unsupported':
      return 'This browser can’t show notifications. Alerts still appear under Notifications.';
    case 'denied':
      return (
        <span className="dk-error">
          Notifications are blocked.{' '}
          {isIos() ? 'Turn them on in Settings → Notifications → MySecurity.' : 'Allow them for MySecurity in your browser or system settings.'}
        </span>
      );
  }
  return s.subscribed
    ? 'This device gets alerts as notifications. Turn them on on each device you use.'
    : 'Get alerts on this device as notifications, even when MySecurity is closed.';
}

export function NotificationSection() {
  const push = usePush();
  const {busy, error, run} = useAction();
  const canToggle = push.support === 'ok' && push.available !== false;

  return (
    <ListSection
      title={
        <Row gap={8}>
          <IconTile color={TILE.notifications}>{Glyph.bell()}</IconTile>
          Notifications
        </Row>
      }
      foot={error ? <span className="dk-error">{error}</span> : foot(push)}
    >
      {canToggle &&
        (push.subscribed ? (
          <Cell danger disabled={busy} onClick={() => run(disablePush)}>
            Turn Off on This Device
          </Cell>
        ) : (
          <Cell action disabled={busy} onClick={() => run(enablePush)}>
            Turn On Notifications
          </Cell>
        ))}
      <Cell action disabled={busy} onClick={() => run(sendTest)}>
        Send Test Notification
      </Cell>
    </ListSection>
  );
}
