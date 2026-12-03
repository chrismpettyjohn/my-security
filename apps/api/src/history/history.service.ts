import {DB, type Db} from '../db/db.module';
import {Inject, Injectable} from '@nestjs/common';
import {toMismatch} from '../drift/mismatch.mapper';
import {and, desc, eq, lt, type SQL} from 'drizzle-orm';
import {mismatches, stateEvents, syncActions, systems} from '../db/schema';
import type {HistoryPage, HistoryQuery, TimelineEntry} from '@security/shared';

@Injectable()
export class HistoryService {
  constructor(@Inject(DB) private db: Db) {}

  async page(userId: string, q: HistoryQuery): Promise<HistoryPage> {
    const before = q.before ? new Date(q.before) : null;
    const want = (type: TimelineEntry['type']) => !q.type || q.type === type;
    const until = (col: Parameters<typeof lt>[0]): SQL[] => (before ? [lt(col, before)] : []);

    const [states, actions, drifts] = await Promise.all([
      want('state')
        ? this.db
            .select({e: stateEvents, s: systems})
            .from(stateEvents)
            .innerJoin(systems, eq(systems.id, stateEvents.systemId))
            .where(and(eq(stateEvents.userId, userId), ...until(stateEvents.at)))
            .orderBy(desc(stateEvents.at))
            .limit(q.limit)
        : [],
      want('action')
        ? this.db
            .select({a: syncActions, s: systems})
            .from(syncActions)
            .innerJoin(systems, eq(systems.id, syncActions.systemId))
            .where(and(eq(syncActions.userId, userId), ...until(syncActions.at)))
            .orderBy(desc(syncActions.at))
            .limit(q.limit)
        : [],
      want('mismatch')
        ? this.db
            .select()
            .from(mismatches)
            .where(and(eq(mismatches.userId, userId), ...until(mismatches.openedAt)))
            .orderBy(desc(mismatches.openedAt))
            .limit(q.limit)
        : [],
    ]);

    const entries: TimelineEntry[] = [
      ...states.map(({e, s}): TimelineEntry => ({
        type: 'state',
        id: e.id,
        at: e.at.toISOString(),
        systemName: s.name,
        systemKind: s.kind,
        from: e.fromState,
        to: e.toState,
        source: e.source,
      })),
      ...actions.map(({a, s}): TimelineEntry => ({
        type: 'action',
        id: a.id,
        at: a.at.toISOString(),
        systemName: s.name,
        action: a.action,
        ok: a.ok,
        error: a.error,
        latencyMs: a.latencyMs,
        manual: a.commandId !== null,
      })),
      ...drifts.map((m): TimelineEntry => ({type: 'mismatch', id: m.id, at: m.openedAt.toISOString(), mismatch: toMismatch(m)})),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, q.limit);

    return {entries, nextBefore: entries.length === q.limit ? entries[entries.length - 1]!.at : null};
  }
}
