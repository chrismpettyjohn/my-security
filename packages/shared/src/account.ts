import {z} from 'zod';

export const LinkStatus = z.enum(['unlinked', 'linking', 'awaiting_code', 'pin_required', 'ok', 'error']);
export type LinkStatus = z.infer<typeof LinkStatus>;

export interface AccountStatus {
  status: LinkStatus;
  email: string | null;
  lastPollAt: string | null;
  lastError: string | null;
}

export const BlinkLinkInput = z.object({email: z.string().email().max(200), password: z.string().min(1).max(200)});
export type BlinkLinkInput = z.infer<typeof BlinkLinkInput>;

export const BlinkPinInput = z.object({pin: z.string().regex(/^\d{4,8}$/, 'Enter the numeric PIN Blink sent you')});
export type BlinkPinInput = z.infer<typeof BlinkPinInput>;

export const SimplisafeCodeInput = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .transform(v => {
      const match = /[?&]code=([^&#\s]+)/.exec(v);
      return match ? decodeURIComponent(match[1]!) : v;
    }),
});
export type SimplisafeCodeInput = z.infer<typeof SimplisafeCodeInput>;

export const SettingsInput = z.object({
  syncEnabled: z.boolean().optional(),
  pollSeconds: z.number().int().min(5).max(300).optional(),
});
export type SettingsInput = z.infer<typeof SettingsInput>;

export const SystemPatchInput = z.object({synced: z.boolean()});
export type SystemPatchInput = z.infer<typeof SystemPatchInput>;

export interface Settings {
  syncEnabled: boolean;
  pollSeconds: number;
}
