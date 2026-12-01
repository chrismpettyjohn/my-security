import {randomUUID} from 'node:crypto';
import {DB, type Db} from '../db/db.module';
import {and, eq, ne, sql} from 'drizzle-orm';
import {CommandService} from '../command/command.service';
import {authorizeUrl, codeVerifier} from './simplisafe-auth';
import {encryptSecret, decryptSecret} from '../common/crypto';
import {blinkAccounts, simplisafeAccounts, systems, users} from '../db/schema';
import {BadRequestException, Inject, Injectable, NotFoundException} from '@nestjs/common';
import type {AccountStatus, BlinkLinkInput, Settings, SettingsInput, SystemPatchInput} from '@security/shared';

type SimplisafeRow = typeof simplisafeAccounts.$inferSelect;
type BlinkRow = typeof blinkAccounts.$inferSelect;

const UNLINKED: AccountStatus = {status: 'unlinked', email: null, lastPollAt: null, lastError: null};

const view = (row: SimplisafeRow | BlinkRow | undefined, email: string | null): AccountStatus =>
  row ? {status: row.status, email, lastPollAt: row.lastPollAt?.toISOString() ?? null, lastError: row.lastError} : UNLINKED;

@Injectable()
export class AccountService {
  constructor(
    @Inject(DB) private db: Db,
    private commands: CommandService,
  ) {}

  async simplisafe(userId: string): Promise<AccountStatus> {
    const [row] = await this.db.select().from(simplisafeAccounts).where(eq(simplisafeAccounts.userId, userId));
    return view(row, null);
  }

  async blink(userId: string): Promise<AccountStatus> {
    const [row] = await this.db.select().from(blinkAccounts).where(eq(blinkAccounts.userId, userId));
    return view(row, row?.status === 'unlinked' ? null : (row?.email ?? null));
  }

  async linkBlink(userId: string, input: BlinkLinkInput): Promise<AccountStatus> {
    const set = {
      status: 'linking' as const,
      email: input.email.trim(),
      passwordEnc: await encryptSecret(input.password),
      sessionEnc: null,
      lastError: null,
      updatedAt: new Date(),
    };
    await this.db
      .insert(blinkAccounts)
      .values({userId, uniqueId: randomUUID(), ...set})
      .onConflictDoUpdate({target: blinkAccounts.userId, set: {...set, credVersion: sql`${blinkAccounts.credVersion} + 1`}});
    return this.blink(userId);
  }

  async blinkPin(userId: string, pin: string) {
    const [row] = await this.db.select().from(blinkAccounts).where(eq(blinkAccounts.userId, userId));
    if (!row || row.status === 'unlinked') throw new BadRequestException('Link Blink first');
    if (row.status === 'ok') throw new BadRequestException('Blink is already verified');
    return {commandId: await this.commands.create(userId, {kind: 'blink_pin', pin})};
  }

  async unlinkBlink(userId: string) {
    await this.db
      .update(blinkAccounts)
      .set({
        status: 'unlinked',
        passwordEnc: null,
        sessionEnc: null,
        lastError: null,
        credVersion: sql`${blinkAccounts.credVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(blinkAccounts.userId, userId));
  }

  async startSimplisafe(userId: string): Promise<{url: string}> {
    const verifier = codeVerifier();
    const set = {
      status: 'awaiting_code' as const,
      pkceVerifierEnc: await encryptSecret(verifier),
      accessTokenEnc: null,
      refreshTokenEnc: null,
      accessExpiresAt: null,
      ssUserId: null,
      lastError: null,
      updatedAt: new Date(),
    };
    await this.db
      .insert(simplisafeAccounts)
      .values({userId, ...set})
      .onConflictDoUpdate({target: simplisafeAccounts.userId, set: {...set, credVersion: sql`${simplisafeAccounts.credVersion} + 1`}});
    return {url: authorizeUrl(verifier)};
  }

  async simplisafeCode(userId: string, code: string) {
    const [row] = await this.db.select().from(simplisafeAccounts).where(eq(simplisafeAccounts.userId, userId));
    if (!row?.pkceVerifierEnc) throw new BadRequestException('Start connecting SimpliSafe first');
    const verifier = await decryptSecret(row.pkceVerifierEnc);
    return {commandId: await this.commands.create(userId, {kind: 'simplisafe_code', code, verifier})};
  }

  async unlinkSimplisafe(userId: string) {
    await this.db
      .update(simplisafeAccounts)
      .set({
        status: 'unlinked',
        accessTokenEnc: null,
        refreshTokenEnc: null,
        accessExpiresAt: null,
        pkceVerifierEnc: null,
        lastError: null,
        credVersion: sql`${simplisafeAccounts.credVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(simplisafeAccounts.userId, userId));
  }

  async settings(userId: string): Promise<Settings> {
    const [u] = await this.db.select({syncEnabled: users.syncEnabled, pollSeconds: users.pollSeconds}).from(users).where(eq(users.id, userId));
    if (!u) throw new NotFoundException();
    return u;
  }

  async updateSettings(userId: string, input: SettingsInput): Promise<Settings> {
    if (Object.keys(input).length) await this.db.update(users).set(input).where(eq(users.id, userId));
    return this.settings(userId);
  }

  async patchSystem(userId: string, id: string, input: SystemPatchInput) {
    await this.db.transaction(async tx => {
      const [s] = await tx
        .select()
        .from(systems)
        .where(and(eq(systems.id, id), eq(systems.userId, userId)));
      if (!s) throw new NotFoundException('System not found');
      if (s.kind === 'simplisafe' && input.synced) {
        await tx
          .update(systems)
          .set({synced: false})
          .where(and(eq(systems.userId, userId), eq(systems.kind, 'simplisafe'), ne(systems.id, id)));
      }
      await tx.update(systems).set({synced: input.synced}).where(eq(systems.id, id));
    });
    return {ok: true};
  }
}
