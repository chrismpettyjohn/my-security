import {z} from 'zod';
import {SimplisafeState} from './state';

const Iso = z.string().datetime({offset: true});
const Id = z.string().min(1).max(64);

export const SimplisafeTokens = z.object({
  accessToken: z.string().min(1).max(8192),
  refreshToken: z.string().min(1).max(8192),
  accessExpiresAt: Iso,
  userId: z.string().max(64).optional(),
});
export type SimplisafeTokens = z.infer<typeof SimplisafeTokens>;

export const BlinkTokens = z.object({
  accessToken: z.string().min(1).max(8192),
  refreshToken: z.string().min(1).max(8192),
  accessExpiresAt: Iso,
  accountId: z.string().min(1).max(64),
  tier: z.string().min(1).max(32),
});
export type BlinkTokens = z.infer<typeof BlinkTokens>;

export const BlinkCamera = z.object({
  id: Id,
  networkId: Id,
  name: z.string().max(200),
  thumbnail: z.string().max(1000).nullable(),
  battery: z.string().max(32).optional(),
});
export type BlinkCamera = z.infer<typeof BlinkCamera>;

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

export const CommandResultCode = z.enum(['two_factor_required']);
export type CommandResultCode = z.infer<typeof CommandResultCode>;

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
      ok: z.boolean(),
      error: z.string().max(1000).optional(),
      networks: z.array(z.object({id: Id, name: z.string().max(200), armed: z.boolean()})).max(32),
      cameras: z.array(BlinkCamera).max(64).optional(),
      tokens: BlinkTokens.optional(),
    })
    .optional(),
  actions: z.array(BridgeAction).max(200),
  commandResults: z
    .array(z.object({id: z.string().uuid(), ok: z.boolean(), error: z.string().max(1000).optional(), result: CommandResultCode.optional()}))
    .max(100),
});
export type BridgeSyncInput = z.infer<typeof BridgeSyncInput>;

export type CommandPayload =
  | {kind: 'blink_login'; email: string; password: string}
  | {kind: 'blink_2fa'; code: string}
  | {kind: 'simplisafe_login'; email: string; password: string}
  | {kind: 'simplisafe_2fa'; code: string}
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
  hardwareId: string;
  tokens: BlinkTokens | null;
}

export interface BridgeConfig {
  syncEnabled: boolean;
  simplisafeSystemId: string | null;
  syncedNetworkIds: string[];
  pollMs: number;
}

export const BRIDGE_REPORT = 'report';
export const BRIDGE_SYNC = 'sync';
export const BRIDGE_MEDIA = 'media';
export const MEDIA_BRIDGE_VERSION = 7;
export const MEDIA_ERROR_HEADER = 'x-media-error';
export const CLIP_LIST_TYPE = 'application/vnd.security.clips';

export type MediaRequest = {requestId: string} & ({op: 'thumbnail' | 'clip'; path: string} | {op: 'clips'; cursor: string | null});

export interface BlinkClip {
  id: string;
  createdAt: string;
  cameraId: string | null;
  cameraName: string;
  thumbnail: string | null;
  media: string;
}

export interface BlinkClipPage {
  clips: BlinkClip[];
  cursor: string | null;
}

export interface BridgeSyncResult {
  config?: BridgeConfig;
  credentials?: {simplisafe?: SimplisafeCredentials | null; blink?: BlinkCredentials | null};
  commands?: ({id: string} & CommandPayload)[];
}

export type {Bridge, CreatedBridge} from '@ex-operato/api-kit/contracts';
