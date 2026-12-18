import {Module} from '@nestjs/common';
import * as schema from './db/schema';
import {migrator} from './db/migrate';
import {DriftModule} from './drift/drift.module';
import {CameraModule} from './camera/camera.module';
import {FamilyModule} from './family/family.module';
import {BridgeModule} from './bridge/bridge.module';
import {StatusModule} from './status/status.module';
import {AccountModule} from './account/account.module';
import {CommandModule} from './command/command.module';
import {HistoryModule} from './history/history.module';
import {agentSource, agentVersion} from '@security/bridge';
import {WELCOME} from './notification/notification.messages';
import {AppNotificationModule} from './notification/notification.module';
import {BRIDGE_OFFLINE_CHECKS_DISABLED, env, kitOptions} from './config';
import {ApiKitModule, AuthModule, BridgeModule as KitBridgeModule, DatabaseModule, NotificationModule, RealtimeModule} from '@ex-operato/api-kit';

@Module({
  imports: [
    ApiKitModule.forRoot(kitOptions),
    DatabaseModule.forRoot({url: env.databaseUrl, schema, migrator}),
    NotificationModule.forRoot(),
    RealtimeModule.forRoot(),
    AuthModule.forRoot({welcome: WELCOME}),
    KitBridgeModule.forRoot({
      mode: 'single',
      agent: {contentType: 'text/javascript', source: agentSource, version: agentVersion},
      agentFile: 'agent.js',
      install: {url: 'https://raw.githubusercontent.com/chrismpettyjohn/my-security/main/packages/bridge/install', localPath: env.bridgePath},
      alwaysOnline: BRIDGE_OFFLINE_CHECKS_DISABLED,
    }),
    FamilyModule,
    CommandModule,
    DriftModule,
    BridgeModule,
    AccountModule,
    StatusModule,
    HistoryModule,
    CameraModule,
    AppNotificationModule,
  ],
})
export class AppModule {}
