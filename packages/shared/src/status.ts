import {z} from 'zod';
import type {Bridge} from './bridge';
import type {HomeRole} from './family';
import type {SystemKind, SystemState} from './state';
import type {AccountStatus, Settings} from './account';
import type {Mismatch, PendingCommand} from './history';

export interface SystemView {
  id: string;
  kind: SystemKind;
  externalId: string;
  name: string;
  synced: boolean;
  state: SystemState | null;
  stateSince: string | null;
  lastSeenAt: string | null;
}

export interface Status {
  homeOwnerId: string;
  role: HomeRole;
  bridge: (Bridge & {online: boolean}) | null;
  simplisafe: AccountStatus;
  blink: AccountStatus;
  settings: Settings;
  systems: SystemView[];
  openMismatch: Mismatch | null;
  pending: PendingCommand[];
}

export const SimplisafeControlInput = z.object({state: z.enum(['off', 'home', 'away'])});
export type SimplisafeControlInput = z.infer<typeof SimplisafeControlInput>;

export const BlinkControlInput = z.object({armed: z.boolean()});
export type BlinkControlInput = z.infer<typeof BlinkControlInput>;
