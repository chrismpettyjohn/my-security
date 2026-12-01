import type {Response} from 'express';
import {bearerToken} from '../auth/bearer';
import {ZodPipe} from '../common/zod.pipe';
import {SyncService} from './sync.service';
import {agentSource} from '@security/bridge';
import {BridgeSyncInput} from '@security/shared';
import {Public, UserId} from '../auth/auth.guard';
import {BridgeService, toBridge} from './bridge.service';
import {Body, Controller, Delete, Get, Headers, HttpCode, Post, Res, UnauthorizedException} from '@nestjs/common';

@Controller()
export class BridgeController {
  constructor(
    private bridge: BridgeService,
    private syncer: SyncService,
  ) {}

  @Get('bridge')
  async get(@UserId() u: string) {
    const b = await this.bridge.get(u);
    return b ? toBridge(b) : null;
  }

  @Post('bridge')
  create(@UserId() u: string) {
    return this.bridge.create(u);
  }

  @Delete('bridge')
  async remove(@UserId() u: string) {
    await this.bridge.remove(u);
    return {ok: true};
  }

  @Post('bridge/sync')
  @Public()
  @HttpCode(200)
  async sync(@Headers('authorization') authorization: string | undefined, @Body(new ZodPipe(BridgeSyncInput)) body: BridgeSyncInput) {
    const token = bearerToken(authorization);
    if (!token) throw new UnauthorizedException('Missing bridge token');
    const b = await this.bridge.authenticate(token, body);
    if (!b) throw new UnauthorizedException('Unknown bridge');
    return this.syncer.process(b.userId, body);
  }

  @Get('bridge/agent.js')
  @Public()
  async agent(@Res() res: Response) {
    res
      .type('text/javascript')
      .set('cache-control', 'no-store')
      .send(await agentSource());
  }
}
