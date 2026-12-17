import {ZodQuery} from '@ex-operato/api-kit';
import {Controller, Get} from '@nestjs/common';
import {HistoryService} from './history.service';
import {Home, HomeId} from '../family/home.guard';
import {HistoryQuery, type HistoryPage} from '@security/shared';

@Controller()
export class HistoryController {
  constructor(private history: HistoryService) {}

  @Home('member')
  @Get('history')
  list(@HomeId() u: string, @ZodQuery(HistoryQuery) query: HistoryQuery): Promise<HistoryPage> {
    return this.history.page(u, query);
  }
}
