import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe(`ALTER TABLE "users" ADD COLUMN "home_name" text;`);
}

export async function down(sql: Sql) {
  await sql.unsafe(`ALTER TABLE "users" DROP COLUMN "home_name";`);
}
