import {Module} from '@nestjs/common';
import {LiveService} from './live.service';
import {CommandService} from './command.service';
import {CommandController} from './command.controller';

@Module({controllers: [CommandController], providers: [CommandService, LiveService], exports: [CommandService, LiveService]})
export class CommandModule {}
