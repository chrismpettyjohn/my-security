import {HomeGuard} from './home.guard';
import {Global, Module} from '@nestjs/common';
import {FamilyService} from './family.service';
import {FamilyController} from './family.controller';

@Global()
@Module({controllers: [FamilyController], providers: [FamilyService, HomeGuard], exports: [FamilyService, HomeGuard]})
export class FamilyModule {}
