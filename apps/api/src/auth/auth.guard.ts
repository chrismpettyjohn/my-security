import {Reflector} from '@nestjs/core';
import {IS_PUBLIC} from './auth.decorator';
import {AuthService} from './auth.service';
import {bearerToken} from '../common/bearer.util';
import {type CanActivate, type ExecutionContext, Injectable, UnauthorizedException} from '@nestjs/common';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const token = bearerToken(req.headers.authorization);
    if (!token) throw new UnauthorizedException();
    try {
      req.userId = await this.auth.verify(token);
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
