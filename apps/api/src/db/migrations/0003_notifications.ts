import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe(`
    ALTER TABLE "users" DROP COLUMN "discord_access_token_enc";
    ALTER TABLE "users" DROP COLUMN "discord_refresh_token_enc";
    ALTER TABLE "users" DROP COLUMN "discord_token_expires_at";
    ALTER TABLE "users" ADD COLUMN "discord_app_installed" boolean DEFAULT false NOT NULL;
    ALTER TABLE "users" ADD COLUMN "discord_dm_enabled" boolean DEFAULT true NOT NULL;
    ALTER TABLE "users" ADD COLUMN "discord_dm_blocked" boolean DEFAULT false NOT NULL;
    CREATE TABLE "notifications" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "title" text NOT NULL,
      "body" text NOT NULL,
      "url" text,
      "read_at" timestamp with time zone,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX "notifications_user_created_idx" ON "notifications" ("user_id", "created_at");
    CREATE TABLE "notification_deliveries" (
      "notification_id" uuid NOT NULL REFERENCES "notifications"("id") ON DELETE CASCADE,
      "provider" text NOT NULL,
      "ref" text NOT NULL,
      PRIMARY KEY ("notification_id", "provider")
    );
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe(`
    DROP TABLE "notification_deliveries";
    DROP TABLE "notifications";
    ALTER TABLE "users" DROP COLUMN "discord_dm_blocked";
    ALTER TABLE "users" DROP COLUMN "discord_dm_enabled";
    ALTER TABLE "users" DROP COLUMN "discord_app_installed";
    ALTER TABLE "users" ADD COLUMN "discord_access_token_enc" text;
    ALTER TABLE "users" ADD COLUMN "discord_refresh_token_enc" text;
    ALTER TABLE "users" ADD COLUMN "discord_token_expires_at" timestamp with time zone;
  `);
}
