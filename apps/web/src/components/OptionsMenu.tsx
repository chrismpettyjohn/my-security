import type {ReactNode, SyntheticEvent} from 'react';
import {Icon, IconButton, Menu} from '@ex-operato/design-kit';

const contain = (e: SyntheticEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

export function OptionsMenu(p: {label: string; children: ReactNode}) {
  return (
    <span className="options-menu" role="presentation" onClick={contain} onKeyDown={e => e.stopPropagation()}>
      <Menu
        align="end"
        minWidth={220}
        trigger={t => (
          <IconButton label={p.label} aria-haspopup="menu" aria-expanded={t.open} onClick={t.toggle}>
            {Icon.more()}
          </IconButton>
        )}
      >
        {p.children}
      </Menu>
    </span>
  );
}
