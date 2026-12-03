import type {UserNotification} from '@security/shared';

export interface NotificationProvider {
  readonly name: string;
  send(userId: string, notification: UserNotification): Promise<string | undefined>;
  retract(ref: string): Promise<void>;
}

export const NOTIFICATION_PROVIDERS = Symbol('NOTIFICATION_PROVIDERS');
