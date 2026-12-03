import {BridgeService} from './bridge.service';
import {bearerToken} from '../common/bearer.util';
import {type CanActivate, type ExecutionContext, Injectable, UnauthorizedException} from '@nestjs/common';

@Injectable()
export class BridgeGuard implements CanActivate {
  constructor(private bridges: BridgeService) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = bearerToken(req.headers.authorization);
    if (!token) throw new UnauthorizedException('Missing bridge token');
    req.bridge = await this.bridges.byToken(token);
    if (!req.bridge) throw new UnauthorizedException('Unknown bridge');
    return true;
  }
}
