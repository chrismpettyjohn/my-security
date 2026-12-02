import {Module} from '@nestjs/common';
import {DriftService} from './drift.service';
import {CommandModule} from '../command/command.module';
import {NotificationModule} from '../notification/notification.module';

@Module({imports: [CommandModule, NotificationModule], providers: [DriftService], exports: [DriftService]})
export class DriftModule {}
