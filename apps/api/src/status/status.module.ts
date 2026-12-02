import {Module} from '@nestjs/common';
import {StatusController} from './status.controller';
import {BridgeModule} from '../bridge/bridge.module';
import {AccountModule} from '../account/account.module';
import {CommandModule} from '../command/command.module';

@Module({imports: [BridgeModule, AccountModule, CommandModule], controllers: [StatusController]})
export class StatusModule {}
