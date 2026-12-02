import {reply, stubFetch} from './fetch';
import {SimplisafeClient} from '../src/simplisafe';
import {afterEach, describe, expect, test} from 'bun:test';

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});

const future = () => new Date(Date.now() + 3_600_000).toISOString();
const linked = (expires = future()) => new SimplisafeClient({accessToken: 'a1', refreshToken: 'r1', accessExpiresAt: expires, userId: '55'});
const subscriptions = {
  subscriptions: [
    {sid: 101, status: {hasBaseStation: true}, location: {street1: '1 Main St', system: {version: 3, alarmState: 'AWAY_COUNT'}}},
    {sid: 102, status: {hasBaseStation: false}, location: {system: {version: 3, alarmState: 'OFF'}}},
  ],
};

describe('SimplisafeClient', () => {
  test('exchanges the login code with the PKCE verifier, then looks up the user id', async () => {
    const calls = stubFetch(url => (url.endsWith('/oauth/token') ? {access_token: 'a1', refresh_token: 'r1', expires_in: 3600} : {userId: 55}));
    const client = new SimplisafeClient({accessToken: null, refreshToken: null, accessExpiresAt: null, userId: null});
    expect(client.linked).toBe(false);

    await client.exchangeCode('the-code', 'the-verifier');

    expect(calls[0]!.url).toBe('https://auth.simplisafe.com/oauth/token');
    expect(calls[0]!.body).toMatchObject({grant_type: 'authorization_code', code: 'the-code', code_verifier: 'the-verifier'});
    expect(calls[1]!.url).toBe('https://api.simplisafe.com/v1/api/authCheck');
    expect(calls[1]!.headers.Authorization).toBe('Bearer a1');
    expect(client.takeRotatedTokens()).toMatchObject({accessToken: 'a1', refreshToken: 'r1', userId: '55'});
  });

  test('lists systems with a base station and normalises the alarm state', async () => {
    const calls = stubFetch(() => subscriptions);
    expect(await linked().listSystems()).toEqual([{id: '101', name: '1 Main St', state: 'away'}]);
    expect(calls[0]!.url).toBe('https://api.simplisafe.com/v1/users/55/subscriptions?activeOnly=true');
  });

  test('refreshes an expiring access token first and reports the rotation', async () => {
    const calls = stubFetch(url => (url.endsWith('/oauth/token') ? {access_token: 'a2', refresh_token: 'r2', expires_in: 3600} : subscriptions));
    const client = linked(new Date(Date.now() + 10_000).toISOString());
    await client.listSystems();

    expect(calls[0]!.body).toMatchObject({grant_type: 'refresh_token', refresh_token: 'r1'});
    expect(calls[1]!.headers.Authorization).toBe('Bearer a2');
    expect(client.takeRotatedTokens()).toMatchObject({accessToken: 'a2', refreshToken: 'r2'});
  });

  test('keeps the old refresh token when the server does not rotate it', async () => {
    stubFetch(url => (url.endsWith('/oauth/token') ? {access_token: 'a2', expires_in: 3600} : subscriptions));
    const client = linked(new Date(0).toISOString());
    await client.listSystems();
    expect(client.takeRotatedTokens()?.refreshToken).toBe('r1');
  });

  test('a 401 refreshes once and retries', async () => {
    let rejected = false;
    stubFetch(url => {
      if (url.endsWith('/oauth/token')) return {access_token: 'a2', expires_in: 3600};
      if (!rejected) {
        rejected = true;
        return reply({}, 401);
      }
      return subscriptions;
    });
    expect(await linked().listSystems()).toHaveLength(1);
  });

  test('sets the state with a bodyless POST', async () => {
    const calls = stubFetch(() => ({}));
    await linked().setState('101', 'home');
    expect(`${calls[0]!.method} ${calls[0]!.url}`).toBe('POST https://api.simplisafe.com/v1/ss3/subscriptions/101/state/home');
  });
});
