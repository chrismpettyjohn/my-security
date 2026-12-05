import type {Response} from 'express';
import {SyncService} from './sync.service';
import {BridgeSyncInput} from '@security/shared';
import {Controller, HttpCode, Post, Res} from '@nestjs/common';
import {BridgeAuth, type BridgeRecord, BridgeService, CurrentBridge, ZodBody} from '@ex-operato/api-kit';

@Controller('bridge')
export class BridgeController {
  constructor(
    private bridges: BridgeService,
    private syncer: SyncService,
  ) {}

  @BridgeAuth()
  @Post('sync')
  @HttpCode(200)
  async sync(@CurrentBridge() bridge: BridgeRecord, @ZodBody(BridgeSyncInput) body: BridgeSyncInput, @Res({passthrough: true}) res: Response) {
    await this.bridges.checkIn(bridge.id, body);
    await this.bridges.stampAgentVersion(res);
    return (await this.syncer.process(bridge.userId, body)).result;
  }
}
