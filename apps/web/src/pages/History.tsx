import {Timeline} from '../components/Timeline';
import {homeApi, useCurrentHome} from '../lib/home';
import type {HistoryPage, TimelineEntry} from '@security/shared';
import {useEffect, useEffectEvent, useRef, useState} from 'react';
import {Button, PageHead, Segmented, useAction} from '@ex-operato/design-kit';

const FILTERS = ['all', 'state', 'action', 'mismatch'] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {all: 'Everything', state: 'State changes', action: 'Sync actions', mismatch: 'Mismatches'};
const FILTER_OPTIONS = FILTERS.map(f => ({value: f, label: FILTER_LABEL[f]}));
const PAGE = 50;

export default function History() {
  const home = useCurrentHome(s => s.home);
  const [filter, setFilter] = useState<Filter>('all');
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const {busy, error, run} = useAction();

  const latest = useRef(0);

  const load = (f: Filter, before: string | null) =>
    run(async () => {
      const mine = ++latest.current;
      const q = new URLSearchParams({limit: String(PAGE)});
      if (f !== 'all') q.set('type', f);
      if (before) q.set('before', before);
      const page = await homeApi<HistoryPage>(`/history?${q}`);
      if (mine !== latest.current) return;
      setEntries(prev => (before ? [...prev, ...page.entries] : page.entries));
      setNext(page.nextBefore);
    });

  const reload = useEffectEvent((f: Filter) => void load(f, null));
  useEffect(() => reload(filter), [filter, home]);

  return (
    <div>
      <PageHead title="History" sub="Every SimpliSafe and Blink change the bridge has seen, what sync did about it, and when the two disagreed." />
      <Segmented className="filter-bar" label="Show" value={filter} options={FILTER_OPTIONS} onChange={f => f !== filter && setFilter(f)} />
      {error && <p className="dk-error">{error}</p>}
      <Timeline entries={entries} empty={busy ? 'Loading…' : 'Nothing recorded yet.'} />
      {next && (
        <Button variant="gray" className="more-btn" disabled={busy} onClick={() => void load(filter, next)}>
          {busy ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </div>
  );
}
