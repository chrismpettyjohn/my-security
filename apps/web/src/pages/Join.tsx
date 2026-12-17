import {useEffect, useRef} from 'react';
import {setCurrentHome} from '../lib/home';
import {api, useAuth} from '../lib/client';
import {pendingInvite} from '../lib/invite';
import type {JoinedHome} from '@security/shared';
import {Redirect, useLocation, useParams} from 'wouter';
import {AuthCard, Button, useAction} from '@ex-operato/design-kit';

export default function Join() {
  const {token} = useParams<{token: string}>();
  const signedIn = useAuth(s => !!s.token);
  const [, nav] = useLocation();
  const {busy, error, run} = useAction();
  const started = useRef(false);

  useEffect(() => {
    if (!signedIn || started.current) return;
    started.current = true;
    pendingInvite.clear();
    void run(async () => {
      const {ownerId} = await api<JoinedHome>('/family/join', {body: {token}});
      setCurrentHome(ownerId);
      nav('/', {replace: true});
    });
  }, [signedIn, token, nav, run]);

  if (!signedIn) {
    pendingInvite.set(token);
    return <Redirect to="/login" replace />;
  }

  return (
    <AuthCard
      logo={<img src="/logo.svg" alt="MySecurity" />}
      title="Joining home"
      lede={busy || !error ? 'Accepting your invite…' : undefined}
      error={error}
    >
      {error && (
        <Button block onClick={() => nav('/', {replace: true})}>
          Go to Dashboard
        </Button>
      )}
    </AuthCard>
  );
}
