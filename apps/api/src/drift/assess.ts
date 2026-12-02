import {expectedBlinkState, type BlinkState, type MismatchCause, type SimplisafeState, type SystemState} from '@security/shared';

export const DRIFT_GRACE_MS = 90_000;

export interface DriftInput {
  now: Date;
  syncEnabled: boolean;
  simplisafe: {state: SimplisafeState; since: Date} | null;
  networks: {id: string; name: string; state: SystemState | null; since: Date | null}[];
  failedActionSince: (networkIds: string[], since: Date) => boolean;
}

export type DriftAssessment =
  | {kind: 'in_sync'}
  | {kind: 'unknown'}
  | {kind: 'pending'}
  | {kind: 'drift'; expected: BlinkState; cause: MismatchCause; networks: {name: string; actual: SystemState | null}[]};

export function assessDrift(input: DriftInput): DriftAssessment {
  if (!input.simplisafe) return {kind: 'unknown'};
  const expected = expectedBlinkState(input.simplisafe.state);
  if (expected === null) return {kind: 'unknown'};

  const wrong = input.networks.filter(n => n.state !== null && n.state !== expected);
  if (!wrong.length) return {kind: 'in_sync'};

  const lastChange = Math.max(input.simplisafe.since.getTime(), ...wrong.map(n => n.since?.getTime() ?? 0));
  if (input.now.getTime() - lastChange < DRIFT_GRACE_MS) return {kind: 'pending'};

  return {kind: 'drift', expected, cause: classify(input, wrong), networks: wrong.map(n => ({name: n.name, actual: n.state}))};
}

function classify(input: DriftInput, wrong: DriftInput['networks']): MismatchCause {
  const ssSince = input.simplisafe!.since;
  if (
    input.failedActionSince(
      wrong.map(n => n.id),
      ssSince,
    )
  )
    return 'sync_failed';
  if (wrong.some(n => n.since && n.since.getTime() > ssSince.getTime())) return 'blink_changed_externally';
  if (!input.syncEnabled) return 'sync_disabled';
  return 'unknown';
}
