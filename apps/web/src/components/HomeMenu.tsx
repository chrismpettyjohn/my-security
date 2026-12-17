import {Glyph} from './icons';
import {useHomes, setCurrentHome, useCurrentHome} from '../lib/home';
import {Menu, MenuItem, MenuLabel, MenuTrigger} from '@ex-operato/design-kit';

export function HomeMenu() {
  const {data: homes} = useHomes();
  const current = useCurrentHome(s => s.home);
  if (!homes || homes.length < 2) return null;
  const active = homes.find(h => h.ownerId === current) ?? homes[0]!;
  return (
    <Menu trigger={t => <MenuTrigger {...t} avatar={<span className="home-mark">{Glyph.home()}</span>} label={active.name} />}>
      <MenuLabel>Homes</MenuLabel>
      {homes.map(h => (
        <MenuItem key={h.ownerId} checked={h.ownerId === active.ownerId} onSelect={() => setCurrentHome(h.ownerId)}>
          {h.name}
        </MenuItem>
      ))}
    </Menu>
  );
}
