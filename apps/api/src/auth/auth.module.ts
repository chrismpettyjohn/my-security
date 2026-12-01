import {Module} from '@nestjs/common';
import {APP_GUARD} from '@nestjs/core';
import {AuthGuard} from './auth.guard';
import {AuthService} from './auth.service';
import {AuthController} from './auth.controller';

@Module({
  controllers: [AuthController],
  providers: [AuthService, {provide: APP_GUARD, useClass: AuthGuard}],
})
export class AuthModule {}
