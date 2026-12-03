import {HttpError, request} from './http';
import {createHash, randomBytes} from 'node:crypto';
import {CookieSession, isRedirect} from './cookie-session';
import {parseSimplisafeState, type SimplisafeCredentials, type SimplisafeState, type SimplisafeTokens} from '@security/shared';

const AUTH_BASE = 'https://auth.simplisafe.com';
const API_BASE = 'https://api.simplisafe.com/v1';
const CLIENT_ID = '42aBZ5lYrVW12jfOuu3CQROitwxg9sN5';
const REDIRECT_URI = 'com.simplisafe.mobile://auth.simplisafe.com/ios/com.simplisafe.mobile/callback';
export const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Safari/605.1.15';
const REFRESH_MARGIN_MS = 60_000;
const SCOPE = 'offline_access email openid https://api.simplisafe.com/scopes/user:platform';
const AUTH0_CLIENT = 'eyJ2ZXJzaW9uIjoiMi4zLjIiLCJuYW1lIjoiQXV0aDAuc3dpZnQiLCJlbnYiOnsic3dpZnQiOiI1LngiLCJpT1MiOiIxNi4zIn19';
const MAX_HOPS = 10;
const MAX_STEPS = 12;
const PAGE_HEADERS = {Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9'};
const DECLINE_ACTIONS = [/snooze/i, /skip|not-now|later/i, /refuse|decline|cancel/i];

export type SimplisafeLoginResult = 'ok' | 'two_factor_required';

interface Auth0Form {
  action: string;
  fields: Record<string, string>;
  inputs: string[];
  actions: string[];
  primary: boolean;
}

interface Auth0Page {
  url: string;
  status: number;
  html: string;
}

interface LoginSession {
  browser: CookieSession;
  verifier: string;
  email?: string;
  password?: string;
}

const decodeHtml = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCharCode(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag);
  return m ? decodeHtml(m[1]!) : undefined;
};

function parseForms(html: string): Auth0Form[] {
  const forms: Auth0Form[] = [];
  for (const [, open, body] of html.matchAll(/(<form\b[^>]*>)([\s\S]*?)<\/form>/gi)) {
    const form: Auth0Form = {
      action: attr(open!, 'action') ?? '',
      fields: {},
      inputs: [],
      actions: [],
      primary: /data-form-primary="true"/.test(open!),
    };
    for (const [tag] of body!.matchAll(/<input\b[^>]*>/gi)) {
      const name = attr(tag, 'name');
      if (!name) continue;
      if (attr(tag, 'type')?.toLowerCase() === 'hidden') form.fields[name] = attr(tag, 'value') ?? '';
      else form.inputs.push(name);
    }
    for (const [tag] of body!.matchAll(/<button\b[^>]*>/gi)) {
      const value = attr(tag, 'value');
      if (attr(tag, 'name') === 'action' && value && !form.actions.includes(value)) form.actions.push(value);
    }
    forms.push(form);
  }
  return forms;
}

function pageError(html: string): string | null {
  const m = /(?:id="error-element-[\w-]+"|id="prompt-alert")[^>]*>([\s\S]{0,600}?)<\/(?:div|p)>/.exec(html);
  const text = m
    ? decodeHtml(m[1]!.replace(/<[^>]+>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim()
    : '';
  return text || null;
}

const hasCaptcha = (html: string) => /<div[^>]*data-captcha-sitekey="[^"]+"/.test(html);
const stepName = (url: string) => new URL(url).pathname.replace(/^\/u\//, '');

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

interface Subscription {
  sid: number | string;
  status?: {hasBaseStation?: boolean};
  location?: {locationName?: string; street1?: string; system?: {version?: number; alarmState?: string}};
}

const USER_ID_CLAIM = 'http://simplisafe.com/uid';

function userIdFromToken(token: string | undefined): string | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const claim = (JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>)[USER_ID_CLAIM];
    return (typeof claim === 'number' && Number.isInteger(claim)) || (typeof claim === 'string' && /^\d+$/.test(claim)) ? String(claim) : null;
  } catch {
    return null;
  }
}

