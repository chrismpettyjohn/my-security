import {API_URL} from '../config';
import {nextRealtime} from './realtime';
import {storage} from '@ex-operato/design-kit';
import type {CommandResultCode, Me} from '@security/shared';
import {createResource, createRoot, createSignal} from 'solid-js';

const TOKEN_KEY = 'security.token';

const [token, setTokenSignal] = createSignal<string | null>(storage.get(TOKEN_KEY));
export {token};

export function setToken(t: string | null) {
  storage.set(TOKEN_KEY, t);
  setTokenSignal(t);
}

export const logout = () => setToken(null);

class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, init: {method?: string; body?: unknown} = {}): Promise<T> {
  const t = token();
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: {
      ...(init.body ? {'Content-Type': 'application/json'} : {}),
      ...(t ? {Authorization: `Bearer ${t}`} : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 401 && t) setToken(null);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = data?.message;
    throw new ApiError(res.status, typeof m === 'string' ? m : m?.fieldErrors ? JSON.stringify(m.fieldErrors) : res.statusText);
  }
  return data as T;
}

export const [me] = createRoot(() => createResource(token, () => api<Me>('/auth/me')));

const COMMAND_CHECK_MS = 5_000;
const COMMAND_TIMEOUT_MS = 3 * 60_000;

export async function runCommand(path: string, body: unknown = {}): Promise<CommandResultCode | null> {
  const {commandId} = await api<{commandId: string}>(path, {body});
  const deadline = Date.now() + COMMAND_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await nextRealtime('command', e => e.id === commandId, COMMAND_CHECK_MS);
    const c = await api<{status: string; error: string | null; result: CommandResultCode | null}>(`/commands/${commandId}`);
    if (c.status === 'done') return c.result;
    if (c.status === 'failed') throw new Error(c.error ?? 'The bridge could not complete that');
  }
  throw new Error('The bridge has not picked this up yet. It will still run when the bridge checks in.');
}
