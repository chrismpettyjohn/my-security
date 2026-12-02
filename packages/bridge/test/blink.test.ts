import {reply, stubFetch} from './fetch';
import {BlinkClient} from '../src/blink';
import type {BlinkCredentials} from '@security/shared';
import {afterEach, describe, expect, test} from 'bun:test';

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});

const creds = (session: BlinkCredentials['session'] = null): BlinkCredentials => ({version: 1, email: 'e', password: 'p', uniqueId: 'uid', session});
const SESSION = {token: 'stored', tier: 'u011', accountId: '7', clientId: '9'};
const login = (verify = false) => ({
  account: {account_id: 7, client_id: 9, client_verification_required: verify, tier: 'u011'},
  auth: {token: 'fresh'},
});
const homescreen = {
  networks: [
    {id: 1, name: 'Indoors', armed: true},
    {id: 2, name: 'Outdoors', armed: false},
  ],
};

describe('BlinkClient', () => {
  test('logs in on first use and lists networks from the homescreen', async () => {
    const calls = stubFetch(url => (url.includes('/account/login') ? login() : homescreen));
    const client = new BlinkClient(creds());

    expect(await client.listNetworks()).toEqual([
      {id: '1', name: 'Indoors', armed: true},
      {id: '2', name: 'Outdoors', armed: false},
    ]);
    expect(calls[0]!.body).toMatchObject({unique_id: 'uid', reauth: false});
    expect(calls[1]!.url).toBe('https://rest-u011.immedia-semi.com/api/v3/accounts/7/homescreen');
    expect(calls[1]!.headers.TOKEN_AUTH).toBe('fresh');
    expect(client.takeChangedSession()).toEqual({token: 'fresh', tier: 'u011', accountId: '7', clientId: '9'});
    expect(client.takeChangedSession()).toBeUndefined();
  });

  test('reuses a stored session without logging in', async () => {
    const calls = stubFetch(() => homescreen);
    await new BlinkClient(creds(SESSION)).listNetworks();
    expect(calls.map(c => c.url)).toEqual(['https://rest-u011.immedia-semi.com/api/v3/accounts/7/homescreen']);
  });

  test('a rejected session re-logs in with reauth and retries', async () => {
    let first = true;
    const calls = stubFetch(url => {
      if (url.includes('/account/login')) return login();
      if (first) {
        first = false;
        return reply({message: 'expired'}, 401);
      }
      return homescreen;
    });
    const client = new BlinkClient(creds(SESSION));
    expect(await client.listNetworks()).toHaveLength(2);
    expect(calls[1]!.body).toMatchObject({reauth: true});
    expect(client.takeChangedSession()?.token).toBe('fresh');
  });

  test('a login needing verification reports pin_required and withholds the session', async () => {
    stubFetch(url => (url.includes('/account/login') ? login(true) : homescreen));
    const client = new BlinkClient(creds());
    await expect(client.listNetworks()).rejects.toThrow(/PIN/);
    expect(client.status).toBe('pin_required');
    expect(client.takeChangedSession()).toBeUndefined();
  });

  test('verifying the PIN completes the login', async () => {
    const calls = stubFetch(url => {
      if (url.includes('/account/login')) return login(true);
      if (url.includes('/pin/verify')) return {valid: true};
      return homescreen;
    });
    const client = new BlinkClient(creds());
    await client.login();
    await client.verifyPin('123456');

    expect(calls[1]!.url).toBe('https://rest-u011.immedia-semi.com/api/v4/account/7/client/9/pin/verify');
    expect(calls[1]!.body).toEqual({pin: '123456'});
    expect(client.status).toBe('ok');
    expect(client.takeChangedSession()?.token).toBe('fresh');
    expect(await client.listNetworks()).toHaveLength(2);
  });

  test('an invalid PIN is an error', async () => {
    stubFetch(url => (url.includes('/account/login') ? login(true) : {valid: false, message: 'Invalid PIN'}));
    const client = new BlinkClient(creds());
    await expect(client.verifyPin('000000')).rejects.toThrow('Invalid PIN');
    expect(client.status).toBe('pin_required');
  });

  test('arm and disarm hit the network endpoints; an empty reply is success', async () => {
    const calls = stubFetch(() => new Response('', {status: 200}));
    const client = new BlinkClient(creds(SESSION));
    await client.setArmed('1', true);
    await client.setArmed('2', false);
    expect(calls.map(c => `${c.method} ${c.url}`)).toEqual([
      'POST https://rest-u011.immedia-semi.com/network/1/arm',
      'POST https://rest-u011.immedia-semi.com/network/2/disarm',
    ]);
  });

  test('a failed arm surfaces the status', async () => {
    stubFetch(() => reply({message: 'boom'}, 500));
    await expect(new BlinkClient(creds(SESSION)).setArmed('1', true)).rejects.toThrow(/HTTP 500/);
  });

  test('every request carries a timeout signal', async () => {
    const signals: unknown[] = [];
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      signals.push(init.signal);
      return reply(url.includes('/account/login') ? login() : homescreen);
    }) as unknown as typeof fetch;
    await new BlinkClient(creds()).listNetworks();
    expect(signals).toHaveLength(2);
    expect(signals.every(s => s instanceof AbortSignal)).toBe(true);
  });
});
