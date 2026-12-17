import {z} from 'zod';

export const FamilyRole = z.enum(['member', 'admin']);
export type FamilyRole = z.infer<typeof FamilyRole>;

export type HomeRole = 'owner' | FamilyRole;

export const HOME_ROLE_RANK: Record<HomeRole, number> = {member: 0, admin: 1, owner: 2};

export interface HomeSummary {
  ownerId: string;
  name: string;
  role: HomeRole;
}

export interface FamilyMember {
  userId: string;
  displayName: string;
  role: HomeRole;
}

export interface FamilyInvite {
  id: string;
  role: FamilyRole;
  expiresAt: string;
  createdAt: string;
}

export interface FamilyView {
  members: FamilyMember[];
  invites: FamilyInvite[];
}

export interface CreatedInvite {
  id: string;
  url: string;
  expiresAt: string;
}

export interface JoinedHome {
  ownerId: string;
}

export const InviteInput = z.object({role: FamilyRole});
export type InviteInput = z.infer<typeof InviteInput>;

export const JoinInput = z.object({
  token: z
    .string()
    .trim()
    .regex(/^[\w-]{20,100}$/, 'That invite link is not valid'),
});
export type JoinInput = z.infer<typeof JoinInput>;

export const HOME_NAME_MAX = 60;
export const HomeNameInput = z.object({
  name: z.string().trim().min(1, 'Give your family a name').max(HOME_NAME_MAX),
});
export type HomeNameInput = z.infer<typeof HomeNameInput>;

export const MemberPatchInput = z.object({role: FamilyRole});
export type MemberPatchInput = z.infer<typeof MemberPatchInput>;
