import {Module} from '@nestjs/common';
import {BridgeLink} from './bridge.link';
import {SyncService} from './sync.service';
import {DriftModule} from '../drift/drift.module';
import {BridgeController} from './bridge.controller';
import {CommandModule} from '../command/command.module';

@Module({imports: [CommandModule, DriftModule], controllers: [BridgeController], providers: [SyncService, BridgeLink]})
export class BridgeModule {}
