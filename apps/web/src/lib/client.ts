import {API_URL} from '../config';
import {createClient} from '@ex-operato/api-kit/client';

export {badgeText} from '@ex-operato/api-kit/client';

export const client = createClient({apiUrl: API_URL, storagePrefix: 'security'});

export const {
  api,
  logout,
  useAuth,
  useRealtime,
  nextRealtime,
  startSignIn,
  finishSignIn,
  reconnectDiscord,
  useUnread,
  refetchUnread,
  fetchInbox,
  markRead,
  markAllRead,
} = client;
