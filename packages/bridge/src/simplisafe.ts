import {HttpError, request} from './http';
import {parseSimplisafeState, type SimplisafeCredentials, type SimplisafeState, type SimplisafeTokens} from '@security/shared';

const AUTH_BASE = 'https://auth.simplisafe.com';
const API_BASE = 'https://api.simplisafe.com/v1';
const CLIENT_ID = '42aBZ5lYrVW12jfOuu3CQROitwxg9sN5';
const REDIRECT_URI = 'com.simplisafe.mobile://auth.simplisafe.com/ios/com.simplisafe.mobile/callback';
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Safari/605.1.15';
const REFRESH_MARGIN_MS = 60_000;

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

interface Subscription {
  sid: number | string;
  status?: {hasBaseStation?: boolean};
  location?: {street1?: string; system?: {version?: number; alarmState?: string}};
}

export interface SimplisafeSystem {
  id: string;
  name: string;
  state: SimplisafeState;
}

export class SimplisafeClient {
  private tokens: SimplisafeTokens | null;
  private rotated = false;

  constructor(credentials: Pick<SimplisafeCredentials, 'accessToken' | 'refreshToken' | 'accessExpiresAt' | 'userId'>) {
    this.tokens =
      credentials.refreshToken && credentials.accessToken
        ? {
            accessToken: credentials.accessToken,
            refreshToken: credentials.refreshToken,
            accessExpiresAt: credentials.accessExpiresAt ?? new Date(0).toISOString(),
            userId: credentials.userId ?? undefined,
          }
        : null;
  }

  get linked() {
    return this.tokens !== null;
  }

  takeRotatedTokens(): SimplisafeTokens | undefined {
    if (!this.rotated || !this.tokens) return undefined;
    this.rotated = false;
    return this.tokens;
  }

  async exchangeCode(code: string, verifier: string): Promise<void> {
    await this.token({grant_type: 'authorization_code', client_id: CLIENT_ID, code_verifier: verifier, code, redirect_uri: REDIRECT_URI});
    this.tokens!.userId = await this.fetchUserId();
  }

  private async refresh(): Promise<void> {
    if (!this.tokens) throw new Error('SimpliSafe is not linked');
    await this.token({grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: this.tokens.refreshToken});
  }

  private async token(body: Record<string, string>): Promise<void> {
    const data = await request<TokenResponse>('SimpliSafe token', `${AUTH_BASE}/oauth/token`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json; charset=utf-8', 'User-Agent': USER_AGENT},
      body: JSON.stringify(body),
    });
    if (!data.access_token) throw new Error('SimpliSafe token response had no access token');
    const refreshToken = data.refresh_token || this.tokens?.refreshToken;
    if (!refreshToken) throw new Error('SimpliSafe token response had no refresh token');
    this.tokens = {
      accessToken: data.access_token,
      refreshToken,
      accessExpiresAt: new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString(),
      userId: this.tokens?.userId,
    };
    this.rotated = true;
  }

  private async api<T>(label: string, path: string, init: RequestInit = {}): Promise<T> {
    if (!this.tokens) throw new Error('SimpliSafe is not linked');
    if (Date.parse(this.tokens.accessExpiresAt) - Date.now() < REFRESH_MARGIN_MS) await this.refresh();
    const call = () =>
      request<T>(label, `${API_BASE}/${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'User-Agent': USER_AGENT,
          Authorization: `Bearer ${this.tokens!.accessToken}`,
        },
      });
    try {
      return await call();
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 401) throw e;
      await this.refresh();
      return call();
    }
  }

  private async fetchUserId(): Promise<string> {
    const data = await this.api<{userId?: number | string}>('SimpliSafe authCheck', 'api/authCheck');
    if (data.userId === undefined) throw new Error('SimpliSafe authCheck returned no userId');
    return String(data.userId);
  }

  async listSystems(): Promise<SimplisafeSystem[]> {
    if (!this.tokens) throw new Error('SimpliSafe is not linked');
    this.tokens.userId ??= await this.fetchUserId();
    const data = await this.api<{subscriptions?: Subscription[]}>(
      'SimpliSafe subscriptions',
      `users/${this.tokens.userId}/subscriptions?activeOnly=true`,
    );
    return (data.subscriptions ?? [])
      .filter(s => s.status?.hasBaseStation !== false && s.location?.system)
      .map(s => ({
        id: String(s.sid),
        name: s.location?.street1?.trim() || `System ${s.sid}`,
        state: parseSimplisafeState(s.location?.system?.alarmState),
      }));
  }

  async setState(systemId: string, state: 'off' | 'home' | 'away'): Promise<void> {
    await this.api(`SimpliSafe set ${state}`, `ss3/subscriptions/${systemId}/state/${state}`, {method: 'POST'});
  }
}
