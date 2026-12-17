import {Reflector} from '@nestjs/core';
import {FamilyService} from './family.service';
import type {AuthenticatedRequest} from '@ex-operato/api-kit';
import {HOME_ROLE_RANK, type HomeRole} from '@security/shared';
import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';

const HOME_ROLE = 'home:role';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface HomeRequest extends AuthenticatedRequest {
  homeId?: string;
  homeRole?: HomeRole;
}

@Injectable()
export class HomeGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private family: FamilyService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const need = this.reflector.get<HomeRole>(HOME_ROLE, ctx.getHandler()) ?? 'member';
    const req = ctx.switchToHttp().getRequest<HomeRequest>();
    if (!req.userId) throw new UnauthorizedException();
    const q = req.query.home;
    const home = typeof q === 'string' && q ? q : req.userId;
    if (!UUID.test(home)) throw new NotFoundException('Home not found');
    const role = await this.family.roleIn(home, req.userId);
    if (!role) throw new NotFoundException('Home not found');
    if (HOME_ROLE_RANK[role] < HOME_ROLE_RANK[need]) throw new ForbiddenException('You don’t have permission to do that in this home');
    req.homeId = home;
    req.homeRole = role;
    return true;
  }
}

export const Home = (role: HomeRole = 'member') => applyDecorators(SetMetadata(HOME_ROLE, role), UseGuards(HomeGuard));

export const HomeId = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const {homeId} = ctx.switchToHttp().getRequest<HomeRequest>();
  if (!homeId) throw new UnauthorizedException();
  return homeId;
});

export const CurrentHomeRole = createParamDecorator((_: unknown, ctx: ExecutionContext): HomeRole => {
  const {homeRole} = ctx.switchToHttp().getRequest<HomeRequest>();
  if (!homeRole) throw new UnauthorizedException();
  return homeRole;
});
