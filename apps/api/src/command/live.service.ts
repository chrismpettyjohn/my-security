import {Injectable, Logger} from '@nestjs/common';
import {FamilyService} from '../family/family.service';
import {errorMessage, RealtimeService} from '@ex-operato/api-kit';

type PushHandler = (userId: string) => Promise<void>;

@Injectable()
export class LiveService {
  private readonly log = new Logger('Live');
  private pushHandler?: PushHandler;

  constructor(
    private realtime: RealtimeService,
    private family: FamilyService,
  ) {}

  onBridgePush(handler: PushHandler) {
    this.pushHandler = handler;
  }

  bridgeChanged(userId: string) {
    void this.pushHandler?.(userId).catch(e => this.log.warn(`push to ${userId}'s bridge failed: ${errorMessage(e)}`));
    this.statusChanged(userId);
  }

  statusChanged(ownerIds: string | Iterable<string>) {
    for (const home of new Set(typeof ownerIds === 'string' ? [ownerIds] : ownerIds)) this.toHome(home, {type: 'status', home});
  }

  commandDone(ownerId: string, id: string) {
    this.toHome(ownerId, {type: 'command', id, home: ownerId});
  }

  private toHome(ownerId: string, event: {type: string; [key: string]: string}) {
    void this.family
      .audience(ownerId)
      .then(ids => this.realtime.notify(ids, event))
      .catch(e => this.log.warn(`realtime to ${ownerId}'s home failed: ${errorMessage(e)}`));
  }
}