export interface SimplisafeSystem {
  id: string;
  name: string;
  state: SimplisafeState;
}

export class SimplisafeClient {
  private tokens: SimplisafeTokens | null;
  private rotated = false;
  private pending: {session: LoginSession; page: Auth0Page; form: Auth0Form} | null = null;
  private refreshing: Promise<void> | null = null;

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

  async login(email: string, password: string): Promise<SimplisafeLoginResult> {
    this.pending = null;
    const verifier = randomBytes(32).toString('base64url');
    const session: LoginSession = {browser: new CookieSession('SimpliSafe', USER_AGENT), verifier, email, password};
    await session.browser.fetch(`${AUTH_BASE}/v2/logout`, {headers: PAGE_HEADERS});
    return this.walk(session, await this.follow(session, this.authorizeUrl(verifier)));
  }

  async verifyTwoFactor(code: string): Promise<void> {
    const pending = this.pending;
    if (!pending) throw new Error('SimpliSafe sign-in has expired; sign in again');
    this.pending = null;
    const result = await this.walk(pending.session, await this.submit(pending.session, pending.page, pending.form, {code}), true);
    if (result !== 'ok') throw new Error('SimpliSafe asked for another code');
  }

  private authorizeUrl(verifier: string) {
    return `${AUTH_BASE}/authorize?${new URLSearchParams({
      audience: 'https://api.simplisafe.com/',
      auth0Client: AUTH0_CLIENT,
      client_id: CLIENT_ID,
      code_challenge: createHash('sha256').update(verifier, 'ascii').digest('base64url'),
      code_challenge_method: 'S256',
      device: 'iPhone',
      device_id: randomBytes(16).toString('hex').toUpperCase(),
      redirect_uri: REDIRECT_URI,
      response_type: 'code',
      scope: SCOPE,
    })}`;
  }

  private async walk(session: LoginSession, next: Auth0Page | {code: string}, verifying = false): Promise<SimplisafeLoginResult> {
    const steps: string[] = [];
    for (let i = 0; i < MAX_STEPS; i++) {
      if ('code' in next) {
        await this.exchangeCode(next.code, session.verifier);
        return 'ok';
      }
      const page = next;
      const step = stepName(page.url);
      steps.push(step);
      if (hasCaptcha(page.html))
        throw new Error('SimpliSafe asked for a captcha, which the bridge cannot answer. Sign in with your browser instead.');
      const forms = parseForms(page.html);
      const form = forms.find(f => f.primary) ?? forms.find(f => 'state' in f.fields);
      const error = page.status >= 400 ? pageError(page.html) : null;

      if (form?.inputs.includes('code')) {
        this.pending = {session: {browser: session.browser, verifier: session.verifier}, page, form};
        if (error && verifying) throw new Error(`SimpliSafe rejected the code: ${error}`);
        if (error) throw new Error(`SimpliSafe sign-in failed: ${error}`);
        return 'two_factor_required';
      }
      if (error) throw new Error(`SimpliSafe sign-in failed: ${error}`);
      if (steps.filter(s => s === step).length > 2) break;

      if (step === 'login/identifier' && form && session.email) {
        next = await this.submit(session, page, form, {username: session.email});
      } else if (step === 'login/password' && form && session.password) {
        next = await this.submit(session, page, form, {username: session.email ?? '', password: session.password});
        session.password = undefined;
      } else if (step === 'login' && form && session.password) {
        next = await this.submit(session, page, form, {username: session.email ?? '', password: session.password});
        session.password = undefined;
      } else if (step === 'mfa-detect-browser-capabilities' && form) {
        next = await this.submit(session, page, form, {});
      } else {
        const decline = DECLINE_ACTIONS.flatMap(re => forms.flatMap(f => f.actions.filter(a => re.test(a)).map(a => ({f, a}))))[0];
        if (!decline) break;
        next = await this.submit(session, page, decline.f, {}, decline.a);
      }
    }
    throw new Error(`SimpliSafe sign-in stopped at a step the bridge doesn't know: ${steps.join(' → ')}`);
  }

