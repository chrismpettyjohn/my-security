import {useEffect, useRef} from 'react';
import {SIGNUP_DISABLED} from '../config';
import {setCurrentHome} from '../lib/home';
import {api, useAuth} from '../lib/client';
import {pendingInvite} from '../lib/invite';
import {Link, useLocation, useParams} from 'wouter';
import type {InvitePreview, JoinedHome} from '@security/shared';
import {AuthCard, Button, useAction, useResource} from '@ex-operato/design-kit';

const logo = <img src="/logo.svg" alt="MySecurity" />;

export default function Join() {
  const {token} = useParams<{token: string}>();
  const signedIn = useAuth(s => !!s.token);
  const [, nav] = useLocation();
  const invite = useResource(token, () => api<InvitePreview>(`/family/invites/preview/${encodeURIComponent(token)}`));
  const {busy, error, run} = useAction();
  const accepted = signedIn && pendingInvite.get() === token;
  const started = useRef(false);

  const join = () =>
    run(async () => {
      pendingInvite.clear();
      const {ownerId} = await api<JoinedHome>('/family/join', {body: {token}});
      setCurrentHome(ownerId);
      nav('/', {replace: true});
    });

  useEffect(() => {
    if (!accepted || started.current) return;
    started.current = true;
    void join();
  });

  const accept = () => {
    if (signedIn) return void join();
    pendingInvite.set(token);
    nav(SIGNUP_DISABLED ? '/login' : '/register');
  };
  const decline = () => {
    pendingInvite.clear();
    nav(signedIn ? '/' : '/login', {replace: true});
  };

  const home = invite.data?.homeName;

  if (invite.error || error)
    return (
      <AuthCard
        logo={logo}
        title="Invite Unavailable"
        lede={error ? undefined : 'This invite has expired or was already used. Ask whoever sent it for a new one.'}
        error={error}
      >
        <Button block onClick={decline}>
          {signedIn ? 'Go to Dashboard' : 'Go to Sign In'}
        </Button>
      </AuthCard>
    );

  if (!invite.data || accepted || busy)
    return <AuthCard logo={logo} title={home ? `Joining ${home}` : 'Loading Invite'} lede={home ? 'Accepting your invite…' : undefined} />;

  return (
    <AuthCard
      logo={logo}
      title={`You’ve Been Invited to ${home}`}
      lede={`${invite.data.invitedBy} wants you in ${home}. You’ll be able to see the home, arm and disarm it, and get its alerts on this device.`}
    >
      <div className="auth-actions">
        <Button block variant="secondary" onClick={decline}>
          No Thanks
        </Button>
        <Button block onClick={accept}>
          Yes, Join
        </Button>
      </div>
      {!signedIn && (
        <div className="auth-links">
          <span>
            Already have an account?{' '}
            <Link href="/login" onClick={() => pendingInvite.set(token)}>
              Sign in to join
            </Link>
          </span>
        </div>
      )}
    </AuthCard>
  );
}
