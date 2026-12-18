import {Module} from '@nestjs/common';
import {CameraService} from './camera.service';
import {MediaController} from './media.controller';
import {CameraController} from './camera.controller';
import {MediaRelayService} from './media-relay.service';

@Module({controllers: [CameraController, MediaController], providers: [CameraService, MediaRelayService]})
export class CameraModule {}
