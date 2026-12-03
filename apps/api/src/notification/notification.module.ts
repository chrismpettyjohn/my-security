import {Module} from '@nestjs/common';
import {DiscordModule} from '../discord/discord.module';
import {NotificationService} from './notification.service';
import {NotificationController} from './notification.controller';
import {DiscordDmNotificationProvider} from './discord-dm.provider';
import {NOTIFICATION_PROVIDERS, type NotificationProvider} from './notification.provider';

@Module({
  imports: [DiscordModule],
  controllers: [NotificationController],
  providers: [
    DiscordDmNotificationProvider,
    {
      provide: NOTIFICATION_PROVIDERS,
      useFactory: (...providers: NotificationProvider[]): NotificationProvider[] => providers,
      inject: [DiscordDmNotificationProvider],
    },
    NotificationService,
  ],
  exports: [NotificationService],
})
export class NotificationModule {}
