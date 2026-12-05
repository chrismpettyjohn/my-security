import type {Tone} from '@ex-operato/design-kit';
import type {EventSource, LinkStatus, MismatchCause, SystemState} from '@security/shared';

const STATE_LABEL: Record<SystemState, string> = {
  off: 'Off',
  home: 'Home',
  away: 'Away',
  alarm: 'Alarm',
  unknown: 'Unknown',
  armed: 'Armed',
  disarmed: 'Disarmed',
};

export const stateTone = (s: SystemState | null): Tone => (s === 'alarm' ? 'bad' : s === 'armed' || s === 'home' || s === 'away' ? 'ok' : 'neutral');

export const stateLabel = (s: SystemState | null) => (s ? STATE_LABEL[s] : 'Not seen yet');

export const CAUSE_LABEL: Record<MismatchCause, string> = {
  sync_failed: 'Blink rejected the change',
  sync_disabled: 'Sync is turned off',
  blink_changed_externally: 'Blink was changed outside of sync',
  bridge_offline: 'Bridge offline',
  unknown: 'Blink did not follow SimpliSafe',
};

export const SOURCE_LABEL: Record<EventSource, string> = {
  initial: 'first seen',
  sync: 'by sync',
  manual: 'from MySecurity',
  external: 'outside MySecurity',
};

export const LINK_LABEL: Record<LinkStatus, string> = {
  unlinked: 'Not connected',
  awaiting_code: 'Finishing sign-in',
  ok: 'Connected',
  error: 'Error',
};
