import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe(`
    ALTER TABLE "simplisafe_accounts" ADD COLUMN "error_since" timestamp with time zone;
    ALTER TABLE "blink_accounts" ADD COLUMN "error_since" timestamp with time zone;
    UPDATE "simplisafe_accounts" SET "error_since" = "updated_at" WHERE "status" = 'error';
    UPDATE "blink_accounts" SET "error_since" = "updated_at" WHERE "status" = 'error';
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe(`
    ALTER TABLE "blink_accounts" DROP COLUMN "error_since";
    ALTER TABLE "simplisafe_accounts" DROP COLUMN "error_since";
  `);
}
