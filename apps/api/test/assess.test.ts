import {describe, expect, test} from 'bun:test';
import {assessDrift, DRIFT_GRACE_MS, type DriftInput} from '../src/drift/assess';

const now = new Date('2026-12-01T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);
const LONG = DRIFT_GRACE_MS * 2;

const input = (over: Partial<DriftInput> = {}): DriftInput => ({
  now,
  syncEnabled: true,
  simplisafe: {state: 'away', since: ago(LONG)},
  networks: [
    {id: 'n1', name: 'Indoors', state: 'armed', since: ago(LONG)},
    {id: 'n2', name: 'Outdoors', state: 'armed', since: ago(LONG)},
  ],
  failedActionSince: () => false,
  ...over,
});

describe('assessDrift', () => {
  test('in sync when every network matches', () => {
    expect(assessDrift(input()).kind).toBe('in_sync');
  });

  test('unknown without a SimpliSafe state, or when it is unknown', () => {
    expect(assessDrift(input({simplisafe: null})).kind).toBe('unknown');
    expect(assessDrift(input({simplisafe: {state: 'unknown', since: ago(LONG)}})).kind).toBe('unknown');
  });

  test('a fresh disagreement is pending during the grace period', () => {
    expect(assessDrift(input({simplisafe: {state: 'off', since: ago(10_000)}})).kind).toBe('pending');
  });

  test('a lasting disagreement after a failed arm is sync_failed', () => {
    const r = assessDrift(
      input({
        simplisafe: {state: 'off', since: ago(LONG)},
        failedActionSince: ids => ids.includes('n2'),
      }),
    );
    expect(r).toMatchObject({kind: 'drift', expected: 'disarmed', cause: 'sync_failed'});
  });

  test('Blink changing after SimpliSafe is blink_changed_externally, listing only the wrong networks', () => {
    const r = assessDrift(
      input({
        networks: [
          {id: 'n1', name: 'Indoors', state: 'armed', since: ago(LONG)},
          {id: 'n2', name: 'Outdoors', state: 'disarmed', since: ago(LONG / 2)},
        ],
      }),
    );
    expect(r).toEqual({kind: 'drift', expected: 'armed', cause: 'blink_changed_externally', networks: [{name: 'Outdoors', actual: 'disarmed'}]});
  });

  test('with sync turned off it is sync_disabled', () => {
    expect(assessDrift(input({syncEnabled: false, simplisafe: {state: 'off', since: ago(LONG)}}))).toMatchObject({cause: 'sync_disabled'});
  });

  test('otherwise the cause is unknown', () => {
    expect(assessDrift(input({simplisafe: {state: 'off', since: ago(LONG)}}))).toMatchObject({cause: 'unknown'});
  });

  test('an alarm still expects Blink armed', () => {
    expect(assessDrift(input({simplisafe: {state: 'alarm', since: ago(LONG)}})).kind).toBe('in_sync');
  });

  test('networks with no state yet are ignored', () => {
    expect(assessDrift(input({networks: [{id: 'n1', name: 'Indoors', state: null, since: null}]})).kind).toBe('in_sync');
  });
});
