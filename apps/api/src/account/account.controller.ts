import {UserId} from '../auth/auth.decorator';
import {ZodBody} from '../common/zod.decorator';
import {AccountService} from './account.service';
import {Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post} from '@nestjs/common';
import {LoginInput, TwoFactorInput, CallbackCodeInput, SettingsInput, SystemPatchInput} from '@security/shared';

@Controller()
export class AccountController {
  constructor(private accounts: AccountService) {}

  @Post('blink/login')
  loginBlink(@UserId() u: string, @ZodBody(LoginInput) body: LoginInput) {
    return this.accounts.loginBlink(u, body);
  }

  @Post('blink/2fa')
  blinkTwoFactor(@UserId() u: string, @ZodBody(TwoFactorInput) body: TwoFactorInput) {
    return this.accounts.blinkTwoFactor(u, body.code);
  }

  @Delete('blink')
  async unlinkBlink(@UserId() u: string) {
    await this.accounts.unlinkBlink(u);
    return {ok: true};
  }

  @Post('simplisafe/login')
  loginSimplisafe(@UserId() u: string, @ZodBody(LoginInput) body: LoginInput) {
    return this.accounts.loginSimplisafe(u, body);
  }

  @Post('simplisafe/2fa')
  simplisafeTwoFactor(@UserId() u: string, @ZodBody(TwoFactorInput) body: TwoFactorInput) {
    return this.accounts.simplisafeTwoFactor(u, body.code);
  }

  @Post('simplisafe/start')
  startSimplisafe(@UserId() u: string) {
    return this.accounts.startSimplisafe(u);
  }

  @Post('simplisafe/code')
  simplisafeCode(@UserId() u: string, @ZodBody(CallbackCodeInput) body: CallbackCodeInput) {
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
  updateSettings(@UserId() u: string, @ZodBody(SettingsInput) body: SettingsInput) {
    return this.accounts.updateSettings(u, body);
  }

  @Patch('systems/:id')
  patchSystem(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string, @ZodBody(SystemPatchInput) body: SystemPatchInput) {
    return this.accounts.patchSystem(u, id, body);
  }
}
