import {randomUUID} from 'node:crypto';
import {BridgeBrokerService, BridgeService} from '@ex-operato/api-kit';
import {BRIDGE_MEDIA, MEDIA_BRIDGE_VERSION, type BlinkClipPage, type MediaRequest} from '@security/shared';
import {ConflictException, GatewayTimeoutException, Injectable, ServiceUnavailableException} from '@nestjs/common';

export interface Media {
  bytes: Buffer;
  contentType: string;
}

type Op = MediaRequest['op'];
type Payload = {op: 'thumbnail' | 'clip'; path: string} | {op: 'clips'; cursor: string | null};

interface Pending {
  userId: string;
  resolve: (m: Media) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const TIMEOUT_MS: Record<Op, number> = {thumbnail: 20_000, clips: 20_000, clip: 60_000};
const CACHE_MAX_BYTES = 200 * 1024 * 1024;
const CLIP_LIST_TTL_MS = 30_000;

export class MediaFailed extends Error {}

@Injectable()
export class MediaRelayService {
  private pending = new Map<string, Pending>();
  private cache = new Map<string, Media>();
  private cacheBytes = 0;
  private inflight = new Map<string, Promise<Media>>();
  private clipLists = new Map<string, {at: number; page: BlinkClipPage}>();

  constructor(
    private broker: BridgeBrokerService,
    private bridges: BridgeService,
  ) {}

  async media(userId: string, op: 'thumbnail' | 'clip', path: string): Promise<Media> {
    const key = `${userId}\n${path}`;
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    let job = this.inflight.get(key);
    if (!job) {
      job = this.ask(userId, {op, path})
        .then(m => {
          this.remember(key, m);
          return m;
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, job);
    }
    return job;
  }

  async clips(userId: string, cursor: string | null): Promise<BlinkClipPage> {
    const key = `${userId}\n${cursor ?? ''}`;
    const hit = this.clipLists.get(key);
    if (hit && Date.now() - hit.at < CLIP_LIST_TTL_MS) return hit.page;
    const m = await this.ask(userId, {op: 'clips', cursor});
    const parsed = JSON.parse(m.bytes.toString('utf8')) as BlinkClipPage;
    for (const [k, v] of this.clipLists) if (Date.now() - v.at >= CLIP_LIST_TTL_MS) this.clipLists.delete(k);
    this.clipLists.set(key, {at: Date.now(), page: parsed});
    return parsed;
  }

  settle(userId: string, requestId: string, outcome: Media | {error: string}): boolean {
    const p = this.pending.get(requestId);
    if (!p || p.userId !== userId) return false;
    this.pending.delete(requestId);
    clearTimeout(p.timer);
    if ('error' in outcome) p.reject(new MediaFailed(outcome.error));
    else p.resolve(outcome);
    return true;
  }

  owner(requestId: string): string | undefined {
    return this.pending.get(requestId)?.userId;
  }

  private async ask(userId: string, payload: Payload): Promise<Media> {
    const bridge = await this.bridges.get(userId);
    if (!bridge || !this.broker.isConnected(bridge.id)) throw new ServiceUnavailableException('The bridge is offline');
    if ((bridge.version ?? 0) < MEDIA_BRIDGE_VERSION)
      throw new ConflictException('This bridge is too old to show cameras. Reinstall it from Settings to update it.');
    const requestId = randomUUID();
    const result = new Promise<Media>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new GatewayTimeoutException('The bridge did not answer in time'));
      }, TIMEOUT_MS[payload.op]);
      this.pending.set(requestId, {userId, resolve, reject, timer});
    });
    result.catch(() => {});
    const sent = await this.broker.send(bridge.id, BRIDGE_MEDIA, {requestId, ...payload} satisfies MediaRequest).catch(() => false);
    if (!sent) {
      const p = this.pending.get(requestId);
      if (p) {
        clearTimeout(p.timer);
        this.pending.delete(requestId);
      }
      throw new ServiceUnavailableException('The bridge is offline');
    }
    return result;
  }

  private remember(key: string, m: Media) {
    if (m.bytes.length > CACHE_MAX_BYTES / 4) return;
    this.cache.set(key, m);
    this.cacheBytes += m.bytes.length;
    for (const [k, v] of this.cache) {
      if (this.cacheBytes <= CACHE_MAX_BYTES) break;
      this.cache.delete(k);
      this.cacheBytes -= v.bytes.length;
    }
  }
}
