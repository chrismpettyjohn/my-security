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
