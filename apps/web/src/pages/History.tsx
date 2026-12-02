import {api} from '../lib/api';
import {createAction} from '../lib/action';
import {PageHead, Segmented} from '../lib/ui';
import {Timeline} from '../components/Timeline';
import {createEffect, createSignal, on, Show} from 'solid-js';
import type {HistoryPage, TimelineEntry} from '@security/shared';

const FILTERS = ['all', 'state', 'action', 'mismatch'] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {all: 'Everything', state: 'State changes', action: 'Sync actions', mismatch: 'Mismatches'};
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
      <div class="filter-bar">
        <Segmented value={filter()} options={FILTERS} label={f => FILTER_LABEL[f]} onChange={setFilter} />
      </div>
      <Show when={error()}>
        <p class="error">{error()}</p>
      </Show>
      <Timeline entries={entries()} empty={busy() ? 'Loading…' : 'Nothing recorded yet.'} />
      <Show when={next()}>
        <button type="button" class="btn gray more-btn" disabled={busy()} onClick={() => void load(false)}>
          {busy() ? 'Loading…' : 'Load more'}
        </button>
      </Show>
    </div>
  );
}
