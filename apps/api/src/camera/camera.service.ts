import {and, asc, eq} from 'drizzle-orm';
import {DB, type Db} from '../db/db.module';
import {blinkCameras, systems} from '../db/schema';
import {MediaRelayService, type Media} from './media-relay.service';
import {Inject, Injectable, NotFoundException} from '@nestjs/common';
import type {BlinkClip, CameraView, Clip, ClipPage} from '@security/shared';

const MAX_REMEMBERED_CLIPS = 2000;
const CLIPS_PER_REQUEST = 20;
const MAX_PAGES_PER_REQUEST = 5;
export const MAX_CURSOR_LENGTH = 512;

@Injectable()
export class CameraService {
  private clips = new Map<string, Map<string, BlinkClip>>();

  constructor(
    @Inject(DB) private db: Db,
    private relay: MediaRelayService,
  ) {}

  async list(home: string): Promise<CameraView[]> {
    return this.views(home);
  }

  async get(home: string, id: string): Promise<CameraView> {
    const [view] = await this.views(home, id);
    if (!view) throw new NotFoundException('Camera not found');
    return view;
  }

  async thumbnail(home: string, id: string): Promise<Media> {
    const camera = await this.camera(home, id);
    if (!camera.thumbnailPath) throw new NotFoundException('This camera has no thumbnail yet');
    return this.relay.media(home, 'thumbnail', camera.thumbnailPath);
  }

  async clipPage(home: string, id: string, cursor: string | null): Promise<ClipPage> {
    const camera = await this.camera(home, id);
    const clips: Clip[] = [];
    let next = cursor;
    for (let scanned = 0; scanned < MAX_PAGES_PER_REQUEST && clips.length < CLIPS_PER_REQUEST; scanned++) {
      const result = await this.relay.clips(home, next);
      this.remember(home, result.clips);
      for (const c of result.clips)
        if (c.cameraId === null ? c.cameraName === camera.name : c.cameraId === camera.externalId)
          clips.push({id: c.id, createdAt: c.createdAt, hasThumbnail: c.thumbnail !== null});
      next = result.cursor;
      if (!next) break;
    }
    return {clips, next};
  }

  clipThumbnail(home: string, clipId: string): Promise<Media> {
    const path = this.clip(home, clipId).thumbnail;
    if (!path) throw new NotFoundException('This clip has no thumbnail');
    return this.relay.media(home, 'thumbnail', path);
  }

  clipVideo(home: string, clipId: string): Promise<Media> {
    return this.relay.media(home, 'clip', this.clip(home, clipId).media);
  }

  private remember(home: string, clips: BlinkClip[]) {
    const known = this.clips.get(home) ?? new Map<string, BlinkClip>();
    for (const c of clips) {
      known.delete(c.id);
      known.set(c.id, c);
    }
    while (known.size > MAX_REMEMBERED_CLIPS) known.delete(known.keys().next().value!);
    this.clips.set(home, known);
  }

  private async views(home: string, id?: string): Promise<CameraView[]> {
    const rows = await this.db
      .select({camera: blinkCameras, networkName: systems.name})
      .from(blinkCameras)
      .leftJoin(
        systems,
        and(eq(systems.userId, blinkCameras.userId), eq(systems.kind, 'blink_network'), eq(systems.externalId, blinkCameras.networkId)),
      )
      .where(id ? and(eq(blinkCameras.userId, home), eq(blinkCameras.id, id)) : eq(blinkCameras.userId, home))
      .orderBy(asc(systems.name), asc(blinkCameras.name));
    return rows.map(({camera: c, networkName}) => ({
      id: c.id,
      name: c.name,
      networkName,
      hasThumbnail: c.thumbnailPath !== null,
      thumbnailAt: c.thumbnailAt?.toISOString() ?? null,
      battery: c.battery,
    }));
  }

  private clip(home: string, clipId: string): BlinkClip {
    const clip = this.clips.get(home)?.get(clipId);
    if (!clip) throw new NotFoundException('Clip not found. Reload the page.');
    return clip;
  }

  private async camera(home: string, id: string) {
    const [camera] = await this.db
      .select()
      .from(blinkCameras)
      .where(and(eq(blinkCameras.id, id), eq(blinkCameras.userId, home)));
    if (!camera) throw new NotFoundException('Camera not found');
    return camera;
  }
}
