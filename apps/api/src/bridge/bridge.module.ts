import {Module} from '@nestjs/common';
import {SyncService} from './sync.service';
import {DriftModule} from '../drift/drift.module';
import {BridgeController} from './bridge.controller';
import {CommandModule} from '../command/command.module';

@Module({imports: [CommandModule, DriftModule], controllers: [BridgeController], providers: [SyncService]})
export class BridgeModule {}
