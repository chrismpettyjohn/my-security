import {FamilyService} from './family.service';
import {CurrentHomeRole, Home, HomeId} from './home.guard';
import {Public, UserId, ZodBody} from '@ex-operato/api-kit';
import {BadRequestException, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post} from '@nestjs/common';
import {
  HomeNameInput,
  InviteInput,
  InviteToken,
  JoinInput,
  MemberPatchInput,
  type FamilyView,
  type HomeRole,
  type HomeSummary,
  type InvitePreview,
} from '@security/shared';

@Controller()
export class FamilyController {
  constructor(private family: FamilyService) {}

  @Get('homes')
  homes(@UserId() u: string): Promise<HomeSummary[]> {
    return this.family.homes(u);
  }

  @Patch('home/name')
  async rename(@UserId() u: string, @ZodBody(HomeNameInput) body: HomeNameInput) {
    await this.family.rename(u, body.name);
    return {ok: true};
  }

  @Home('member')
  @Get('family')
  view(@HomeId() home: string, @CurrentHomeRole() role: HomeRole): Promise<FamilyView> {
    return this.family.view(home, role);
  }

  @Home('admin')
  @Post('family/invites')
  invite(@HomeId() home: string, @UserId() u: string, @ZodBody(InviteInput) body: InviteInput) {
    return this.family.createInvite(home, u, body.email, body.role);
  }

  @Home('admin')
  @Delete('family/invites/:id')
  async revoke(@HomeId() home: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.family.revokeInvite(home, id);
    return {ok: true};
  }

  @Public()
  @Get('family/invites/preview/:token')
  preview(@Param('token') token: string): Promise<InvitePreview> {
    const parsed = InviteToken.safeParse(token);
    if (!parsed.success) throw new BadRequestException('That invite link is not valid');
    return this.family.preview(parsed.data);
  }

  @Post('family/join')
  join(@UserId() u: string, @ZodBody(JoinInput) body: JoinInput) {
    return this.family.join(u, body.token);
  }

  @Home('admin')
  @Patch('family/members/:userId')
  async setRole(@HomeId() home: string, @Param('userId', ParseUUIDPipe) userId: string, @ZodBody(MemberPatchInput) body: MemberPatchInput) {
    await this.family.setRole(home, userId, body.role);
    return {ok: true};
  }

  @Home('member')
  @Delete('family/members/:userId')
  async remove(@HomeId() home: string, @UserId() u: string, @CurrentHomeRole() role: HomeRole, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.family.remove(home, u, role, userId);
    return {ok: true};
  }
}
