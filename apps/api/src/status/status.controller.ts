import {UserId} from '../auth/auth.guard';
import {DB, type Db} from '../db/db.module';
import {toMismatch} from '../drift/mismatch';
import type {Status} from '@security/shared';
import {mismatches, systems} from '../db/schema';
import {and, asc, eq, isNull, ne} from 'drizzle-orm';
import {Controller, Get, Inject} from '@nestjs/common';
import {AccountService} from '../account/account.service';
import {CommandService} from '../command/command.service';
import {BridgeService, isOnline, toBridge} from '../bridge/bridge.service';

@Controller()
export class StatusController {
  constructor(
    @Inject(DB) private db: Db,
    private bridges: BridgeService,
    private accounts: AccountService,
    private commands: CommandService,
  ) {}

  @Get('status')
  async status(@UserId() u: string): Promise<Status> {
    const [bridge, simplisafe, blink, settings, pending] = await Promise.all([
      this.bridges.get(u),
      this.accounts.simplisafe(u),
      this.accounts.blink(u),
      this.accounts.settings(u),
      this.commands.pending(u),
    ]);
    const rows = await this.db.select().from(systems).where(eq(systems.userId, u)).orderBy(asc(systems.kind), asc(systems.name));
    const [open] = await this.db
      .select()
      .from(mismatches)
      .where(and(eq(mismatches.userId, u), isNull(mismatches.resolvedAt), ne(mismatches.cause, 'bridge_offline')))
      .limit(1);
    const linked = {simplisafe: simplisafe.status !== 'unlinked', blink_network: blink.status !== 'unlinked'};
    return {
      bridge: bridge ? {...toBridge(bridge), online: isOnline(bridge)} : null,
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
