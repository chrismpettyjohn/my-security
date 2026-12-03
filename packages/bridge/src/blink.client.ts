import {HttpError, request} from './http';
import {createHash, randomBytes} from 'node:crypto';
import {CookieSession, isRedirect} from './cookie-session';
import type {BlinkCredentials, BlinkTokens} from '@security/shared';

const OAUTH_URL = 'https://api.oauth.blink.com';
const AUTHORIZE_URL = `${OAUTH_URL}/oauth/v2/authorize`;
const SIGNIN_URL = `${OAUTH_URL}/oauth/v2/signin`;
const TWO_FACTOR_URL = `${OAUTH_URL}/oauth/v2/2fa/verify`;
const TOKEN_URL = `${OAUTH_URL}/oauth/token`;
const TIER_URL = 'https://rest-prod.immedia-semi.com/api/v1/users/tier_info';
const CLIENT_ID = 'ios';
const SCOPE = 'client';
const REDIRECT_URI = 'immedia-blink://applinks.blink.com/signin/callback';
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const TOKEN_USER_AGENT = 'Blink/2511191620 CFNetwork/3860.200.71 Darwin/25.1.0';
const API_USER_AGENT = '27.0ANDROID_28373244';
const REFRESH_MARGIN_MS = 60_000;

export type BlinkLoginResult = 'ok' | 'two_factor_required';

