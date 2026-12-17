import {Controller, Get} from '@nestjs/common';
import {StatusService} from './status.service';
import type {HomeRole, Status} from '@security/shared';
import {CurrentHomeRole, Home, HomeId} from '../family/home.guard';

@Controller('status')
export class StatusController {
  constructor(private status: StatusService) {}

  @Home('member')
  @Get()
  get(@HomeId() home: string, @CurrentHomeRole() role: HomeRole): Promise<Status> {
    return this.status.get(home, role);
  }
}
