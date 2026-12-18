import {useAuth} from './client';
import {API_URL} from '../config';
import {useCurrentHome} from './home';
import {useEffect, useState} from 'react';

interface MediaState {
  url: string | null;
  loading: boolean;
  error: string | null;
}

interface Loaded {
  key: string;
  url: string | null;
  error: string | null;
}

export function useMediaUrl(path: string | null): MediaState {
  const token = useAuth(s => s.token);
  const home = useCurrentHome(s => s.home);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = path && token ? `${home ?? ''}\n${path}` : null;

  useEffect(() => {
    if (!key || !path || !token) return;
    const abort = new AbortController();
    let url: string | null = null;
    const sep = path.includes('?') ? '&' : '?';
    fetch(`${API_URL}${path}${home ? `${sep}home=${encodeURIComponent(home)}` : ''}`, {
      headers: {Authorization: `Bearer ${token}`},
      signal: abort.signal,
    })
      .then(async res => {
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as {message?: unknown} | null;
          throw new Error(typeof body?.message === 'string' ? body.message : `Could not load (HTTP ${res.status})`);
        }
        url = URL.createObjectURL(await res.blob());
        if (abort.signal.aborted) URL.revokeObjectURL(url);
        else setLoaded({key, url, error: null});
      })
      .catch((e: unknown) => {
        if (!abort.signal.aborted) setLoaded({key, url: null, error: e instanceof Error ? e.message : 'Could not load'});
      });
    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [key, path, token, home]);

  if (!key) return {url: null, loading: false, error: null};
  if (loaded?.key !== key) return {url: null, loading: true, error: null};
  return {url: loaded.url, loading: false, error: loaded.error};
}
