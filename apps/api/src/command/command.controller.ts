import {UserId} from '../auth/auth.decorator';
import {ZodBody} from '../common/zod.decorator';
import {CommandService} from './command.service';
import {BlinkControlInput, SimplisafeControlInput} from '@security/shared';
import {Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post} from '@nestjs/common';

@Controller()
export class CommandController {
  constructor(private commands: CommandService) {}

  @Post('control/simplisafe')
  async simplisafe(@UserId() u: string, @ZodBody(SimplisafeControlInput) body: SimplisafeControlInput) {
    return {commandId: await this.commands.setSimplisafeState(u, body.state)};
  }

  @Post('control/blink/:id')
  async blink(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string, @ZodBody(BlinkControlInput) body: BlinkControlInput) {
    return {commandId: await this.commands.setBlinkArmed(u, id, body.armed)};
  }

  @Get('commands/:id')
  async command(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string) {
    const c = await this.commands.get(u, id);
    if (!c) throw new NotFoundException('Command not found');
    return c;
  }
}
