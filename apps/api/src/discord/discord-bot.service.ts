import {DISCORD_BOT_SECRET} from '../config';
import {Injectable, Logger, type OnModuleInit} from '@nestjs/common';
import {DiscordError, DiscordErrorCode, discordRequest} from './discord.api';

export interface DiscordMessageRef {
  channelId: string;
  messageId: string;
}

@Injectable()
export class DiscordBotService implements OnModuleInit {
  private readonly log = new Logger(DiscordBotService.name);
  readonly enabled = !!DISCORD_BOT_SECRET;

  onModuleInit() {
    if (!this.enabled) this.log.warn('DISCORD_BOT_SECRET is not set; Discord DMs are disabled');
  }

  async sendDm(discordUserId: string, message: object): Promise<DiscordMessageRef> {
    const channel = await this.request<{id: string}>('POST', '/users/@me/channels', {recipient_id: discordUserId});
    const sent = await this.request<{id: string}>('POST', `/channels/${channel.id}/messages`, message);
    return {channelId: channel.id, messageId: sent.id};
  }

  async deleteMessage({channelId, messageId}: DiscordMessageRef): Promise<void> {
    try {
      await this.request('DELETE', `/channels/${channelId}/messages/${messageId}`);
    } catch (e) {
      if (!(e instanceof DiscordError) || !e.is(DiscordErrorCode.UnknownMessage, DiscordErrorCode.UnknownChannel)) throw e;
    }
  }

  private request<T>(method: 'POST' | 'DELETE', path: string, body?: object): Promise<T> {
    if (!DISCORD_BOT_SECRET) throw new Error('Discord bot is not configured');
    return discordRequest(path, {
      method,
      headers: {Authorization: `Bot ${DISCORD_BOT_SECRET}`, ...(body && {'Content-Type': 'application/json'})},
      body: body && JSON.stringify(body),
    });
  }
}
