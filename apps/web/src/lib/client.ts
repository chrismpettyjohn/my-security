import {API_URL} from '../config';
import {createClient} from '@ex-operato/api-kit/client';

export {badgeText, isIos, isStandalone, installPlatform} from '@ex-operato/api-kit/client';

export const client = createClient({apiUrl: API_URL, storagePrefix: 'security'});

export const {
  api,
  logout,
  useAuth,
  useRealtime,
  nextRealtime,
  signIn,
  register,
  forgotPassword,
  resetPassword,
  changePassword,
  usePush,
  enablePush,
  disablePush,
  useInstallPrompt,
  useUnread,
  refetchUnread,
  fetchInbox,
  markRead,
  markAllRead,
} = client;
