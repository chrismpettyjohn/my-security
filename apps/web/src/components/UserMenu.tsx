import {Show} from 'solid-js';
import {logout, me} from '../lib/api';
import {badgeText, unread} from '../lib/notifications';
import {Avatar, Menu, MenuHeader, MenuItem, MenuTrigger} from '@ex-operato/design-kit';

function CountBadge(p: {count: number; onAvatar?: boolean}) {
  return (
    <span class={p.onAvatar ? 'count-badge on-avatar' : 'count-badge'} role="img" aria-label={`${p.count} unread`}>
      {badgeText(p.count)}
    </span>
  );
}

export function UserMenu() {
  return (
    <Show when={me()}>
      {u => (
        <Menu
          trigger={t => (
            <MenuTrigger
              {...t}
              label={u().username ?? u().displayName}
              avatar={
                <span class="avatar-wrap">
                  <Avatar name={u().displayName} src={u().avatarUrl} size={28} />
                  <Show when={unread()}>{n => <CountBadge count={n()} onAvatar />}</Show>
                </span>
              }
            />
          )}
        >
          <MenuHeader title={u().username ?? u().displayName} detail={u().email} />
          <MenuItem href="/notifications" class="menu-count">
            Notifications
            <Show when={unread()}>{n => <CountBadge count={n()} />}</Show>
          </MenuItem>
          <MenuItem href="/settings">Settings</MenuItem>
          <MenuItem danger onSelect={logout}>
            Log Out
          </MenuItem>
        </Menu>
      )}
    </Show>
  );
}
