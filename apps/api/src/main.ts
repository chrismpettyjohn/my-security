import 'reflect-metadata';
import {env} from './config';
import {AppModule} from './app.module';
import {bootstrapApi} from '@ex-operato/api-kit';

await bootstrapApi(AppModule, {host: env.host, port: env.port, webUrl: env.webUrl});
