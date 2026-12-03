import {BridgeGuard} from './bridge.guard';
import {Public} from '../auth/auth.decorator';
import type {BridgeRow} from './bridge.service';
import {type ExecutionContext, UseGuards, applyDecorators, createParamDecorator} from '@nestjs/common';

export const BridgeAuth = () => applyDecorators(Public(), UseGuards(BridgeGuard));

export const CurrentBridge = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): BridgeRow => ctx.switchToHttp().getRequest<{bridge: BridgeRow}>().bridge,
);
