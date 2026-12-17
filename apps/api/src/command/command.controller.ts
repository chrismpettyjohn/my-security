import {ZodBody} from '@ex-operato/api-kit';
import {CommandService} from './command.service';
import {Home, HomeId} from '../family/home.guard';
import {BlinkControlInput, SimplisafeControlInput} from '@security/shared';
import {Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post} from '@nestjs/common';

@Controller()
export class CommandController {
  constructor(private commands: CommandService) {}

  @Home('member')
  @Post('control/simplisafe')
  async simplisafe(@HomeId() u: string, @ZodBody(SimplisafeControlInput) body: SimplisafeControlInput) {
    return {commandId: await this.commands.setSimplisafeState(u, body.state)};
  }

  @Home('member')
  @Post('control/blink/:id')
  async blink(@HomeId() u: string, @Param('id', ParseUUIDPipe) id: string, @ZodBody(BlinkControlInput) body: BlinkControlInput) {
    return {commandId: await this.commands.setBlinkArmed(u, id, body.armed)};
  }

  @Home('member')
  @Get('commands/:id')
  async command(@HomeId() u: string, @Param('id', ParseUUIDPipe) id: string) {
    const c = await this.commands.get(u, id);
    if (!c) throw new NotFoundException('Command not found');
    return c;
  }
}
