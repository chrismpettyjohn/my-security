import {api} from '../lib/api';
import {Timeline} from '../components/Timeline';
import {createEffect, createSignal, on, Show} from 'solid-js';
import type {HistoryPage, TimelineEntry} from '@security/shared';
import {Button, createAction, PageHead, Segmented} from '@ex-operato/design-kit';

const FILTERS = ['all', 'state', 'action', 'mismatch'] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {all: 'Everything', state: 'State changes', action: 'Sync actions', mismatch: 'Mismatches'};
const FILTER_OPTIONS = FILTERS.map(f => ({value: f, label: FILTER_LABEL[f]}));
const PAGE = 50;

export default function History() {
  const [filter, setFilter] = createSignal<Filter>('all');
  const [entries, setEntries] = createSignal<TimelineEntry[]>([]);
  const [next, setNext] = createSignal<string | null>(null);
  const {busy, error, run} = createAction();

  const load = (reset: boolean) =>
    run(async () => {
      const q = new URLSearchParams({limit: String(PAGE)});
      if (filter() !== 'all') q.set('type', filter());
      if (!reset && next()) q.set('before', next()!);
      const page = await api<HistoryPage>(`/history?${q}`);
      setEntries(reset ? page.entries : [...entries(), ...page.entries]);
      setNext(page.nextBefore);
    });

  createEffect(on(filter, () => void load(true)));

  return (
    <div>
      <PageHead title="History" sub="Every SimpliSafe and Blink change the bridge has seen, what sync did about it, and when the two disagreed." />
      <Segmented class="filter-bar" label="Show" value={filter()} options={FILTER_OPTIONS} onChange={f => f !== filter() && setFilter(f)} />
      <Show when={error()}>
        <p class="dk-error">{error()}</p>
      </Show>
      <Timeline entries={entries()} empty={busy() ? 'Loading…' : 'Nothing recorded yet.'} />
      <Show when={next()}>
        <Button variant="gray" class="more-btn" disabled={busy()} onClick={() => void load(false)}>
          {busy() ? 'Loading…' : 'Load more'}
        </Button>
      </Show>
    </div>
  );
}
