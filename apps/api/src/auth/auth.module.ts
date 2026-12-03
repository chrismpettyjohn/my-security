import {Module} from '@nestjs/common';
import {APP_GUARD} from '@nestjs/core';
import {AuthGuard} from './auth.guard';
import {AuthService} from './auth.service';
import {AuthController} from './auth.controller';
import {DiscordModule} from '../discord/discord.module';
import {NotificationModule} from '../notification/notification.module';

@Module({
  imports: [DiscordModule, NotificationModule],
  controllers: [AuthController],
  providers: [AuthService, {provide: APP_GUARD, useClass: AuthGuard}],
})
export class AuthModule {}
