import {Module} from '@nestjs/common';
import {AccountService} from './account.service';
import {AccountController} from './account.controller';
import {CommandModule} from '../command/command.module';

@Module({imports: [CommandModule], controllers: [AccountController], providers: [AccountService], exports: [AccountService]})
export class AccountModule {}
