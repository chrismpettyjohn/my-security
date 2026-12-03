import type {Response} from 'express';
import {SyncService} from './sync.service';
import {agentSource, agentVersion} from '@security/bridge';
import {ZodBody} from '../common/zod.decorator';
import {BridgeSyncInput} from '@security/shared';
import {Public, UserId} from '../auth/auth.decorator';
import {BridgeAuth, CurrentBridge} from './bridge.decorator';
import {BridgeService, toBridge, type BridgeRow} from './bridge.service';
import {Controller, Delete, Get, HttpCode, Post, Res} from '@nestjs/common';

@Controller('bridge')
export class BridgeController {
  constructor(
    private bridges: BridgeService,
    private syncer: SyncService,
  ) {}

  @Get()
  async get(@UserId() u: string) {
    const b = await this.bridges.get(u);
    return b ? toBridge(b) : null;
  }

  @Post()
  create(@UserId() u: string) {
    return this.bridges.create(u);
  }

  @Delete()
  async remove(@UserId() u: string) {
    await this.bridges.remove(u);
    return {ok: true};
  }

  @BridgeAuth()
  @Post('sync')
  @HttpCode(200)
  async sync(
    @CurrentBridge() bridge: BridgeRow,
    @ZodBody(BridgeSyncInput) body: BridgeSyncInput,
    @Res({passthrough: true}) res: Response,
  ) {
    await this.bridges.checkIn(bridge.id, body);
    res.setHeader('x-bridge-version', await agentVersion());
    return this.syncer.process(bridge.userId, body);
  }

  @Public()
  @Get('agent.js')
  async agent(@Res() res: Response) {
    res
      .type('text/javascript')
      .set('cache-control', 'no-store')
      .send(await agentSource());
  }
}
