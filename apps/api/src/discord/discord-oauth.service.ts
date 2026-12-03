import {Injectable} from '@nestjs/common';
import {discordRequest} from './discord.api';
import {DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, WEB_URL} from '../config';

const AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const REDIRECT_URI = `${WEB_URL}/auth/callback`;
const USER_INSTALL = '1';
const APP_SCOPE = 'applications.commands';
const SCOPES = ['identify', 'email', APP_SCOPE];

interface TokenResponse {
  access_token: string;
  scope: string;
}

interface DiscordProfile {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
  email?: string | null;
  verified?: boolean;
}

export interface DiscordGrant {
  profile: DiscordProfile;
  appInstalled: boolean;
}

@Injectable()
export class DiscordOAuthService {
  private readonly basicAuth = `Basic ${Buffer.from(`${DISCORD_CLIENT_ID}:${DISCORD_CLIENT_SECRET}`).toString('base64')}`;

  authorizeUrl(state: string): string {
    const q = new URLSearchParams({
      client_id: DISCORD_CLIENT_ID,
      response_type: 'code',
      integration_type: USER_INSTALL,
      redirect_uri: REDIRECT_URI,
      scope: SCOPES.join(' '),
      state,
      prompt: 'none',
    });
    return `${AUTHORIZE_URL}?${q}`;
  }

  async redeem(code: string): Promise<DiscordGrant> {
    const tokens = await this.exchangeCode(code);
    const profile = await discordRequest<DiscordProfile>('/users/@me', {headers: {Authorization: `Bearer ${tokens.access_token}`}});
    return {profile, appInstalled: tokens.scope.split(' ').includes(APP_SCOPE)};
  }

  private exchangeCode(code: string): Promise<TokenResponse> {
    return discordRequest('/oauth2/token', {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded', Authorization: this.basicAuth},
      body: new URLSearchParams({grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI}),
    });
  }
}
