import {api} from './api';
import {onRealtime} from './realtime';
import {createResource} from 'solid-js';
import type {Status} from '@security/shared';

export function createStatus() {
  const [status, {refetch}] = createResource(() => api<Status>('/status'));
  onRealtime('status', () => void refetch());
  return [status, refetch] as const;
}
