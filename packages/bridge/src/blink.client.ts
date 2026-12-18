import {HttpError, request} from './http';
import {createHash, randomBytes} from 'node:crypto';
import {CookieSession, isRedirect} from './cookie-session';
import type {BlinkCamera, BlinkClip, BlinkClipPage, BlinkCredentials, BlinkTokens} from '@security/shared';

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

type RawId = number | string;

interface RawDevice {
  id: RawId;
  network_id: RawId;
  name?: string;
  thumbnail?: string | null;
  battery?: string;
}

interface HomescreenResponse {
  networks?: {id: RawId; name: string; armed: boolean}[];
  cameras?: RawDevice[];
  owls?: RawDevice[];
  doorbells?: RawDevice[];
}

interface MediaListResponse {
  media?: {
    id?: RawId;
    created_at: string;
    deleted?: boolean;
    device_id?: RawId;
    device_name?: string;
    thumbnail?: string | null;
    media?: string | null;
  }[];
}

interface BlinkNetwork {
  id: string;
  name: string;
  armed: boolean;
}

export interface BlinkHomescreen {
  networks: BlinkNetwork[];
  cameras: BlinkCamera[];
}

export interface BlinkMedia {
  bytes: ArrayBuffer;
  contentType: string;
}

const DEVICE_LISTS = ['cameras', 'owls', 'doorbells'] as const;
const CLIP_HISTORY_DAYS = 30;
const MAX_CURSOR_LENGTH = 512;
const CURSOR_SEPARATOR = '|';
const MEDIA_TIMEOUT_MS = 60_000;
const SAFE_PATH = /^\/(?!.*\.\.)[\w\-./~%]+(\?[\w\-.=&%]*)?$/;

function mediaPath(path: string) {
  if (!SAFE_PATH.test(path)) throw new Error('Refusing an unexpected Blink media path');
  if (path.includes('ts=') || /\.(jpe?g|mp4)(\?|$)/i.test(path)) return path;
  return path.includes('?') ? path.replace('?', '.jpg?') : `${path}.jpg`;
}

function apiPath(url: string | null | undefined): string | null {
  if (!url) return null;
  let path = url;
  try {
    const parsed = new URL(url, 'https://blink.invalid');
    path = parsed.pathname + parsed.search;
  } catch {
    return null;
  }
  return SAFE_PATH.test(path) ? path.slice(0, 1000) : null;
}

function rawPaginationKey(text: string): string | null {
  const match = /"pagination_key"\s*:\s*("(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)/.exec(text);
  if (!match) return null;
  const value = match[1]!;
  return value.startsWith('"') ? (JSON.parse(value) as string) : value;
}

const blinkSince = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, '+0000');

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

  private async authed(path: string, init: RequestInit = {}, timeoutMs = 15_000): Promise<Response> {
    if (!this.tokens) throw new Error('Blink is not linked');
    if (Date.parse(this.tokens.accessExpiresAt) - Date.now() < REFRESH_MARGIN_MS) await this.refresh();
    const call = () =>
      fetch(`https://rest-${this.tokens!.tier}.immedia-semi.com/${path.replace(/^\//, '')}`, {
        ...init,
        headers: {'Content-Type': 'application/json', 'User-Agent': API_USER_AGENT, Authorization: `Bearer ${this.tokens!.accessToken}`},
        signal: AbortSignal.timeout(timeoutMs),
      });
    const res = await call();
    if (res.status !== 401) return res;
    await this.refresh();
    return call();
  }

  private async api<T>(label: string, path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.authed(path, init);
    const text = await res.text();
    if (!res.ok) throw new HttpError(res.status, `${label} failed: HTTP ${res.status} ${text.slice(0, 300)}`.trim());
    try {
      return (text ? JSON.parse(text) : {}) as T;
    } catch {
      return {} as T;
    }
  }

  async readHomescreen(): Promise<BlinkHomescreen> {
    const data = await this.api<HomescreenResponse>('Blink homescreen', `api/v3/accounts/${this.tokens?.accountId}/homescreen`);
    const cameras: BlinkCamera[] = [];
    for (const list of DEVICE_LISTS) {
      for (const d of data[list] ?? []) {
        cameras.push({
          id: String(d.id),
          networkId: String(d.network_id),
          name: (d.name ?? `Camera ${d.id}`).slice(0, 200),
          thumbnail: d.thumbnail && SAFE_PATH.test(d.thumbnail) ? d.thumbnail.slice(0, 1000) : null,
          ...(d.battery ? {battery: String(d.battery).slice(0, 32)} : {}),
        });
      }
    }
    return {
      networks: (data.networks ?? []).map(n => ({id: String(n.id), name: n.name, armed: Boolean(n.armed)})),
      cameras: cameras.slice(0, 64),
    };
  }

  async fetchMedia(path: string): Promise<BlinkMedia> {
    const candidates = [...new Set([mediaPath(path), path])];
    let failure: HttpError | undefined;
    for (const candidate of candidates) {
      const res = await this.authed(candidate, {}, MEDIA_TIMEOUT_MS);
      if (res.ok) return {bytes: await res.arrayBuffer(), contentType: res.headers.get('content-type') ?? 'application/octet-stream'};
      const detail = parseJson(await res.text().catch(() => ''))?.message;
      const reason = typeof detail === 'string' && detail ? detail.slice(0, 200) : 'media request failed';
      failure = new HttpError(res.status, `${reason} (HTTP ${res.status})`);
      if (res.status !== 400 && res.status !== 404) break;
    }
    throw failure!;
  }

  async listClips(cursor: string | null): Promise<BlinkClipPage> {
    const [startTime, key] = cursor?.includes(CURSOR_SEPARATOR)
      ? cursor.split(CURSOR_SEPARATOR, 2)
      : [blinkSince(new Date(Date.now() - CLIP_HISTORY_DAYS * 86_400_000)), null];
    const query = new URLSearchParams({start_time: startTime!});
    if (key) query.set('pagination_key', key);
    const res = await this.authed(`api/v4/accounts/${this.tokens?.accountId}/media?${query}`, {method: 'POST'});
    const text = await res.text();
    if (!res.ok) {
      if (key && res.status === 400) return {clips: [], cursor: null};
      throw new HttpError(res.status, `Blink clips failed: HTTP ${res.status} ${text.slice(0, 300)}`.trim());
    }
    const data = (parseJson(text) ?? {}) as MediaListResponse;
    const clips: BlinkClip[] = [];
    for (const m of Array.isArray(data.media) ? data.media : []) {
      const media = apiPath(m.media);
      if (m.deleted || !media) continue;
      clips.push({
        id: m.id === undefined ? Bun.hash(media).toString() : String(m.id),
        createdAt: m.created_at,
        cameraId: m.device_id === undefined ? null : String(m.device_id),
        cameraName: m.device_name ?? 'Camera',
        thumbnail: apiPath(m.thumbnail),
        media,
      });
    }
    const next = rawPaginationKey(text);
    const nextCursor = next && next !== key ? `${startTime}${CURSOR_SEPARATOR}${next}` : null;
    return {clips, cursor: nextCursor && nextCursor.length <= MAX_CURSOR_LENGTH ? nextCursor : null};
  }

  async setArmed(networkId: string, armed: boolean): Promise<void> {
    const action = armed ? 'arm' : 'disarm';
    await this.api(`Blink ${action}`, `api/v1/accounts/${this.tokens?.accountId}/networks/${networkId}/state/${action}`, {method: 'POST'});
  }
}
