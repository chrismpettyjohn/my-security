import {SyncService} from './sync.service';
import {LiveService} from '../command/live.service';
import {CommandService} from '../command/command.service';
import {Injectable, type OnModuleInit} from '@nestjs/common';
import {BridgeBrokerService, BridgeService} from '@ex-operato/api-kit';
import {BRIDGE_REPORT, BRIDGE_SYNC, BridgeSyncInput} from '@security/shared';

@Injectable()
export class BridgeLink implements OnModuleInit {
  constructor(
    private broker: BridgeBrokerService,
    private bridges: BridgeService,
    private syncer: SyncService,
    private commands: CommandService,
    private live: LiveService,
  ) {}

  onModuleInit() {
    this.broker.handle(BRIDGE_REPORT, BridgeSyncInput, async (bridge, report) => {
      const {result, changed} = await this.syncer.process(bridge.userId, report);
      await this.send(bridge.id, bridge.userId, result);
      if (changed) this.live.statusChanged(bridge.userId);
    });
    this.broker.onReady(bridge => this.live.statusChanged(bridge.userId));
    this.broker.onDisconnect(bridge => this.live.statusChanged(bridge.userId));
    this.live.onBridgePush(userId => this.push(userId));
  }

  private async push(userId: string) {
    const bridge = await this.bridges.get(userId);
    if (!bridge || !this.broker.isConnected(bridge.id)) return;
    await this.send(bridge.id, userId, await this.syncer.pending(userId));
  }

  private async send(bridgeId: string, userId: string, result: Awaited<ReturnType<SyncService['pending']>>) {
    const sent = await this.broker.send(bridgeId, BRIDGE_SYNC, result).catch(() => false);
    if (!sent && result.commands?.length)
      await this.commands.requeue(
        userId,
        result.commands.map(c => c.id),
      );
  }
}
