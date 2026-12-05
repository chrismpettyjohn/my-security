import {UserId} from '@ex-operato/api-kit';
import {ZodQuery} from '@ex-operato/api-kit';
import {Controller, Get} from '@nestjs/common';
import {HistoryService} from './history.service';
import {HistoryQuery, type HistoryPage} from '@security/shared';

@Controller()
export class HistoryController {
  constructor(private history: HistoryService) {}

  @Get('history')
  list(@UserId() u: string, @ZodQuery(HistoryQuery) query: HistoryQuery): Promise<HistoryPage> {
    return this.history.page(u, query);
  }
}
