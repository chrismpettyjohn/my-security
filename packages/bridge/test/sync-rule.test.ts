import {blinkTarget} from '../src/sync-rule';
import {describe, expect, test} from 'bun:test';

describe('blinkTarget', () => {
  test('does nothing on the first observation', () => {
    expect(blinkTarget(undefined, 'away')).toBeNull();
  });

  test('arms when SimpliSafe leaves off', () => {
    expect(blinkTarget('off', 'home')).toBe('armed');
    expect(blinkTarget('off', 'away')).toBe('armed');
  });

  test('disarms when SimpliSafe turns off', () => {
    expect(blinkTarget('away', 'off')).toBe('disarmed');
  });

  test('home to away needs no change, since Blink is already armed', () => {
    expect(blinkTarget('home', 'away')).toBeNull();
  });

  test('an unknown state is never acted on', () => {
    expect(blinkTarget('off', 'unknown')).toBeNull();
  });

  test('recovering from unknown applies the known state', () => {
    expect(blinkTarget('unknown', 'away')).toBe('armed');
  });
});
