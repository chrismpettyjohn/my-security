import {randomUUID} from 'node:crypto';
import {DB, type Db} from '../db/db.module';
import {and, eq, ne, sql} from 'drizzle-orm';
import {LiveService} from '../command/live.service';
import {CommandService} from '../command/command.service';
import {authorizeUrl, codeVerifier} from './simplisafe-oauth.util';
import {encryptSecret, decryptSecret} from '../common/crypto.util';
import {BadRequestException, Inject, Injectable, NotFoundException} from '@nestjs/common';
import {blinkAccounts, blinkCameras, simplisafeAccounts, systems, users} from '../db/schema';
import type {AccountStatus, ProviderLoginInput, Settings, SettingsInput, SystemPatchInput} from '@security/shared';

type SimplisafeRow = typeof simplisafeAccounts.$inferSelect;
type BlinkRow = typeof blinkAccounts.$inferSelect;

const UNLINKED: AccountStatus = {status: 'unlinked', lastPollAt: null, lastError: null};

const view = (row: SimplisafeRow | BlinkRow | undefined): AccountStatus =>
  row ? {status: row.status, lastPollAt: row.lastPollAt?.toISOString() ?? null, lastError: row.lastError} : UNLINKED;

@Injectable()
export class AccountService {
  constructor(
    @Inject(DB) private db: Db,
    private commands: CommandService,
    private live: LiveService,
  ) {}

  async simplisafe(userId: string): Promise<AccountStatus> {
    const [row] = await this.db.select().from(simplisafeAccounts).where(eq(simplisafeAccounts.userId, userId));
    return view(row);
  }

  async blink(userId: string): Promise<AccountStatus> {
    const [row] = await this.db.select().from(blinkAccounts).where(eq(blinkAccounts.userId, userId));
    return view(row);
  }

  async loginBlink(userId: string, input: ProviderLoginInput) {
    const set = {
      status: 'awaiting_code' as const,
      accessTokenEnc: null,
      refreshTokenEnc: null,
      accessExpiresAt: null,
      lastError: null,
      errorSince: null,
      updatedAt: new Date(),
    };
    await this.db
      .insert(blinkAccounts)
      .values({userId, hardwareId: randomUUID().toUpperCase(), ...set})
      .onConflictDoUpdate({target: blinkAccounts.userId, set: {...set, credVersion: sql`${blinkAccounts.credVersion} + 1`}});
    return {commandId: await this.commands.create(userId, {kind: 'blink_login', email: input.email, password: input.password})};
  }

  async blinkTwoFactor(userId: string, code: string) {
    const [row] = await this.db.select().from(blinkAccounts).where(eq(blinkAccounts.userId, userId));
    if (row?.status !== 'awaiting_code') throw new BadRequestException('Sign in to Blink first');
    return {commandId: await this.commands.create(userId, {kind: 'blink_2fa', code})};
  }

  async unlinkBlink(userId: string) {
    await this.db
      .update(blinkAccounts)
      .set({
        status: 'unlinked',
        accessTokenEnc: null,
        refreshTokenEnc: null,
        accessExpiresAt: null,
        lastError: null,
        errorSince: null,
        credVersion: sql`${blinkAccounts.credVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(blinkAccounts.userId, userId));
    await this.db.delete(blinkCameras).where(eq(blinkCameras.userId, userId));
    this.live.bridgeChanged(userId);
  }

  async loginSimplisafe(userId: string, input: ProviderLoginInput) {
    await this.resetSimplisafe(userId, null);
    return {commandId: await this.commands.create(userId, {kind: 'simplisafe_login', email: input.email, password: input.password})};
  }

  async simplisafeTwoFactor(userId: string, code: string) {
    const [row] = await this.db.select().from(simplisafeAccounts).where(eq(simplisafeAccounts.userId, userId));
    if (row?.status !== 'awaiting_code') throw new BadRequestException('Sign in to SimpliSafe first');
    return {commandId: await this.commands.create(userId, {kind: 'simplisafe_2fa', code})};
  }

  async startSimplisafe(userId: string): Promise<{url: string}> {
    const verifier = codeVerifier();
    await this.resetSimplisafe(userId, await encryptSecret(verifier));
    return {url: authorizeUrl(verifier)};
  }

  private async resetSimplisafe(userId: string, pkceVerifierEnc: string | null) {
    const set = {
      status: 'awaiting_code' as const,
      pkceVerifierEnc,
      accessTokenEnc: null,
      refreshTokenEnc: null,
      accessExpiresAt: null,
      ssUserId: null,
      lastError: null,
      errorSince: null,
      updatedAt: new Date(),
    };
    await this.db
      .insert(simplisafeAccounts)
      .values({userId, ...set})
      .onConflictDoUpdate({target: simplisafeAccounts.userId, set: {...set, credVersion: sql`${simplisafeAccounts.credVersion} + 1`}});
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
        errorSince: null,
        credVersion: sql`${simplisafeAccounts.credVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(simplisafeAccounts.userId, userId));
    this.live.bridgeChanged(userId);
  }

  async settings(userId: string): Promise<Settings> {
    const [u] = await this.db.select({syncEnabled: users.syncEnabled, pollSeconds: users.pollSeconds}).from(users).where(eq(users.id, userId));
    if (!u) throw new NotFoundException();
    return u;
  }

  async updateSettings(userId: string, input: SettingsInput): Promise<Settings> {
    if (Object.keys(input).length) {
      await this.db.update(users).set(input).where(eq(users.id, userId));
      this.live.bridgeChanged(userId);
    }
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
    this.live.bridgeChanged(userId);
    return {ok: true};
  }
}
