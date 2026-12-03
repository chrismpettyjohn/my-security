import {Module} from '@nestjs/common';
import {SyncService} from './sync.service';
import {BridgeGuard} from './bridge.guard';
import {BridgeService} from './bridge.service';
import {DriftModule} from '../drift/drift.module';
import {BridgeController} from './bridge.controller';
import {CommandModule} from '../command/command.module';
import {NotificationModule} from '../notification/notification.module';

@Module({
  imports: [CommandModule, DriftModule, NotificationModule],
  controllers: [BridgeController],
  providers: [BridgeService, BridgeGuard, SyncService],
  exports: [BridgeService],
})
export class BridgeModule {}
