const KEY = 'security.pendingInvite';

export const pendingInvite = {
  get: () => sessionStorage.getItem(KEY),
  set: (token: string) => sessionStorage.setItem(KEY, token),
  clear: () => sessionStorage.removeItem(KEY),
};

export const afterSignInPath = () => {
  const invite = pendingInvite.get();
  return invite ? `/join/${invite}` : '/';
};

export function inviteToken(input: string): string | null {
  const text = input.trim();
  const fromLink = text.match(/\/join\/([A-Za-z0-9_-]{16,})/);
  if (fromLink) return fromLink[1]!;
  return /^[A-Za-z0-9_-]{16,}$/.test(text) ? text : null;
}
