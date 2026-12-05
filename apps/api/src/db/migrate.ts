import {env} from '../config';
import {fileURLToPath} from 'node:url';
import {Migrator} from '@ex-operato/api-kit';

export type {Sql} from '@ex-operato/api-kit';

export const migrator = new Migrator({
  databaseUrl: env.databaseUrl,
  dir: fileURLToPath(new URL('./migrations', import.meta.url)),
  lockId: 7_340_113,
  templateImport: '../migrate',
});
