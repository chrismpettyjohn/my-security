import {z} from 'zod';

export const LinkStatus = z.enum(['unlinked', 'awaiting_code', 'ok', 'error']);
export type LinkStatus = z.infer<typeof LinkStatus>;

export interface AccountStatus {
  status: LinkStatus;
  lastPollAt: string | null;
  lastError: string | null;
}

export const ProviderLoginInput = z.object({email: z.string().trim().email().max(200), password: z.string().min(1).max(200)});
export type ProviderLoginInput = z.infer<typeof ProviderLoginInput>;

export const TwoFactorInput = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{4,8}$/, 'Enter the numeric code you were sent'),
});
export type TwoFactorInput = z.infer<typeof TwoFactorInput>;

export const CallbackCodeInput = z.object({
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
export type CallbackCodeInput = z.infer<typeof CallbackCodeInput>;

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
