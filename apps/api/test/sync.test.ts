import postgres from 'postgres';
import {sql} from 'drizzle-orm';
import * as schema from '../src/db/schema';
import {DATABASE_URL} from '../src/config';
import type {Db} from '../src/db/db.module';
import {runMigrations} from '../src/db/migrate';
import {drizzle} from 'drizzle-orm/postgres-js';
import {SyncService} from '../src/bridge/sync.service';
import {DriftService} from '../src/drift/drift.service';
import {BridgeService} from '../src/bridge/bridge.service';
import {AccountService} from '../src/account/account.service';
import type {BridgeSyncInput, BridgeSyncResult} from '@security/shared';
import {CommandService, commandTarget} from '../src/command/command.service';
import {afterAll, beforeAll, beforeEach, describe, expect, test} from 'bun:test';

const client = postgres(DATABASE_URL, {max: 2, onnotice: () => {}});
const db = drizzle(client, {schema}) as Db;
const commands = new CommandService(db);
const drift = new DriftService(db, commands);
const sync = new SyncService(db, commands, drift);
const accounts = new AccountService(db, commands);
const bridgeService = new BridgeService(db);

let userId: string;
let versions: BridgeSyncInput['credVersions'];
let clock: number;

const at = (offsetMs = 0) => new Date(clock + offsetMs);

async function report(over: Partial<BridgeSyncInput> = {}, offsetMs = 0): Promise<BridgeSyncResult> {
  await db
    .update(schema.bridges)
    .set({lastSeenAt: at(offsetMs)})
    .where(sql`${schema.bridges.userId} = ${userId}`);
  const result = await sync.process(userId, {credVersions: versions, actions: [], commandResults: [], ...over}, at(offsetMs));
  if (result.credentials.simplisafe !== undefined) versions.simplisafe = result.credentials.simplisafe?.version ?? null;
  if (result.credentials.blink !== undefined) versions.blink = result.credentials.blink?.version ?? null;
  return result;
}

const ss = (state: 'off' | 'home' | 'away') => ({ok: true, systems: [{id: '101', name: 'Home', state}]});
const blink = (a1: boolean, a2: boolean) => ({
  status: 'ok' as const,
  networks: [
    {id: '1', name: 'Indoors', armed: a1},
    {id: '2', name: 'Outdoors', armed: a2},
  ],
});

async function linkBoth() {
  await accounts.linkBlink(userId, {email: 'me@blink.test', password: 'hunter2'});
  await accounts.startSimplisafe(userId);
  await report();
  await report({
    simplisafe: {...ss('off'), tokens: {accessToken: 'a', refreshToken: 'r', accessExpiresAt: at(3_600_000).toISOString(), userId: '55'}},
    blink: {...blink(false, false), session: {token: 't', tier: 'u011', accountId: '7', clientId: '9'}},
  });
}

const events = () => db.select().from(schema.stateEvents).orderBy(schema.stateEvents.at);
const openMismatches = () =>
  db
    .select()
    .from(schema.mismatches)
    .where(sql`${schema.mismatches.resolvedAt} is null`);

beforeAll(async () => {
  await runMigrations();
});

afterAll(async () => {
  await client.end();
});

beforeEach(async () => {
  await db.execute(sql`truncate users cascade`);
  const [u] = await db.insert(schema.users).values({email: 'me@test', displayName: 'Me'}).returning();
  userId = u!.id;
  await bridgeService.create(userId);
  versions = {simplisafe: null, blink: null};
  clock = Date.parse('2026-12-01T12:00:00Z');
});

describe('credentials', () => {
  test('are sent only when the bridge holds a different version', async () => {
    await accounts.linkBlink(userId, {email: 'me@blink.test', password: 'hunter2'});
    const first = await report();
    expect(first.credentials.blink).toMatchObject({email: 'me@blink.test', password: 'hunter2', session: null});
    expect(first.credentials.simplisafe).toBeUndefined();

    expect((await report()).credentials).toEqual({});

    await accounts.linkBlink(userId, {email: 'me@blink.test', password: 'changed'});
    expect((await report()).credentials.blink?.password).toBe('changed');
  });

  test('unlinking tells the bridge to drop them', async () => {
    await accounts.linkBlink(userId, {email: 'me@blink.test', password: 'p'});
    await report();
    await accounts.unlinkBlink(userId);
    expect((await report()).credentials.blink).toBeNull();
    expect((await report()).credentials).toEqual({});
  });

  test('passwords and tokens are stored encrypted', async () => {
    await linkBoth();
    const [b] = await db.select().from(schema.blinkAccounts);
    const [s] = await db.select().from(schema.simplisafeAccounts);
    expect(b!.passwordEnc).not.toContain('hunter2');
    expect(s!.refreshTokenEnc).not.toBe('r');
    expect(s!.status).toBe('ok');
    expect(s!.pkceVerifierEnc).toBeNull();
  });
});

