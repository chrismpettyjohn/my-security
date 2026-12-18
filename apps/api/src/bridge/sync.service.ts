import {DB, type Db} from '../db/db.module';
import {Inject, Injectable} from '@nestjs/common';
import {DriftService} from '../drift/drift.service';
import {FamilyService} from '../family/family.service';
import {and, desc, eq, gte, ne, notInArray} from 'drizzle-orm';
import {decryptSecret, encryptSecret} from '../common/crypto.util';
import {CommandService, commandTarget} from '../command/command.service';
import {accountErrorAlert, securityAlert} from '../notification/notification.messages';
import {blinkAccounts, blinkCameras, commands, simplisafeAccounts, stateEvents, syncActions, systems, users} from '../db/schema';
import type {
  BlinkCamera,
  SimplisafeState,
  BlinkCredentials,
  BridgeAction,
  BridgeSyncInput,
  BridgeSyncResult,
  EventSource,
  SimplisafeCredentials,
  SystemKind,
  SystemState,
} from '@security/shared';

type SystemRow = typeof systems.$inferSelect;
type Observed = {id: string; name: string; state: SystemState};

const ATTRIBUTION_WINDOW_MS = 5 * 60_000;
const ACCOUNT_ERROR_GRACE_MS = 10 * 60_000;

function thumbnailTime(path: string, fallback: Date): Date {
  const ts = Number(/[?&]ts=(\d{9,11})/.exec(path)?.[1]);
  return Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : fallback;
}

const errorSince = (account: {errorSince: Date | null}, ok: boolean, now: Date) => (ok ? null : (account.errorSince ?? now));

const errorOutlastedGrace = (account: {errorSince: Date | null; updatedAt: Date}, now: Date) => {
  if (!account.errorSince) return false;
  const start = account.errorSince.getTime();
  return now.getTime() - start >= ACCOUNT_ERROR_GRACE_MS && account.updatedAt.getTime() - start < ACCOUNT_ERROR_GRACE_MS;
};

@Injectable()
export class SyncService {
  constructor(
    @Inject(DB) private db: Db,
    private commandService: CommandService,
    private drift: DriftService,
    private family: FamilyService,
  ) {}

  private credVersions = new Map<string, BridgeSyncInput['credVersions']>();

  async process(userId: string, input: BridgeSyncInput, now = new Date()): Promise<{result: BridgeSyncResult; changed: boolean}> {
    this.credVersions.set(userId, input.credVersions);
    const changes = [
      await this.commandService.complete(userId, input.commandResults),
      await this.recordSimplisafe(userId, input, now),
      await this.recordBlink(userId, input, now),
      await this.drift.evaluate(userId, now),
    ];
    return {
      result: {
        config: await this.config(userId),
        credentials: await this.credentials(userId, input.credVersions),
        commands: await this.commandService.deliver(userId),
      },
      changed: changes.some(Boolean),
    };
  }

  async pending(userId: string): Promise<BridgeSyncResult> {
    const versions = this.credVersions.get(userId);
    return {
      config: await this.config(userId),
      ...(versions ? {credentials: await this.credentials(userId, versions)} : {}),
      commands: await this.commandService.deliver(userId),
    };
  }

