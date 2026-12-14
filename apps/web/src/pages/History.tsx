import {api} from '../lib/api';
import {useEffect, useState} from 'react';
import {Timeline} from '../components/Timeline';
import type {HistoryPage, TimelineEntry} from '@security/shared';
import {Button, PageHead, Segmented, useAction} from '@ex-operato/design-kit';

const FILTERS = ['all', 'state', 'action', 'mismatch'] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {all: 'Everything', state: 'State changes', action: 'Sync actions', mismatch: 'Mismatches'};
const FILTER_OPTIONS = FILTERS.map(f => ({value: f, label: FILTER_LABEL[f]}));
const PAGE = 50;

export default function History() {
  const [filter, setFilter] = useState<Filter>('all');
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const {busy, error, run} = useAction();

  const load = (reset: boolean) =>
    run(async () => {
      const q = new URLSearchParams({limit: String(PAGE)});
      if (filter !== 'all') q.set('type', filter);
      if (!reset && next) q.set('before', next);
      const page = await api<HistoryPage>(`/history?${q}`);
      setEntries(prev => (reset ? page.entries : [...prev, ...page.entries]));
      setNext(page.nextBefore);
    });

  useEffect(() => void load(true), [filter]);

  return (
    <div>
      <PageHead title="History" sub="Every SimpliSafe and Blink change the bridge has seen, what sync did about it, and when the two disagreed." />
      <Segmented className="filter-bar" label="Show" value={filter} options={FILTER_OPTIONS} onChange={f => f !== filter && setFilter(f)} />
      {error && <p className="dk-error">{error}</p>}
      <Timeline entries={entries} empty={busy ? 'Loading…' : 'Nothing recorded yet.'} />
      {next && (
        <Button variant="gray" className="more-btn" disabled={busy} onClick={() => void load(false)}>
          {busy ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </div>
  );
}
