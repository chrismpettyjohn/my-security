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
  email: string;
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
  email: string;
  expiresAt: string;
}

export interface InvitePreview {
  homeName: string;
  invitedBy: string;
  email: string;
  role: FamilyRole;
}

export interface JoinedHome {
  ownerId: string;
}

export const InviteInput = z.object({
  email: z.string().trim().toLowerCase().email('Enter their email address').max(254),
  role: FamilyRole,
});
export type InviteInput = z.infer<typeof InviteInput>;

export const InviteToken = z
  .string()
  .trim()
  .regex(/^[\w-]{20,100}$/, 'That invite link is not valid');

export const JoinInput = z.object({token: InviteToken});
export type JoinInput = z.infer<typeof JoinInput>;

export const HOME_NAME_MAX = 60;
export const HomeNameInput = z.object({
  name: z.string().trim().min(1, 'Give your family a name').max(HOME_NAME_MAX),
});
export type HomeNameInput = z.infer<typeof HomeNameInput>;

export const MemberPatchInput = z.object({role: FamilyRole});
export type MemberPatchInput = z.infer<typeof MemberPatchInput>;
