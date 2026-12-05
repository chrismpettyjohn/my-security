import {api} from './api';
import {storage} from '@ex-operato/design-kit';
import type {DiscordAuthUrl} from '@security/shared';

export const OAUTH_STATE_KEY = 'security.oauthState';
const RECONNECT_KEY = 'security.discordReconnectAt';
const RECONNECT_COOLDOWN_MS = 10 * 60_000;

export async function startSignIn() {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  storage.set(OAUTH_STATE_KEY, state);
  const {url} = await api<DiscordAuthUrl>(`/auth/discord/url?state=${state}`);
  location.assign(url);
  await new Promise(() => {});
}

export function reconnectDiscord() {
  const last = Number(storage.get(RECONNECT_KEY) ?? 0);
  if (Date.now() - last < RECONNECT_COOLDOWN_MS) return;
  storage.set(RECONNECT_KEY, String(Date.now()));
  void startSignIn().catch(() => {});
}
