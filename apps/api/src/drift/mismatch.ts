import type {mismatches} from '../db/schema';
import type {Mismatch} from '@security/shared';

export const toMismatch = (m: typeof mismatches.$inferSelect): Mismatch => ({
  id: m.id,
  cause: m.cause,
  expected: m.expected,
  networks: m.detail.networks,
  openedAt: m.openedAt.toISOString(),
  resolvedAt: m.resolvedAt?.toISOString() ?? null,
});
