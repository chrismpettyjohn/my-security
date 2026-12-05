import {env} from '../config';
import {Migrator} from '@ex-operato/api-kit';
import {fileURLToPath} from 'node:url';

export type {Sql} from '@ex-operato/api-kit';

export const migrator = new Migrator({
  databaseUrl: env.databaseUrl,
  dir: fileURLToPath(new URL('./migrations', import.meta.url)),
  lockId: 7_340_113,
  templateImport: '../migrate',
});