  private async recordSimplisafe(userId: string, input: BridgeSyncInput, now: Date): Promise<boolean> {
    const report = input.simplisafe;
    if (!report) return false;
    const [account] = await this.db.select().from(simplisafeAccounts).where(eq(simplisafeAccounts.userId, userId));
    if (!account || account.status === 'unlinked') return false;
    let changed = account.status !== (report.ok ? 'ok' : 'error') || account.lastError !== (report.error ?? null);

    const tokens = report.tokens;
    await this.db
      .update(simplisafeAccounts)
      .set({
        ...(tokens
          ? {
              accessTokenEnc: await encryptSecret(tokens.accessToken),
              refreshTokenEnc: await encryptSecret(tokens.refreshToken),
              accessExpiresAt: new Date(tokens.accessExpiresAt),
              ssUserId: tokens.userId ?? account.ssUserId,
              pkceVerifierEnc: null,
            }
          : {}),
        status: report.ok ? 'ok' : 'error',
        lastError: report.error ?? null,
        errorSince: errorSince(account, report.ok, now),
        ...(report.ok ? {lastPollAt: now} : {}),
        updatedAt: now,
      })
      .where(eq(simplisafeAccounts.userId, userId));

    if (!report.ok && errorOutlastedGrace(account, now)) void this.family.notifyHome(userId, accountErrorAlert('SimpliSafe', report.error));
    if (!report.ok) return changed;
    const rows = await this.upsertSystems(userId, 'simplisafe', report.systems, now);
    if (rows.length && !rows.some(r => r.synced)) {
      await this.db.update(systems).set({synced: true}).where(eq(systems.id, rows[0]!.id));
      changed = true;
    }
    for (const s of report.systems) {
      const row = rows.find(r => r.externalId === s.id)!;
      if (await this.isNewSecurityState(row, s.state)) void this.family.notifyHome(userId, home => securityAlert(s.state, home));
      changed = (await this.transition(userId, row, s.state, now, () => this.simplisafeSource(userId, row, s.state, now))) || changed;
    }
    return changed;
  }

  private async isNewSecurityState(row: SystemRow, state: SimplisafeState): Promise<boolean> {
    if (row.currentState === state || row.currentState === null || state === 'unknown') return false;
    if (row.currentState !== 'unknown') return true;
    const [lastKnown] = await this.db
      .select({state: stateEvents.toState})
      .from(stateEvents)
      .where(and(eq(stateEvents.systemId, row.id), ne(stateEvents.toState, 'unknown')))
      .orderBy(desc(stateEvents.at))
      .limit(1);
    return lastKnown?.state !== state;
  }

  private async recordBlink(userId: string, input: BridgeSyncInput, now: Date): Promise<boolean> {
    const report = input.blink;
    const [account] = await this.db.select().from(blinkAccounts).where(eq(blinkAccounts.userId, userId));
    if (!account || account.status === 'unlinked') return false;
    if (!report) {
      if (input.actions.length) await this.recordActions(userId, input.actions);
      return input.actions.length > 0;
    }
    let changed = input.actions.length > 0 || account.status !== (report.ok ? 'ok' : 'error') || account.lastError !== (report.error ?? null);

    await this.db
      .update(blinkAccounts)
      .set({
        ...(report.tokens
          ? {
              accessTokenEnc: await encryptSecret(report.tokens.accessToken),
              refreshTokenEnc: await encryptSecret(report.tokens.refreshToken),
              accessExpiresAt: new Date(report.tokens.accessExpiresAt),
              accountId: report.tokens.accountId,
              tier: report.tokens.tier,
            }
          : {}),
        status: report.ok ? 'ok' : 'error',
        lastError: report.error ?? null,
        errorSince: errorSince(account, report.ok, now),
        ...(report.ok ? {lastPollAt: now} : {}),
        updatedAt: now,
      })
      .where(eq(blinkAccounts.userId, userId));

    if (!report.ok && errorOutlastedGrace(account, now)) void this.family.notifyHome(userId, accountErrorAlert('Blink', report.error));

    if (report.ok && report.cameras) changed = (await this.recordCameras(userId, report.cameras, now)) || changed;

    const observed = report.networks.map(n => ({id: n.id, name: n.name, state: (n.armed ? 'armed' : 'disarmed') as SystemState}));
    const rows = await this.upsertSystems(userId, 'blink_network', observed, now, true);
    await this.recordActions(userId, input.actions);
    for (const n of observed) {
      const row = rows.find(r => r.externalId === n.id)!;
      changed = (await this.transition(userId, row, n.state, now, () => this.blinkSource(row, n.state, now))) || changed;
    }
    return changed;
  }

