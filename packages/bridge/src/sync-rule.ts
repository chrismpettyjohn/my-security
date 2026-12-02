import {expectedBlinkState, type BlinkState, type SimplisafeState} from '@security/shared';

export function blinkTarget(previous: SimplisafeState | undefined, next: SimplisafeState): BlinkState | null {
  if (previous === undefined) return null;
  const target = expectedBlinkState(next);
  if (target === null || target === expectedBlinkState(previous)) return null;
  return target;
}
