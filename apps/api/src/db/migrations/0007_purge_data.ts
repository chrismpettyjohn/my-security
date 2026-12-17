import type {Sql} from '../migrate';

// Auth moved from Discord to email/password (api-kit 1.x): existing accounts can't sign in, so start clean.
export async function up(sql: Sql) {
  await sql.unsafe(`
    TRUNCATE TABLE
      "users",
      "bridges",
      "password_tokens",
      "push_subscriptions",
      "notifications",
      "notification_deliveries",
      "simplisafe_accounts",
      "blink_accounts",
      "systems",
      "state_events",
      "commands",
      "sync_actions",
      "mismatches",
      "family_members",
      "family_invites"
    CASCADE;
  `);
}

// Irreversible: purged data is gone. Reverting just un-records the migration.
export async function down(_sql: Sql) {}
