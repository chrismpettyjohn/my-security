import {boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid} from 'drizzle-orm/pg-core';
import type {CommandKind, CommandResultCode, EventSource, LinkStatus, MismatchCause, SystemKind, SystemState} from '@security/shared';

const id = () => uuid('id').primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, {withTimezone: true});
const userRef = () =>
  uuid('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'});

export const users = pgTable('users', {
  id: id(),
  discordId: text('discord_id').unique(),
  username: text('username'),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  avatar: text('avatar'),
  discordAppInstalled: boolean('discord_app_installed').notNull().default(false),
  discordDmEnabled: boolean('discord_dm_enabled').notNull().default(true),
  discordDmBlocked: boolean('discord_dm_blocked').notNull().default(false),
  syncEnabled: boolean('sync_enabled').notNull().default(true),
  pollSeconds: integer('poll_seconds').notNull().default(10),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    userId: userRef(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    url: text('url'),
    readAt: at('read_at'),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  t => [index('notifications_user_created_idx').on(t.userId, t.createdAt)],
);

export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => notifications.id, {onDelete: 'cascade'}),
    provider: text('provider').notNull(),
    ref: text('ref').notNull(),
  },
  t => [primaryKey({columns: [t.notificationId, t.provider]})],
);

export const bridges = pgTable(
  'bridges',
  {
    id: id(),
    userId: userRef(),
    tokenHash: text('token_hash').notNull().unique(),
    hostname: text('hostname'),
    version: integer('version'),
    lastSeenAt: at('last_seen_at'),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  t => [uniqueIndex('bridges_user_idx').on(t.userId)],
);

export const simplisafeAccounts = pgTable('simplisafe_accounts', {
  userId: userRef().primaryKey(),
  status: text('status').$type<LinkStatus>().notNull().default('unlinked'),
  accessTokenEnc: text('access_token_enc'),
  refreshTokenEnc: text('refresh_token_enc'),
  accessExpiresAt: at('access_expires_at'),
  ssUserId: text('ss_user_id'),
  pkceVerifierEnc: text('pkce_verifier_enc'),
  credVersion: integer('cred_version').notNull().default(1),
  lastPollAt: at('last_poll_at'),
  lastError: text('last_error'),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

export const blinkAccounts = pgTable('blink_accounts', {
  userId: userRef().primaryKey(),
  status: text('status').$type<LinkStatus>().notNull().default('unlinked'),
  hardwareId: text('hardware_id').notNull(),
  accessTokenEnc: text('access_token_enc'),
  refreshTokenEnc: text('refresh_token_enc'),
  accessExpiresAt: at('access_expires_at'),
  accountId: text('account_id'),
  tier: text('tier'),
  credVersion: integer('cred_version').notNull().default(1),
  lastPollAt: at('last_poll_at'),
  lastError: text('last_error'),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

export const systems = pgTable(
  'systems',
  {
    id: id(),
    userId: userRef(),
    kind: text('kind').$type<SystemKind>().notNull(),
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    synced: boolean('synced').notNull().default(false),
    currentState: text('current_state').$type<SystemState>(),
    stateSince: at('state_since'),
    lastSeenAt: at('last_seen_at'),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  t => [uniqueIndex('systems_user_kind_external_idx').on(t.userId, t.kind, t.externalId)],
);

export const stateEvents = pgTable(
  'state_events',
  {
    id: id(),
    userId: userRef(),
    systemId: uuid('system_id')
      .notNull()
      .references(() => systems.id, {onDelete: 'cascade'}),
    at: at('at').notNull().defaultNow(),
    fromState: text('from_state').$type<SystemState>(),
    toState: text('to_state').$type<SystemState>().notNull(),
    source: text('source').$type<EventSource>().notNull(),
  },
  t => [index('state_events_user_at_idx').on(t.userId, t.at), index('state_events_system_at_idx').on(t.systemId, t.at)],
);

export const commands = pgTable(
  'commands',
  {
    id: id(),
    userId: userRef(),
    kind: text('kind').$type<CommandKind>().notNull(),
    target: text('target'),
    systemId: uuid('system_id').references(() => systems.id, {onDelete: 'set null'}),
    payloadEnc: text('payload_enc').notNull(),
    status: text('status').$type<'pending' | 'sent' | 'done' | 'failed'>().notNull().default('pending'),
    error: text('error'),
    result: text('result').$type<CommandResultCode>(),
    createdAt: at('created_at').notNull().defaultNow(),
    sentAt: at('sent_at'),
    completedAt: at('completed_at'),
  },
  t => [index('commands_user_status_idx').on(t.userId, t.status), index('commands_system_idx').on(t.systemId)],
);

export const syncActions = pgTable(
  'sync_actions',
  {
    id: id(),
    userId: userRef(),
    systemId: uuid('system_id')
      .notNull()
      .references(() => systems.id, {onDelete: 'cascade'}),
    triggerEventId: uuid('trigger_event_id').references(() => stateEvents.id, {onDelete: 'set null'}),
    commandId: uuid('command_id').references(() => commands.id, {onDelete: 'set null'}),
    action: text('action').$type<'arm' | 'disarm'>().notNull(),
    ok: boolean('ok').notNull(),
    error: text('error'),
    latencyMs: integer('latency_ms').notNull(),
    at: at('at').notNull(),
  },
  t => [index('sync_actions_user_at_idx').on(t.userId, t.at), index('sync_actions_system_at_idx').on(t.systemId, t.at)],
);

export interface MismatchDetail {
  networks: {name: string; actual: SystemState | null}[];
}

export const mismatches = pgTable(
  'mismatches',
  {
    id: id(),
    userId: userRef(),
    cause: text('cause').$type<MismatchCause>().notNull(),
    expected: text('expected').$type<SystemState>(),
    detail: jsonb('detail').$type<MismatchDetail>().notNull(),
    openedAt: at('opened_at').notNull(),
    resolvedAt: at('resolved_at'),
  },
  t => [index('mismatches_user_opened_idx').on(t.userId, t.openedAt)],
);
