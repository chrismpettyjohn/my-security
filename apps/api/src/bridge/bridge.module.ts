import {Module} from '@nestjs/common';
import {SyncService} from './sync.service';
import {BridgeService} from './bridge.service';
import {DriftModule} from '../drift/drift.module';
import {BridgeController} from './bridge.controller';
import {CommandModule} from '../command/command.module';

@Module({imports: [CommandModule, DriftModule], controllers: [BridgeController], providers: [BridgeService, SyncService], exports: [BridgeService]})
export class BridgeModule {}
