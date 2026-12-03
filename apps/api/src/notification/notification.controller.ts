import {UserId} from '../auth/auth.decorator';
import {NotificationService} from './notification.service';
import {DiscordDmNotificationProvider} from './discord-dm.provider';
import {Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post} from '@nestjs/common';
import type {AppNotification, DiscordNotificationSettings, NotificationInbox, UnreadCount} from '@security/shared';

const TEST_NOTIFICATION: AppNotification = {title: 'MySecurity', body: 'Notifications are working.', url: '/notifications'};

@Controller('notifications')
export class NotificationController {
  constructor(
    private notifications: NotificationService,
    private discord: DiscordDmNotificationProvider,
  ) {}

  @Get()
  inbox(@UserId() u: string): Promise<NotificationInbox> {
    return this.notifications.inbox(u);
  }

  @Get('unread')
  unread(@UserId() u: string): Promise<UnreadCount> {
    return this.notifications.unreadCount(u);
  }

  @Post('read')
  @HttpCode(204)
  markAllRead(@UserId() u: string): Promise<void> {
    return this.notifications.markAllRead(u);
  }

  @Post(':id/read')
  @HttpCode(204)
  markRead(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.notifications.markRead(u, id);
  }

  @Post('test')
  @HttpCode(204)
  async test(@UserId() u: string): Promise<void> {
    await this.notifications.notify(u, TEST_NOTIFICATION);
  }

  @Get('discord')
  discordSettings(@UserId() u: string): Promise<DiscordNotificationSettings> {
    return this.discord.settings(u);
  }

  @Post('discord')
  enableDiscord(@UserId() u: string): Promise<DiscordNotificationSettings> {
    return this.discord.enable(u);
  }

  @Delete('discord')
  disableDiscord(@UserId() u: string): Promise<DiscordNotificationSettings> {
    return this.discord.disable(u);
  }
}
