import {setCurrentHome} from '../lib/home';
import {logout, useAuth, badgeText, useUnread} from '../lib/client';
import {Avatar, Menu, MenuHeader, MenuItem, MenuSeparator, MenuTrigger} from '@ex-operato/design-kit';

function CountBadge(p: {count: number; onAvatar?: boolean}) {
  return (
    <span className={p.onAvatar ? 'count-badge on-avatar' : 'count-badge'} role="img" aria-label={`${p.count} unread`}>
      {badgeText(p.count)}
    </span>
  );
}

export function UserMenu() {
  const u = useAuth(s => s.me);
  const unread = useUnread(s => s.count);
  if (!u) return null;
  return (
    <Menu
      trigger={t => (
        <MenuTrigger
          {...t}
          label={u.displayName}
          avatar={
            <span className="avatar-wrap">
              <Avatar name={u.displayName} size={28} />
              {!!unread && <CountBadge count={unread} onAvatar />}
            </span>
          }
        />
      )}
    >
      <MenuHeader title={u.displayName} detail={u.email} />
      <MenuItem href="/notifications" className="menu-count">
        Notifications
        {!!unread && <CountBadge count={unread} />}
      </MenuItem>
      <MenuItem href="/history">Activity Log</MenuItem>
      <MenuSeparator />
      <MenuItem href="/settings">Settings</MenuItem>
      <MenuItem
        danger
        onSelect={() => {
          setCurrentHome(null);
          logout();
        }}
      >
        Log Out
      </MenuItem>
    </Menu>
  );
}
