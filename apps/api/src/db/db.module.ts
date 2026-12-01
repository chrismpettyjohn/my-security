import postgres from 'postgres';
import * as schema from './schema';
import {DATABASE_URL} from '../config';
import {runMigrations} from './migrate';
import {Global, Module} from '@nestjs/common';
import {drizzle, type PostgresJsDatabase} from 'drizzle-orm/postgres-js';

export const DB = Symbol('DB');
export type Db = PostgresJsDatabase<typeof schema>;

@Global()
@Module({
  providers: [
    {
      provide: DB,
      useFactory: async (): Promise<Db> => {
        await runMigrations();
        return drizzle(postgres(DATABASE_URL, {onnotice: () => {}}), {schema});
      },
    },
  ],
  exports: [DB],
})
export class DbModule {}
