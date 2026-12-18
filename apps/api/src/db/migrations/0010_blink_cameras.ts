import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe(`
    CREATE TABLE "blink_cameras" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "external_id" text NOT NULL,
      "network_id" text NOT NULL,
      "name" text NOT NULL,
      "thumbnail_path" text,
      "thumbnail_at" timestamp with time zone,
      "battery" text,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    );
    CREATE UNIQUE INDEX "blink_cameras_user_external_idx" ON "blink_cameras" ("user_id", "external_id");
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe('DROP TABLE "blink_cameras";');
}
