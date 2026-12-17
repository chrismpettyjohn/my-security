import {env} from '../config';
import {DB, type Db} from '../db/db.module';
import {createHash, randomBytes} from 'node:crypto';
import {and, asc, eq, gt, isNull} from 'drizzle-orm';
import {familyInvites, familyMembers, users} from '../db/schema';
import {errorMessage, NotificationService, RealtimeService, type AppNotification} from '@ex-operato/api-kit';
import {BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException} from '@nestjs/common';
import {
  HOME_ROLE_RANK,
  type CreatedInvite,
  type FamilyRole,
  type FamilyView,
  type HomeRole,
  type HomeSummary,
  type JoinedHome,
} from '@security/shared';

const INVITE_TTL_MS = 60 * 60_000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const homeName = (u: {displayName: string; homeName: string | null}) => u.homeName ?? `${u.displayName}'s home`;

@Injectable()
export class FamilyService {
  private readonly log = new Logger('Family');

  constructor(
    @Inject(DB) private db: Db,
    private realtime: RealtimeService,
    private notifications: NotificationService,
  ) {}

  async roleIn(ownerId: string, userId: string): Promise<HomeRole | null> {
    if (ownerId === userId) return 'owner';
    const [m] = await this.db
      .select({role: familyMembers.role})
      .from(familyMembers)
      .where(and(eq(familyMembers.ownerId, ownerId), eq(familyMembers.userId, userId)));
    return m?.role ?? null;
  }

  async homes(userId: string): Promise<HomeSummary[]> {
    const [[me], shared] = await Promise.all([
      this.db.select({displayName: users.displayName, homeName: users.homeName}).from(users).where(eq(users.id, userId)),
      this.db
        .select({ownerId: familyMembers.ownerId, role: familyMembers.role, displayName: users.displayName, homeName: users.homeName})
        .from(familyMembers)
        .innerJoin(users, eq(users.id, familyMembers.ownerId))
        .where(eq(familyMembers.userId, userId))
        .orderBy(asc(users.displayName)),
    ]);
    if (!me) throw new NotFoundException();
    return [
      {ownerId: userId, name: homeName(me), role: 'owner'},
      ...shared.map(h => ({ownerId: h.ownerId, name: homeName(h), role: h.role})),
    ];
  }

  async audience(ownerId: string): Promise<string[]> {
    const rows = await this.db.select({userId: familyMembers.userId}).from(familyMembers).where(eq(familyMembers.ownerId, ownerId));
    return [ownerId, ...rows.map(r => r.userId)];
  }

  async notifyHome(ownerId: string, alert: AppNotification | ((home: string) => AppNotification | null)) {
    try {
      const [ids, [owner], memberElsewhere] = await Promise.all([
        this.audience(ownerId),
        this.db.select({displayName: users.displayName, homeName: users.homeName}).from(users).where(eq(users.id, ownerId)),
        this.db.select({userId: familyMembers.userId}).from(familyMembers).where(eq(familyMembers.userId, ownerId)).limit(1),
      ]);
      const homeNamed = typeof alert === 'function';
      const n = homeNamed ? alert(owner ? homeName(owner) : 'Your home') : alert;
      if (!n) return;
      const sep = n.url?.includes('?') ? '&' : '?';
      const url = n.url ? `${n.url}${sep}home=${ownerId}` : n.url;
      const named = owner && !homeNamed ? {...n, title: `${n.title} · ${homeName(owner)}`, url} : {...n, url};
      const results = await Promise.allSettled(
        ids.map(id => this.notifications.notify(id, id !== ownerId || memberElsewhere.length ? named : {...n, url})),
      );
      for (const r of results) if (r.status === 'rejected') this.log.warn(`alert to ${ownerId}'s home failed: ${errorMessage(r.reason)}`);
    } catch (e) {
      this.log.warn(`alert to ${ownerId}'s home failed: ${errorMessage(e)}`);
    }
  }

  async rename(ownerId: string, name: string) {
    await this.db.update(users).set({homeName: name}).where(eq(users.id, ownerId));
    this.familyChanged(ownerId);
  }

  async view(ownerId: string, role: HomeRole): Promise<FamilyView> {
    const [[owner], members, invites] = await Promise.all([
      this.db.select().from(users).where(eq(users.id, ownerId)),
      this.db
        .select({m: familyMembers, u: users})
        .from(familyMembers)
        .innerJoin(users, eq(users.id, familyMembers.userId))
        .where(eq(familyMembers.ownerId, ownerId))
        .orderBy(asc(familyMembers.createdAt)),
      HOME_ROLE_RANK[role] >= HOME_ROLE_RANK.admin
        ? this.db
            .select()
            .from(familyInvites)
            .where(and(eq(familyInvites.ownerId, ownerId), isNull(familyInvites.usedAt), gt(familyInvites.expiresAt, new Date())))
            .orderBy(asc(familyInvites.createdAt))
        : [],
    ]);
    if (!owner) throw new NotFoundException();
    return {
      members: [
        {userId: owner.id, displayName: owner.displayName, role: 'owner'},
        ...members.map(({m, u}) => ({userId: u.id, displayName: u.displayName, role: m.role})),
      ],
      invites: invites.map(i => ({id: i.id, role: i.role, expiresAt: i.expiresAt.toISOString(), createdAt: i.createdAt.toISOString()})),
    };
  }

