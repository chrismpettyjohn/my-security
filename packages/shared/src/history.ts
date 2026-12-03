import {z} from 'zod';
import type {SystemState} from './state';
import type {CommandKind} from './bridge';

export const EventSource = z.enum(['initial', 'sync', 'manual', 'external']);
export type EventSource = z.infer<typeof EventSource>;

export const MismatchCause = z.enum(['sync_failed', 'sync_disabled', 'blink_changed_externally', 'bridge_offline', 'unknown']);
export type MismatchCause = z.infer<typeof MismatchCause>;

export interface Mismatch {
  id: string;
  cause: MismatchCause;
  expected: SystemState | null;
  networks: {name: string; actual: SystemState | null}[];
  openedAt: string;
  resolvedAt: string | null;
}

export interface PendingCommand {
  id: string;
  kind: CommandKind;
  systemId: string | null;
  target: string | null;
  createdAt: string;
}

export type TimelineEntry =
  | {
      type: 'state';
      id: string;
      at: string;
      systemName: string;
      systemKind: 'simplisafe' | 'blink_network';
      from: SystemState | null;
      to: SystemState;
      source: EventSource;
    }
  | {
      type: 'action';
      id: string;
      at: string;
      systemName: string;
      action: 'arm' | 'disarm';
      ok: boolean;
      error: string | null;
      latencyMs: number;
      manual: boolean;
    }
  | {type: 'mismatch'; id: string; at: string; mismatch: Mismatch};

export const HistoryQuery = z.object({
  before: z.string().datetime({offset: true}).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  type: z.enum(['state', 'action', 'mismatch']).optional(),
});
export type HistoryQuery = z.infer<typeof HistoryQuery>;

export interface HistoryPage {
  entries: TimelineEntry[];
  nextBefore: string | null;
}
