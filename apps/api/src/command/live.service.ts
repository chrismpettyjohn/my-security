import {Injectable, Logger} from '@nestjs/common';
import {errorMessage, RealtimeService} from '@ex-operato/api-kit';

type PushHandler = (userId: string) => Promise<void>;

@Injectable()
export class LiveService {
  private readonly log = new Logger('Live');
  private pushHandler?: PushHandler;

  constructor(private realtime: RealtimeService) {}

  onBridgePush(handler: PushHandler) {
    this.pushHandler = handler;
  }

  bridgeChanged(userId: string) {
    void this.pushHandler?.(userId).catch(e => this.log.warn(`push to ${userId}'s bridge failed: ${errorMessage(e)}`));
    this.statusChanged(userId);
  }

  statusChanged(userIds: string | Iterable<string>) {
    this.realtime.notify(userIds, {type: 'status'});
  }

  commandDone(userId: string, id: string) {
    this.realtime.notify(userId, {type: 'command', id});
  }
}