  private submit(session: LoginSession, page: Auth0Page, form: Auth0Form, values: Record<string, string>, action = 'default') {
    return this.follow(session, new URL(form.action || page.url, page.url).toString(), {
      method: 'POST',
      headers: {...PAGE_HEADERS, 'Content-Type': 'application/x-www-form-urlencoded', Origin: AUTH_BASE, Referer: page.url},
      body: new URLSearchParams({...form.fields, ...values, action}).toString(),
    });
  }

  private async follow(
    session: LoginSession,
    url: string,
    init: {method?: string; headers?: Record<string, string>; body?: string} = {headers: PAGE_HEADERS},
  ): Promise<Auth0Page | {code: string}> {
    let res = await session.browser.fetch(url, init);
    for (let hop = 0; hop < MAX_HOPS && isRedirect(res.status); hop++) {
      const location = res.headers.get('location');
      if (!location) break;
      const next = new URL(location, url);
      const error = next.searchParams.get('error_description') ?? next.searchParams.get('error');
      if (next.protocol !== 'https:') {
        const code = next.searchParams.get('code');
        if (code) return {code};
        throw new Error(`SimpliSafe sign-in failed: ${error ?? 'no code in the app redirect'}`);
      }
      if (next.host !== new URL(AUTH_BASE).host) {
        throw new Error(`SimpliSafe sign-in failed: sent to ${next.host}${next.pathname}${error ? ` (${error})` : ''}`);
      }
      url = next.toString();
      res = await session.browser.fetch(url, {headers: {...PAGE_HEADERS, Referer: url}});
    }
    if (isRedirect(res.status)) throw new Error('SimpliSafe sign-in redirected too many times');
    return {url, status: res.status, html: await res.text()};
  }

  async exchangeCode(code: string, verifier: string): Promise<void> {
    await this.token({grant_type: 'authorization_code', client_id: CLIENT_ID, code_verifier: verifier, code, redirect_uri: REDIRECT_URI});
    this.tokens!.userId = await this.fetchUserId();
  }

  private refresh(): Promise<void> {
    this.refreshing ??= this.doRefresh().finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  private async doRefresh(): Promise<void> {
    if (!this.tokens) throw new Error('SimpliSafe is not linked');
    await this.token({grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: this.tokens.refreshToken}, {'Auth0-Client': AUTH0_CLIENT});
  }

  private async token(body: Record<string, string>, headers: Record<string, string> = {}): Promise<void> {
    const data = await request<TokenResponse>('SimpliSafe token', `${AUTH_BASE}/oauth/token`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json; charset=utf-8', 'User-Agent': USER_AGENT, ...headers},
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
    try {
      const data = await this.api<{userId?: number | string}>('SimpliSafe authCheck', 'api/authCheck');
      if (data.userId === undefined) throw new Error('SimpliSafe authCheck returned no userId');
      return String(data.userId);
    } catch (e) {
      const fromToken = e instanceof HttpError && e.status === 403 ? userIdFromToken(this.tokens?.accessToken) : null;
      if (!fromToken) throw e;
      return fromToken;
    }
  }

  async eventAuth(): Promise<{token: string; userId: string}> {
    if (!this.tokens) throw new Error('SimpliSafe is not linked');
    if (Date.parse(this.tokens.accessExpiresAt) - Date.now() < REFRESH_MARGIN_MS) await this.refresh();
    this.tokens.userId ??= await this.fetchUserId();
    return {token: this.tokens.accessToken, userId: this.tokens.userId};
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
        name: s.location?.locationName?.trim() || s.location?.street1?.trim() || `System ${s.sid}`,
        state: parseSimplisafeState(s.location?.system?.alarmState),
      }));
  }

  async setState(systemId: string, state: 'off' | 'home' | 'away'): Promise<void> {
    await this.api(`SimpliSafe set ${state}`, `ss3/subscriptions/${systemId}/state/${state}`, {method: 'POST'});
  }
}
