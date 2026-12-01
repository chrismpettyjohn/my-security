import {z} from 'zod';
import {SimplisafeState} from './state';

const Iso = z.string().datetime({offset: true});
const Id = z.string().min(1).max(64);

export const BlinkStatus = z.enum(['ok', 'pin_required', 'error']);
export type BlinkStatus = z.infer<typeof BlinkStatus>;

export const SimplisafeTokens = z.object({
  accessToken: z.string().min(1).max(8192),
  refreshToken: z.string().min(1).max(8192),
  accessExpiresAt: Iso,
  userId: z.string().max(64).optional(),
});
export type SimplisafeTokens = z.infer<typeof SimplisafeTokens>;

export const BlinkSession = z.object({
  token: z.string().min(1).max(4096),
  tier: z.string().min(1).max(32),
  accountId: z.string().min(1).max(64),
  clientId: z.string().min(1).max(64),
});
export type BlinkSession = z.infer<typeof BlinkSession>;

export const BridgeAction = z.object({
  at: Iso,
  networkId: Id,
  action: z.enum(['arm', 'disarm']),
  ok: z.boolean(),
  error: z.string().max(1000).optional(),
  latencyMs: z.number().int().min(0).max(600_000),
  trigger: z.object({systemId: Id, state: SimplisafeState}).optional(),
  commandId: z.string().uuid().optional(),
});
export type BridgeAction = z.infer<typeof BridgeAction>;

export const BridgeSyncInput = z.object({
  hostname: z.string().max(120).optional(),
  version: z.number().int().optional(),
  credVersions: z.object({simplisafe: z.number().int().nullable(), blink: z.number().int().nullable()}),
  simplisafe: z
    .object({
      ok: z.boolean(),
      error: z.string().max(1000).optional(),
      systems: z.array(z.object({id: Id, name: z.string().max(200), state: SimplisafeState})).max(16),
      tokens: SimplisafeTokens.optional(),
    })
    .optional(),
  blink: z
    .object({
      status: BlinkStatus,
      error: z.string().max(1000).optional(),
      networks: z.array(z.object({id: Id, name: z.string().max(200), armed: z.boolean()})).max(32),
      session: BlinkSession.optional(),
    })
    .optional(),
  actions: z.array(BridgeAction).max(200),
  commandResults: z.array(z.object({id: z.string().uuid(), ok: z.boolean(), error: z.string().max(1000).optional()})).max(100),
});
export type BridgeSyncInput = z.infer<typeof BridgeSyncInput>;

export type CommandPayload =
  | {kind: 'blink_pin'; pin: string}
  | {kind: 'simplisafe_code'; code: string; verifier: string}
  | {kind: 'simplisafe_set_state'; systemId: string; state: 'off' | 'home' | 'away'}
  | {kind: 'blink_set_armed'; networkId: string; armed: boolean};
export type CommandKind = CommandPayload['kind'];

export interface SimplisafeCredentials {
  version: number;
  refreshToken: string | null;
  accessToken: string | null;
  accessExpiresAt: string | null;
  userId: string | null;
}

export interface BlinkCredentials {
  version: number;
  email: string;
  password: string;
  uniqueId: string;
  session: BlinkSession | null;
}

export interface BridgeConfig {
  syncEnabled: boolean;
  simplisafeSystemId: string | null;
  syncedNetworkIds: string[];
  pollMs: number;
}

export interface BridgeSyncResult {
  config: BridgeConfig;
  credentials: {simplisafe?: SimplisafeCredentials | null; blink?: BlinkCredentials | null};
  commands: ({id: string} & CommandPayload)[];
}

export interface Bridge {
  id: string;
  hostname: string | null;
  version: number | null;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface CreatedBridge {
  bridge: Bridge;
  install: {unix: string; windows: string};
}
