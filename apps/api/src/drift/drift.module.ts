import {Module} from '@nestjs/common';
import {DriftService} from './drift.service';
import {CommandModule} from '../command/command.module';

@Module({imports: [CommandModule], providers: [DriftService], exports: [DriftService]})
export class DriftModule {}
