import {For, Show} from 'solid-js';
import {Glyph, IconTile, TILE} from '../lib/icons';
import type {TimelineEntry} from '@security/shared';
import {clock, dayLabel, duration} from '../lib/format';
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
        <div class="cell">
          <IconTile color={e.systemKind === 'simplisafe' ? TILE.simplisafe : TILE.blink}>
            {e.systemKind === 'simplisafe' ? Glyph.shield() : Glyph.camera()}
          </IconTile>
          <span class="grow">
            <span class="title">{e.systemName}</span>
            <span class="detail">
              {e.from ? `${stateLabel(e.from)} → ` : ''}
              {stateLabel(e.to)} · {SOURCE_LABEL[e.source]}
            </span>
          </span>
          <span class={`badge ${stateTone(e.to)}`}>{stateLabel(e.to)}</span>
          <span class="value">{clock(e.at)}</span>
        </div>
      );
    case 'action':
      return (
        <div class="cell">
          <IconTile color={e.ok ? TILE.sync : TILE.alert}>{e.ok ? Glyph.sync() : Glyph.alert()}</IconTile>
          <span class="grow">
            <span class="title">
              {e.ok ? (e.action === 'arm' ? 'Armed' : 'Disarmed') : `Failed to ${e.action}`} {e.systemName}
            </span>
            <span class={`detail ${e.ok ? '' : 'tl-error'}`}>
              {e.manual ? 'from MySecurity' : 'by sync'} · {e.latencyMs} ms{e.error ? ` · ${e.error}` : ''}
            </span>
          </span>
          <span class="value">{clock(e.at)}</span>
        </div>
      );
    case 'mismatch':
      return (
        <div class="cell">
          <IconTile color={TILE.alert}>{e.mismatch.cause === 'bridge_offline' ? Glyph.plug() : Glyph.alert()}</IconTile>
          <span class="grow">
            <span class="title">{CAUSE_LABEL[e.mismatch.cause]}</span>
            <span class="detail">
              <Show when={e.mismatch.networks.length}>
                {e.mismatch.networks.map(n => `${n.name} ${stateLabel(n.actual).toLowerCase()}`).join(', ')}
                {e.mismatch.expected ? `, expected ${stateLabel(e.mismatch.expected).toLowerCase()}` : ''} ·{' '}
              </Show>
              {e.mismatch.resolvedAt
                ? `lasted ${duration(e.mismatch.openedAt, e.mismatch.resolvedAt)}`
                : `ongoing for ${duration(e.mismatch.openedAt, null)}`}
            </span>
          </span>
          <span class="value">{clock(e.at)}</span>
        </div>
      );
  }
}

export function Timeline(p: {entries: TimelineEntry[]; empty?: string}) {
  return (
    <Show
      when={p.entries.length}
      fallback={
        <section class="section">
          <div class="group">
            <div class="cell">
              <span class="detail">{p.empty ?? 'Nothing recorded yet.'}</span>
            </div>
          </div>
        </section>
      }
    >
      <For each={groupByDay(p.entries)}>
        {day => (
          <section class="section">
            <div class="tl-day">{day.label}</div>
            <div class="group">
              <For each={day.entries}>{e => <Entry entry={e} />}</For>
            </div>
          </section>
        )}
      </For>
    </Show>
  );
}
