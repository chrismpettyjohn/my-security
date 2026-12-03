import {eq} from 'drizzle-orm';
import {bridges} from '../db/schema';
import {createHash} from 'node:crypto';
import {DB, type Db} from '../db/db.module';
import {API_URL, BRIDGE_OFFLINE_CHECKS_DISABLED, BRIDGE_PATH} from '../config';
import {randomToken} from '../common/crypto.util';
import type {Bridge, CreatedBridge} from '@security/shared';
import {Inject, Injectable, NotFoundException} from '@nestjs/common';

export type BridgeRow = typeof bridges.$inferSelect;

const INSTALL_URL = 'https://raw.githubusercontent.com/chrismpettyjohn/my-security/main/packages/bridge/install';
const BRIDGE_ONLINE_MS = 2 * 60_000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const apiBase = () => API_URL.replace(/\/$/, '');

const installCommands = (args: string) =>
  BRIDGE_PATH
    ? {unix: `sh '${BRIDGE_PATH}/install/install.sh' ${args}`, windows: `& '${BRIDGE_PATH}/install/install.ps1' ${args}`}
    : {
        unix: `curl -fsSL ${INSTALL_URL}/install.sh | sh -s -- ${args}`,
        windows: `& ([scriptblock]::Create((irm ${INSTALL_URL}/install.ps1))) ${args}`,
      };

export const toBridge = (b: BridgeRow): Bridge => ({
  id: b.id,
  hostname: b.hostname,
  version: b.version,
  createdAt: b.createdAt.toISOString(),
  lastSeenAt: b.lastSeenAt?.toISOString() ?? null,
});

export const isOnline = (b: Pick<BridgeRow, 'lastSeenAt'>, now = Date.now()) =>
  BRIDGE_OFFLINE_CHECKS_DISABLED || (!!b.lastSeenAt && now - b.lastSeenAt.getTime() < BRIDGE_ONLINE_MS);

@Injectable()
export class BridgeService {
  constructor(@Inject(DB) private db: Db) {}

  async get(userId: string): Promise<BridgeRow | undefined> {
    const [b] = await this.db.select().from(bridges).where(eq(bridges.userId, userId));
    return b;
  }

  async create(userId: string): Promise<CreatedBridge> {
    const token = randomToken(32);
    const b = await this.db.transaction(async tx => {
      await tx.delete(bridges).where(eq(bridges.userId, userId));
      const [row] = await tx
        .insert(bridges)
        .values({userId, tokenHash: hashToken(token)})
        .returning();
      return row!;
    });
    return {bridge: toBridge(b), install: installCommands(`'${apiBase()}' '${token}'`)};
  }

  async remove(userId: string) {
    const gone = await this.db.delete(bridges).where(eq(bridges.userId, userId)).returning({id: bridges.id});
    if (!gone.length) throw new NotFoundException('No bridge installed');
  }

  async byToken(token: string): Promise<BridgeRow | undefined> {
    const [b] = await this.db
      .select()
      .from(bridges)
      .where(eq(bridges.tokenHash, hashToken(token)));
    return b;
  }

  async checkIn(id: string, seen: {hostname?: string; version?: number}) {
    await this.db
      .update(bridges)
      .set({lastSeenAt: new Date(), hostname: seen.hostname ?? null, version: seen.version ?? null})
      .where(eq(bridges.id, id));
  }
}
