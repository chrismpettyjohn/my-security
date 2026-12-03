import type {Status} from '@security/shared';
import {UserId} from '../auth/auth.decorator';
import {Controller, Get} from '@nestjs/common';
import {StatusService} from './status.service';

@Controller('status')
export class StatusController {
  constructor(private status: StatusService) {}

  @Get()
  get(@UserId() u: string): Promise<Status> {
    return this.status.get(u);
  }
}
