import {z} from 'zod';

export const SimplisafeState = z.enum(['off', 'home', 'away', 'alarm', 'unknown']);
export type SimplisafeState = z.infer<typeof SimplisafeState>;

export const BlinkState = z.enum(['armed', 'disarmed']);
export type BlinkState = z.infer<typeof BlinkState>;

export const SystemKind = z.enum(['simplisafe', 'blink_network']);
export type SystemKind = z.infer<typeof SystemKind>;

export type SystemState = SimplisafeState | BlinkState;

export function expectedBlinkState(state: SimplisafeState): BlinkState | null {
  if (state === 'unknown') return null;
  return state === 'off' ? 'disarmed' : 'armed';
}

const SIMPLISAFE_STATES: Record<string, SimplisafeState> = {
  OFF: 'off',
  HOME: 'home',
  HOME_COUNT: 'home',
  AWAY: 'away',
  AWAY_COUNT: 'away',
  EXIT_DELAY: 'away',
  ENTRY_DELAY: 'away',
  ALARM: 'alarm',
  ALARM_COUNT: 'alarm',
};

export function parseSimplisafeState(raw: unknown): SimplisafeState {
  if (typeof raw !== 'string') return 'unknown';
  const key = raw
    .trim()
    .replace(/(.)([A-Z][a-z]+)/g, '$1_$2')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toUpperCase();
  return SIMPLISAFE_STATES[key] ?? 'unknown';
}
