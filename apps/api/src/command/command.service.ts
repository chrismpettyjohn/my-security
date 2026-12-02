import {commands} from '../db/schema';
import {DB, type Db} from '../db/db.module';
import {Inject, Injectable} from '@nestjs/common';
import {and, asc, eq, inArray, lt} from 'drizzle-orm';
import {decryptSecret, encryptSecret} from '../common/crypto';
import type {BridgeSyncInput, BridgeSyncResult, CommandPayload, PendingCommand} from '@security/shared';

const SENT_TIMEOUT_MS = 2 * 60_000;
const PENDING_TIMEOUT_MS = 10 * 60_000;

export const commandTarget = (externalId: string, state: string) => `${externalId}:${state}`;

@Injectable()
export class CommandService {
  constructor(@Inject(DB) private db: Db) {}

  async create(userId: string, payload: CommandPayload, target: string | null = null): Promise<string> {
    const [row] = await this.db
      .insert(commands)
      .values({userId, kind: payload.kind, target, payloadEnc: await encryptSecret(JSON.stringify(payload))})
      .returning({id: commands.id});
    return row!.id;
  }

  async pending(userId: string): Promise<PendingCommand[]> {
    const rows = await this.db
      .select()
      .from(commands)
      .where(and(eq(commands.userId, userId), inArray(commands.status, ['pending', 'sent'])))
      .orderBy(asc(commands.createdAt));
    return rows.map(c => ({id: c.id, kind: c.kind, target: c.target, createdAt: c.createdAt.toISOString()}));
  }

  async get(userId: string, id: string) {
    const [c] = await this.db
      .select({id: commands.id, kind: commands.kind, status: commands.status, error: commands.error})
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
        .set({status: r.ok ? 'done' : 'failed', error: r.error ?? null, completedAt: new Date()})
        .where(and(eq(commands.id, r.id), eq(commands.userId, userId), inArray(commands.status, ['sent', 'pending'])));
    }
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
  }
}
