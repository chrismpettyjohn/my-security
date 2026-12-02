import {systems} from '../db/schema';
import {UserId} from '../auth/auth.guard';
import {ZodPipe} from '../common/zod.pipe';
import {DB, type Db} from '../db/db.module';
import {and, asc, desc, eq} from 'drizzle-orm';
import {CommandService, commandTarget} from './command.service';
import {BlinkControlInput, SimplisafeControlInput} from '@security/shared';
import {BadRequestException, Body, Controller, Get, Inject, NotFoundException, Param, ParseUUIDPipe, Post} from '@nestjs/common';

@Controller()
export class ControlController {
  constructor(
    @Inject(DB) private db: Db,
    private commands: CommandService,
  ) {}

  @Post('control/simplisafe')
  async simplisafe(@UserId() u: string, @Body(new ZodPipe(SimplisafeControlInput)) body: SimplisafeControlInput) {
    const [watched] = await this.db
      .select()
      .from(systems)
      .where(and(eq(systems.userId, u), eq(systems.kind, 'simplisafe')))
      .orderBy(desc(systems.synced), asc(systems.createdAt))
      .limit(1);
    if (!watched) throw new BadRequestException('No SimpliSafe system has been seen yet');
    const commandId = await this.commands.create(
      u,
      {kind: 'simplisafe_set_state', systemId: watched.externalId, state: body.state},
      commandTarget(watched.externalId, body.state),
    );
    return {commandId};
  }

  @Post('control/blink/:id')
  async blink(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(BlinkControlInput)) body: BlinkControlInput) {
    const [network] = await this.db
      .select()
      .from(systems)
      .where(and(eq(systems.id, id), eq(systems.userId, u), eq(systems.kind, 'blink_network')));
    if (!network) throw new NotFoundException('Blink network not found');
    const commandId = await this.commands.create(
      u,
      {kind: 'blink_set_armed', networkId: network.externalId, armed: body.armed},
      commandTarget(network.id, body.armed ? 'armed' : 'disarmed'),
    );
    return {commandId};
  }

  @Get('commands/:id')
  async command(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string) {
    const c = await this.commands.get(u, id);
    if (!c) throw new NotFoundException('Command not found');
    return c;
  }
}