  private async recordCameras(userId: string, cameras: BlinkCamera[], now: Date): Promise<boolean> {
    const existing = await this.db.select().from(blinkCameras).where(eq(blinkCameras.userId, userId));
    let changed = false;
    for (const c of cameras) {
      const prev = existing.find(e => e.externalId === c.id);
      const thumbnailMoved = prev?.thumbnailPath !== c.thumbnail;
      const values = {
        networkId: c.networkId,
        name: c.name,
        thumbnailPath: c.thumbnail,
        thumbnailAt: thumbnailMoved ? (c.thumbnail ? thumbnailTime(c.thumbnail, now) : null) : (prev?.thumbnailAt ?? null),
        battery: c.battery ?? null,
      };
      if (prev && !thumbnailMoved && prev.name === values.name && prev.networkId === values.networkId && prev.battery === values.battery) continue;
      await this.db
        .insert(blinkCameras)
        .values({userId, externalId: c.id, ...values, updatedAt: now})
        .onConflictDoUpdate({target: [blinkCameras.userId, blinkCameras.externalId], set: {...values, updatedAt: now}});
      changed = true;
    }
    const seen = cameras.map(c => c.id);
    const gone = existing.filter(e => !seen.includes(e.externalId));
    if (gone.length) {
      await this.db
        .delete(blinkCameras)
        .where(and(eq(blinkCameras.userId, userId), seen.length ? notInArray(blinkCameras.externalId, seen) : undefined));
      changed = true;
    }
    return changed;
  }

  private async upsertSystems(userId: string, kind: SystemKind, observed: Omit<Observed, 'state'>[], now: Date, syncedByDefault = false) {
    const rows: SystemRow[] = [];
    for (const o of observed) {
      const [row] = await this.db
        .insert(systems)
        .values({userId, kind, externalId: o.id, name: o.name, synced: syncedByDefault, lastSeenAt: now})
        .onConflictDoUpdate({target: [systems.userId, systems.kind, systems.externalId], set: {name: o.name, lastSeenAt: now}})
        .returning();
      rows.push(row!);
    }
    return rows;
  }

  private async transition(userId: string, row: SystemRow, state: SystemState, now: Date, source: () => Promise<EventSource>): Promise<boolean> {
    if (row.currentState === state) return false;
    const from = row.currentState;
    await this.db.insert(stateEvents).values({
      userId,
      systemId: row.id,
      at: now,
      fromState: from,
      toState: state,
      source: from === null ? 'initial' : await source(),
    });
    await this.db.update(systems).set({currentState: state, stateSince: now}).where(eq(systems.id, row.id));
    return true;
  }

  private async simplisafeSource(userId: string, row: SystemRow, state: SystemState, now: Date): Promise<EventSource> {
    const recent = await this.db
      .select({id: commands.id})
      .from(commands)
      .where(
        and(
          eq(commands.userId, userId),
          eq(commands.systemId, row.id),
          eq(commands.target, commandTarget(row.externalId, state)),
          eq(commands.status, 'done'),
          gte(commands.createdAt, new Date(now.getTime() - ATTRIBUTION_WINDOW_MS)),
        ),
      );
    return recent.length ? 'manual' : 'external';
  }

  private async blinkSource(row: SystemRow, state: SystemState, now: Date): Promise<EventSource> {
    const [action] = await this.db
      .select()
      .from(syncActions)
      .where(
        and(
          eq(syncActions.systemId, row.id),
          eq(syncActions.ok, true),
          eq(syncActions.action, state === 'armed' ? 'arm' : 'disarm'),
          gte(syncActions.at, new Date(now.getTime() - ATTRIBUTION_WINDOW_MS)),
        ),
      )
      .orderBy(desc(syncActions.at))
      .limit(1);
    if (!action) return 'external';
    return action.commandId ? 'manual' : 'sync';
  }

  private async recordActions(userId: string, actions: BridgeAction[]) {
    if (!actions.length) return;
    const networks = await this.db
      .select()
      .from(systems)
      .where(and(eq(systems.userId, userId), eq(systems.kind, 'blink_network')));
    for (const a of actions) {
      let network = networks.find(n => n.externalId === a.networkId);
      if (!network) {
        [network] = await this.upsertSystems(userId, 'blink_network', [{id: a.networkId, name: `Network ${a.networkId}`}], new Date(a.at), true);
      }
      await this.db.insert(syncActions).values({
        userId,
        systemId: network!.id,
        triggerEventId: a.trigger ? await this.triggerEvent(userId, a.trigger) : null,
        commandId: a.commandId ? await this.ownCommand(userId, a.commandId) : null,
        action: a.action,
        ok: a.ok,
        error: a.error ?? null,
        latencyMs: a.latencyMs,
        at: new Date(a.at),
      });
    }
  }

