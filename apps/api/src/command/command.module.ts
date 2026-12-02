import {Module} from '@nestjs/common';
import {CommandService} from './command.service';
import {ControlController} from './control.controller';

@Module({controllers: [ControlController], providers: [CommandService], exports: [CommandService]})
export class CommandModule {}
