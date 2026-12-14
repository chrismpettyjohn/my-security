import {API_URL} from '../config';
import {token, useAuth} from './api';
import {useEffect, useRef} from 'react';
import {REALTIME_PATH, type RealtimeEvent} from '@security/shared';

type Listener = (event: RealtimeEvent) => void;

const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;
const UNAUTHORIZED = 4401;

const listeners = new Map<string, Set<Listener>>();
const url = `${API_URL.replace(/\/+$/, '').replace(/^http/i, 'ws')}${REALTIME_PATH}`;

function dispatch(event: RealtimeEvent) {
  const targets = event.type === 'ready' ? [...listeners.values()].flatMap(s => [...s]) : [...(listeners.get(event.type) ?? [])];
  for (const l of new Set(targets)) l(event);
}

function connect(jwt: string): () => void {
  let ws: WebSocket | undefined;
  let retryMs = RETRY_MIN_MS;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const open = () => {
    ws = new WebSocket(url);
    ws.onopen = () => ws?.send(JSON.stringify({token: jwt}));
    ws.onmessage = e => {
      retryMs = RETRY_MIN_MS;
      try {
        dispatch(JSON.parse(String(e.data)) as RealtimeEvent);
      } catch {}
    };
    ws.onclose = e => {
      if (stopped || e.code === UNAUTHORIZED) return;
      retry = setTimeout(open, retryMs);
      retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
    };
  };
  open();
  return () => {
    stopped = true;
    clearTimeout(retry);
    ws?.close();
  };
}

export function startRealtime() {
  let stop: (() => void) | undefined;
  const follow = (jwt: string | null) => {
    stop?.();
    stop = jwt ? connect(jwt) : undefined;
  };
  follow(token());
  useAuth.subscribe((s, prev) => s.token !== prev.token && follow(s.token));
}

export function onRealtime(type: string, listener: Listener): () => void {
  let set = listeners.get(type);
  if (!set) listeners.set(type, (set = new Set()));
  set.add(listener);
  return () => void set!.delete(listener);
}

export function useRealtime(type: string, listener: Listener) {
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => onRealtime(type, e => ref.current(e)), [type]);
}

export function nextRealtime(type: string, match: (e: RealtimeEvent) => boolean, ms: number): Promise<void> {
  return new Promise(resolve => {
    const done = () => {
      off();
      clearTimeout(timer);
      resolve();
    };
    const off = onRealtime(type, e => (e.type === 'ready' || match(e)) && done());
    const timer = setTimeout(done, ms);
  });
}
