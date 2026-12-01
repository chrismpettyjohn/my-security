import type {Sql} from '../migrate';

export async function up(sql: Sql) {
  await sql.unsafe(`
    CREATE TABLE "users" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "discord_id" text UNIQUE,
      "username" text,
      "email" text NOT NULL UNIQUE,
      "display_name" text NOT NULL,
      "avatar" text,
      "discord_access_token_enc" text,
      "discord_refresh_token_enc" text,
      "discord_token_expires_at" timestamp with time zone,
      "sync_enabled" boolean DEFAULT true NOT NULL,
      "poll_seconds" integer DEFAULT 10 NOT NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );

    CREATE TABLE "bridges" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "token_hash" text NOT NULL UNIQUE,
      "hostname" text,
      "version" integer,
      "last_seen_at" timestamp with time zone,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
    CREATE UNIQUE INDEX "bridges_user_idx" ON "bridges" ("user_id");

    CREATE TABLE "simplisafe_accounts" (
      "user_id" uuid PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "status" text DEFAULT 'unlinked' NOT NULL,
      "access_token_enc" text,
      "refresh_token_enc" text,
      "access_expires_at" timestamp with time zone,
      "ss_user_id" text,
      "pkce_verifier_enc" text,
      "cred_version" integer DEFAULT 1 NOT NULL,
      "last_poll_at" timestamp with time zone,
      "last_error" text,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    );

    CREATE TABLE "blink_accounts" (
      "user_id" uuid PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "status" text DEFAULT 'unlinked' NOT NULL,
      "email" text,
      "password_enc" text,
      "unique_id" text NOT NULL,
      "session_enc" text,
      "cred_version" integer DEFAULT 1 NOT NULL,
      "last_poll_at" timestamp with time zone,
      "last_error" text,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    );

    CREATE TABLE "systems" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "kind" text NOT NULL,
      "external_id" text NOT NULL,
      "name" text NOT NULL,
      "synced" boolean DEFAULT false NOT NULL,
      "current_state" text,
      "state_since" timestamp with time zone,
      "last_seen_at" timestamp with time zone,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
    CREATE UNIQUE INDEX "systems_user_kind_external_idx" ON "systems" ("user_id", "kind", "external_id");

    CREATE TABLE "state_events" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "system_id" uuid NOT NULL REFERENCES "systems"("id") ON DELETE cascade,
      "at" timestamp with time zone DEFAULT now() NOT NULL,
      "from_state" text,
      "to_state" text NOT NULL,
      "source" text NOT NULL
    );
    CREATE INDEX "state_events_user_at_idx" ON "state_events" ("user_id", "at");
    CREATE INDEX "state_events_system_at_idx" ON "state_events" ("system_id", "at");

    CREATE TABLE "commands" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "kind" text NOT NULL,
      "target" text,
      "payload_enc" text NOT NULL,
      "status" text DEFAULT 'pending' NOT NULL,
      "error" text,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      "sent_at" timestamp with time zone,
      "completed_at" timestamp with time zone
    );
    CREATE INDEX "commands_user_status_idx" ON "commands" ("user_id", "status");

    CREATE TABLE "sync_actions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "system_id" uuid NOT NULL REFERENCES "systems"("id") ON DELETE cascade,
      "trigger_event_id" uuid REFERENCES "state_events"("id") ON DELETE set null,
      "command_id" uuid REFERENCES "commands"("id") ON DELETE set null,
      "action" text NOT NULL,
      "ok" boolean NOT NULL,
      "error" text,
      "latency_ms" integer NOT NULL,
      "at" timestamp with time zone NOT NULL
    );
    CREATE INDEX "sync_actions_user_at_idx" ON "sync_actions" ("user_id", "at");
    CREATE INDEX "sync_actions_system_at_idx" ON "sync_actions" ("system_id", "at");

    CREATE TABLE "mismatches" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "cause" text NOT NULL,
      "expected" text,
      "detail" jsonb NOT NULL,
      "opened_at" timestamp with time zone NOT NULL,
      "resolved_at" timestamp with time zone
    );
    CREATE INDEX "mismatches_user_opened_idx" ON "mismatches" ("user_id", "opened_at");
  `);
}

export async function down(sql: Sql) {
  await sql.unsafe(`
    DROP TABLE "mismatches";
    DROP TABLE "sync_actions";
    DROP TABLE "commands";
    DROP TABLE "state_events";
    DROP TABLE "systems";
    DROP TABLE "blink_accounts";
    DROP TABLE "simplisafe_accounts";
    DROP TABLE "bridges";
    DROP TABLE "users";
  `);
}
