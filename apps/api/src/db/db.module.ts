import type * as schema from './schema';
import type {PostgresJsDatabase} from 'drizzle-orm/postgres-js';

export {DB} from 'my-api-kit';
export type Db = PostgresJsDatabase<typeof schema>;