  async createInvite(ownerId: string, createdBy: string, role: FamilyRole): Promise<CreatedInvite> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
    const [row] = await this.db
      .insert(familyInvites)
      .values({ownerId, role, createdBy, tokenHash: hashToken(token), expiresAt})
      .returning({id: familyInvites.id});
    this.familyChanged(ownerId);
    return {id: row!.id, url: `${env.webUrl}/join/${token}`, expiresAt: expiresAt.toISOString()};
  }

  async revokeInvite(ownerId: string, id: string) {
    const gone = await this.db
      .delete(familyInvites)
      .where(and(eq(familyInvites.id, id), eq(familyInvites.ownerId, ownerId), isNull(familyInvites.usedAt)))
      .returning({id: familyInvites.id});
    if (!gone.length) throw new NotFoundException('Invite not found');
    this.familyChanged(ownerId);
  }

  async join(userId: string, token: string): Promise<JoinedHome> {
    const ownerId = await this.db.transaction(async tx => {
      const [invite] = await tx
        .select()
        .from(familyInvites)
        .where(eq(familyInvites.tokenHash, hashToken(token)))
        .for('update');
      if (!invite || invite.usedAt || invite.expiresAt <= new Date()) throw new BadRequestException('This invite has expired or was already used');
      if (invite.ownerId === userId) throw new BadRequestException('This invite is for your own home');
      await tx.update(familyInvites).set({usedAt: new Date(), usedBy: userId}).where(eq(familyInvites.id, invite.id));
      const [existing] = await tx
        .select({role: familyMembers.role})
        .from(familyMembers)
        .where(and(eq(familyMembers.ownerId, invite.ownerId), eq(familyMembers.userId, userId)));
      if (!existing) await tx.insert(familyMembers).values({ownerId: invite.ownerId, userId, role: invite.role});
      else if (HOME_ROLE_RANK[invite.role] > HOME_ROLE_RANK[existing.role])
        await tx
          .update(familyMembers)
          .set({role: invite.role})
          .where(and(eq(familyMembers.ownerId, invite.ownerId), eq(familyMembers.userId, userId)));
      return invite.ownerId;
    });
    this.membershipChanged(ownerId, userId);
    return {ownerId};
  }

  async setRole(ownerId: string, userId: string, role: FamilyRole) {
    if (userId === ownerId) throw new BadRequestException('The owner’s role can’t be changed');
    const done = await this.db
      .update(familyMembers)
      .set({role})
      .where(and(eq(familyMembers.ownerId, ownerId), eq(familyMembers.userId, userId)))
      .returning({userId: familyMembers.userId});
    if (!done.length) throw new NotFoundException('Member not found');
    if (role === 'member') await this.dropInvitesBy(ownerId, userId);
    this.membershipChanged(ownerId, userId);
  }

  async remove(ownerId: string, actorId: string, actorRole: HomeRole, userId: string) {
    if (userId === ownerId) throw new BadRequestException('The owner can’t be removed');
    if (userId !== actorId && HOME_ROLE_RANK[actorRole] < HOME_ROLE_RANK.admin) throw new ForbiddenException();
    const gone = await this.db
      .delete(familyMembers)
      .where(and(eq(familyMembers.ownerId, ownerId), eq(familyMembers.userId, userId)))
      .returning({userId: familyMembers.userId});
    if (!gone.length) throw new NotFoundException('Member not found');
    await this.dropInvitesBy(ownerId, userId);
    this.membershipChanged(ownerId, userId);
  }

  private async dropInvitesBy(ownerId: string, userId: string) {
    await this.db
      .delete(familyInvites)
      .where(and(eq(familyInvites.ownerId, ownerId), eq(familyInvites.createdBy, userId), isNull(familyInvites.usedAt)));
  }

  private familyChanged(ownerId: string) {
    void this.audience(ownerId)
      .then(ids => this.realtime.notify(ids, {type: 'family', home: ownerId}))
      .catch(e => this.log.warn(`realtime to ${ownerId}'s family failed: ${errorMessage(e)}`));
  }

  private membershipChanged(ownerId: string, userId: string) {
    this.realtime.notify(userId, {type: 'homes'});
    this.realtime.notify(userId, {type: 'status', home: ownerId});
    this.familyChanged(ownerId);
  }
}
