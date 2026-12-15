import {Glyph, TILE} from './icons';
import type {TimelineEntry} from '@security/shared';
import {clock, dayLabel, duration} from '../lib/format';
import {Badge, Cell, IconTile, ListSection} from '@ex-operato/design-kit';
import {CAUSE_LABEL, SOURCE_LABEL, stateLabel, stateTone} from '../lib/labels';

function groupByDay(entries: TimelineEntry[]) {
  const days: {label: string; entries: TimelineEntry[]}[] = [];
  for (const e of entries) {
    const label = dayLabel(e.at);
    const last = days.at(-1);
    if (last?.label === label) last.entries.push(e);
    else days.push({label, entries: [e]});
  }
  return days;
}

function Entry(p: {entry: TimelineEntry}) {
  const e = p.entry;
  switch (e.type) {
    case 'state':
      return (
        <Cell
          lead={
            <IconTile color={e.systemKind === 'simplisafe' ? TILE.simplisafe : TILE.blink}>
              {e.systemKind === 'simplisafe' ? Glyph.shield() : Glyph.camera()}
            </IconTile>
          }
          title={e.systemName}
          detail={
            <>
              {e.from ? `${stateLabel(e.from)} → ` : ''}
              {stateLabel(e.to)} · {SOURCE_LABEL[e.source]}
            </>
          }
          value={clock(e.at)}
        >
          <Badge tone={stateTone(e.to)}>{stateLabel(e.to)}</Badge>
        </Cell>
      );
    case 'action':
      return (
        <Cell
          lead={<IconTile color={e.ok ? TILE.sync : TILE.alert}>{e.ok ? Glyph.sync() : Glyph.alert()}</IconTile>}
          title={`${e.ok ? (e.action === 'arm' ? 'Armed' : 'Disarmed') : `Failed to ${e.action}`} ${e.systemName}`}
          detail={
            <span className={e.ok ? undefined : 'tl-error'}>
              {e.manual ? 'from MySecurity' : 'by sync'} · {e.latencyMs} ms{e.error ? ` · ${e.error}` : ''}
            </span>
          }
          value={clock(e.at)}
        />
      );
    case 'mismatch':
      return (
        <Cell
          lead={<IconTile color={TILE.alert}>{e.mismatch.cause === 'bridge_offline' ? Glyph.plug() : Glyph.alert()}</IconTile>}
          title={CAUSE_LABEL[e.mismatch.cause]}
          detail={
            <>
              {!!e.mismatch.networks.length && (
                <>
                  {e.mismatch.networks.map(n => `${n.name} ${stateLabel(n.actual).toLowerCase()}`).join(', ')}
                  {e.mismatch.expected ? `, expected ${stateLabel(e.mismatch.expected).toLowerCase()}` : ''} ·{' '}
                </>
              )}
              {e.mismatch.resolvedAt
                ? `lasted ${duration(e.mismatch.openedAt, e.mismatch.resolvedAt)}`
                : `ongoing for ${duration(e.mismatch.openedAt, null)}`}
            </>
          }
          value={clock(e.at)}
        />
      );
  }
}

export function Timeline(p: {entries: TimelineEntry[]; empty?: string}) {
  if (!p.entries.length)
    return (
      <ListSection>
        <Cell detail={p.empty ?? 'Nothing recorded yet.'} />
      </ListSection>
    );
  return (
    <>
      {groupByDay(p.entries).map(day => (
        <ListSection key={day.label} title={day.label}>
          {day.entries.map(e => (
            <Entry key={`${e.type}:${e.id}`} entry={e} />
          ))}
        </ListSection>
      ))}
    </>
  );
}
