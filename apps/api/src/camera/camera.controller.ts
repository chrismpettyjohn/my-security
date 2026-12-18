import type {Response} from 'express';
import {Home, HomeId} from '../family/home.guard';
import type {CameraView, ClipPage} from '@security/shared';
import {type Media, MediaFailed} from './media-relay.service';
import {CameraService, MAX_CURSOR_LENGTH} from './camera.service';
import {BadGatewayException, BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query, Res} from '@nestjs/common';

const CLIP_ID = /^[\w-]{1,64}$/;

async function send(res: Response, media: Promise<Media>) {
  let m: Media;
  try {
    m = await media;
  } catch (e) {
    if (e instanceof MediaFailed) throw new BadGatewayException(`Blink: ${e.message}`);
    throw e;
  }
  res.setHeader('Content-Type', m.contentType);
  res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
  res.setHeader('Content-Length', m.bytes.length);
  res.end(m.bytes);
}

function clipId(id: string) {
  if (!CLIP_ID.test(id)) throw new BadRequestException('Unexpected clip id');
  return id;
}

@Controller('cameras')
export class CameraController {
  constructor(private cameras: CameraService) {}

  @Home('member')
  @Get()
  list(@HomeId() home: string): Promise<CameraView[]> {
    return this.cameras.list(home);
  }

  @Home('member')
  @Get('clips/:clipId/thumbnail')
  clipThumbnail(@HomeId() home: string, @Param('clipId') id: string, @Res() res: Response) {
    return send(res, this.cameras.clipThumbnail(home, clipId(id)));
  }

  @Home('member')
  @Get('clips/:clipId/video')
  clipVideo(@HomeId() home: string, @Param('clipId') id: string, @Res() res: Response) {
    return send(res, this.cameras.clipVideo(home, clipId(id)));
  }

  @Home('member')
  @Get(':id')
  get(@HomeId() home: string, @Param('id', ParseUUIDPipe) id: string): Promise<CameraView> {
    return this.cameras.get(home, id);
  }

  @Home('member')
  @Get(':id/clips')
  async clips(@HomeId() home: string, @Param('id', ParseUUIDPipe) id: string, @Query('cursor') cursor?: string): Promise<ClipPage> {
    if (cursor !== undefined && (typeof cursor !== 'string' || cursor.length > MAX_CURSOR_LENGTH)) throw new BadRequestException('Unexpected cursor');
    try {
      return await this.cameras.clipPage(home, id, cursor || null);
    } catch (e) {
      if (e instanceof MediaFailed) throw new BadGatewayException(`Blink: ${e.message}`);
      throw e;
    }
  }

  @Home('member')
  @Get(':id/thumbnail')
  thumbnail(@HomeId() home: string, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    return send(res, this.cameras.thumbnail(home, id));
  }
}
