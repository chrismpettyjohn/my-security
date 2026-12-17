import {asc, eq} from 'drizzle-orm';
import {systems} from '../db/schema';
import {DB, type Db} from '../db/db.module';
import {Inject, Injectable} from '@nestjs/common';
import {DriftService} from '../drift/drift.service';
import {toMismatch} from '../drift/mismatch.mapper';
import type {HomeRole, Status} from '@security/shared';
import {AccountService} from '../account/account.service';
import {CommandService} from '../command/command.service';
import {BridgeService, toBridge} from '@ex-operato/api-kit';

@Injectable()
export class StatusService {
  constructor(
    @Inject(DB) private db: Db,
    private bridges: BridgeService,
    private accounts: AccountService,
    private commands: CommandService,
    private drift: DriftService,
  ) {}

  async get(userId: string, role: HomeRole): Promise<Status> {
    const [bridge, simplisafe, blink, settings, pending, rows, [open]] = await Promise.all([
      this.bridges.get(userId),
      this.accounts.simplisafe(userId),
      this.accounts.blink(userId),
      this.accounts.settings(userId),
      this.commands.pending(userId),
      this.db.select().from(systems).where(eq(systems.userId, userId)).orderBy(asc(systems.kind), asc(systems.name)),
      this.drift.openMismatch(userId, false),
    ]);
    const linked = {simplisafe: simplisafe.status !== 'unlinked', blink_network: blink.status !== 'unlinked'};
    return {
      homeOwnerId: userId,
      role,
      bridge: bridge ? {...toBridge(bridge), online: this.bridges.isOnline(bridge)} : null,
      simplisafe,
      blink,
      settings,
      systems: rows
        .filter(s => linked[s.kind])
        .map(s => ({
          id: s.id,
          kind: s.kind,
          externalId: s.externalId,
          name: s.name,
          synced: s.synced,
          state: s.currentState,
          stateSince: s.stateSince?.toISOString() ?? null,
          lastSeenAt: s.lastSeenAt?.toISOString() ?? null,
        })),
      openMismatch: open ? toMismatch(open) : null,
      pending,
    };
  }
}
