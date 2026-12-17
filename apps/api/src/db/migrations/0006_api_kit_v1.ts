import type {Sql} from '../migrate';
import {migrateKitToV1, revertKitFromV1} from '@ex-operato/api-kit';

export async function up(sql: Sql) {
  await migrateKitToV1(sql);
}

export async function down(sql: Sql) {
  await revertKitFromV1(sql);
}
