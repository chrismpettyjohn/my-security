import {eq} from 'drizzle-orm';
import {notifications} from '../db/schema';
import {DB, type Db} from '../db/db.module';
import {Controller, Delete, HttpCode, Inject} from '@nestjs/common';
import {NotificationService, RealtimeService, UserId} from '@ex-operato/api-kit';

@Controller('notifications')
export class NotificationController {
  constructor(
    @Inject(DB) private db: Db,
    private notifications: NotificationService,
    private realtime: RealtimeService,
  ) {}

  @Delete()
  @HttpCode(204)
  async clear(@UserId() u: string): Promise<void> {
    await this.notifications.markAllRead(u);
    await this.db.delete(notifications).where(eq(notifications.userId, u));
    this.realtime.notify(u, {type: 'notifications'});
  }
}
