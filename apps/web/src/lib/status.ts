import {useRealtime} from './client';
import type {Status} from '@security/shared';
import {useResource} from '@ex-operato/design-kit';
import {homeApi, useCurrentHome, useHomeKey} from './home';

export function useStatus() {
  const status = useResource(useHomeKey(), () => homeApi<Status>('/status'));
  useRealtime('status', e => {
    if (!e.home || e.home === useCurrentHome.getState().home) void status.refetch();
  });
  return status;
}
