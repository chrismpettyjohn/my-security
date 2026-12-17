import {create} from 'zustand';
import {useEffect} from 'react';
import {useSearchParams} from 'wouter';
import type {HomeSummary} from '@security/shared';
import {api, useAuth, useRealtime} from './client';
import {storage, useResource} from '@ex-operato/design-kit';

const KEY = 'security.home';

type ApiInit = Parameters<typeof api>[1];

export const useCurrentHome = create<{home: string | null}>(() => ({home: storage.get(KEY)}));

export function setCurrentHome(home: string | null) {
  storage.set(KEY, home);
  useCurrentHome.setState({home});
}

export const useHomeKey = () => {
  const home = useCurrentHome(s => s.home);
  const me = useAuth(s => s.me?.id);
  return home ?? me;
};

export function homeApi<T = unknown>(path: string, init?: ApiInit): Promise<T> {
  const {home} = useCurrentHome.getState();
  if (!home) return api<T>(path, init);
  const sep = path.includes('?') ? '&' : '?';
  return api<T>(`${path}${sep}home=${encodeURIComponent(home)}`, init);
}

export function useHomes() {
  const me = useAuth(s => s.me?.id);
  const homes = useResource(me, () => api<HomeSummary[]>('/homes'));
  useRealtime('homes', () => void homes.refetch());
  const current = useCurrentHome(s => s.home);
  const [params, setParams] = useSearchParams();
  const linked = params.get('home');
  useEffect(() => {
    if (!homes.data || !me) return;
    if (linked) {
      if (homes.data.some(h => h.ownerId === linked)) setCurrentHome(linked);
      setParams(
        p => {
          p.delete('home');
          return p;
        },
        {replace: true},
      );
      return;
    }
    if (!current || !homes.data.some(h => h.ownerId === current)) setCurrentHome(me);
  }, [homes.data, current, me, linked, setParams]);
  return homes;
}
