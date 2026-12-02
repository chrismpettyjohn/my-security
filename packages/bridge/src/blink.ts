import {HttpError, request} from './http';
import type {BlinkCredentials, BlinkSession, BlinkStatus} from '@security/shared';

const LOGIN_URL = 'https://rest-prod.immedia-semi.com/api/v5/account/login';

interface LoginResponse {
  account: {account_id: number | string; client_id: number | string; client_verification_required: boolean; tier: string};
  auth: {token: string};
}

interface HomescreenResponse {
  networks?: {id: number | string; name: string; armed: boolean}[];
}

export interface BlinkNetwork {
  id: string;
  name: string;
  armed: boolean;
}

export class BlinkClient {
  private session: BlinkSession | null;
  private verified: boolean;
  private sessionChanged = false;

  constructor(readonly credentials: BlinkCredentials) {
    this.session = credentials.session;
    this.verified = credentials.session !== null;
  }

  get status(): BlinkStatus {
    return this.session && !this.verified ? 'pin_required' : 'ok';
  }

  takeChangedSession(): BlinkSession | undefined {
    if (!this.sessionChanged || !this.session || !this.verified) return undefined;
    this.sessionChanged = false;
    return this.session;
  }

  private get baseUrl() {
    return `https://rest-${this.session!.tier}.immedia-semi.com`;
  }

  private headers(): Record<string, string> {
    return {'Content-Type': 'application/json', ...(this.session ? {TOKEN_AUTH: this.session.token} : {})};
  }

  async login(): Promise<BlinkStatus> {
    const reauth = this.session !== null;
    const data = await request<LoginResponse>('Blink login', LOGIN_URL, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email: this.credentials.email, password: this.credentials.password, unique_id: this.credentials.uniqueId, reauth}),
    });
    this.session = {
      token: data.auth.token,
      tier: data.account.tier,
      accountId: String(data.account.account_id),
      clientId: String(data.account.client_id),
    };
    this.verified = !data.account.client_verification_required;
    this.sessionChanged = true;
    return this.status;
  }

  async verifyPin(pin: string): Promise<void> {
    if (!this.session) await this.login();
    const s = this.session!;
    const data = await request<{valid?: boolean; message?: string}>(
      'Blink PIN verification',
      `${this.baseUrl}/api/v4/account/${s.accountId}/client/${s.clientId}/pin/verify`,
      {method: 'POST', headers: this.headers(), body: JSON.stringify({pin})},
    );
    if (data.valid === false) throw new Error(data.message ?? 'PIN invalid or expired');
    this.verified = true;
    this.sessionChanged = true;
  }

  private async authed<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.session) await this.login();
    if (!this.verified) throw new Error('Blink is waiting for the verification PIN');
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 401) throw e;
      await this.login();
      if (!this.verified) throw new Error('Blink is waiting for the verification PIN');
      return fn();
    }
  }

  listNetworks(): Promise<BlinkNetwork[]> {
    return this.authed(async () => {
      const data = await request<HomescreenResponse>('Blink homescreen', `${this.baseUrl}/api/v3/accounts/${this.session!.accountId}/homescreen`, {
        headers: this.headers(),
      });
      return (data.networks ?? []).map(n => ({id: String(n.id), name: n.name, armed: Boolean(n.armed)}));
    });
  }

  setArmed(networkId: string, armed: boolean): Promise<void> {
    return this.authed(async () => {
      await request(`Blink ${armed ? 'arm' : 'disarm'}`, `${this.baseUrl}/network/${networkId}/${armed ? 'arm' : 'disarm'}`, {
        method: 'POST',
        headers: this.headers(),
      });
    });
  }
}
