import {api, useRealtime} from './client';
import type {Status} from '@security/shared';
import {useResource} from '@ex-operato/design-kit';

export function useStatus() {
  const status = useResource(() => api<Status>('/status'));
  useRealtime('status', () => void status.refetch());
  return status;
}
