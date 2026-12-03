import {eq} from 'drizzle-orm';
import {WEB_URL} from '../config';
import {users} from '../db/schema';
import {DB, type Db} from '../db/db.module';
import type {NotificationProvider} from './notification.provider';
import {DiscordError, DiscordErrorCode} from '../discord/discord.api';
import {BadRequestException, Inject, Injectable} from '@nestjs/common';
import type {DiscordNotificationSettings, UserNotification} from '@security/shared';
import {DiscordBotService, type DiscordMessageRef} from '../discord/discord-bot.service';

const BRAND_COLOR = 0x28b446;
const REF_SEPARATOR = '/';

const cols = {
  discordId: users.discordId,
  discordAppInstalled: users.discordAppInstalled,
  discordDmEnabled: users.discordDmEnabled,
  discordDmBlocked: users.discordDmBlocked,
};
type Recipient = Pick<typeof users.$inferSelect, keyof typeof cols>;
type DmState = Partial<Pick<typeof users.$inferInsert, 'discordAppInstalled' | 'discordDmEnabled' | 'discordDmBlocked'>>;

const toMessage = (n: UserNotification) => ({
  embeds: [{title: n.title, description: n.body, color: BRAND_COLOR, url: new URL(n.url ?? '/notifications', WEB_URL).href}],
  allowed_mentions: {parse: []},
});

const encodeRef = (r: DiscordMessageRef) => [r.channelId, r.messageId].join(REF_SEPARATOR);

function decodeRef(ref: string): DiscordMessageRef {
  const [channelId, messageId] = ref.split(REF_SEPARATOR);
  return {channelId: channelId!, messageId: messageId!};
}

@Injectable()
export class DiscordDmNotificationProvider implements NotificationProvider {
  readonly name = 'discord';

  constructor(
    @Inject(DB) private db: Db,
    private bot: DiscordBotService,
  ) {}

  async settings(userId: string): Promise<DiscordNotificationSettings> {
    return this.toSettings(await this.recipient(userId));
  }

  async enable(userId: string): Promise<DiscordNotificationSettings> {
    if (!this.bot.enabled) throw new BadRequestException('Discord DMs are not set up on this server.');
    return this.toSettings(await this.update(userId, {discordDmEnabled: true}));
  }

  async disable(userId: string): Promise<DiscordNotificationSettings> {
    return this.toSettings(await this.update(userId, {discordDmEnabled: false, discordDmBlocked: false}));
  }

  async send(userId: string, notification: UserNotification): Promise<string | undefined> {
    if (!this.bot.enabled) return undefined;
    const r = await this.recipient(userId);
    if (!r?.discordId || !r.discordDmEnabled || !r.discordAppInstalled) return undefined;
    try {
      const sent = await this.bot.sendDm(r.discordId, toMessage(notification));
      if (r.discordDmBlocked) await this.update(userId, {discordDmBlocked: false});
      return encodeRef(sent);
    } catch (e) {
      if (!(e instanceof DiscordError) || !e.is(DiscordErrorCode.CannotSendToUser, DiscordErrorCode.NoMutualGuilds)) throw e;
      const uninstalled = e.is(DiscordErrorCode.NoMutualGuilds);
      await this.update(userId, {discordDmBlocked: true, ...(uninstalled && {discordAppInstalled: false})});
      return undefined;
    }
  }

  async retract(ref: string): Promise<void> {
    if (this.bot.enabled) await this.bot.deleteMessage(decodeRef(ref));
  }

  private async recipient(userId: string): Promise<Recipient | undefined> {
    const [r] = await this.db.select(cols).from(users).where(eq(users.id, userId));
    return r;
  }

  private async update(userId: string, state: DmState): Promise<Recipient | undefined> {
    const [r] = await this.db.update(users).set(state).where(eq(users.id, userId)).returning(cols);
    return r;
  }

  private toSettings(r: Recipient | undefined): DiscordNotificationSettings {
    return {
      available: this.bot.enabled,
      enabled: !!r?.discordDmEnabled,
      needsSignIn: !r?.discordAppInstalled,
      blocked: !!r?.discordDmBlocked,
    };
  }
}
