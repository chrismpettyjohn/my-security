import {AuthService} from './auth.service';
import {Public, UserId} from './auth.decorator';
import {Controller, Get, Post} from '@nestjs/common';
import {ZodBody, ZodQuery} from '../common/zod.decorator';
import {DiscordOAuthService} from '../discord/discord-oauth.service';
import {DiscordAuthUrlInput, DiscordLoginInput, type AuthResponse, type DiscordAuthUrl, type User} from '@security/shared';

@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
    private discord: DiscordOAuthService,
  ) {}

  @Public()
  @Get('discord/url')
  discordUrl(@ZodQuery(DiscordAuthUrlInput) query: DiscordAuthUrlInput): DiscordAuthUrl {
    return {url: this.discord.authorizeUrl(query.state)};
  }

  @Public()
  @Post('discord')
  discordLogin(@ZodBody(DiscordLoginInput) body: DiscordLoginInput): Promise<AuthResponse> {
    return this.auth.discordLogin(body.code);
  }

  @Get('me')
  me(@UserId() userId: string): Promise<User> {
    return this.auth.me(userId);
  }
}
