import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe(`
    UPDATE "blink_accounts" SET "status" = 'unlinked', "cred_version" = "cred_version" + 1 WHERE "status" <> 'unlinked';
    ALTER TABLE "blink_accounts" DROP COLUMN "email";
    ALTER TABLE "blink_accounts" DROP COLUMN "password_enc";
    ALTER TABLE "blink_accounts" DROP COLUMN "session_enc";
    ALTER TABLE "blink_accounts" RENAME COLUMN "unique_id" TO "hardware_id";
    UPDATE "blink_accounts" SET "hardware_id" = upper("hardware_id");
    ALTER TABLE "blink_accounts" ADD COLUMN "access_token_enc" text;
    ALTER TABLE "blink_accounts" ADD COLUMN "refresh_token_enc" text;
    ALTER TABLE "blink_accounts" ADD COLUMN "access_expires_at" timestamp with time zone;
    ALTER TABLE "blink_accounts" ADD COLUMN "account_id" text;
    ALTER TABLE "blink_accounts" ADD COLUMN "tier" text;
    ALTER TABLE "commands" ADD COLUMN "result" text;
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe(`
    UPDATE "blink_accounts" SET "status" = 'unlinked';
    ALTER TABLE "commands" DROP COLUMN "result";
    ALTER TABLE "blink_accounts" DROP COLUMN "tier";
    ALTER TABLE "blink_accounts" DROP COLUMN "account_id";
    ALTER TABLE "blink_accounts" DROP COLUMN "access_expires_at";
    ALTER TABLE "blink_accounts" DROP COLUMN "refresh_token_enc";
    ALTER TABLE "blink_accounts" DROP COLUMN "access_token_enc";
    ALTER TABLE "blink_accounts" RENAME COLUMN "hardware_id" TO "unique_id";
    ALTER TABLE "blink_accounts" ADD COLUMN "email" text;
    ALTER TABLE "blink_accounts" ADD COLUMN "password_enc" text;
    ALTER TABLE "blink_accounts" ADD COLUMN "session_enc" text;
  `);
}
