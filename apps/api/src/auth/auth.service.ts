import {eq} from 'drizzle-orm';
import {users} from '../db/schema';
import {JWT_SECRET} from '../config';
import {SignJWT, jwtVerify} from 'jose';
import {DB, type Db} from '../db/db.module';
import {avatarUrl} from '../discord/discord.api';
import {WELCOME} from '../notification/notification.messages';
import {NotificationService} from '../notification/notification.service';
import {errorMessage, type AuthResponse, type User} from '@security/shared';
import {DiscordOAuthService, type DiscordGrant} from '../discord/discord-oauth.service';
import {BadGatewayException, ConflictException, ForbiddenException, Inject, Injectable, Logger, UnauthorizedException} from '@nestjs/common';

const secret = new TextEncoder().encode(JWT_SECRET);
const userCols = {
  id: users.id,
  discordId: users.discordId,
  username: users.username,
  email: users.email,
  displayName: users.displayName,
  avatar: users.avatar,
  discordAppInstalled: users.discordAppInstalled,
};
type UserRow = Pick<typeof users.$inferSelect, keyof typeof userCols>;
type Profile = Omit<UserRow, 'id'> & {discordId: string; email: string};

const EMAIL_TAKEN = 'That email is already linked to a different Discord account.';
const isUniqueViolation = (e: unknown) => (e as {code?: string})?.code === '23505';

const toUser = (u: UserRow): User => ({
  id: u.id,
  username: u.username,
  email: u.email,
  displayName: u.displayName,
  avatarUrl: avatarUrl(u.discordId, u.avatar),
  discordAppInstalled: u.discordAppInstalled,
});

function toProfile({profile: d, appInstalled}: DiscordGrant): Profile {
  if (!d.email || !d.verified) throw new ForbiddenException('Your Discord account needs a verified email address to sign in.');
  return {
    discordId: d.id,
    username: d.username,
    email: d.email.toLowerCase(),
    displayName: d.global_name || d.username,
    avatar: d.avatar,
    discordAppInstalled: appInstalled,
  };
}

@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);

  constructor(
    @Inject(DB) private db: Db,
    private discord: DiscordOAuthService,
    private notifications: NotificationService,
  ) {}

  async discordLogin(code: string): Promise<AuthResponse> {
    const profile = toProfile(await this.redeem(code));
    const {user, newlyInstalled} = await this.upsert(profile).catch((e: unknown) => {
      throw isUniqueViolation(e) ? new ConflictException(EMAIL_TAKEN) : e;
    });
    if (newlyInstalled) void this.notifications.notify(user.id, WELCOME);
    return {token: await this.issue(user.id), user: toUser(user)};
  }

  async me(userId: string): Promise<User> {
    const [u] = await this.db.select(userCols).from(users).where(eq(users.id, userId));
    if (!u) throw new UnauthorizedException();
    return toUser(u);
  }

  async verify(token: string): Promise<string> {
    const {payload} = await jwtVerify(token, secret);
    return payload.sub!;
  }

  private async redeem(code: string): Promise<DiscordGrant> {
    try {
      return await this.discord.redeem(code);
    } catch (e) {
      this.log.warn(`Discord sign-in failed: ${errorMessage(e)}`);
      throw new BadGatewayException('Discord sign-in failed. Please try again.');
    }
  }

  private upsert(profile: Profile) {
    return this.db.transaction(async tx => {
      const cols = {id: users.id, discordId: users.discordId, discordAppInstalled: users.discordAppInstalled};
      const [byDiscord] = await tx.select(cols).from(users).where(eq(users.discordId, profile.discordId));
      const [byEmail] = byDiscord ? [] : await tx.select(cols).from(users).where(eq(users.email, profile.email));
      if (byEmail?.discordId) throw new ConflictException(EMAIL_TAKEN);
      const existing = byDiscord ?? byEmail;
      if (existing) {
        const [user] = await tx.update(users).set(profile).where(eq(users.id, existing.id)).returning(userCols);
        return {user: user!, newlyInstalled: profile.discordAppInstalled && !existing.discordAppInstalled};
      }
      const [user] = await tx.insert(users).values(profile).returning(userCols);
      return {user: user!, newlyInstalled: profile.discordAppInstalled};
    });
  }

  private issue(userId: string): Promise<string> {
    return new SignJWT({}).setProtectedHeader({alg: 'HS256'}).setSubject(userId).setIssuedAt().setExpirationTime('30d').sign(secret);
  }
}
