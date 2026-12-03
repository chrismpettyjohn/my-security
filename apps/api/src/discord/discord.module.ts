import {Module} from '@nestjs/common';
import {DiscordBotService} from './discord-bot.service';
import {DiscordOAuthService} from './discord-oauth.service';

@Module({
  providers: [DiscordOAuthService, DiscordBotService],
  exports: [DiscordOAuthService, DiscordBotService],
})
export class DiscordModule {}
