import {UserId} from '../auth/auth.guard';
import {ZodPipe} from '../common/zod.pipe';
import {AccountService} from './account.service';
import {Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post} from '@nestjs/common';
import {BlinkLinkInput, BlinkPinInput, SettingsInput, SimplisafeCodeInput, SystemPatchInput} from '@security/shared';

@Controller()
export class AccountController {
  constructor(private accounts: AccountService) {}

  @Post('blink')
  linkBlink(@UserId() u: string, @Body(new ZodPipe(BlinkLinkInput)) body: BlinkLinkInput) {
    return this.accounts.linkBlink(u, body);
  }

  @Post('blink/pin')
  blinkPin(@UserId() u: string, @Body(new ZodPipe(BlinkPinInput)) body: BlinkPinInput) {
    return this.accounts.blinkPin(u, body.pin);
  }

  @Delete('blink')
  async unlinkBlink(@UserId() u: string) {
    await this.accounts.unlinkBlink(u);
    return {ok: true};
  }

  @Post('simplisafe/start')
  startSimplisafe(@UserId() u: string) {
    return this.accounts.startSimplisafe(u);
  }

  @Post('simplisafe/code')
  simplisafeCode(@UserId() u: string, @Body(new ZodPipe(SimplisafeCodeInput)) body: SimplisafeCodeInput) {
    return this.accounts.simplisafeCode(u, body.code);
  }

  @Delete('simplisafe')
  async unlinkSimplisafe(@UserId() u: string) {
    await this.accounts.unlinkSimplisafe(u);
    return {ok: true};
  }

  @Get('settings')
  settings(@UserId() u: string) {
    return this.accounts.settings(u);
  }

  @Patch('settings')
  updateSettings(@UserId() u: string, @Body(new ZodPipe(SettingsInput)) body: SettingsInput) {
    return this.accounts.updateSettings(u, body);
  }

  @Patch('systems/:id')
  patchSystem(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(SystemPatchInput)) body: SystemPatchInput) {
    return this.accounts.patchSystem(u, id, body);
  }
}
