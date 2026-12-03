import type {AppNotification, MismatchCause} from '@security/shared';

const CAUSE: Record<MismatchCause, string> = {
  sync_failed: 'Blink rejected the change',
  sync_disabled: 'Sync is turned off',
  blink_changed_externally: 'Blink was changed outside of sync',
  bridge_offline: 'The bridge is offline',
  unknown: 'Blink did not follow SimpliSafe',
};

export const WELCOME: AppNotification = {
  title: 'Welcome to MySecurity',
  body: 'Alerts about your SimpliSafe and Blink will show up here.',
  url: '/',
};

export const driftAlert = (cause: MismatchCause, networks: {name: string; actual: string | null}[], expected: string): AppNotification => ({
  title: 'Blink is out of sync with SimpliSafe',
  body: `${CAUSE[cause]}. ${networks.map(n => `${n.name} is ${n.actual ?? 'unknown'}`).join(', ')}, expected ${expected}.`,
  url: '/',
});

export const bridgeOfflineAlert = (since: Date): AppNotification => ({
  title: 'Bridge offline',
  body: `The bridge hasn't checked in since ${since.toUTCString()}. Nothing is being synced or recorded.`,
  url: '/settings',
});

export const alarmAlert = (systemName: string): AppNotification => ({
  title: 'SimpliSafe alarm',
  body: `${systemName} is in alarm.`,
  url: '/history',
});

export const accountErrorAlert = (vendor: 'SimpliSafe' | 'Blink', error: string | null | undefined): AppNotification => ({
  title: `${vendor} needs attention`,
  body: `${error ?? 'The bridge could not reach your account.'} Sync stops until this is fixed.`,
  url: '/settings',
});
