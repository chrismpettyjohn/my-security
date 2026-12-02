import {api} from './api';
import type {Status} from '@security/shared';
import {createResource, onCleanup, onMount} from 'solid-js';

const REFRESH_MS = 5000;

export function createStatus() {
  const [status, {refetch}] = createResource(() => api<Status>('/status'));
  onMount(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refetch();
    }, REFRESH_MS);
    onCleanup(() => clearInterval(timer));
  });
  return [status, refetch] as const;
}
