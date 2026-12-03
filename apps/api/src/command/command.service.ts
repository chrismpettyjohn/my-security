import {DB, type Db} from '../db/db.module';
import {commands, systems} from '../db/schema';
import {and, asc, desc, eq, inArray, lt, ne} from 'drizzle-orm';
import {decryptSecret, encryptSecret} from '../common/crypto.util';
import {BadRequestException, Inject, Injectable, NotFoundException} from '@nestjs/common';
import type {BridgeSyncInput, BridgeSyncResult, CommandKind, CommandPayload, PendingCommand, SimplisafeControlInput} from '@security/shared';

const SECRET_KINDS: CommandKind[] = ['blink_login', 'blink_2fa', 'simplisafe_login', 'simplisafe_2fa', 'simplisafe_code'];

const SENT_TIMEOUT_MS = 2 * 60_000;
const PENDING_TIMEOUT_MS = 10 * 60_000;

type SystemRow = typeof systems.$inferSelect;

export const commandTarget = (externalId: string, state: string) => `${externalId}:${state}`;

@Injectable()
export class CommandService {
  constructor(@Inject(DB) private db: Db) {}

  async create(userId: string, payload: CommandPayload, on?: {system: SystemRow; state: string}): Promise<string> {
    const [row] = await this.db
      .insert(commands)
      .values({
        userId,
        kind: payload.kind,
        systemId: on?.system.id ?? null,
        target: on ? commandTarget(on.system.externalId, on.state) : null,
        payloadEnc: await encryptSecret(JSON.stringify(payload)),
      })
      .returning({id: commands.id});
    return row!.id;
  }

  async setSimplisafeState(userId: string, state: SimplisafeControlInput['state']): Promise<string> {
    const [watched] = await this.db
      .select()
      .from(systems)
      .where(and(eq(systems.userId, userId), eq(systems.kind, 'simplisafe')))
      .orderBy(desc(systems.synced), asc(systems.createdAt))
      .limit(1);
    if (!watched) throw new BadRequestException('No SimpliSafe system has been seen yet');
    return this.create(userId, {kind: 'simplisafe_set_state', systemId: watched.externalId, state}, {system: watched, state});
  }

  async setBlinkArmed(userId: string, systemId: string, armed: boolean): Promise<string> {
    const [network] = await this.db
      .select()
      .from(systems)
      .where(and(eq(systems.id, systemId), eq(systems.userId, userId), eq(systems.kind, 'blink_network')));
    if (!network) throw new NotFoundException('Blink network not found');
    return this.create(
      userId,
      {kind: 'blink_set_armed', networkId: network.externalId, armed},
      {system: network, state: armed ? 'armed' : 'disarmed'},
    );
  }

  async pending(userId: string): Promise<PendingCommand[]> {
    const rows = await this.db
      .select()
      .from(commands)
      .where(and(eq(commands.userId, userId), inArray(commands.status, ['pending', 'sent'])))
      .orderBy(asc(commands.createdAt));
    return rows.map(c => ({id: c.id, kind: c.kind, systemId: c.systemId, target: c.target, createdAt: c.createdAt.toISOString()}));
  }

  async get(userId: string, id: string) {
    const [c] = await this.db
      .select({id: commands.id, kind: commands.kind, status: commands.status, error: commands.error, result: commands.result})
      .from(commands)
      .where(and(eq(commands.id, id), eq(commands.userId, userId)));
    return c;
  }

  async deliver(userId: string): Promise<BridgeSyncResult['commands']> {
    const rows = await this.db
      .update(commands)
      .set({status: 'sent', sentAt: new Date()})
      .where(and(eq(commands.userId, userId), eq(commands.status, 'pending')))
      .returning();
    rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return Promise.all(rows.map(async c => ({id: c.id, ...(JSON.parse(await decryptSecret(c.payloadEnc)) as CommandPayload)})));
  }

  async complete(userId: string, results: BridgeSyncInput['commandResults']) {
    for (const r of results) {
      await this.db
        .update(commands)
        .set({status: r.ok ? 'done' : 'failed', error: r.error ?? null, result: r.result ?? null, completedAt: new Date()})
        .where(and(eq(commands.id, r.id), eq(commands.userId, userId), inArray(commands.status, ['sent', 'pending'])));
    }
    await this.scrubSecrets();
  }

  private async scrubSecrets() {
    await this.db
      .update(commands)
      .set({payloadEnc: ''})
      .where(and(inArray(commands.kind, SECRET_KINDS), inArray(commands.status, ['done', 'failed']), ne(commands.payloadEnc, '')));
  }

  async expire(now = new Date()) {
    await this.db
      .update(commands)
      .set({status: 'failed', error: 'The bridge did not report a result', completedAt: now})
      .where(and(eq(commands.status, 'sent'), lt(commands.sentAt, new Date(now.getTime() - SENT_TIMEOUT_MS))));
    await this.db
      .update(commands)
      .set({status: 'failed', error: 'The bridge is offline', completedAt: now})
      .where(and(eq(commands.status, 'pending'), lt(commands.createdAt, new Date(now.getTime() - PENDING_TIMEOUT_MS))));
    await this.scrubSecrets();
  }
}
