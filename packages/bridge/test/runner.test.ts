import {reply, stubFetch} from './fetch';
import {BridgeRunner} from '../src/runner';
import {afterEach, beforeEach, describe, expect, test} from 'bun:test';
import type {BridgeSyncInput, BridgeSyncResult} from '@security/shared';

const original = globalThis.fetch;
const API = 'http://api.test';

let alarmState: string;
let armed: Record<string, boolean>;
let syncs: BridgeSyncInput[];
let nextResult: () => Partial<BridgeSyncResult>;
let vendorCalls: string[];

const config = {syncEnabled: true, simplisafeSystemId: '101', syncedNetworkIds: ['1', '2'], pollMs: 10_000};
const credentials: BridgeSyncResult['credentials'] = {
  simplisafe: {version: 3, accessToken: 'a1', refreshToken: 'r1', accessExpiresAt: new Date(Date.now() + 3_600_000).toISOString(), userId: '55'},
  blink: {version: 4, email: 'e', password: 'p', uniqueId: 'uid', session: {token: 't', tier: 'u011', accountId: '7', clientId: '9'}},
};

function install(apiStatus = 200) {
  stubFetch((url, init) => {
    if (url === `${API}/bridge/sync`) {
      if (apiStatus !== 200) return reply({message: 'nope'}, apiStatus);
      syncs.push(JSON.parse(String(init.body)));
      return {config, credentials: {}, commands: [], ...nextResult()};
    }
    vendorCalls.push(`${init.method ?? 'GET'} ${url}`);
    if (url.includes('/subscriptions?')) return {subscriptions: [{sid: 101, location: {street1: 'Home', system: {alarmState}}}]};
    if (url.includes('/homescreen')) return {networks: Object.entries(armed).map(([id, a]) => ({id: Number(id), name: `Net ${id}`, armed: a}))};
    const m = /\/network\/(\d+)\/(arm|disarm)$/.exec(url);
    if (m) {
      armed[m[1]!] = m[2] === 'arm';
      return {};
    }
    const ss = /\/state\/(off|home|away)$/.exec(url);
    if (ss) {
      alarmState = ss[1]!.toUpperCase();
      return {};
    }
    return {};
  });
}

const runner = () => new BridgeRunner({apiUrl: API, token: 'tok', hostname: 'box', log: () => {}});

async function linkedRunner() {
  const r = runner();
  nextResult = () => ({credentials});
  await r.tick();
  nextResult = () => ({});
  return r;
}

beforeEach(() => {
  alarmState = 'OFF';
  armed = {'1': false, '2': false};
  syncs = [];
  vendorCalls = [];
  nextResult = () => ({});
  install();
});

afterEach(() => {
  globalThis.fetch = original;
});

describe('BridgeRunner', () => {
  test('first sync reports no credentials and receives them', async () => {
    const r = await linkedRunner();
    expect(syncs[0]!.credVersions).toEqual({simplisafe: null, blink: null});
    expect(syncs[0]!.simplisafe).toBeUndefined();

    await r.tick();
    expect(syncs[1]!.credVersions).toEqual({simplisafe: 3, blink: 4});
    expect(syncs[1]!.simplisafe?.systems).toEqual([{id: '101', name: 'Home', state: 'off'}]);
    expect(syncs[1]!.blink?.networks.map(n => n.armed)).toEqual([false, false]);
    expect(syncs[1]!.actions).toEqual([]);
  });

  test('a SimpliSafe change arms every synced network and reports the actions with their trigger', async () => {
    const r = await linkedRunner();
    await r.tick();
    alarmState = 'AWAY';
    await r.tick();

    expect(armed).toEqual({'1': true, '2': true});
    const last = syncs.at(-1)!;
    expect(last.actions.map(a => [a.networkId, a.action, a.ok])).toEqual([
      ['1', 'arm', true],
      ['2', 'arm', true],
    ]);
    expect(last.actions[0]!.trigger).toEqual({systemId: '101', state: 'away'});

    await r.tick();
    expect(syncs.at(-1)!.actions).toEqual([]);
  });

  test('does not act when sync is disabled', async () => {
    const r = await linkedRunner();
    nextResult = () => ({config: {...config, syncEnabled: false}});
    await r.tick();
    alarmState = 'HOME';
    await r.tick();
    expect(armed).toEqual({'1': false, '2': false});
  });

  test('only the configured networks follow SimpliSafe', async () => {
    const r = await linkedRunner();
    nextResult = () => ({config: {...config, syncedNetworkIds: ['2']}});
    await r.tick();
    alarmState = 'HOME';
    await r.tick();
    expect(armed).toEqual({'1': false, '2': true});
  });

  test('runs a manual Blink command and reports it as a manual action', async () => {
    const r = await linkedRunner();
    const id = crypto.randomUUID();
    nextResult = () => ({commands: [{id, kind: 'blink_set_armed', networkId: '2', armed: true}]});
    expect(await r.tick()).toBeLessThan(10_000);
    nextResult = () => ({});
    await r.tick();

    expect(armed['2']).toBe(true);
    const last = syncs.at(-1)!;
    expect(last.commandResults).toEqual([{id, ok: true}]);
    expect(last.actions).toMatchObject([{networkId: '2', action: 'arm', ok: true, commandId: id}]);
  });

  test('a manual SimpliSafe change then drives Blink through the sync rule', async () => {
    const r = await linkedRunner();
    await r.tick();
    nextResult = () => ({commands: [{id: crypto.randomUUID(), kind: 'simplisafe_set_state', systemId: '101', state: 'away'}]});
    await r.tick();
    nextResult = () => ({});
    await r.tick();

    expect(vendorCalls).toContain('POST https://api.simplisafe.com/v1/ss3/subscriptions/101/state/away');
    expect(armed).toEqual({'1': true, '2': true});
  });

  test('a failed command is reported with its error', async () => {
    const r = runner();
    const id = crypto.randomUUID();
    nextResult = () => ({commands: [{id, kind: 'blink_pin', pin: '123456'}]});
    await r.tick();
    nextResult = () => ({});
    await r.tick();
    expect(syncs.at(-1)!.commandResults).toEqual([{id, ok: false, error: 'Blink is not linked'}]);
  });

  test('unlinking drops the credentials', async () => {
    const r = await linkedRunner();
    nextResult = () => ({credentials: {simplisafe: null, blink: null}});
    await r.tick();
    nextResult = () => ({});
    vendorCalls = [];
    await r.tick();
    expect(vendorCalls).toEqual([]);
    expect(syncs.at(-1)!.credVersions).toEqual({simplisafe: null, blink: null});
  });

  test('a rejected bridge token is tolerated and the report is kept for later', async () => {
    const r = await linkedRunner();
    await r.tick();
    alarmState = 'AWAY';
    install(401);
    await r.tick();
    install();
    await r.tick();
    expect(syncs.at(-1)!.actions.map(a => a.action)).toEqual(['arm', 'arm']);
  });
});
