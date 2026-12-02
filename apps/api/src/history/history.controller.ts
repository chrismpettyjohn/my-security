import {UserId} from '../auth/auth.guard';
import {ZodPipe} from '../common/zod.pipe';
import {HistoryService} from './history.service';
import {Controller, Get, Query} from '@nestjs/common';
import {HistoryQuery, type HistoryPage} from '@security/shared';

@Controller()
export class HistoryController {
  constructor(private history: HistoryService) {}

  @Get('history')
  list(@UserId() u: string, @Query(new ZodPipe(HistoryQuery)) query: HistoryQuery): Promise<HistoryPage> {
    return this.history.page(u, query);
  }
}
