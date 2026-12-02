import {createHash, randomBytes, randomUUID} from 'node:crypto';

const AUTHORIZE_URL = 'https://auth.simplisafe.com/authorize';
const CLIENT_ID = '42aBZ5lYrVW12jfOuu3CQROitwxg9sN5';
const REDIRECT_URI = 'com.simplisafe.mobile://auth.simplisafe.com/ios/com.simplisafe.mobile/callback';
const SCOPE = 'offline_access email openid https://api.simplisafe.com/scopes/user:platform';
const AUTH0_CLIENT = 'eyJ2ZXJzaW9uIjoiMi4zLjIiLCJuYW1lIjoiQXV0aDAuc3dpZnQiLCJlbnYiOnsic3dpZnQiOiI1LngiLCJpT1MiOiIxNi4zIn19';

export const codeVerifier = () =>
  randomBytes(40)
    .toString('base64')
    .replace(/[^a-zA-Z0-9]+/g, '');

const codeChallenge = (verifier: string) => createHash('sha256').update(verifier, 'utf8').digest('base64url');

export function authorizeUrl(verifier: string): string {
  const q = new URLSearchParams({
    audience: 'https://api.simplisafe.com/',
    auth0Client: AUTH0_CLIENT,
    client_id: CLIENT_ID,
    code_challenge: codeChallenge(verifier),
    code_challenge_method: 'S256',
    device: 'iPhone',
    device_id: randomUUID().toUpperCase(),
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: SCOPE,
  });
  return `${AUTHORIZE_URL}?${q}`;
}
