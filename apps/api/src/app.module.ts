import {Module} from '@nestjs/common';
import {DbModule} from './db/db.module';
import {AuthModule} from './auth/auth.module';
import {DriftModule} from './drift/drift.module';
import {BridgeModule} from './bridge/bridge.module';
import {StatusModule} from './status/status.module';
import {AccountModule} from './account/account.module';
import {CommandModule} from './command/command.module';
import {HistoryModule} from './history/history.module';
import {NotificationModule} from './notification/notification.module';

@Module({imports: [DbModule, AuthModule, CommandModule, DriftModule, BridgeModule, AccountModule, StatusModule, HistoryModule, NotificationModule]})
export class AppModule {}
