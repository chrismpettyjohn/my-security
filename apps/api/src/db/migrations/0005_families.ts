import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe(`
    CREATE TABLE "family_members" (
      "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "role" text NOT NULL CHECK ("role" IN ('member', 'admin')),
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      PRIMARY KEY ("owner_id", "user_id"),
      CHECK ("owner_id" <> "user_id")
    );
    CREATE INDEX "family_members_user_idx" ON "family_members" ("user_id");
    CREATE TABLE "family_invites" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "role" text NOT NULL CHECK ("role" IN ('member', 'admin')),
      "token_hash" text NOT NULL UNIQUE,
      "created_by" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "expires_at" timestamp with time zone NOT NULL,
      "used_at" timestamp with time zone,
      "used_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX "family_invites_owner_idx" ON "family_invites" ("owner_id");
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe(`
    DROP TABLE "family_invites";
    DROP TABLE "family_members";
  `);
}