  private async triggerEvent(userId: string, trigger: NonNullable<BridgeAction['trigger']>): Promise<string | null> {
    const [event] = await this.db
      .select({id: stateEvents.id})
      .from(stateEvents)
      .innerJoin(systems, eq(systems.id, stateEvents.systemId))
      .where(
        and(
          eq(stateEvents.userId, userId),
          eq(systems.kind, 'simplisafe'),
          eq(systems.externalId, trigger.systemId),
          eq(stateEvents.toState, trigger.state),
        ),
      )
      .orderBy(desc(stateEvents.at))
      .limit(1);
    return event?.id ?? null;
  }

  private async ownCommand(userId: string, commandId: string): Promise<string | null> {
    const [c] = await this.db
      .select({id: commands.id})
      .from(commands)
      .where(and(eq(commands.id, commandId), eq(commands.userId, userId)));
    return c?.id ?? null;
  }

  private async config(userId: string): Promise<NonNullable<BridgeSyncResult['config']>> {
    const [u] = await this.db.select().from(users).where(eq(users.id, userId));
    const synced = await this.db
      .select({kind: systems.kind, externalId: systems.externalId})
      .from(systems)
      .where(and(eq(systems.userId, userId), eq(systems.synced, true)));
    return {
      syncEnabled: u?.syncEnabled ?? false,
      simplisafeSystemId: synced.find(s => s.kind === 'simplisafe')?.externalId ?? null,
      syncedNetworkIds: synced.filter(s => s.kind === 'blink_network').map(s => s.externalId),
      pollMs: (u?.pollSeconds ?? 10) * 1000,
    };
  }

  private async credentials(userId: string, versions: BridgeSyncInput['credVersions']): Promise<NonNullable<BridgeSyncResult['credentials']>> {
    const out: NonNullable<BridgeSyncResult['credentials']> = {};

    const [ss] = await this.db
      .select()
      .from(simplisafeAccounts)
      .where(and(eq(simplisafeAccounts.userId, userId), ne(simplisafeAccounts.status, 'unlinked')));
    if (!ss) {
      if (versions.simplisafe !== null) out.simplisafe = null;
    } else if (versions.simplisafe !== ss.credVersion) {
      out.simplisafe = {
        version: ss.credVersion,
        refreshToken: ss.refreshTokenEnc ? await decryptSecret(ss.refreshTokenEnc) : null,
        accessToken: ss.accessTokenEnc ? await decryptSecret(ss.accessTokenEnc) : null,
        accessExpiresAt: ss.accessExpiresAt?.toISOString() ?? null,
        userId: ss.ssUserId,
      } satisfies SimplisafeCredentials;
    }

    const [blink] = await this.db
      .select()
      .from(blinkAccounts)
      .where(and(eq(blinkAccounts.userId, userId), ne(blinkAccounts.status, 'unlinked')));
    if (!blink) {
      if (versions.blink !== null) out.blink = null;
    } else if (versions.blink !== blink.credVersion) {
      const linked = blink.accessTokenEnc && blink.refreshTokenEnc && blink.accessExpiresAt && blink.accountId && blink.tier;
      out.blink = {
        version: blink.credVersion,
        hardwareId: blink.hardwareId,
        tokens: linked
          ? {
              accessToken: await decryptSecret(blink.accessTokenEnc!),
              refreshToken: await decryptSecret(blink.refreshTokenEnc!),
              accessExpiresAt: blink.accessExpiresAt!.toISOString(),
              accountId: blink.accountId!,
              tier: blink.tier!,
            }
          : null,
      } satisfies BlinkCredentials;
    }
    return out;
  }
}
