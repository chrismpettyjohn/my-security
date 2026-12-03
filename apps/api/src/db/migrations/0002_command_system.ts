import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe(`
    ALTER TABLE "commands" ADD COLUMN "system_id" uuid REFERENCES "systems"("id") ON DELETE set null;
    UPDATE "commands" c SET "system_id" = s."id", "target" = s."external_id" || ':' || split_part(c."target", ':', 2)
      FROM "systems" s
      WHERE c."kind" = 'blink_set_armed' AND s."id"::text = split_part(c."target", ':', 1);
    UPDATE "commands" c SET "system_id" = s."id"
      FROM "systems" s
      WHERE c."kind" = 'simplisafe_set_state' AND s."user_id" = c."user_id" AND s."kind" = 'simplisafe'
        AND s."external_id" = split_part(c."target", ':', 1);
    CREATE INDEX "commands_system_idx" ON "commands" ("system_id");
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe(`
    UPDATE "commands" c SET "target" = s."id" || ':' || split_part(c."target", ':', 2)
      FROM "systems" s
      WHERE c."kind" = 'blink_set_armed' AND c."system_id" = s."id";
    ALTER TABLE "commands" DROP COLUMN "system_id";
  `);
}
