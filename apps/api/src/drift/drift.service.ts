import {assessDrift} from './assess.util';
import {DB, type Db} from '../db/db.module';
import {LiveService} from '../command/live.service';
import {and, eq, gte, isNull, ne} from 'drizzle-orm';
import type {SimplisafeState} from '@security/shared';
import {FamilyService} from '../family/family.service';
import {CommandService} from '../command/command.service';
import {BridgeService, errorMessage} from '@ex-operato/api-kit';
import {bridgeOfflineAlert, driftAlert} from '../notification/notification.messages';
import {bridges, mismatches, syncActions, systems, users, type MismatchDetail} from '../db/schema';
import {Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown} from '@nestjs/common';

const SWEEP_MS = 30_000;

const detailKey = (d: MismatchDetail) => d.networks.map(n => `${n.name}\u0000${n.actual}`).join('\u0001');
const sameDetail = (a: MismatchDetail, b: MismatchDetail) => detailKey(a) === detailKey(b);
const STALE_MS = 10 * 60_000;

@Injectable()
export class DriftService implements OnApplicationBootstrap, OnApplicationShutdown {
  private log = new Logger('Drift');
  private timer?: Timer;
  private running = false;

  constructor(
    @Inject(DB) private db: Db,
    private commands: CommandService,
    private family: FamilyService,
    private bridgeService: BridgeService,
    private live: LiveService,
  ) {}

  onApplicationBootstrap() {
    this.timer = setInterval(() => void this.sweep(), SWEEP_MS);
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  async sweep(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      await this.commands.expire(now);
      const rows = await this.db.select({userId: bridges.userId}).from(bridges);
      for (const r of rows) if (await this.evaluate(r.userId, now)) this.live.statusChanged(r.userId);
    } catch (e) {
      this.log.warn(`sweep: ${errorMessage(e)}`);
    } finally {
      this.running = false;
    }
  }

  async evaluate(userId: string, now = new Date()): Promise<boolean> {
    const [bridge] = await this.db.select().from(bridges).where(eq(bridges.userId, userId));
    if (!bridge) return false;
    const offline = !this.bridgeService.isOnline(bridge, now.getTime());
    const outageChanged = await this.trackOutage(userId, offline, bridge.lastSeenAt, bridge.createdAt, now);
    if (offline) return outageChanged;

    const [user] = await this.db.select({syncEnabled: users.syncEnabled}).from(users).where(eq(users.id, userId));
    const synced = await this.db
      .select()
      .from(systems)
      .where(and(eq(systems.userId, userId), eq(systems.synced, true)));
    const fresh = synced.filter(s => s.lastSeenAt && now.getTime() - s.lastSeenAt.getTime() < STALE_MS);
    const ss = fresh.find(s => s.kind === 'simplisafe');
    const networks = fresh.filter(s => s.kind === 'blink_network');

    const failed = ss?.stateSince
      ? await this.db
          .select({systemId: syncActions.systemId})
          .from(syncActions)
          .where(and(eq(syncActions.userId, userId), eq(syncActions.ok, false), gte(syncActions.at, ss.stateSince)))
      : [];

    const assessment = assessDrift({
      now,
      syncEnabled: user?.syncEnabled ?? false,
      simplisafe: ss?.currentState && ss.stateSince ? {state: ss.currentState as SimplisafeState, since: ss.stateSince} : null,
      networks: networks.map(n => ({id: n.id, name: n.name, state: n.currentState, since: n.stateSince})),
      failedActionSince: ids => failed.some(f => ids.includes(f.systemId)),
    });

    const [open] = await this.openMismatch(userId, false);
    if (assessment.kind === 'in_sync') {
      if (open) await this.db.update(mismatches).set({resolvedAt: now}).where(eq(mismatches.id, open.id));
      return outageChanged || !!open;
    }
    if (assessment.kind !== 'drift') return outageChanged;
    const detail: MismatchDetail = {networks: assessment.networks};
    if (open) {
      if (sameDetail(open.detail, detail) && open.expected === assessment.expected) return outageChanged;
      await this.db.update(mismatches).set({detail, expected: assessment.expected}).where(eq(mismatches.id, open.id));
    } else {
      await this.db.insert(mismatches).values({userId, cause: assessment.cause, expected: assessment.expected, detail, openedAt: now});
      this.log.log(`user ${userId}: mismatch (${assessment.cause}) on ${assessment.networks.map(n => n.name).join(', ')}`);
      void this.family.notifyHome(userId, driftAlert(assessment.cause, assessment.networks, assessment.expected));
    }
    return true;
  }

  openMismatch(userId: string, outage: boolean) {
    return this.db
      .select()
      .from(mismatches)
      .where(
        and(
          eq(mismatches.userId, userId),
          isNull(mismatches.resolvedAt),
          outage ? eq(mismatches.cause, 'bridge_offline') : ne(mismatches.cause, 'bridge_offline'),
        ),
      )
      .limit(1);
  }

  private async trackOutage(userId: string, offline: boolean, lastSeenAt: Date | null, createdAt: Date, now: Date): Promise<boolean> {
    const [open] = await this.openMismatch(userId, true);
    if (offline && !open) {
      await this.db
        .insert(mismatches)
        .values({userId, cause: 'bridge_offline', expected: null, detail: {networks: []}, openedAt: lastSeenAt ?? createdAt});
      if (lastSeenAt) void this.family.notifyHome(userId, bridgeOfflineAlert(lastSeenAt));
      return true;
    }
    if (!offline && open) {
      await this.db.update(mismatches).set({resolvedAt: now}).where(eq(mismatches.id, open.id));
      return true;
    }
    return false;
  }
}
