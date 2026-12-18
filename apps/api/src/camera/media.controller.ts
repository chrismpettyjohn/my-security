import type {Request} from 'express';
import {MEDIA_ERROR_HEADER} from '@security/shared';
import {MediaRelayService} from './media-relay.service';
import {BridgeAuth, type BridgeRecord, CurrentBridge} from '@ex-operato/api-kit';
import {Controller, GoneException, HttpCode, Param, PayloadTooLargeException, Post, Req} from '@nestjs/common';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

function readBody(req: Request): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_UPLOAD_BYTES) {
        req.destroy();
        reject(new PayloadTooLargeException('Media upload is too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

@Controller('bridge/media')
export class MediaController {
  constructor(private relay: MediaRelayService) {}

  @BridgeAuth()
  @Post(':requestId')
  @HttpCode(204)
  async upload(@CurrentBridge() bridge: BridgeRecord, @Param('requestId') requestId: string, @Req() req: Request) {
    if (this.relay.owner(requestId) !== bridge.userId) {
      req.resume();
      throw new GoneException('No request is waiting for this upload');
    }
    const error = req.headers[MEDIA_ERROR_HEADER];
    if (typeof error === 'string') {
      req.resume();
      this.relay.settle(bridge.userId, requestId, {error: decodeURIComponent(error) || 'The bridge could not fetch that'});
      return;
    }
    const bytes = await readBody(req);
    const contentType = (req.headers['content-type'] ?? 'application/octet-stream').split(';')[0]!.trim();
    if (!this.relay.settle(bridge.userId, requestId, {bytes, contentType})) throw new GoneException('No request is waiting for this upload');
  }
}
