import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe('DELETE FROM "family_invites" WHERE "used_at" IS NULL;');
  await sql.unsafe('ALTER TABLE "family_invites" ADD COLUMN "email" text;');
}

export async function down(sql: Sql) {
  await sql.unsafe('ALTER TABLE "family_invites" DROP COLUMN "email";');
}
