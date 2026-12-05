import {token} from './api';
import {API_URL} from '../config';
import {REALTIME_PATH, type RealtimeEvent} from '@security/shared';
import {createEffect, createRoot, getOwner, onCleanup} from 'solid-js';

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
  createRoot(() =>
    createEffect(() => {
      const jwt = token();
      if (!jwt) return;
      onCleanup(connect(jwt));
    }),
  );
}

export function onRealtime(type: string, listener: Listener): () => void {
  let set = listeners.get(type);
  if (!set) listeners.set(type, (set = new Set()));
  set.add(listener);
  const off = () => void set!.delete(listener);
  if (getOwner()) onCleanup(off);
  return off;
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