interface LoginSession {
  browser: CookieSession;
  csrf: string;
  verifier: string;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

interface HomescreenResponse {
  networks?: {id: number | string; name: string; armed: boolean}[];
}

export interface BlinkNetwork {
  id: string;
  name: string;
  armed: boolean;
}

const PAGE_HEADERS = {Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9'};
const FORM_HEADERS = {Accept: '*/*', 'Content-Type': 'application/x-www-form-urlencoded', Origin: OAUTH_URL, Referer: SIGNIN_URL};

const MAX_REDIRECTS = 5;

function parseJson(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function describe(status: number, body: string) {
  const json = parseJson(body);
  const reason = json?.error_description ?? json?.message ?? json?.error;
  return typeof reason === 'string' ? reason : `HTTP ${status}${body ? ` ${body.slice(0, 200)}` : ''}`;
}

function csrfToken(html: string): string {
  const match = /<script[^>]*id="oauth-args"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  const token = match ? parseJson(match[1]!)?.['csrf-token'] : undefined;
  if (typeof token !== 'string' || !token) throw new Error('Blink sign-in page had no CSRF token; Blink may have changed its login');
  return token;
}

const expiresAt = (data: TokenResponse) => new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString();

export class BlinkClient {
  private tokens: BlinkTokens | null;
  private rotated = false;
  private pending: LoginSession | null = null;

  constructor(private readonly credentials: Pick<BlinkCredentials, 'hardwareId' | 'tokens'>) {
    this.tokens = credentials.tokens;
  }

  get linked() {
    return this.tokens !== null;
  }

  takeRotatedTokens(): BlinkTokens | undefined {
    if (!this.rotated || !this.tokens) return undefined;
    this.rotated = false;
    return this.tokens;
  }

  async login(email: string, password: string): Promise<BlinkLoginResult> {
    const verifier = randomBytes(32).toString('base64url');
    const session: LoginSession = {browser: new CookieSession('Blink', BROWSER_USER_AGENT), csrf: '', verifier};
    this.pending = null;

    await this.browse(session, this.authorizeUrl(verifier), {headers: PAGE_HEADERS});
    const page = await this.browse(session, SIGNIN_URL, {headers: PAGE_HEADERS});
    if (page.status !== 200) throw new Error(`Blink sign-in page failed: HTTP ${page.status}`);
    session.csrf = csrfToken(await page.text());

    const res = await this.browse(session, SIGNIN_URL, {
      method: 'POST',
      headers: FORM_HEADERS,
      body: new URLSearchParams({username: email, password, 'csrf-token': session.csrf}).toString(),
    });
    if (isRedirect(res.status)) {
      await this.finishLogin(session);
      return 'ok';
    }
    const body = await res.text();
    if (res.status === 412 || (res.status === 202 && /tsv_state|tsv_methods|next_time_in_secs/.test(body))) {
      this.pending = session;
      return 'two_factor_required';
    }
    throw new Error(`Blink sign-in failed: ${describe(res.status, body)}`);
  }

  async verifyTwoFactor(code: string): Promise<void> {
    const session = this.pending;
    if (!session) throw new Error('Blink sign-in has expired; sign in again');
    const res = await this.browse(session, TWO_FACTOR_URL, {
      method: 'POST',
      headers: FORM_HEADERS,
      body: new URLSearchParams({'2fa_code': code, 'csrf-token': session.csrf, remember_me: 'false'}).toString(),
    });
    const body = await res.text();
    if (!res.ok || parseJson(body)?.status !== 'auth-completed') throw new Error(`Blink rejected the code: ${describe(res.status, body)}`);
    this.pending = null;
    await this.finishLogin(session);
  }

  private async finishLogin(session: LoginSession) {
    let url = AUTHORIZE_URL;
    const hops: string[] = [];
    for (let i = 0; i < MAX_REDIRECTS; i++) {
      const res = await this.browse(session, url, {headers: {Accept: '*/*', Referer: SIGNIN_URL}});
      const location = res.headers.get('location');
      if (!isRedirect(res.status) || !location) {
        hops.push(`HTTP ${res.status}`);
        break;
      }
      const next = new URL(location, url);
      const code = next.searchParams.get('code');
      if (code) return this.exchangeCode(code, session.verifier);
      hops.push(
        `HTTP ${res.status} → ${next.protocol === 'https:' ? next.pathname : next.protocol}${next.searchParams.has('error') ? ` (${next.searchParams.get('error')})` : ''}`,
      );
      if (next.protocol !== 'https:') break;
      url = next.toString();
    }
    throw new Error(`Blink did not return a login code: ${hops.join(', ')}`);
  }

  private authorizeUrl(verifier: string) {
    return `${AUTHORIZE_URL}?${new URLSearchParams({
      app_brand: 'blink',
      app_version: '50.1',
      client_id: CLIENT_ID,
      code_challenge: createHash('sha256').update(verifier, 'ascii').digest('base64url'),
      code_challenge_method: 'S256',
      device_brand: 'Apple',
      device_model: 'iPhone16,1',
      device_os_version: '26.1',
      hardware_id: this.credentials.hardwareId,
      redirect_uri: REDIRECT_URI,
      response_type: 'code',
      scope: SCOPE,
    })}`;
  }

  private browse(session: LoginSession, url: string, init: {method?: string; headers: Record<string, string>; body?: string}) {
    return session.browser.fetch(url, init);
  }

  private async exchangeCode(code: string, verifier: string): Promise<void> {
    const data = await this.token({
      app_brand: 'blink',
      client_id: CLIENT_ID,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      hardware_id: this.credentials.hardwareId,
      redirect_uri: REDIRECT_URI,
      scope: SCOPE,
    });
    if (!data.refresh_token) throw new Error('Blink token response had no refresh token');
    const tier = await request<{tier?: string; account_id?: number | string}>('Blink tier info', TIER_URL, {
      headers: {Authorization: `Bearer ${data.access_token}`, 'User-Agent': API_USER_AGENT},
    });
    if (!tier.tier || tier.account_id === undefined) throw new Error('Blink tier info had no tier or account id');
    this.tokens = {
      accessToken: data.access_token!,
      refreshToken: data.refresh_token,
      accessExpiresAt: expiresAt(data),
      accountId: String(tier.account_id),
      tier: tier.tier,
    };
    this.rotated = true;
  }

  private async refresh(): Promise<void> {
    if (!this.tokens) throw new Error('Blink is not linked');
    const data = await this.token({
      grant_type: 'refresh_token',
      refresh_token: this.tokens.refreshToken,
      client_id: CLIENT_ID,
      scope: SCOPE,
      hardware_id: this.credentials.hardwareId,
    });
    this.tokens = {
      ...this.tokens,
      accessToken: data.access_token!,
      refreshToken: data.refresh_token || this.tokens.refreshToken,
      accessExpiresAt: expiresAt(data),
    };
    this.rotated = true;
  }

  private async token(form: Record<string, string>): Promise<TokenResponse> {
    const data = await request<TokenResponse>('Blink token', TOKEN_URL, {
      method: 'POST',
      headers: {'User-Agent': TOKEN_USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded', Accept: '*/*'},
      body: new URLSearchParams(form).toString(),
    });
    if (!data.access_token) throw new Error('Blink token response had no access token');
    return data;
  }

  private async api<T>(label: string, path: string, init: RequestInit = {}): Promise<T> {
    if (!this.tokens) throw new Error('Blink is not linked');
    if (Date.parse(this.tokens.accessExpiresAt) - Date.now() < REFRESH_MARGIN_MS) await this.refresh();
    const call = () =>
      request<T>(label, `https://rest-${this.tokens!.tier}.immedia-semi.com/${path}`, {
        ...init,
        headers: {'Content-Type': 'application/json', 'User-Agent': API_USER_AGENT, Authorization: `Bearer ${this.tokens!.accessToken}`},
      });
    try {
      return await call();
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 401) throw e;
      await this.refresh();
      return call();
    }
  }

  async listNetworks(): Promise<BlinkNetwork[]> {
    const data = await this.api<HomescreenResponse>('Blink homescreen', `api/v3/accounts/${this.tokens?.accountId}/homescreen`);
    return (data.networks ?? []).map(n => ({id: String(n.id), name: n.name, armed: Boolean(n.armed)}));
  }

  async setArmed(networkId: string, armed: boolean): Promise<void> {
    const action = armed ? 'arm' : 'disarm';
    await this.api(`Blink ${action}`, `api/v1/accounts/${this.tokens?.accountId}/networks/${networkId}/state/${action}`, {method: 'POST'});
  }
}
