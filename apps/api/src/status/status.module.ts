import {Module} from '@nestjs/common';
import {StatusService} from './status.service';
import {DriftModule} from '../drift/drift.module';
import {StatusController} from './status.controller';
import {BridgeModule} from '../bridge/bridge.module';
import {AccountModule} from '../account/account.module';
import {CommandModule} from '../command/command.module';

@Module({imports: [BridgeModule, AccountModule, CommandModule, DriftModule], controllers: [StatusController], providers: [StatusService]})
export class StatusModule {}
