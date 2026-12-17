import 'reflect-metadata';
import {env} from './config';
import {Logger} from '@nestjs/common';
import {AppModule} from './app.module';
import {bootstrapApi, errorMessage} from '@ex-operato/api-kit';

const crashLog = new Logger('Process');
process.on('unhandledRejection', e => crashLog.error(`unhandled rejection: ${errorMessage(e)}`, e instanceof Error ? e.stack : undefined));
process.on('uncaughtException', e => crashLog.error(`uncaught exception: ${errorMessage(e)}`, e.stack));

await bootstrapApi(AppModule, {host: env.host, port: env.port, webUrl: env.webUrl});