describe('Blink PIN flow', () => {
  test('pin_required, then a PIN command, then verified', async () => {
    await accounts.linkBlink(userId, {email: 'me@blink.test', password: 'p'});
    await report();
    await report({blink: {status: 'pin_required', error: 'Blink is waiting for the verification PIN', networks: []}});
    expect((await accounts.blink(userId)).status).toBe('pin_required');

    const {commandId} = await accounts.blinkPin(userId, '123456');
    const delivered = await report();
    expect(delivered.commands).toEqual([{id: commandId, kind: 'blink_pin', pin: '123456'}]);
    expect((await report()).commands).toEqual([]);

    await report({
      commandResults: [{id: commandId, ok: true}],
      blink: {...blink(false, false), session: {token: 't', tier: 'u011', accountId: '7', clientId: '9'}},
    });
    expect((await commands.get(userId, commandId))?.status).toBe('done');
    expect((await accounts.blink(userId)).status).toBe('ok');
  });
});

describe('SimpliSafe linking', () => {
  test('the login code is relayed to the bridge with the PKCE verifier', async () => {
    const {url} = await accounts.startSimplisafe(userId);
    expect(url).toStartWith('https://auth.simplisafe.com/authorize?');
    expect(new URL(url).searchParams.get('code_challenge_method')).toBe('S256');

    const sent = await report();
    expect(sent.credentials.simplisafe).toMatchObject({refreshToken: null, accessToken: null});

    const {commandId} = await accounts.simplisafeCode(userId, 'abc');
    const [cmd] = (await report()).commands;
    expect(cmd).toMatchObject({id: commandId, kind: 'simplisafe_code', code: 'abc'});
    expect((cmd as {verifier: string}).verifier).toMatch(/^[A-Za-z0-9]{40,}$/);
  });
});

describe('history', () => {
  test('first observations are initial; later changes are classified by cause', async () => {
    await linkBoth();
    const initial = await events();
    expect(initial.map(e => [e.toState, e.source])).toEqual([
      ['off', 'initial'],
      ['disarmed', 'initial'],
      ['disarmed', 'initial'],
    ]);

    await report(
      {
        simplisafe: ss('away'),
        blink: blink(true, true),
        actions: ['1', '2'].map(networkId => ({
          at: at(10_000).toISOString(),
          networkId,
          action: 'arm' as const,
          ok: true,
          latencyMs: 800,
          trigger: {systemId: '101', state: 'away' as const},
        })),
      },
      10_000,
    );

    const later = (await events()).slice(3);
    expect(later.map(e => [e.fromState, e.toState, e.source])).toEqual([
      ['off', 'away', 'external'],
      ['disarmed', 'armed', 'sync'],
      ['disarmed', 'armed', 'sync'],
    ]);
    const actions = await db.select().from(schema.syncActions);
    expect(actions).toHaveLength(2);
    expect(actions.every(a => a.triggerEventId === later[0]!.id)).toBe(true);
  });

  test('a SimpliSafe change requested from the web is attributed as manual', async () => {
    await linkBoth();
    const id = await commands.create(userId, {kind: 'simplisafe_set_state', systemId: '101', state: 'home'}, commandTarget('101', 'home'));
    await report();
    await report({commandResults: [{id, ok: true}], simplisafe: ss('home')}, 5_000);
    expect((await events()).at(-1)).toMatchObject({toState: 'home', source: 'manual'});
  });
});

describe('drift', () => {
  test('Blink changed by hand opens a mismatch after the grace period and resolves when fixed', async () => {
    await linkBoth();
    await report({simplisafe: ss('off'), blink: blink(false, true)}, 10_000);
    expect(await openMismatches()).toHaveLength(0);

    await report({simplisafe: ss('off'), blink: blink(false, true)}, 120_000);
    const [m] = await openMismatches();
    expect(m).toMatchObject({cause: 'blink_changed_externally', expected: 'disarmed', detail: {networks: [{name: 'Outdoors', actual: 'armed'}]}});

    await report({simplisafe: ss('off'), blink: blink(false, false)}, 130_000);
    expect(await openMismatches()).toHaveLength(0);
  });

  test('a failed arm is recorded as sync_failed', async () => {
    await linkBoth();
    await report(
      {
        simplisafe: ss('away'),
        blink: blink(true, false),
        actions: [
          {at: at(5_000).toISOString(), networkId: '1', action: 'arm', ok: true, latencyMs: 500},
          {at: at(5_000).toISOString(), networkId: '2', action: 'arm', ok: false, error: 'HTTP 500', latencyMs: 500},
        ],
      },
      5_000,
    );
    await report({simplisafe: ss('away'), blink: blink(true, false)}, 120_000);
    expect((await openMismatches())[0]).toMatchObject({cause: 'sync_failed'});
  });

  test('a silent bridge is recorded as an outage and closed when it returns', async () => {
    await linkBoth();
    await drift.sweep(at(5 * 60_000));
    expect((await openMismatches()).map(m => m.cause)).toEqual(['bridge_offline']);

    await report({simplisafe: ss('off'), blink: blink(false, false)}, 6 * 60_000);
    expect(await openMismatches()).toHaveLength(0);
  });

  test('networks deselected from sync are not judged', async () => {
    await linkBoth();
    const [outdoors] = await db
      .select()
      .from(schema.systems)
      .where(sql`${schema.systems.externalId} = '2'`);
    await accounts.patchSystem(userId, outdoors!.id, {synced: false});
    await report({simplisafe: ss('off'), blink: blink(false, true)}, 120_000);
    await report({simplisafe: ss('off'), blink: blink(false, true)}, 240_000);
    expect(await openMismatches()).toHaveLength(0);
    expect((await report()).config.syncedNetworkIds).toEqual(['1']);
  });
});
