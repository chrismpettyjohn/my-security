import type * as schema from './schema';
import type {PostgresJsDatabase} from 'drizzle-orm/postgres-js';

export {DB} from '@ex-operato/api-kit';
export type Db = PostgresJsDatabase<typeof schema>;
